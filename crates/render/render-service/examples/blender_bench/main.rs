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

use render_service::frame_graph::FrameGraph;

use crate::convert::to_hestia_scene;
use crate::scene_spec::parse_scene_json;

struct CliArgs {
    scenes_path: PathBuf,
    out_dir: PathBuf,
    tex_dir: Option<PathBuf>,
    only: Option<BTreeSet<String>>,
}

fn parse_args() -> Result<CliArgs, String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let flag = |name: &str| -> Option<String> { args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned() };
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let scenes_path = flag("--scenes")
        .map(PathBuf::from)
        .unwrap_or_else(|| root.join("tests/render/blender-bench/scenes"));
    let out_dir = flag("--out")
        .map(PathBuf::from)
        .unwrap_or_else(|| root.join("tests/render/out/blender-bench"));
    let tex_dir = flag("--tex-dir").map(PathBuf::from);
    let only = flag("--only").map(|s| s.split(',').map(|k| k.trim().to_owned()).filter(|k| !k.is_empty()).collect());
    Ok(CliArgs {
        scenes_path,
        out_dir,
        tex_dir,
        only,
    })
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
        let t0 = Instant::now();
        let frame = g.run_capture_frame(&snapshot, &camera, &settings).expect("render captura Hestia");
        let elapsed_ms = t0.elapsed().as_secs_f64() * 1_000.0;

        let scene_out = cli.out_dir.join(&spec.id);
        std::fs::create_dir_all(&scene_out).expect("criar pasta da cena");
        let png_path = scene_out.join("hestia.png");
        render_post::write_png_atomic_srgb_overwriting(&png_path, frame.width, frame.height, &frame.pixels).expect("gravar PNG");

        let meta = serde_json::json!({
            "engine": "hestia",
            "sceneId": spec.id,
            "aspect": spec.aspect,
            "width": frame.width,
            "height": frame.height,
            "samples": frame.stats.samples,
            "elapsedMs": (elapsed_ms * 100.0).round() / 100.0,
            "exposureEv": frame.stats.exposure_ev,
            "tonemapping": spec.render.tonemapping,
            "textureWarnings": frame.stats.texture_warnings.len(),
        });
        std::fs::write(scene_out.join("hestia.meta.json"), serde_json::to_string_pretty(&meta).unwrap()).expect("gravar meta");
        println!("[hestia] {} -> {} ({elapsed_ms:.1} ms)", spec.id, png_path.display());
    }
}
