//! Montador Hestia para o banco de comparação Hestia × Blender Cycles (`blender-bench/1.0`).
//!
//! Uso:
//! `cargo run --release -p render-service --example blender_bench -- --scenes tests/render/blender-bench/scenes --out <dir> [--tex-dir <dir>] [--only 01,04]`

mod convert;
mod primitives;
mod scene_spec;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::time::Instant;

use render_service::frame_graph::{FrameGraph, ReadbackFrame};
use render_service::orcamento_quadro::Economia;
use render_service::preview_render::detectar_orcamento_do_adaptador;
use render_service::repouso::{PlanoRepouso, RefinoConfig, RefinoRepouso};

use crate::convert::to_hestia_scene;
use crate::scene_spec::parse_scene_json;

struct CliArgs {
    scenes_path: PathBuf,
    out_dir: PathBuf,
    tex_dir: Option<PathBuf>,
    only: Option<BTreeSet<String>>,
    preview_converged: bool,
    export_dir: Option<PathBuf>,
}

fn parse_args() -> Result<CliArgs, String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flag = |name: &str| -> Option<String> { args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned() };
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let scenes_path = flag("--scenes")
        .map(PathBuf::from)
        .unwrap_or_else(|| root.join("tests/render/blender-bench/scenes"));
    let out_dir = flag("--out").map(PathBuf::from).unwrap_or_else(|| root.join("tests/render/out/blender-bench"));
    let tex_dir = flag("--tex-dir").map(PathBuf::from);
    let only = flag("--only").map(|s| s.split(',').map(|k| k.trim().to_owned()).filter(|k| !k.is_empty()).collect());
    let preview_converged = args.iter().any(|a| a == "--preview-converged");
    let export_dir = flag("--export").map(PathBuf::from);
    Ok(CliArgs {
        scenes_path,
        out_dir,
        tex_dir,
        only,
        preview_converged,
        export_dir,
    })
}

fn wait_readback(graph: &mut FrameGraph) -> ReadbackFrame {
    let deadline = Instant::now() + std::time::Duration::from_secs(15);
    loop {
        if let Some(frame) = graph.poll_preview_readback().expect("poll_preview_readback") {
            return frame;
        }
        assert!(Instant::now() < deadline, "timeout aguardando readback");
        std::thread::sleep(std::time::Duration::from_millis(1));
    }
}

fn render_converged_preview(
    graph: &mut FrameGraph,
    snapshot: &render_core::scene::SceneSnapshot,
    camera: &render_core::Camera,
    settings: &render_core::settings::RenderSettings,
) -> (ReadbackFrame, u32) {
    let vram_mb = (!graph.adapter().is_software).then_some(8_192);
    let orc = detectar_orcamento_do_adaptador(graph.adapter(), 8_192, vram_mb);
    let cfg = RefinoConfig::from_quality_and_orcamento(&settings.quality, orc);
    for _ in 0..16 {
        let _ = graph
            .run_preview_frame_com_repouso(snapshot, camera, settings, Economia::CHEIO, &PlanoRepouso::inativo())
            .expect("aquecimento previa");
        let _ = wait_readback(graph);
    }
    let mut repouso = RefinoRepouso::novo();
    let _ = repouso.observar(0, false, &cfg);
    let mut now_ms = 250_u64;
    let mut last_frame = None;
    let mut samples = 0_u32;
    for _ in 0..=cfg.max_quadros {
        let acao = repouso.observar(now_ms, false, &cfg);
        if acao.plano.concluido {
            break;
        }
        let t0 = Instant::now();
        let _ = graph
            .run_preview_frame_com_repouso(snapshot, camera, settings, Economia::CHEIO, &acao.plano)
            .expect("refino previa");
        repouso.registrar_quadro_submetido();
        let ready = wait_readback(graph);
        let ms = t0.elapsed().as_secs_f64() * 1_000.0;
        repouso.registrar_tempo_quadro(ms, f64::from(orc.ms_alvo_gpu));
        last_frame = Some(ready);
        samples += 1;
        now_ms += 16;
    }
    (last_frame.expect("frame convergido"), samples)
}

fn collect_scene_files(path: &Path) -> Result<Vec<PathBuf>, String> {
    if path.is_file() {
        return Ok(vec![path.to_path_buf()]);
    }
    let mut files: Vec<PathBuf> = std::fs::read_dir(path)
        .map_err(|e| format!("falha ao listar {}: {e}", path.display()))?
        .filter_map(Result::ok)
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == "json"))
        .collect();
    files.sort();
    Ok(files)
}

fn main() {
    let cli = parse_args().unwrap_or_else(|e| {
        eprintln!("erro de argumentos: {e}");
        std::process::exit(2);
    });
    let scene_files = collect_scene_files(&cli.scenes_path).unwrap_or_else(|e| {
        eprintln!("{e}");
        std::process::exit(2);
    });
    std::fs::create_dir_all(&cli.out_dir).expect("criar diretório de saída");

    let mut graph_dims: Option<(u32, u32)> = None;
    let mut graph: Option<FrameGraph> = None;

    for scene_file in scene_files {
        let raw = std::fs::read_to_string(&scene_file).expect("ler cena JSON");
        let spec = parse_scene_json(&raw).unwrap_or_else(|e| panic!("{}: {e}", scene_file.display()));
        if let Some(only) = &cli.only {
            let matched = only.iter().any(|pat| spec.id == *pat || spec.id.starts_with(pat));
            if !matched {
                continue;
            }
        }

        let dims = (spec.render.width, spec.render.height);
        if graph_dims != Some(dims) {
            let mut g = FrameGraph::new(dims.0, dims.1).expect("inicializar FrameGraph/wgpu");
            if let Some(tex) = &cli.tex_dir {
                g.set_texture_roots(vec![tex.clone()]);
            }
            graph = Some(g);
            graph_dims = Some(dims);
        }
        let g = graph.as_mut().expect("FrameGraph");

        let (snapshot, settings, camera) = to_hestia_scene(&spec, cli.tex_dir.as_deref()).unwrap_or_else(|e| panic!("{}: {e}", spec.id));
        if let Some(dir) = &cli.export_dir {
            // Pasta no formato do `medir_captura` (cena.json, settings.json, camera.json), sem renderizar.
            let out = dir.join(&spec.id);
            std::fs::create_dir_all(&out).expect("criar pasta de exportação");
            let w = |name: &str, v: serde_json::Value| std::fs::write(out.join(name), serde_json::to_string(&v).unwrap()).expect("gravar exportação");
            w("cena.json", serde_json::json!({ "snapshot": snapshot }));
            w("settings.json", serde_json::json!({ "settings": settings }));
            w("camera.json", serde_json::json!({ "camera": camera }));
            println!("[export] {} -> {}", spec.id, out.display());
            continue;
        }
        let t0 = Instant::now();
        let (width, height, pixels, samples, exposure_ev, tex_warnings) = if cli.preview_converged {
            let (ready, samples) = render_converged_preview(g, &snapshot, &camera, &settings);
            (
                ready.width,
                ready.height,
                ready.pixels,
                samples,
                g.preview_exposure_ev().map(f64::from),
                0_usize,
            )
        } else {
            let frame = g.run_capture_frame(&snapshot, &camera, &settings).expect("render captura Hestia");
            (
                frame.width,
                frame.height,
                frame.pixels,
                frame.stats.samples,
                frame.stats.exposure_ev,
                frame.stats.texture_warnings.len(),
            )
        };
        let elapsed_ms = t0.elapsed().as_secs_f64() * 1_000.0;

        let scene_out = cli.out_dir.join(&spec.id);
        std::fs::create_dir_all(&scene_out).expect("criar pasta da cena");
        let png_path = scene_out.join("hestia.png");
        render_post::write_png_atomic_srgb_overwriting(&png_path, width, height, &pixels).expect("gravar PNG");

        let meta = serde_json::json!({
            "engine": if cli.preview_converged { "hestia-preview-converged" } else { "hestia" },
            "sceneId": spec.id,
            "aspect": spec.aspect,
            "width": width,
            "height": height,
            "samples": samples,
            "elapsedMs": (elapsed_ms * 100.0).round() / 100.0,
            "exposureEv": exposure_ev,
            "tonemapping": spec.render.tonemapping,
            "textureWarnings": tex_warnings,
        });
        std::fs::write(scene_out.join("hestia.meta.json"), serde_json::to_string_pretty(&meta).unwrap()).expect("gravar meta");
        println!("[hestia] {} -> {} ({elapsed_ms:.1} ms)", spec.id, png_path.display());
    }
}
