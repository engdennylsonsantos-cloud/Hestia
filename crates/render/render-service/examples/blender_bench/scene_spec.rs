//! Esquema JSON neutro (`blender-bench/1.0`) compartilhado pelos montadores Hestia e Blender Cycles.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchScene {
    pub schema: String,
    pub id: String,
    pub name: String,
    pub aspect: String,
    #[serde(default)]
    pub description: String,
    pub render: BenchRender,
    pub camera: BenchCamera,
    pub sky: BenchSky,
    #[serde(default)]
    pub lights: Vec<BenchLight>,
    pub materials: Vec<BenchMaterial>,
    pub primitives: Vec<BenchPrimitive>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchRender {
    pub width: u32,
    pub height: u32,
    pub samples_hestia: u32,
    pub samples_cycles: u32,
    pub tonemapping: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchCamera {
    pub position: [f32; 3],
    pub target: [f32; 3],
    #[serde(default = "default_up")]
    pub up: [f32; 3],
    pub fov_y_deg: f32,
    #[serde(default = "default_near")]
    pub near: f32,
    #[serde(default = "default_far")]
    pub far: f32,
    pub exposure_ev: f64,
    #[serde(default)]
    pub bloom: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchSky {
    pub mode: String,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub strength: Option<f64>,
    #[serde(default)]
    pub fog_density: Option<f64>,
    #[serde(default)]
    pub fog_height: Option<f64>,
    #[serde(default)]
    pub sun: Option<BenchSun>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchSun {
    pub direction: [f32; 3],
    pub illuminance_lux: f64,
    #[serde(default = "default_sun_deg")]
    pub angular_diameter_deg: f32,
    #[serde(default)]
    pub color: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchLight {
    pub id: String,
    pub kind: String,
    pub position: [f32; 3],
    #[serde(default)]
    pub direction: Option<[f32; 3]>,
    #[serde(default)]
    pub up: Option<[f32; 3]>,
    pub color: String,
    #[serde(default)]
    pub intensity_cd: Option<f32>,
    #[serde(default)]
    pub luminance_cd_m2: Option<f32>,
    #[serde(default)]
    pub inner_cone_deg: Option<f32>,
    #[serde(default)]
    pub outer_cone_deg: Option<f32>,
    #[serde(default)]
    pub width: Option<f32>,
    #[serde(default)]
    pub height: Option<f32>,
    #[serde(default)]
    pub range: Option<f32>,
    #[serde(default = "default_true")]
    pub cast_shadow: bool,
    #[serde(default)]
    pub visible_lamp: Option<bool>,
    #[serde(default)]
    pub lamp_radius: Option<f32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchMaterial {
    pub id: String,
    pub color: String,
    pub roughness: f32,
    #[serde(default)]
    pub metallic: f32,
    #[serde(default)]
    pub transmission: f32,
    #[serde(default = "default_ior")]
    pub ior: f32,
    #[serde(default)]
    pub opacity: Option<f32>,
    #[serde(default)]
    pub double_sided: bool,
    #[serde(default)]
    pub emission: Option<BenchEmission>,
    #[serde(default)]
    pub texture: Option<BenchTextureSpec>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchEmission {
    pub color: String,
    pub intensity: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchTextureSpec {
    #[serde(default)]
    pub cc0: Option<String>,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub normal: Option<String>,
    #[serde(default)]
    pub roughness: Option<String>,
    #[serde(default = "default_one")]
    pub scale_meters: f32,
    #[serde(default)]
    pub rotation_deg: f32,
    #[serde(default = "default_one")]
    pub normal_scale: f32,
    #[serde(default)]
    pub uv_source: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BenchPrimitive {
    pub id: String,
    pub kind: String,
    pub material_id: String,
    pub position: [f32; 3],
    #[serde(default)]
    pub rotation_deg: [f32; 3],
    pub scale: [f32; 3],
    #[serde(default)]
    pub segments: Option<u32>,
}

const fn default_up() -> [f32; 3] {
    [0.0, 0.0, 1.0]
}
const fn default_near() -> f32 {
    0.05
}
const fn default_far() -> f32 {
    250.0
}
const fn default_sun_deg() -> f32 {
    0.533
}
const fn default_ior() -> f32 {
    1.5
}
const fn default_one() -> f32 {
    1.0
}
const fn default_true() -> bool {
    true
}

fn check_vec3(name: &str, v: [f32; 3]) -> Result<(), String> {
    if v.iter().all(|c| c.is_finite()) {
        Ok(())
    } else {
        Err(format!("{name} contém valor não finito"))
    }
}

/// Faz o parse e valida a consistência básica do JSON neutro `blender-bench/1.0`.
pub fn parse_scene_json(raw: &str) -> Result<BenchScene, String> {
    let scene: BenchScene = serde_json::from_str(raw).map_err(|e| format!("JSON inválido: {e}"))?;
    if scene.schema != "blender-bench/1.0" {
        return Err(format!("schema {:?} não suportado (esperado blender-bench/1.0)", scene.schema));
    }
    if scene.id.trim().is_empty() || scene.name.trim().is_empty() || scene.aspect.trim().is_empty() {
        return Err("id, name e aspect são obrigatórios".to_owned());
    }
    if scene.render.width < 64 || scene.render.height < 64 {
        return Err("render.width e render.height devem ser >= 64".to_owned());
    }
    if !matches!(scene.render.tonemapping.as_str(), "agx" | "aces") {
        return Err(format!("tonemapping {:?} inválido", scene.render.tonemapping));
    }
    check_vec3("camera.position", scene.camera.position)?;
    check_vec3("camera.target", scene.camera.target)?;
    check_vec3("camera.up", scene.camera.up)?;
    if !scene.camera.fov_y_deg.is_finite() || scene.camera.fov_y_deg <= 0.0 || scene.camera.fov_y_deg >= 180.0 {
        return Err("camera.fovYDeg deve estar em (0, 180)".to_owned());
    }
    if !matches!(scene.sky.mode.as_str(), "none" | "uniform" | "physical") {
        return Err(format!("sky.mode {:?} inválido", scene.sky.mode));
    }
    let mat_ids: std::collections::BTreeSet<&str> = scene.materials.iter().map(|m| m.id.as_str()).collect();
    if mat_ids.len() != scene.materials.len() {
        return Err("há materiais com id repetido".to_owned());
    }
    for prim in &scene.primitives {
        if !matches!(prim.kind.as_str(), "box" | "plane" | "sphere" | "cylinder") {
            return Err(format!("primitiva {} usa kind {:?} desconhecido", prim.id, prim.kind));
        }
        if !mat_ids.contains(prim.material_id.as_str()) {
            return Err(format!("primitiva {} aponta para material inexistente {:?}", prim.id, prim.material_id));
        }
        check_vec3("primitive.position", prim.position)?;
        check_vec3("primitive.rotationDeg", prim.rotation_deg)?;
        check_vec3("primitive.scale", prim.scale)?;
    }
    for light in &scene.lights {
        if !matches!(light.kind.as_str(), "point" | "spot" | "area") {
            return Err(format!("luz {} usa kind {:?} desconhecido", light.id, light.kind));
        }
        check_vec3("light.position", light.position)?;
    }
    Ok(scene)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn todas_as_9_cenas_sinteticas_fazem_parse_valido() {
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../tests/render/blender-bench/scenes");
        let mut entries: Vec<_> = std::fs::read_dir(&dir)
            .expect("pasta scenes")
            .filter_map(Result::ok)
            .map(|e| e.path())
            .filter(|p| p.extension().is_some_and(|e| e == "json"))
            .collect();
        entries.sort();
        assert_eq!(entries.len(), 9, "esperadas exatamente 9 cenas em {}", dir.display());
        for path in entries {
            let raw = std::fs::read_to_string(&path).expect("ler cena");
            let scene = parse_scene_json(&raw).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
            assert!(!scene.primitives.is_empty(), "{} sem primitivas", scene.id);
        }
    }
}
