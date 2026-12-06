//! O que a janela mostra durante e no fim da captura em blocos (o quadro ao vivo, `LiveOutput`) também
//! precisa sair sem granulado quando o OIDN está disponível: foi o que o dono viu no AppImage.

#[allow(dead_code)]
#[path = "../examples/blender_bench/convert.rs"]
mod convert;
#[allow(dead_code)]
#[path = "../examples/blender_bench/primitives.rs"]
mod primitives;
#[allow(dead_code)]
#[path = "../examples/blender_bench/scene_spec.rs"]
mod scene_spec;

use std::path::PathBuf;

use render_service::captura_blocos::TiledCaptureOptions;
use render_service::frame_graph::FrameGraph;
use render_service::job::LiveOutput;

fn raiz() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

fn ruido_plano(rgba: &[u8], w: u32, h: u32) -> f64 {
    let luma = |x: u32, y: u32| {
        let i = ((y * w + x) * 4) as usize;
        (f64::from(rgba[i]) + f64::from(rgba[i + 1]) + f64::from(rgba[i + 2])) / 3.0
    };
    let mut v = Vec::new();
    let mut y = 4;
    while y + 4 <= h - 4 {
        let mut x = 4;
        while x + 4 <= w - 4 {
            let vals: Vec<f64> = (0..16).map(|k| luma(x + k % 4, y + k / 4)).collect();
            let m = vals.iter().sum::<f64>() / 16.0;
            v.push(vals.iter().map(|a| (a - m).powi(2)).sum::<f64>() / 16.0);
            x += 4;
        }
        y += 4;
    }
    v.sort_by(f64::total_cmp);
    let planas = &v[..v.len() * 3 / 10];
    planas[planas.len() / 2]
}

#[test]
fn quadro_ao_vivo_final_da_captura_em_blocos_sai_sem_granulado_com_oidn() {
    let dir = raiz().join("desktop/src-tauri/resources/oidn");
    if !dir.join("libOpenImageDenoise.so.2").is_file() {
        eprintln!("captura_live: OIDN empacotado ausente; teste ignorado");
        return;
    }
    std::env::set_var("HESTIA_OIDN_DIR", &dir);
    let Ok(mut graph) = FrameGraph::new(960, 540) else {
        eprintln!("captura_live: sem GPU; teste ignorado");
        return;
    };
    let bruto = std::fs::read_to_string(raiz().join("tests/render/blender-bench/scenes/05-sala-dia-janela.json")).unwrap();
    let spec = scene_spec::parse_scene_json(&bruto).unwrap();
    let (snapshot, mut settings, camera) = convert::to_hestia_scene(&spec, None).unwrap();
    settings.quality.ai_denoise = Some(true);
    let (w, h) = (1280_u32, 720_u32);
    let live = LiveOutput::default();
    let mut opts = TiledCaptureOptions {
        target_w: w,
        target_h: h,
        explicit_samples: Some(32),
        live: Some(&live),
        cancel: &|| false,
        stop: &|| false,
        deadline_at: None,
        on_progress: &mut |_, _| {},
        run_final_oidn: false,
        base: None,
    };
    let res = graph.run_tiled_capture(&snapshot, &camera, &settings, &mut opts).expect("captura");
    assert!(res.pending_oidn.is_some(), "com OIDN a Pass 2 fica pendente para a fase denoising");
    let ao_vivo = live.take().expect("quadro ao vivo final");
    let out = PathBuf::from(std::env::var("HOME").unwrap()).join("hestia-tools/correcao-render-rc");
    let _ = std::fs::create_dir_all(&out);
    let _ = render_post::write_png_atomic_srgb_overwriting(&out.join("captura-ao-vivo-final.png"), ao_vivo.width, ao_vivo.height, &ao_vivo.pixels);
    let r = ruido_plano(&ao_vivo.pixels, ao_vivo.width, ao_vivo.height);
    eprintln!("[live] quadro ao vivo {}x{} variância plana {r:.3}", ao_vivo.width, ao_vivo.height);
    assert!(r < 6.0, "o quadro ao vivo final ainda está granulado: variância {r}");
}
