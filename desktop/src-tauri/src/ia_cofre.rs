//! Cofre de senhas do sistema operacional e configuração pública do chat nativo (0.2.9 · E1).
//!
//! A chave da IA (`api_key` + `key_base`) vive EXCLUSIVAMENTE no cofre de senhas do sistema
//! (Keychain no macOS, Credential Manager no Windows, Secret Service via zbus no Linux) — nunca é
//! gravada em texto puro no disco, nunca entra em logs/mensagens de erro e nunca volta ao webview.
//! Em `<app_config_dir>/ia-chat-config.json` ficam apenas URL base, modelo e nome do provedor.

use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Url};

pub const SERVICO_COFRE: &str = "com.hestiabim.app";
pub const CONTA_COFRE: &str = "hestia-ia-provedor";
pub const ARQUIVO_CONFIG: &str = "ia-chat-config.json";
pub const CHAT_MODEL_MAX_CHARS: usize = 120;
pub const CHAT_KEY_MAX_CHARS: usize = 4096;
pub const MAX_ERROR_DETAIL: usize = 400;

/// Segredo armazenado no cofre do sistema operacional (nunca no disco em claro).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SegredoProvedor {
    pub api_key: String,
    pub key_base: String,
}

/// Preferência não-secreta persistida em `<app_config_dir>/ia-chat-config.json`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConfigPublica {
    #[serde(default)]
    pub base_url: String,
    #[serde(default)]
    pub model: String,
    #[serde(default)]
    pub provider: Option<String>,
}

/// Abstração do cofre para permitir testes unitários sem daemon de sistema.
pub trait CofreChave: Send + Sync {
    fn ler(&self) -> Result<Option<SegredoProvedor>, String>;
    fn gravar(&self, segredo: &SegredoProvedor) -> Result<(), String>;
    fn apagar(&self) -> Result<(), String>;
}

/// Implementação real sobre `keyring` (OS Keychain / Credential Manager / Secret Service).
pub struct CofreSistema;

impl CofreChave for CofreSistema {
    fn ler(&self) -> Result<Option<SegredoProvedor>, String> {
        let entrada = keyring::Entry::new(SERVICO_COFRE, CONTA_COFRE)
            .map_err(|e| format!("cofre de senhas indisponível: {e}"))?;
        match entrada.get_password() {
            Ok(bruto) => {
                if bruto.trim().is_empty() {
                    return Ok(None);
                }
                serde_json::from_str::<SegredoProvedor>(&bruto)
                    .map(Some)
                    .map_err(|_| {
                        "chave salva no cofre está em formato inválido; informe a chave novamente"
                            .to_owned()
                    })
            }
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(format!("falha ao ler o cofre de senhas do sistema: {e}")),
        }
    }

    fn gravar(&self, segredo: &SegredoProvedor) -> Result<(), String> {
        let entrada = keyring::Entry::new(SERVICO_COFRE, CONTA_COFRE)
            .map_err(|e| format!("cofre de senhas indisponível: {e}"))?;
        let json = serde_json::to_string(segredo)
            .map_err(|e| format!("falha ao serializar credencial: {e}"))?;
        entrada.set_password(&json).map_err(|e| {
            format!(
                "falha ao salvar a chave no cofre de senhas do sistema: {}",
                redigir(&e.to_string(), &segredo.api_key)
            )
        })
    }

    fn apagar(&self) -> Result<(), String> {
        let entrada = keyring::Entry::new(SERVICO_COFRE, CONTA_COFRE)
            .map_err(|e| format!("cofre de senhas indisponível: {e}"))?;
        match entrada.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(format!("falha ao remover a chave do cofre de senhas: {e}")),
        }
    }
}

/// Executa leitura do cofre fora da thread async principal do Tokio.
pub async fn ler_cofre_async() -> Result<Option<SegredoProvedor>, String> {
    tauri::async_runtime::spawn_blocking(|| CofreSistema.ler())
        .await
        .map_err(|e| format!("falha interna ao consultar o cofre: {e}"))?
}

pub async fn gravar_cofre_async(segredo: SegredoProvedor) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || CofreSistema.gravar(&segredo))
        .await
        .map_err(|e| format!("falha interna ao gravar no cofre: {e}"))?
}

pub async fn apagar_cofre_async() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| CofreSistema.apagar())
        .await
        .map_err(|e| format!("falha interna ao limpar o cofre: {e}"))?
}

fn host_com_porta(url: &Url) -> Option<String> {
    let host = url.host_str()?;
    Some(match url.port() {
        Some(porta) => format!("{host}:{porta}"),
        None => host.to_owned(),
    })
}

/// Forma canônica para comparar URLs base (esquema/host em minúsculas, sem barra final).
#[must_use]
pub fn base_canonica(base: &str) -> String {
    let limpa = base.trim();
    if let Ok(u) = Url::parse(limpa) {
        if let Some(hp) = host_com_porta(&u) {
            let caminho = u.path().trim_end_matches('/');
            return format!("{}://{}{}", u.scheme(), hp, caminho).to_lowercase();
        }
    }
    limpa.trim_end_matches('/').to_lowercase()
}

#[must_use]
pub fn mesma_base(a: &str, b: &str) -> bool {
    !a.trim().is_empty() && !b.trim().is_empty() && base_canonica(a) == base_canonica(b)
}

/// Só envia credenciais em HTTPS ou HTTP em loopback (`127.0.0.1`, `localhost`, `[::1]`).
#[must_use]
pub fn destino_seguro(base: &str) -> bool {
    let Ok(u) = Url::parse(base.trim()) else {
        return false;
    };
    if u.scheme() == "https" {
        return true;
    }
    if u.scheme() == "http" {
        return matches!(
            u.host_str(),
            Some("127.0.0.1" | "localhost" | "[::1]")
        );
    }
    false
}

/// Valida e normaliza a URL base informada pelo painel; devolve `(base, host)`.
pub fn validar_base(valor: &str) -> Result<(String, Option<String>), String> {
    let limpa = valor.trim().trim_end_matches('/');
    if limpa.is_empty() {
        return Err("\"baseUrl\" deve ser uma URL http:// ou https://".to_owned());
    }
    let url = Url::parse(limpa)
        .map_err(|_| "\"baseUrl\" inválida: use http:// ou https://".to_owned())?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err("\"baseUrl\" inválida: use http:// ou https://".to_owned());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("\"baseUrl\" não pode conter usuário/senha".to_owned());
    }
    let host = host_com_porta(&url);
    Ok((limpa.to_owned(), host))
}

pub fn validar_modelo(valor: &str) -> Result<String, String> {
    let model = valor.trim();
    let len = model.chars().count();
    if len == 0 || len > CHAT_MODEL_MAX_CHARS {
        return Err(format!(
            "\"model\" deve ter 1..{CHAT_MODEL_MAX_CHARS} caracteres"
        ));
    }
    Ok(model.to_owned())
}

pub fn validar_chave(valor: &str) -> Result<String, String> {
    let key = valor.trim();
    if key.chars().count() > CHAT_KEY_MAX_CHARS {
        return Err(format!(
            "\"apiKey\" deve ter até {CHAT_KEY_MAX_CHARS} caracteres"
        ));
    }
    Ok(key.to_owned())
}

/// A chave só sai do cofre para a MESMA base em que foi gravada e em destino seguro.
#[must_use]
pub fn chave_para_envio(segredo: Option<&SegredoProvedor>, base: &str) -> Option<String> {
    let segredo = segredo?;
    if segredo.api_key.trim().is_empty() {
        return None;
    }
    if !mesma_base(&segredo.key_base, base) || !destino_seguro(base) {
        return None;
    }
    Some(segredo.api_key.clone())
}

/// Remove a chave de qualquer texto de erro/log e limita o comprimento.
#[must_use]
pub fn redigir(texto: &str, chave: &str) -> String {
    let sem_chave = if chave.trim().is_empty() {
        texto.to_owned()
    } else {
        texto.replace(chave, "[chave removida]")
    };
    let limpo = sem_chave.trim();
    if limpo.chars().count() > MAX_ERROR_DETAIL {
        let prefixo: String = limpo.chars().take(MAX_ERROR_DETAIL).collect();
        format!("{prefixo}…")
    } else {
        limpo.to_owned()
    }
}

fn caminho_config_em(dir: &Path) -> PathBuf {
    dir.join(ARQUIVO_CONFIG)
}

#[must_use]
pub fn ler_config_em(dir: &Path) -> ConfigPublica {
    let Ok(conteudo) = fs::read_to_string(caminho_config_em(dir)) else {
        return ConfigPublica::default();
    };
    serde_json::from_str::<ConfigPublica>(&conteudo).unwrap_or_default()
}

pub fn gravar_config_em(dir: &Path, cfg: &ConfigPublica) -> Result<(), String> {
    fs::create_dir_all(dir)
        .map_err(|e| format!("falha ao criar pasta de configuração: {e}"))?;
    let destino = caminho_config_em(dir);
    let temporario = dir.join(format!("{ARQUIVO_CONFIG}.tmp"));
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("falha ao serializar configuração do chat: {e}"))?;
    fs::write(&temporario, json)
        .map_err(|e| format!("falha ao gravar configuração temporária: {e}"))?;
    fs::rename(&temporario, &destino)
        .map_err(|e| format!("falha ao salvar configuração do chat: {e}"))?;
    Ok(())
}

pub fn pasta_config_app(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_config_dir()
        .map_err(|e| format!("pasta de configuração indisponível: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    struct CofreMemoria(Mutex<Option<SegredoProvedor>>);

    impl CofreChave for CofreMemoria {
        fn ler(&self) -> Result<Option<SegredoProvedor>, String> {
            Ok(self.0.lock().unwrap().clone())
        }
        fn gravar(&self, segredo: &SegredoProvedor) -> Result<(), String> {
            *self.0.lock().unwrap() = Some(segredo.clone());
            Ok(())
        }
        fn apagar(&self) -> Result<(), String> {
            *self.0.lock().unwrap() = None;
            Ok(())
        }
    }

    #[test]
    fn mesma_base_normaliza_esquema_host_e_barra() {
        assert!(mesma_base(
            "HTTPS://API.OpenAI.com/v1/",
            "https://api.openai.com/v1"
        ));
        assert!(!mesma_base(
            "https://api.openai.com/v1",
            "https://openrouter.ai/api/v1"
        ));
        assert!(!mesma_base("", "https://api.openai.com/v1"));
    }

    #[test]
    fn destino_seguro_exige_https_ou_loopback() {
        assert!(destino_seguro("https://api.openai.com/v1"));
        assert!(destino_seguro("http://127.0.0.1:11434/v1"));
        assert!(destino_seguro("http://localhost:1234/v1"));
        assert!(destino_seguro("http://[::1]:11434/v1"));
        assert!(!destino_seguro("http://192.168.1.50:11434/v1"));
        assert!(!destino_seguro("http://api.openai.com/v1"));
        assert!(!destino_seguro("ftp://api.openai.com/v1"));
    }

    #[test]
    fn chave_para_envio_bloqueia_host_diferente_ou_http_remoto() {
        let segredo = SegredoProvedor {
            api_key: "sk-secreta-123".to_owned(),
            key_base: "https://api.openai.com/v1".to_owned(),
        };
        assert_eq!(
            chave_para_envio(Some(&segredo), "https://api.openai.com/v1/"),
            Some("sk-secreta-123".to_owned())
        );
        assert_eq!(
            chave_para_envio(Some(&segredo), "https://evil.example.com/v1"),
            None
        );
        let remoto_http = SegredoProvedor {
            api_key: "sk-secreta-123".to_owned(),
            key_base: "http://evil.example.com/v1".to_owned(),
        };
        assert_eq!(
            chave_para_envio(Some(&remoto_http), "http://evil.example.com/v1"),
            None
        );
    }

    #[test]
    fn validar_base_rejeita_credenciais_embutidas_e_protocolo_invalido() {
        assert!(validar_base("https://user:pass@api.openai.com/v1").is_err());
        assert!(validar_base("ftp://api.openai.com/v1").is_err());
        assert!(validar_base("").is_err());
        let (base, host) = validar_base("https://openrouter.ai/api/v1/").unwrap();
        assert_eq!(base, "https://openrouter.ai/api/v1");
        assert_eq!(host.as_deref(), Some("openrouter.ai"));
    }

    #[test]
    fn redigir_remove_chave_e_limita_comprimento() {
        let msg = "Bearer sk-teste-999 falhou: sk-teste-999".to_owned();
        let limpa = redigir(&msg, "sk-teste-999");
        assert!(!limpa.contains("sk-teste-999"));
        assert!(limpa.contains("[chave removida]"));

        let gigante = "a".repeat(MAX_ERROR_DETAIL + 50);
        let cortada = redigir(&gigante, "");
        assert_eq!(cortada.chars().count(), MAX_ERROR_DETAIL + 1);
        assert!(cortada.ends_with('…'));
    }

    #[test]
    fn cofre_e_config_publica_roundtrip_sem_vazar_chave() {
        let cofre = CofreMemoria(Mutex::new(None));
        let segredo = SegredoProvedor {
            api_key: "sk-super-secreta".to_owned(),
            key_base: "https://api.deepseek.com/v1".to_owned(),
        };
        cofre.gravar(&segredo).unwrap();
        assert_eq!(cofre.ler().unwrap(), Some(segredo));

        let temp = std::env::temp_dir().join(format!(
            "hestia-ia-cofre-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&temp);
        let cfg = ConfigPublica {
            base_url: "https://api.deepseek.com/v1".to_owned(),
            model: "deepseek-chat".to_owned(),
            provider: Some("DeepSeek".to_owned()),
        };
        gravar_config_em(&temp, &cfg).unwrap();
        let lida = ler_config_em(&temp);
        assert_eq!(lida, cfg);
        let raw = fs::read_to_string(temp.join(ARQUIVO_CONFIG)).unwrap();
        assert!(!raw.contains("sk-super-secreta"));
        let _ = fs::remove_dir_all(&temp);

        cofre.apagar().unwrap();
        assert_eq!(cofre.ler().unwrap(), None);
    }
}
