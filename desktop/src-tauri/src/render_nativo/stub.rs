//! Apresentador desligado: build sem a feature `render-nativo` ou plataforma sem apresentador
//! (Windows/macOS nesta fase). Nada aqui entra em pânico e nada sobe: o app segue com o sidecar.

use tauri::AppHandle;

use super::RectCss;

/// Sem apresentador: o retângulo é aceito e ignorado.
pub fn aplicar_rect(_rect: RectCss) -> bool {
    false
}

#[must_use]
pub fn esta_ativo() -> bool {
    false
}

#[must_use]
pub fn porta_embutida() -> Option<u16> {
    None
}

/// Não sobe nada: o chamador usa o sidecar.
pub fn iniciar_em_processo(
    _app: &AppHandle,
    _token_file: std::path::PathBuf,
    _origens: Vec<String>,
    _sem_token: bool,
) -> Result<u16, String> {
    Err("prévia nativa indisponível neste build (feature render-nativo ausente ou plataforma sem apresentador)".to_owned())
}

pub fn parar_host() {}

pub fn encerrar() {}
