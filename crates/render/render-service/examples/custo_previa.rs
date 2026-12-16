//! Custo por quadro da prévia ao vivo com e sem os efeitos do sol (lente, estrela, reflexos, raios de luz).
//!
//! Uso: `custo_previa PASTA [--w 1280 --h 720 --frames 90]` (PASTA com `cena.json`, `settings.json`, `camera.json`).
//! Para cada variante orbita a câmera, no laço real da prévia (`poll_preview_readback` + `run_preview_frame`), na
//! escala 0,5 (em movimento) e 1,0 (parado), e imprime p50/p95 do tempo de quadro. Também mede a latência de um
//! quadro isolado (submissão até o pixel disponível), que é o piso da parte da GPU na latência do movimento.

use render_core::scene::SceneSnapshot;
use render_core::settings::{PhotoSettings, RenderSettings};
use render_core::Camera;
use render_service::frame_graph::FrameGraph;
use serde_json::Value;
use std::path::PathBuf;
use std::time::Instant;

fn ler(p: &std::path::Path, n: &str) -> Value {
    serde_json::from_str(&std::fs::read_to_string(p.join(n)).unwrap()).unwrap()
}

fn pct(v: &mut [f64], q: f64) -> f64 {
    v.sort_by(f64::total_cmp);
    v[((v.len() as f64 * q).ceil() as usize).saturating_sub(1).min(v.len() - 1)]
}

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let pasta = PathBuf::from(&a[1]);
    let s = |n: &str| a.iter().position(|x| x == n).and_then(|i| a.get(i + 1)).cloned();
    let w: u32 = s("--w").map(|v| v.parse().unwrap()).unwrap_or(1280);
    let h: u32 = s("--h").map(|v| v.parse().unwrap()).unwrap_or(720);
    let frames: usize = s("--frames").map(|v| v.parse().unwrap()).unwrap_or(90);
    let cena = ler(&pasta, "cena.json");
    let mut scene: SceneSnapshot = serde_json::from_value(cena["snapshot"].clone()).unwrap();
    let sj = ler(&pasta, "settings.json");
    let base_settings: RenderSettings = serde_json::from_value(sj.get("settings").cloned().unwrap()).unwrap();
    let cj = ler(&pasta, "camera.json");
    let camera0: Camera = serde_json::from_value(cj.get("camera").cloned().unwrap()).unwrap();
    scene.camera = camera0;

    let foto = |lens: f64, rays: Option<f64>| PhotoSettings {
        lens_flare: lens,
        god_rays: rays,
        ..PhotoSettings::default()
    };
    let variantes: Vec<(&str, Option<PhotoSettings>)> = vec![
        ("sem efeitos", Some(foto(0.0, None))),
        ("lente 0.15 (brilho+estrela+reflexos)", Some(foto(0.15, None))),
        ("raios de luz 0.8", Some(foto(0.0, Some(0.8)))),
        ("lente 0.15 + raios 0.8", Some(foto(0.15, Some(0.8)))),
    ];

    let mut graph = FrameGraph::new(w, h).expect("GPU");
    let alvo = camera0.target;
    let raio = ((camera0.position.x - alvo.x).powi(2) + (camera0.position.y - alvo.y).powi(2)).sqrt().max(0.5);
    let ang0 = (camera0.position.y - alvo.y).atan2(camera0.position.x - alvo.x);

    for (nome, photo) in &variantes {
        let mut settings = base_settings.clone();
        settings.photo = photo.clone();
        // Aquecimento: converge exposição, atmosfera e pipelines.
        for _ in 0..30 {
            let _ = graph.run_frame(&scene, &scene.camera, &settings).unwrap();
        }
        for escala in [0.5_f32, 1.0] {
            let t_resize = Instant::now();
            graph.resize(((w as f32) * escala).round() as u32, ((h as f32) * escala).round() as u32);
            println!("{nome} | escala {escala}: resize {:.2} ms", t_resize.elapsed().as_secs_f64() * 1000.0);
            let mut cam = camera0;
            let mut tempos = Vec::new();
            for i in 0..(frames + 20) {
                let ang = ang0 + 0.01 * i as f32;
                cam.position.x = alvo.x + raio * ang.cos();
                cam.position.y = alvo.y + raio * ang.sin();
                let t = Instant::now();
                let _ = graph.poll_preview_readback().expect("anel");
                graph.run_preview_frame(&scene, &cam, &settings).expect("quadro");
                if i >= 20 {
                    tempos.push(t.elapsed().as_secs_f64() * 1000.0);
                }
            }
            // Latência de um quadro isolado: submissão até o pixel disponível.
            let mut lat = Vec::new();
            for i in 0..20 {
                let ang = ang0 + 0.5 + 0.01 * i as f32;
                cam.position.x = alvo.x + raio * ang.cos();
                cam.position.y = alvo.y + raio * ang.sin();
                while graph.poll_preview_readback().expect("anel").is_some() {}
                let t = Instant::now();
                graph.run_preview_frame(&scene, &cam, &settings).expect("quadro");
                loop {
                    if graph.poll_preview_readback().expect("anel").is_some() {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_micros(200));
                }
                lat.push(t.elapsed().as_secs_f64() * 1000.0);
            }
            println!(
                "{nome} | escala {escala}: quadro p50 {:.2} ms p95 {:.2} ms | quadro isolado até o pixel p50 {:.2} ms",
                pct(&mut tempos.clone(), 0.5),
                pct(&mut tempos, 0.95),
                pct(&mut lat, 0.5)
            );
        }
        graph.resize(w, h);
    }
}
