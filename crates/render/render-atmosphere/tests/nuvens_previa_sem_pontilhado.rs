//! Novos testes de contrato (0.2.9):
//! 1. Validação CPU (Naga) de `CLOUDS_WGSL` (`clouds_layers.wgsl` + `clouds.wgsl`) e `SKY_WGSL`.
//! 2. Contratos anti-pontilhado 4×4 na prévia das nuvens (`ly_live` + clamp 3×3 temporal) e
//!    dispersão/halo lunar noturno (`moon_blue_fill`, halo visível) em `sky_gpu.wgsl`.

use render_atmosphere::clouds::CLOUDS_WGSL;
use render_atmosphere::sky_gpu::SKY_WGSL;
use render_atmosphere::tables_gpu::wgsl_source;
use wgpu::naga::front::wgsl;
use wgpu::naga::valid::{Capabilities, ValidationFlags, Validator};

fn validate(label: &str, source: &str) {
    let module = wgsl::parse_str(source).unwrap_or_else(|e| panic!("{label}: WGSL falhou:\n{}", e.emit_to_string(source)));
    Validator::new(ValidationFlags::all(), Capabilities::empty())
        .validate(&module)
        .unwrap_or_else(|e| panic!("{label}: naga falhou:\n{}", e.emit_to_string(source)));
}

#[test]
fn shaders_nuvens_e_ceu_validam_em_naga() {
    validate("clouds_wgsl", CLOUDS_WGSL);
    validate("sky_wgsl", &wgsl_source(SKY_WGSL));
}

#[test]
fn nuvens_previa_trava_jitter_de_luz_e_usa_clamp_temporal_3x3() {
    assert!(
        CLOUDS_WGSL.contains("let j_eff = select(j, 0.5, ly_live);"),
        "ly_cu_light_tau deve fixar o deslocamento espiral na prévia para evitar pontilhado 4×4"
    );
    assert!(
        CLOUDS_WGSL.contains("let clamped_rad = clamp(out_rad.rgb, nb_min, nb_max + vec3<f32>(0.005));"),
        "cs_clouds_live deve limitar o outlier contra a vizinhança 3×3 antes da mistura temporal"
    );
}

#[test]
fn ceu_noturno_tem_preenchimento_azul_lunar_e_halo_visivel() {
    assert!(SKY_WGSL.contains("let moon_blue_fill ="), "dispersão azul-meia-noite lunar ausente");
    assert!(
        SKY_WGSL.contains("let halo = 0.028 * exp(-max(halo_r - 1.0, 0.0) * 1.35)"),
        "halo atmosférico lunar calibrado deve estar ativo no disco da lua"
    );
}
