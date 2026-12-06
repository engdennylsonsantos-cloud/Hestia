//! Benchmark dedicado da captura progressiva em blocos (V-Ray style):
//! - Mede 3x em `"Boa"` (`High`) a `1920x1080` para `REF-praca-heavy` e `05-sala-dia-janela` (meta mediana <= 30 s)
//! - Renderiza `03-vidro-agua` em `1920x1080` (`High`) para comparacao visual DEPOIS
//! - Renderiza `05-sala-dia-janela` em `3840x2160` (4K, `High`) provando VRAM limitada por bloco sem OOM

#[allow(dead_code)]
#[path = "blender_bench/convert.rs"]
mod convert;
#[allow(dead_code)]
#[path = "blender_bench/primitives.rs"]
mod primitives;
#[allow(dead_code)]
#[path = "blender_bench/scene_spec.rs"]
mod scene_spec;

use std::path::{Path, PathBuf};
use std::time::Instant;

use render_core::scene::SceneSnapshot;
use render_core::settings::{CaptureQuality, RenderSettings};
use render_core::Camera;
use render_post::write_png_atomic_srgb_overwriting;
use render_service::captura_blocos::TiledCaptureOptions;
use render_service::frame_graph::FrameGraph;
use serde::Serialize;

const TARGET_MEDIAN_MAX_S: f64 = 30.0;

#[derive(Serialize)]
struct BenchTempos {
    adapter: String,
    backend: String,
    oidn_available: bool,
    praca_heavy_1080p_s: Vec<f64>,
    praca_heavy_1080p_median_s: f64,
    interior_05_1080p_s: Vec<f64>,
    interior_05_1080p_median_s: f64,
    vidro_03_1080p_s: f64,
    interior_05_4k_s: f64,
    peak_rss_mib: Option<f64>,
}

fn str_arg(args: &[String], flag: &str) -> Option<String> {
    args.iter().position(|a| a == flag).and_then(|i| args.get(i + 1)).cloned()
}

fn mediana(valores: &[f64]) -> f64 {
    let mut ord = valores.to_vec();
    ord.sort_by(|a, b| a.total_cmp(b));
    let n = ord.len();
    if n == 0 {
        0.0
    } else if n % 2 == 1 {
        ord[n / 2]
    } else {
        0.5 * (ord[n / 2 - 1] + ord[n / 2])
    }
}

#[cfg(target_os = "linux")]
fn ram_pico_mib() -> Option<f64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let kb = status
        .lines()
        .find_map(|linha| linha.strip_prefix("VmHWM:"))
        .and_then(|valor| valor.split_whitespace().next())
        .and_then(|valor| valor.parse::<u64>().ok())?;
    Some(kb as f64 / 1024.0)
}

#[cfg(not(target_os = "linux"))]
fn ram_pico_mib() -> Option<f64> {
    None
}

fn load_ref_scene(path: &Path) -> Result<(SceneSnapshot, RenderSettings, Camera), String> {
    let raw = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let val: serde_json::Value = serde_json::from_str(&raw).map_err(|e| format!("{}: {e}", path.display()))?;
    let snapshot: SceneSnapshot = serde_json::from_value(val["snapshot"].clone()).map_err(|e| format!("snapshot: {e}"))?;
    let mut settings: RenderSettings = serde_json::from_str(include_str!("../../../../tests/render/contract/fixtures/settings.default.json"))
        .map_err(|e| format!("settings.default.json: {e}"))?;
    settings.quality.capture = CaptureQuality::High;
    settings.quality.ai_denoise = Some(true);
    let camera = snapshot.camera;
    Ok((snapshot, settings, camera))
}

fn load_blender_scene(path: &Path, tex_dir: Option<&Path>) -> Result<(SceneSnapshot, RenderSettings, Camera), String> {
    let raw = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", path.display()))?;
    let spec = scene_spec::parse_scene_json(&raw)?;
    let (snapshot, mut settings, camera) = convert::to_hestia_scene(&spec, tex_dir)?;
    settings.quality.capture = CaptureQuality::High;
    settings.quality.ai_denoise = Some(true);
    Ok((snapshot, settings, camera))
}

fn run_one_capture(
    graph: &mut FrameGraph,
    label: &str,
    snapshot: &SceneSnapshot,
    camera: &Camera,
    settings: &RenderSettings,
    w: u32,
    h: u32,
) -> Result<(f64, Vec<u8>, String, String), String> {
    let t0 = Instant::now();
    let mut last_pct = 0_u32;
    let mut opts = TiledCaptureOptions {
        target_w: w,
        target_h: h,
        explicit_samples: std::env::var("HESTIA_BENCH_SAMPLES").ok().and_then(|v| v.parse().ok()),
        live: None,
        cancel: &|| false,
        stop: &|| false,
        deadline_at: None,
        on_progress: &mut |done, total| {
            let pct = done.saturating_mul(100) / total.max(1);
            if pct >= last_pct + 25 || done == total {
                last_pct = pct;
                eprintln!("[{label} {w}x{h}] bloco {done}/{total} ({pct}%) t={:.2}s", t0.elapsed().as_secs_f64());
            }
        },
        run_final_oidn: true,
        base: None,
    };
    let res = graph
        .run_tiled_capture(snapshot, camera, settings, &mut opts)
        .map_err(|e| format!("{label} {w}x{h}: {e}"))?;
    let elapsed_s = t0.elapsed().as_secs_f64();
    let adapter = res.frame.stats.adapter.name;
    let backend = res.frame.stats.adapter.backend;
    Ok((elapsed_s, res.frame.pixels, adapter, backend))
}

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    let raiz = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let out_dir = str_arg(&args, "--out")
        .map(PathBuf::from)
        .unwrap_or_else(|| raiz.join("target/captura-blocos-out"));
    let banco_dir = str_arg(&args, "--banco-dir")
        .map(PathBuf::from)
        .unwrap_or_else(|| raiz.join("tests/render/blender-bench/scenes"));
    let tex_dir = str_arg(&args, "--tex-dir").map(PathBuf::from);
    std::fs::create_dir_all(&out_dir).map_err(|e| format!("mkdir {}: {e}", out_dir.display()))?;

    let oidn_available = render_post::oidn::OidnSession::open(None).is_ok();
    println!("OIDN CPU disponivel: {oidn_available}");

    let (praca_snap, praca_set, praca_cam) = load_ref_scene(&raiz.join("tests/render/reference/scenes/REF-praca-heavy.json"))?;
    let (s05_snap, s05_set, s05_cam) = load_blender_scene(&banco_dir.join("05-sala-dia-janela.json"), tex_dir.as_deref())?;
    let (s03_snap, s03_set, s03_cam) = load_blender_scene(&banco_dir.join("03-vidro-agua.json"), tex_dir.as_deref())?;

    let mut graph = FrameGraph::new(1280, 720).map_err(|e| format!("FrameGraph::new: {e}"))?;
    let mut adapter_name = graph.adapter().name.clone();
    let mut backend_name = graph.adapter().backend.clone();

    let reps: u32 = std::env::var("HESTIA_BENCH_REPS").ok().and_then(|v| v.parse().ok()).unwrap_or(3);
    let mut praca_times = Vec::with_capacity(3);
    let mut praca_pixels = Vec::new();
    for i in 1..=reps {
        let (dt, px, a, b) = run_one_capture(&mut graph, &format!("REF-praca-heavy#{i}"), &praca_snap, &praca_cam, &praca_set, 1920, 1080)?;
        adapter_name = a;
        backend_name = b;
        println!("REF-praca-heavy 1080p tentativa {i}/3: {dt:.3} s");
        praca_times.push(dt);
        if i == reps {
            praca_pixels = px;
        }
    }
    write_png_atomic_srgb_overwriting(&out_dir.join("depois-praca-heavy.png"), 1920, 1080, &praca_pixels)
        .map_err(|e| format!("write depois-praca-heavy.png: {e}"))?;

    let mut interior_times = Vec::with_capacity(3);
    let mut interior_pixels = Vec::new();
    for i in 1..=reps {
        let (dt, px, _, _) = run_one_capture(&mut graph, &format!("05-sala-dia-janela#{i}"), &s05_snap, &s05_cam, &s05_set, 1920, 1080)?;
        println!("05-sala-dia-janela 1080p tentativa {i}/3: {dt:.3} s");
        interior_times.push(dt);
        if i == reps {
            interior_pixels = px;
        }
    }
    write_png_atomic_srgb_overwriting(&out_dir.join("depois-interior.png"), 1920, 1080, &interior_pixels)
        .map_err(|e| format!("write depois-interior.png: {e}"))?;

    if std::env::var_os("HESTIA_BENCH_SO_1080").is_some() {
        println!("RESUMO(1080p): REF-praca-heavy {praca_times:?} s | 05-sala-dia-janela {interior_times:?} s");
        return Ok(());
    }
    let (vidro_s, vidro_pixels, _, _) = run_one_capture(&mut graph, "03-vidro-agua", &s03_snap, &s03_cam, &s03_set, 1920, 1080)?;
    println!("03-vidro-agua 1080p: {vidro_s:.3} s");
    write_png_atomic_srgb_overwriting(&out_dir.join("depois-vidro.png"), 1920, 1080, &vidro_pixels).map_err(|e| format!("write depois-vidro.png: {e}"))?;

    let (fourk_s, fourk_pixels, _, _) = run_one_capture(&mut graph, "05-sala-dia-janela-4K", &s05_snap, &s05_cam, &s05_set, 3840, 2160)?;
    println!("05-sala-dia-janela 3840x2160 (4K): {fourk_s:.3} s | VmHWM={:?} MiB", ram_pico_mib());
    write_png_atomic_srgb_overwriting(&out_dir.join("depois-4k.png"), 3840, 2160, &fourk_pixels).map_err(|e| format!("write depois-4k.png: {e}"))?;

    let praca_med = mediana(&praca_times);
    let interior_med = mediana(&interior_times);
    let peak_rss_mib = ram_pico_mib();
    println!(
        "RESUMO: adaptador={adapter_name} ({backend_name}) | REF-praca-heavy med={praca_med:.3}s | 05-sala-dia-janela med={interior_med:.3}s | 4K={fourk_s:.3}s | RSS={peak_rss_mib:?} MiB"
    );

    let resumo = BenchTempos {
        adapter: adapter_name,
        backend: backend_name,
        oidn_available,
        praca_heavy_1080p_s: praca_times,
        praca_heavy_1080p_median_s: praca_med,
        interior_05_1080p_s: interior_times,
        interior_05_1080p_median_s: interior_med,
        vidro_03_1080p_s: vidro_s,
        interior_05_4k_s: fourk_s,
        peak_rss_mib,
    };
    let json = serde_json::to_string_pretty(&resumo).map_err(|e| format!("json: {e}"))?;
    std::fs::write(out_dir.join("bench-tempos.json"), json).map_err(|e| format!("write bench-tempos.json: {e}"))?;

    if praca_med > TARGET_MEDIAN_MAX_S || interior_med > TARGET_MEDIAN_MAX_S {
        return Err(format!(
            "mediana acima do teto de {TARGET_MEDIAN_MAX_S}s: praca={praca_med:.3}s, interior={interior_med:.3}s"
        ));
    }
    Ok(())
}
