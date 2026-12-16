//! Novos testes de contrato (0.2.9):
//! 1. Validação CPU (Naga) dos shaders atualizados (`gbuffer.wgsl`, `alpha_ssr.wgsl`, `screen.wgsl`, `pathtrace.wgsl`).
//! 2. Contratos estruturais: ortonormalização de tangente/bitangente no GBuffer, divisão alternada 50/50 +
//!    pareamento no vidro noturno (`pathtrace.wgsl`), AO do material e bias reduzido no path tracer,
//!    filtragem bilinear Hi-Z + cáustica celular no `alpha_ssr.wgsl` e sombras de contato/micro-AO em `screen.wgsl`.

use render_raster::alpha::{ALPHA_SHADER, ALPHA_SSR_SHADER};
use render_raster::pathtrace::PATHTRACE_WGSL;
use render_raster::pipeline::{GBUFFER_SHADER, SCREEN_LIGHTS_SHADER};
use wgpu::naga::front::wgsl;
use wgpu::naga::valid::{Capabilities, ValidationFlags, Validator};

fn validate(label: &str, source: &str) -> wgpu::naga::Module {
    let module = wgsl::parse_str(source).unwrap_or_else(|e| panic!("{label}: WGSL falhou:\n{}", e.emit_to_string(source)));
    Validator::new(ValidationFlags::all(), Capabilities::empty())
        .validate(&module)
        .unwrap_or_else(|e| panic!("{label}: naga falhou:\n{}", e.emit_to_string(source)));
    module
}

#[test]
fn shaders_atualizados_validam_em_naga() {
    let g = validate("gbuffer", GBUFFER_SHADER);
    let a = validate("alpha_ssr", ALPHA_SSR_SHADER);
    let s = validate("screen", SCREEN_LIGHTS_SHADER);
    let p = validate("pathtrace", &PATHTRACE_WGSL);

    let g_names: Vec<&str> = g.functions.iter().filter_map(|(_, f)| f.name.as_deref()).collect();
    let a_names: Vec<&str> = a.functions.iter().filter_map(|(_, f)| f.name.as_deref()).collect();
    let s_names: Vec<&str> = s.functions.iter().filter_map(|(_, f)| f.name.as_deref()).collect();
    let p_entries: Vec<&str> = p.entry_points.iter().map(|e| e.name.as_str()).collect();

    assert!(g_names.contains(&"perturb_normal"));
    assert!(a_names.contains(&"al_sample_hiz_depth_bilinear"));
    assert!(a_names.contains(&"al_caustic_gain"));
    assert!(a_names.contains(&"schlick_fresnel_scalar"));
    assert!(s_names.contains(&"contact_shadow_sun"));
    assert!(s_names.contains(&"micro_crevice_ao"));
    assert!(p_entries.contains(&"cs_pathtrace"));
}

#[test]
fn gbuffer_ortonormaliza_tangentes_para_nao_atenuar_normal_por_escala() {
    assert!(
        GBUFFER_SHADER.contains("let ortho_t = raw_t - n * dot(raw_t, n);")
            && GBUFFER_SHADER.contains("let t = ortho_t * inverseSqrt(len_t2);")
            && GBUFFER_SHADER.contains("let ortho_b = raw_b - n * dot(raw_b, n) - t * dot(raw_b, t);")
            && GBUFFER_SHADER.contains("let b = ortho_b * inverseSqrt(len_b2);"),
        "perturb_normal deve ortonormalizar tangente e bitangente para independência de escalaMetros"
    );
}

#[test]
fn pathtrace_usa_divisao_alternada_pareada_no_vidro_material_ao_e_bias_fino() {
    let pt: &str = &PATHTRACE_WGSL;
    assert!(pt.contains("let primary_glass_split = glass_steps == 1u && diffuse_bounces == 0u && !water;"));
    assert!(pt.contains("pick_refl = ((global_s + (pixel_seed & 1u)) & 1u) == 0u;"));
    assert!(pt.contains("let branch_w = select(2.0 * (1.0 - fresnel), 2.0 * fresnel, pick_refl);"));
    assert!(pt.contains("let paired = 0.5 * (pair_rad + sample_rad);"));
    assert!(pt.contains("material_ao0 = clamp(albedo_s.a, 0.0, 1.0);"));
    assert!(pt.contains("const PT_RAY_BIAS_M: f32 = 0.0012;"));
    assert!(pt.contains("let uf = pt_lds2(pixel_seed, global_s, 40u + glass_steps);"));
}

#[test]
fn previa_agua_ssr_tem_hiz_bilinear_caustica_e_fresnel_unitario() {
    assert!(ALPHA_SSR_SHADER.contains("fn al_sample_hiz_depth_bilinear("));
    assert!(ALPHA_SSR_SHADER.contains("fn al_caustic_gain("));
    assert!(ALPHA_SSR_SHADER.contains("select(thin_slab_fresnel(n_dot_v, f0_diel), schlick_fresnel_scalar(n_dot_v, f0_diel), is_water)"));
    assert!(ALPHA_SSR_SHADER.contains("let shallow_fade = smoothstep(0.08, 0.45, depth_here);"));
}

#[test]
fn previa_screen_tem_sombra_de_contato_e_micro_ao() {
    assert!(SCREEN_LIGHTS_SHADER.contains("fn contact_shadow_sun("));
    assert!(SCREEN_LIGHTS_SHADER.contains("fn micro_crevice_ao("));
    assert!(SCREEN_LIGHTS_SHADER.contains("let cs_vis = contact_shadow_sun("));
    assert!(SCREEN_LIGHTS_SHADER.contains("visibility = min(visibility, mix(1.0, cs_vis, contact_sun_w))"));
}

#[test]
fn alpha_agua_espelhada_e_cache_indireto_apos_3_rebatimentos() {
    let a = validate("alpha", ALPHA_SHADER);
    let a_names: Vec<&str> = a.functions.iter().filter_map(|(_, f)| f.name.as_deref()).collect();
    assert!(!a_names.is_empty());
    assert!(
        ALPHA_SHADER.contains("min(roughness * roughness, 0.015)"),
        "alpha.wgsl deve limitar rugosidade refletida da água"
    );
    assert!(
        ALPHA_SSR_SHADER.contains("min(roughness * roughness, 0.015)"),
        "alpha_ssr.wgsl deve limitar rugosidade refletida da água"
    );
    assert!(
        PATHTRACE_WGSL.contains("diffuse_bounces >= 2u && metal < 0.5"),
        "cache DDGI deve ativar a partir do segundo rebatimento difuso"
    );
}

#[test]
fn vidro_arquitetonico_usa_fresnel_duplo_e_reflexo_nitido_no_ceu() {
    let _pt = validate("pathtrace_fresnel", &PATHTRACE_WGSL);
    let _al = validate("alpha_fresnel", ALPHA_SHADER);
    let _as = validate("alpha_ssr_fresnel", ALPHA_SSR_SHADER);
    assert!(
        PATHTRACE_WGSL.contains("(2.0 * f1) / (1.0 + f1)"),
        "pathtrace.wgsl deve combinar as duas faces da lâmina no Fresnel do vidro fino"
    );
    assert!(
        PATHTRACE_WGSL.contains("let miss_clamp = select(PT_INDIRECT_CLAMP, pt.lighting.z, diffuse_bounces == 0u && primary_glass_refl);"),
        "reflexo primário no vidro deve preservar altas luzes do céu sem cortar em 4,0"
    );
    assert!(
        ALPHA_SHADER.contains("mix(min(roughness * roughness, 0.02), roughness * roughness, frost)"),
        "alpha.wgsl deve manter vidro arquitetônico liso com reflexo nítido"
    );
    assert!(
        ALPHA_SSR_SHADER.contains("mix(min(roughness * roughness, 0.02), roughness * roughness, frost)"),
        "alpha_ssr.wgsl deve manter vidro arquitetônico liso com reflexo nítido"
    );
}
