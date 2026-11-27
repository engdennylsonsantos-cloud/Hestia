//! Matemática pura e regras de seleção do SSR em CPU (`w51-reflexos`, espelho de `ssr.wgsl`).

use render_core::scene::{SceneEntity, SceneMaterial, SceneSnapshot};

use crate::material::{is_transparent_material, roughness_from_gloss};
use crate::params::{SSR_CAPTURE_RAYS, SSR_COLOR_MIPS, SSR_EDGE_FADE, SSR_MAX_ROUGHNESS, SSR_ROUGH_FADE_START};

/// Peso de fade por rugosidade `[0, 1]`: `1` abaixo de `SSR_ROUGH_FADE_START` e `0` em `SSR_MAX_ROUGHNESS`.
#[must_use]
pub fn ssr_roughness_weight(roughness: f32) -> f32 {
    if !roughness.is_finite() || roughness >= SSR_MAX_ROUGHNESS {
        return 0.0;
    }
    if roughness <= SSR_ROUGH_FADE_START {
        return 1.0;
    }
    let span = (SSR_MAX_ROUGHNESS - SSR_ROUGH_FADE_START).max(1e-5);
    let t = ((roughness - SSR_ROUGH_FADE_START) / span).clamp(0.0, 1.0);
    1.0 - t * t * (3.0 - 2.0 * t)
}

/// Fade suave nas bordas da tela para `uv` em `[0, 1]²`.
#[must_use]
pub fn ssr_edge_fade(uv: [f32; 2]) -> f32 {
    let margin = SSR_EDGE_FADE.max(1e-4);
    let min_dist = uv[0].min(1.0 - uv[0]).min(uv[1]).min(1.0 - uv[1]);
    if min_dist <= 0.0 {
        return 0.0;
    }
    let t = (min_dist / margin).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Atenuação quando o raio refletido aponta para trás (em direção à câmera, onde a cena não está atrás da câmera).
#[must_use]
pub fn ssr_back_fade(view_dot_refl: f32) -> f32 {
    // `view` aponta para a câmera: `dot(view, refl) > 0,65` significa raio quase paralelo à câmera vindo atrás dela.
    if !view_dot_refl.is_finite() || view_dot_refl >= 0.85 {
        return 0.0;
    }
    if view_dot_refl <= 0.45 {
        return 1.0;
    }
    let t = ((0.85 - view_dot_refl) / 0.40).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

/// Nível de mip da pirâmide de cor HDR em função da rugosidade e distância do acerto (`contact hardening`).
#[must_use]
pub fn ssr_cone_mip(roughness: f32, hit_dist_m: f32) -> f32 {
    let r = roughness.clamp(0.0, 1.0);
    let max_mip = (SSR_COLOR_MIPS.saturating_sub(1)) as f32;
    let dist_scale = (0.35 + 0.12 * hit_dist_m.max(0.0)).clamp(0.35, 1.8);
    (r.sqrt() * max_mip * dist_scale).clamp(0.0, max_mip)
}

/// Resolve os `N` raios glossy de um pixel da captura (W62) em `(cor, confiança)` para a composição
/// que **substitui** o especular do IBL (`ssr_composite.wgsl`). Espelho exato do fim de
/// `cs_ssr_trace` em `ssr.wgsl`.
///
/// Cada raio entra como `(radiance, confiança)`, com `radiance = sampled · confiança` (o que
/// `trace_one_ssr` devolve) e confiança `0` num erro. A saída tem
/// `weight = (1/N) · Σ conf` e `rgb = Σ radiance / Σ conf`; logo
/// `rgb · weight = (1/N) · Σ radiance` — a média sobre **todos** os raios, contando os erros como
/// zero. É esse produto que o compositor usa (`base − old_spec·weight + rgb·weight`), então o
/// estimador é não-enviesado e a captura não ganha brilho ao convergir.
///
/// Com `N = 1` reduz exatamente ao caminho da prévia (`sampled`, `conf`). Não tem raio nem acerto:
/// `([0, 0, 0], 0)`, e o compositor mantém o IBL.
#[must_use]
pub fn resolve_ssr_rays(rays: &[([f32; 3], f32)]) -> ([f32; 3], f32) {
    if rays.is_empty() {
        return ([0.0; 3], 0.0);
    }
    let mut sum = [0.0_f32; 3];
    let mut wsum = 0.0_f32;
    for &(radiance, confidence) in rays {
        let c = confidence.clamp(0.0, 1.0);
        sum[0] += radiance[0].max(0.0);
        sum[1] += radiance[1].max(0.0);
        sum[2] += radiance[2].max(0.0);
        wsum += c;
    }
    if wsum <= 1e-4 {
        return ([0.0; 3], 0.0);
    }
    let inv = 1.0 / wsum;
    ([sum[0] * inv, sum[1] * inv, sum[2] * inv], wsum / rays.len() as f32)
}

/// Composição conservadora de energia do SSR (`ssr_composite.wgsl`): troca `old_spec` por
/// `refl_rgb` na proporção da confiança. Com `refl_rgb == old_spec`, a saída é **idêntica** à
/// entrada para qualquer `weight` — o ganho da captura é só de ruído, nunca de brilho.
#[must_use]
pub fn ssr_composite_out(base: [f32; 3], old_spec: [f32; 3], refl_rgb: [f32; 3], weight: f32) -> [f32; 3] {
    let w = weight.clamp(0.0, 1.0);
    [
        (base[0] - old_spec[0] * w).max(0.0) + refl_rgb[0] * w,
        (base[1] - old_spec[1] * w).max(0.0) + refl_rgb[1] * w,
        (base[2] - old_spec[2] * w).max(0.0) + refl_rgb[2] * w,
    ]
}

/// Raios glossy por pixel do traço: `1` na prévia (`full_res = false`, caminho da W51) e
/// [`SSR_CAPTURE_RAYS`] na captura em resolução cheia (W62 §3).
///
/// A prévia é **bit a bit** a de antes: `rays = 1` cai no ramo de um raio do shader, que é o
/// caminho antigo copiado sem alteração.
#[must_use]
pub fn ssr_rays_per_pixel(full_res: bool) -> u32 {
    if full_res {
        SSR_CAPTURE_RAYS
    } else {
        1
    }
}

/// Dimensões e fator de escala do traço SSR: meia resolução na prévia (`full_res = false`), cheia na captura.
#[must_use]
pub fn ssr_trace_dimensions(width: u32, height: u32, full_res: bool) -> (u32, u32, u32) {
    let w = width.max(1);
    let h = height.max(1);
    if full_res {
        (w, h, 1)
    } else {
        (w.div_ceil(2), h.div_ceil(2), 2)
    }
}

fn entity_fallback_material<'a>(scene: &'a SceneSnapshot, entity: &SceneEntity) -> Option<&'a SceneMaterial> {
    let by_id = entity.material_ids.first().and_then(|id| scene.materials.iter().find(|m| m.id == *id));
    let group_id = entity
        .mesh
        .as_ref()
        .and_then(|mesh| mesh.groups.first())
        .and_then(|group| group.material_id.as_deref());
    by_id.or_else(|| group_id.and_then(|id| scene.materials.iter().find(|m| m.id == *id)))
}

fn material_is_reflective_or_glass(scene: &SceneSnapshot, mat: &SceneMaterial) -> bool {
    let ov = scene.overrides.get(&mat.id);
    let opacity = ov.and_then(|o| o.opacity).unwrap_or(mat.opacity);
    if is_transparent_material(mat.alpha_mode, opacity) {
        return true;
    }
    let gloss = ov.and_then(|o| o.gloss).unwrap_or(mat.gloss);
    let roughness = roughness_from_gloss(gloss);
    roughness <= SSR_MAX_ROUGHNESS || mat.clearcoat > 0.05
}

/// Retorna `true` se há alguma entidade visível em `visible_ids` com material brilhante/metálico ou vidro.
/// Cenas puramente foscas pulam todo o passe SSR com custo zero.
#[must_use]
pub fn scene_has_reflective_materials(scene: &SceneSnapshot, visible_ids: &[&str]) -> bool {
    for entity in &scene.entities {
        if !entity.visible || !visible_ids.iter().any(|&id| id == entity.id) {
            continue;
        }
        let fallback = entity_fallback_material(scene, entity);
        if fallback.is_some_and(|m| material_is_reflective_or_glass(scene, m)) {
            return true;
        }
        if let Some(mesh) = entity.mesh.as_ref() {
            for group in &mesh.groups {
                let mat = group
                    .material_id
                    .as_deref()
                    .and_then(|id| scene.materials.iter().find(|m| m.id == id))
                    .or(fallback);
                if mat.is_some_and(|m| material_is_reflective_or_glass(scene, m)) {
                    return true;
                }
            }
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn peso_da_rugosidade_e_monotonico_e_zera_acima_do_limite() {
        assert_eq!(ssr_roughness_weight(0.05), 1.0);
        assert_eq!(ssr_roughness_weight(SSR_ROUGH_FADE_START), 1.0);
        let mid = ssr_roughness_weight(0.45);
        assert!(mid > 0.0 && mid < 1.0, "mid={mid}");
        assert_eq!(ssr_roughness_weight(SSR_MAX_ROUGHNESS), 0.0);
        assert_eq!(ssr_roughness_weight(0.95), 0.0);
    }

    #[test]
    fn fade_de_borda_e_tras_da_camera_sao_suaves() {
        assert_eq!(ssr_edge_fade([0.5, 0.5]), 1.0);
        assert_eq!(ssr_edge_fade([0.0, 0.5]), 0.0);
        assert!(ssr_edge_fade([0.04, 0.5]) > 0.0 && ssr_edge_fade([0.04, 0.5]) < 1.0);

        assert_eq!(ssr_back_fade(-0.5), 1.0);
        assert_eq!(ssr_back_fade(0.95), 0.0);
        assert!(ssr_back_fade(0.65) > 0.0 && ssr_back_fade(0.65) < 1.0);
    }

    #[test]
    fn resolucao_do_ssr_e_meia_na_previa_e_cheia_na_captura() {
        assert_eq!(ssr_trace_dimensions(1280, 720, false), (640, 360, 2));
        assert_eq!(ssr_trace_dimensions(1280, 720, true), (1280, 720, 1));
    }

    /// W62 r3 (prévia intocada): o número de raios glossy é 1 na prévia (literal da W51) e 4 na
    /// captura; o shader só entra no ramo multi-raio quando `counts2.x > 1`.
    #[test]
    fn raios_por_pixel_sao_um_na_previa_e_quatro_na_captura() {
        assert_eq!(ssr_rays_per_pixel(false), 1);
        assert_eq!(ssr_rays_per_pixel(true), 4);
        assert_eq!(SSR_CAPTURE_RAYS, 4);
    }

    #[test]
    fn cone_mip_cresce_com_rugosidade_e_distancia() {
        let sharp_near = ssr_cone_mip(0.04, 0.5);
        let rough_near = ssr_cone_mip(0.45, 0.5);
        let rough_far = ssr_cone_mip(0.45, 10.0);
        assert!(rough_near > sharp_near);
        assert!(rough_far >= rough_near);
    }

    /// W62 r2: 4 raios com 2 acertos e 2 erros; literais da conta
    /// `rgb·weight = (1/N)·Σ radiance` (o compositor substitui `old_spec·weight`).
    #[test]
    fn multi_raio_resolve_pela_media_de_todos_os_raios() {
        // `(radiance já multiplicada pela confiança, confiança)`; erros entram como `(0, 0)`.
        let rays = [([4.0, 0.0, 0.0], 1.0), ([1.0, 0.0, 0.0], 0.5), ([0.0, 0.0, 0.0], 0.0), ([0.0, 0.0, 0.0], 0.0)];
        let (rgb, weight) = resolve_ssr_rays(&rays);
        // Σ radiance = 5; Σ confiança = 1,5; weight = 1,5/4 = 0,375; rgb = 5/1,5 = 10/3.
        assert!((rgb[0] - 10.0 / 3.0).abs() < 1e-6, "{rgb:?}");
        assert!((weight - 0.375).abs() < 1e-6, "{weight}");
        // Energia por raio: 5/4 = 1,25 (e não 5: o `max` da rodada 1 devolveria 4/1·1 = 4).
        assert!((rgb[0] * weight - 1.25).abs() < 1e-6, "{}", rgb[0] * weight);
        // 1 raio (prévia) continua o caminho antigo: `radiance = sampled · conf` volta a `sampled`.
        let (rgb, weight) = resolve_ssr_rays(&[([3.0 * 0.8, 2.0 * 0.8, 1.0 * 0.8], 0.8)]);
        assert!((rgb[0] - 3.0).abs() < 1e-6 && (rgb[1] - 2.0).abs() < 1e-6 && (rgb[2] - 1.0).abs() < 1e-6);
        assert!((weight - 0.8).abs() < 1e-6);
        // Todos os raios erram: nenhuma troca de IBL.
        assert_eq!(resolve_ssr_rays(&[([0.0; 3], 0.0); 4]), ([0.0; 3], 0.0));
        assert_eq!(resolve_ssr_rays(&[]), ([0.0; 3], 0.0));
    }

    /// W62 r2: a confiança do multi-raio é a **média** (1/4), nunca o máximo (1) — o bug da
    /// rodada 1 fazia um acerto entre quatro trocar o IBL inteiro e lavar a captura.
    #[test]
    fn confianca_do_multi_raio_e_a_media_e_nao_o_maximo() {
        let rays = [([1.0, 1.0, 1.0], 1.0), ([0.0; 3], 0.0), ([0.0; 3], 0.0), ([0.0; 3], 0.0)];
        let (rgb, weight) = resolve_ssr_rays(&rays);
        assert!((weight - 0.25).abs() < 1e-6, "média 0,25; máximo seria 1,0 (peso {weight})");
        // A radiação média que chega ao pixel é 1/4 · 1 = 0,25, exatamente o estimador não-enviesado.
        assert!((rgb[0] * weight - 0.25).abs() < 1e-6);
    }

    /// W62 r2: com a mesma radiação do IBL, a composição é a identidade em qualquer confiança —
    /// é a garantia de que o SSR só limpa o ruído e não soma brilho.
    #[test]
    fn compositor_substitui_o_ibl_sem_somar_energia() {
        let base = [0.5, 0.25, 0.125];
        let old_spec = [0.2, 0.1, 0.05];
        for weight in [0.0, 0.25, 0.5, 1.0] {
            assert_eq!(
                ssr_composite_out(base, old_spec, old_spec, weight),
                base,
                "weight {weight}: reflexo igual ao IBL não pode mudar a cor"
            );
        }
        // Reflexo mais escuro que o IBL com confiança 1: sai exatamente o reflexo.
        let out = ssr_composite_out(base, old_spec, [0.0; 3], 1.0);
        for (channel, expected) in out.iter().zip([0.3_f32, 0.15, 0.075]) {
            assert!((channel - expected).abs() < 1e-7, "{out:?}");
        }
    }
}
