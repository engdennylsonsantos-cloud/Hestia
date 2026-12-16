//! Mede a captura final (`run_tiled_capture`) sobre uma cena exportada (pasta com `cena.json`, `settings.json` e `camera.json`).
//! Uso: `medir_captura PASTA --out arquivo.png [--w 2560 --h 1440 --samples N --warm N --live --no-oidn --prep-only]`.

use render_core::scene::SceneSnapshot;
use render_core::settings::RenderSettings;
use render_core::Camera;
use render_service::captura_blocos::TiledCaptureOptions;
use render_service::frame_graph::FrameGraph;
use serde_json::Value;
use std::path::PathBuf;
use std::time::Instant;

fn ler(p: &std::path::Path, n: &str) -> Value {
    serde_json::from_str(&std::fs::read_to_string(p.join(n)).unwrap()).unwrap()
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let pasta = PathBuf::from(&a[1]);
    let s = |n: &str| a.iter().position(|x| x == n).and_then(|i| a.get(i + 1)).cloned();
    let w: u32 = s("--w").map(|v| v.parse().unwrap()).unwrap_or(2560);
    let h: u32 = s("--h").map(|v| v.parse().unwrap()).unwrap_or(1440);
    let samples: u32 = s("--samples").map(|v| v.parse().unwrap()).unwrap_or(128);
    let out = PathBuf::from(s("--out").unwrap());
    let ai = !a.iter().any(|x| x == "--no-oidn");
    let cena = ler(&pasta, "cena.json");
    let mut scene: SceneSnapshot = serde_json::from_value(cena["snapshot"].clone()).unwrap();
    let sj = ler(&pasta, "settings.json");
    let mut settings: RenderSettings = serde_json::from_value(sj.get("settings").cloned().unwrap()).unwrap();
    let cj = ler(&pasta, "camera.json");
    let camera: Camera = serde_json::from_value(cj.get("camera").cloned().unwrap()).unwrap();
    scene.camera = camera;
    settings.quality.ai_denoise = Some(ai);
    let t0 = Instant::now();
    let mut graph = FrameGraph::new(1280, 720).expect("GPU");
    println!("graph_new_ms={:.0}", t0.elapsed().as_secs_f64() * 1000.0);
    // simula prévia curta p/ aquecer como no app
    let live_on = a.iter().any(|x| x == "--live");
    let warm: u32 = s("--warm").map(|v| v.parse().unwrap()).unwrap_or(30);
    let mut last_prev = None;
    for _ in 0..warm {
        last_prev = Some(graph.run_frame(&scene, &scene.camera, &settings).unwrap());
    }
    let base = last_prev.map(|f| render_service::captura_blocos::QuadroBase {
        width: f.width,
        height: f.height,
        pixels: f.pixels,
    });
    println!("warm_previa_ms={:.0}", t0.elapsed().as_secs_f64() * 1000.0);
    if a.iter().any(|x| x == "--prep-only") {
        let t = Instant::now();
        graph.set_pathtrace_override(Some(true));
        let r = graph.begin_capture(&scene, &scene.camera, &settings, &|| false);
        println!("prep_only_ms={:.0} ok={}", t.elapsed().as_secs_f64() * 1000.0, r.is_ok());
        return;
    }
    let t1 = Instant::now();
    let live = render_service::job::LiveOutput::default();
    let stop_flag = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
    let poll = if live_on {
        let l = live.clone();
        let sf = stop_flag.clone();
        let o = out.clone();
        Some(std::thread::spawn(move || {
            let mut n = 0;
            let t = Instant::now();
            while !sf.load(std::sync::atomic::Ordering::Relaxed) {
                std::thread::sleep(std::time::Duration::from_millis(250));
                if let Some(fr) = l.take() {
                    let path = o.with_file_name(format!("live_{:02}_{:.1}s.png", n, t.elapsed().as_secs_f64()));
                    let _ = render_post::write_png_atomic_srgb_overwriting(&path, fr.width, fr.height, &fr.pixels);
                    n += 1;
                }
            }
        }))
    } else {
        None
    };
    let mut prog = |_d: u32, _t: u32| {};
    let mut opts = TiledCaptureOptions {
        target_w: w,
        target_h: h,
        explicit_samples: if samples > 0 { Some(samples) } else { None },
        live: if live_on { Some(&live) } else { None },
        cancel: &|| false,
        stop: &|| false,
        deadline_at: None,
        on_progress: &mut prog,
        run_final_oidn: true,
        base: base.as_ref(),
    };
    let r = graph.run_tiled_capture(&scene, &scene.camera, &settings, &mut opts).expect("tiled");
    stop_flag.store(true, std::sync::atomic::Ordering::Relaxed);
    if let Some(h) = poll {
        let _ = h.join();
    }
    let cap_ms = t1.elapsed().as_secs_f64() * 1000.0;
    let f = r.frame;
    let t2 = Instant::now();
    let png = render_post::encode_png_srgb_with_alpha(f.width, f.height, &f.pixels, true).unwrap();
    let enc = t2.elapsed().as_secs_f64() * 1000.0;
    let t3 = Instant::now();
    std::fs::create_dir_all(out.parent().unwrap()).ok();
    std::fs::write(&out, &png).unwrap();
    println!(
        "capture_ms={cap_ms:.0} oidn_ms={:?} cpu_ms={:.0} samples={} png_encode_ms={enc:.0} write_ms={:.0} png_bytes={}",
        f.stats.oidn_ms,
        f.stats.cpu_ms,
        f.stats.samples,
        t3.elapsed().as_secs_f64() * 1000.0,
        png.len()
    );
    println!("adapter={:?}", f.stats.adapter);
}
