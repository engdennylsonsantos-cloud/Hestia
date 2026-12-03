//! Mensagens de cena (`PROTOCOLO §3.1`–`§3.3`).
//!
//! A crate transporta o snapshot/delta como JSON opaco: a forma da cena é
//! `CONTRATO-CENA`/`render-core` (F1.3). Aqui só ficam o envelope, a lista de blobs e as regras
//! de protocolo: delta vazio é proibido, manifesto é validado antes de alocar e ids de blob são
//! únicos dentro da mensagem.

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::blob::BlobManifest;
use crate::envelope::Envelope;
use crate::errors::ProtocolError;
use crate::limits::ProtocolLimits;

/// `scene.snapshot` (host → plugin). Numerada, com blobs opcionais.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SceneSnapshotMsg {
    #[serde(flatten)]
    pub envelope: Envelope,
    pub snapshot: Value,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blobs: Option<Vec<BlobManifest>>,
}

/// `scene.delta` (host → plugin). Numerada, com blobs opcionais.
///
/// Duas formas convivem sem remover a antiga (`contrato v2`):
/// - 1.2: `delta: { baseRevision, revision, ops[] }` (aplicado pelo canal de cena);
/// - v2: `{ sceneRevision, upserts[], removes[] }` (aceito e ignorado no sidecar por enquanto).
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneDeltaMsg {
    #[serde(flatten)]
    pub envelope: Envelope,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub delta: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub scene_revision: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub upserts: Option<Vec<Value>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub removes: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blobs: Option<Vec<BlobManifest>>,
}

/// Motivo de `scene.resync` (`PROTOCOLO §3.3`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ResyncReason {
    BaseRevisionMismatch,
    BlobHash,
    BlobTimeout,
    CacheLost,
    Limit,
    ResumeMismatch,
}

/// `scene.resync` (plugin → host). Numerada.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SceneResyncMsg {
    #[serde(flatten)]
    pub envelope: Envelope,
    pub reason: ResyncReason,
}

/// `scene.materials.update` (host → plugin, `G-materiais-vivo`): caminho rápido "uniforme" para
/// edição ao vivo sem reconstruir geometria ou malhas na GPU.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneMaterialsUpdateMsg {
    #[serde(flatten)]
    pub envelope: Envelope,
    pub materials: Vec<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub textures: Option<Vec<Value>>,
}

impl SceneMaterialsUpdateMsg {
    pub(crate) fn validate(&self) -> Result<(), ProtocolError> {
        if self.materials.is_empty() {
            return Err(ProtocolError::bad_request("scene.materials.update requires at least one material"));
        }
        if self.materials.len() > 256 {
            return Err(ProtocolError::bad_request("scene.materials.update accepts at most 256 materials per batch"));
        }
        for (idx, m) in self.materials.iter().enumerate() {
            let Some(obj) = m.as_object() else {
                return Err(ProtocolError::bad_request(format!("scene.materials.update.materials[{idx}] must be an object")));
            };
            if !obj.get("id").and_then(Value::as_str).is_some_and(|s| !s.is_empty()) {
                return Err(ProtocolError::bad_request(format!("scene.materials.update.materials[{idx}].id is required")));
            }
        }
        if let Some(textures) = &self.textures {
            for (idx, tx) in textures.iter().enumerate() {
                if !tx.is_object() {
                    return Err(ProtocolError::bad_request(format!("scene.materials.update.textures[{idx}] must be an object")));
                }
            }
        }
        Ok(())
    }
}

impl SceneSnapshotMsg {
    /// Manifestos com o `seq` do envelope aplicado, prontos para o reassembler.
    pub fn pending_blobs(&self) -> Vec<BlobManifest> {
        self.blobs
            .as_deref()
            .unwrap_or_default()
            .iter()
            .map(|blob| {
                let mut blob = blob.clone();
                blob.seq = self.envelope.seq.unwrap_or_default();
                blob
            })
            .collect()
    }

    pub(crate) fn validate(&self, limits: &ProtocolLimits) -> Result<u64, ProtocolError> {
        if !self.snapshot.is_object() {
            return Err(ProtocolError::bad_request("scene.snapshot requires a snapshot object"));
        }
        validate_blobs(self.blobs.as_deref(), limits)
    }
}

impl SceneDeltaMsg {
    pub(crate) fn validate(&self, limits: &ProtocolLimits) -> Result<u64, ProtocolError> {
        // Forma 1.2: `delta.ops[]` não vazio. Mantida intacta para não remover o contrato antigo.
        if let Some(delta) = &self.delta {
            let delta = delta
                .as_object()
                .ok_or_else(|| ProtocolError::bad_request("scene.delta requires a delta object"))?;
            let ops = delta
                .get("ops")
                .and_then(Value::as_array)
                .ok_or_else(|| ProtocolError::bad_request("scene.delta requires an ops array"))?;
            if ops.is_empty() {
                return Err(ProtocolError::bad_request("scene.delta with no ops is forbidden"));
            }
            return validate_blobs(self.blobs.as_deref(), limits);
        }
        // Forma v2: `{ sceneRevision, upserts[], removes[] }`, aditiva. O sidecar aceita e ignora.
        self.scene_revision
            .ok_or_else(|| ProtocolError::bad_request("scene.delta requires a delta object or sceneRevision"))?;
        let upserts = self.upserts.as_deref().unwrap_or_default();
        let removes = self.removes.as_deref().unwrap_or_default();
        if upserts.is_empty() && removes.is_empty() {
            return Err(ProtocolError::bad_request("scene.delta with no upserts or removes is forbidden"));
        }
        for (idx, upsert) in upserts.iter().enumerate() {
            if !upsert.is_object() {
                return Err(ProtocolError::bad_request(format!("scene.delta.upserts[{idx}] must be an object")));
            }
        }
        for (idx, id) in removes.iter().enumerate() {
            if id.is_empty() {
                return Err(ProtocolError::bad_request(format!("scene.delta.removes[{idx}] must not be empty")));
            }
        }
        validate_blobs(self.blobs.as_deref(), limits)
    }
}

impl SceneResyncMsg {
    pub(crate) fn validate(&self) -> Result<(), ProtocolError> {
        if let Some(id) = &self.envelope.id {
            if id.is_empty() || id.chars().count() > 64 {
                return Err(ProtocolError::bad_request("scene.resync id must be 1..=64 characters"));
            }
        }
        Ok(())
    }
}

/// Valida ids únicos, manifesto e soma de bytes; devolve o total de blobs.
fn validate_blobs(blobs: Option<&[BlobManifest]>, limits: &ProtocolLimits) -> Result<u64, ProtocolError> {
    let Some(blobs) = blobs else {
        return Ok(0);
    };
    let mut ids = std::collections::BTreeSet::new();
    let mut total = 0_u64;
    for blob in blobs {
        blob.validate(limits)?;
        if !ids.insert(blob.id) {
            return Err(ProtocolError::bad_request(format!("duplicate blob id {} in one message", blob.id)));
        }
        total = total.saturating_add(blob.byte_length);
    }
    Ok(total)
}

#[cfg(test)]
mod contract_v2_tests {
    use super::*;

    #[test]
    fn scene_delta_v2_round_trips_e_convive_com_a_forma_antiga() {
        let raw = serde_json::json!({
            "t": "scene.delta",
            "seq": 21,
            "sceneRevision": 7,
            "upserts": [{ "id": "parede-1", "kind": "wall" }],
            "removes": ["parede-2"]
        });
        let decoded = crate::envelope::decode_str(&raw.to_string(), &ProtocolLimits::desktop()).unwrap();
        assert_eq!(decoded.kind(), crate::envelope::MessageKind::SceneDelta);
        let reencoded: Value = serde_json::from_str(&decoded.encode_canonical_string().unwrap()).unwrap();
        assert_eq!(reencoded["sceneRevision"], 7);
        assert_eq!(reencoded["upserts"][0]["id"], "parede-1");
        assert_eq!(reencoded["removes"][0], "parede-2");

        let legacy = serde_json::json!({
            "t": "scene.delta",
            "seq": 22,
            "delta": { "baseRevision": 7, "revision": 8, "ops": [{ "op": "entity.remove", "id": "parede-2" }] }
        });
        let decoded = crate::envelope::decode_str(&legacy.to_string(), &ProtocolLimits::desktop()).unwrap();
        assert!(matches!(decoded, crate::envelope::Message::SceneDelta(msg) if msg.delta.is_some()));
    }

    #[test]
    fn scene_delta_v2_vazio_e_recusado() {
        let raw = serde_json::json!({
            "t": "scene.delta",
            "seq": 23,
            "sceneRevision": 7,
            "upserts": [],
            "removes": []
        });
        let error = crate::envelope::decode_str(&raw.to_string(), &ProtocolLimits::desktop()).unwrap_err();
        assert_eq!(error.code, crate::errors::ErrorCode::BadRequest);
    }
}
