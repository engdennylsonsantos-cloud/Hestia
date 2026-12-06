//! Prévia (raster + DDGI, em repouso) × captura final (path tracing em blocos + OIDN) numa mesma cena do
//! banco do Blender. Imprime a luminância média de cada uma, o EV e o tempo da prévia, e grava os PNGs.
//!
//! `cargo run --release -p render-service --example previa_vs_captura -- [--cena 05-sala-dia-janela] [--out DIR]`

#[allow(dead_code)]
#[path = "blender_bench/convert.rs"]
mod convert;
#[allow(dead_code)]
#[path = "blender_bench/primitives.rs"]
mod primitives;
#[allow(dead_code)]
#[path = "blender_bench/scene_spec.rs"]
mod scene_spec;

use std::path::PathBuf;
use std::time::Instant;

use render_service::captura_blocos::TiledCaptureOptions;
use render_service::frame_graph::FrameGraph;

fn arg(args: &[String], flag: &str) -> Option<String> {
    args.iter().position(|a| a == flag).and_then(|i| args.get(i + 1)).cloned()
}

/// Luminância média relativa (Rec.709 sobre sRGB 8 bits convertido para linear) — comparável entre as duas imagens.
fn lum_linear(px: &[u8]) -> f64 {
    let lin = |b: u8| {
        let c = f64::from(b) / 255.0;
        if c <= 0.04045 {
            c / 12.92
        } else {
            ((c + 0.055) / 1.055).powf(2.4)
        }
    };
    let n = (px.len() / 4) as f64;
    px.chunks_exact(4)
        .map(|p| 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]))
        .sum::<f64>()
        / n
}

fn lum_srgb(px: &[u8]) -> f64 {
    let n = (px.len() / 4) as f64;
    px.chunks_exact(4)
        .map(|p| (f64::from(p[0]) + f64::from(p[1]) + f64::from(p[2])) / 3.0)
        .sum::<f64>()
        / n
}

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().collect();
    if let Some(ref_png) = arg(&args, "--ref") {
        let img = render_raster::texture_cpu::decode_png_rgba8(&std::fs::read(&ref_png).map_err(|e| e.to_string())?).map_err(|e| format!("{e:?}"))?;
        println!("REF {ref_png}: lum_linear={:.5} lum_srgb={:.2}", lum_linear(&img.rgba), lum_srgb(&img.rgba));
        return Ok(());
    }
    let raiz = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let cena = arg(&args, "--cena").unwrap_or_else(|| "05-sala-dia-janela".to_owned());
    let out = arg(&args, "--out")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(std::env::var("HOME").unwrap_or_default()).join("hestia-tools/correcao-render-rc"));
    let sufixo = arg(&args, "--sufixo").unwrap_or_default();
    std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
    let bruto = std::fs::read_to_string(raiz.join(format!("tests/render/blender-bench/scenes/{cena}.json"))).map_err(|e| e.to_string())?;
    // `--vidro`: fecha o vão da janela com um vidro (esquadria de verdade), como num projeto do Hestia.
    let bruto = if args.iter().any(|a| a == "--vidro") {
        let mut v: serde_json::Value = serde_json::from_str(&bruto).map_err(|e| e.to_string())?;
        v["materials"].as_array_mut().ok_or("materials")?.push(serde_json::json!(
            {"id": "mat.vidro", "color": "#cfe6ee", "roughness": 0.03, "opacity": 0.12, "doubleSided": true, "ior": 1.5}));
        v["primitives"].as_array_mut().ok_or("primitives")?.push(serde_json::json!(
            {"id": "win.vidro", "kind": "box", "materialId": "mat.vidro", "position": [0.0, -3.1, 1.6], "scale": [2.0, 0.02, 1.6]}));
        v.to_string()
    } else {
        bruto
    };
    // `--casa`: amplia a planta (ala leste e ala norte fechadas, paredes de 0,2 m) como num projeto de casa:
    // a sala da janela fica no canto e o volume de GI passa a cobrir a casa inteira.
    let bruto = if args.iter().any(|a| a == "--casa") {
        let mut v: serde_json::Value = serde_json::from_str(&bruto).map_err(|e| e.to_string())?;
        let prims = v["primitives"].as_array_mut().ok_or("primitives")?;
        let box_ = |id: &str, m: &str, pos: [f32; 3], sc: [f32; 3]| serde_json::json!({"id": id, "kind": "box", "materialId": m, "position": pos, "scale": sc});
        for p in [
            box_("l.piso", "mat.floor.oak", [8.0, 0.0, -0.05], [10.4, 6.0, 0.1]),
            box_("l.teto", "mat.wall", [8.0, 0.0, 3.05], [10.8, 6.4, 0.1]),
            box_("l.sul", "mat.wall", [8.0, -3.1, 1.5], [10.4, 0.2, 3.0]),
            box_("l.norte", "mat.wall", [8.0, 3.1, 1.5], [10.4, 0.2, 3.0]),
            box_("l.fundo", "mat.wall", [13.3, 0.0, 1.5], [0.2, 6.0, 3.0]),
            box_("l.div", "mat.wall", [8.0, 0.0, 1.5], [0.15, 6.0, 3.0]),
            box_("n.piso", "mat.floor.oak", [3.0, 7.0, -0.05], [16.0, 8.0, 0.1]),
            box_("n.teto", "mat.wall", [3.0, 7.0, 3.05], [16.4, 8.4, 0.1]),
            box_("n.norte", "mat.wall", [3.0, 11.1, 1.5], [16.4, 0.2, 3.0]),
            box_("n.oeste", "mat.wall", [-5.1, 7.0, 1.5], [0.2, 8.0, 3.0]),
            box_("n.leste", "mat.wall", [11.1, 7.0, 1.5], [0.2, 8.0, 3.0]),
            box_("n.div", "mat.wall", [3.0, 7.0, 1.5], [0.15, 8.0, 3.0]),
        ] {
            prims.push(p);
        }
        v.to_string()
    } else {
        bruto
    };
    // `--lote`: muro do terreno a ~22 m (bounds grandes, como numa casa com quintal): o passo das sondas cresce.
    let bruto = if args.iter().any(|a| a == "--lote") {
        let mut v: serde_json::Value = serde_json::from_str(&bruto).map_err(|e| e.to_string())?;
        let prims = v["primitives"].as_array_mut().ok_or("primitives")?;
        for (id, pos, sc) in [
            ("lote.l", [24.0_f32, 0.0, 0.9], [0.2_f32, 50.0, 1.8]),
            ("lote.o", [-24.0, 0.0, 0.9], [0.2, 50.0, 1.8]),
            ("lote.n", [0.0, 25.0, 0.9], [48.0, 0.2, 1.8]),
            ("lote.s", [0.0, -25.0, 0.9], [48.0, 0.2, 1.8]),
        ] {
            prims.push(serde_json::json!({"id": id, "kind": "box", "materialId": "mat.wall", "position": pos, "scale": sc}));
        }
        v.to_string()
    } else {
        bruto
    };
    // `--janela-pequena`: reduz o vão para ~0,7 × 1,0 m (luz só por uma janela pequena).
    let bruto = if args.iter().any(|a| a == "--janela-pequena") {
        let mut v: serde_json::Value = serde_json::from_str(&bruto).map_err(|e| e.to_string())?;
        let prims = v["primitives"].as_array_mut().ok_or("primitives")?;
        for (id, pos, sc) in [
            ("jp.esq", [-0.35_f32, -3.1, 1.6], [1.3_f32, 0.2, 1.6]),
            ("jp.baixo", [0.65, -3.1, 0.95], [0.7, 0.2, 0.3]),
            ("jp.cima", [0.65, -3.1, 2.25], [0.7, 0.2, 0.3]),
        ] {
            prims.push(serde_json::json!({"id": id, "kind": "box", "materialId": "mat.wall", "position": pos, "scale": sc}));
        }
        v.to_string()
    } else {
        bruto
    };
    let spec = scene_spec::parse_scene_json(&bruto)?;
    let (snapshot, mut settings, camera) = convert::to_hestia_scene(&spec, None)?;
    settings.quality.ai_denoise = Some(true);
    // O app usa exposição automática; o banco fixa EV manual. `--auto` reproduz o app.
    if args.iter().any(|a| a == "--auto") {
        settings.atmosphere.exposure.auto = true;
        settings.atmosphere.exposure.mode = None;
        settings.atmosphere.exposure.ev = 0.0;
    }
    // `--settings-app`: usa os settings padrão do app (nuvens, chão, exposição automática, foto) em vez dos do banco.
    let photo_banco = settings.photo.clone();
    if args.iter().any(|a| a == "--settings-app") {
        let hora = args
            .iter()
            .position(|a| a == "--hora")
            .and_then(|i| args.get(i + 1))
            .and_then(|v| v.parse::<f64>().ok());
        settings = serde_json::from_str(include_str!("../../../../tests/render/contract/fixtures/settings.default.json")).map_err(|e| e.to_string())?;
        settings.quality.ai_denoise = Some(true);
        if let Some(h) = hora {
            settings.atmosphere.time_of_day = h;
        }
    }
    if args.iter().any(|a| a == "--photo-banco") {
        settings.photo = photo_banco;
    }
    if let Some(h) = args
        .iter()
        .position(|a| a == "--hora-banco")
        .and_then(|i| args.get(i + 1))
        .and_then(|v| v.parse::<f64>().ok())
    {
        settings.atmosphere.time_of_day = h;
    }
    if let Some(ev) = args
        .iter()
        .position(|a| a == "--ev")
        .and_then(|i| args.get(i + 1))
        .and_then(|v| v.parse::<f64>().ok())
    {
        settings.atmosphere.exposure.auto = false;
        settings.atmosphere.exposure.mode = Some(render_core::settings::ExposureMode::Manual);
        settings.atmosphere.exposure.ev = ev;
    }
    for (flag, sol) in [("--sol", true), ("--ceu", false)] {
        if let Some(v) = args
            .iter()
            .position(|a| a == flag)
            .and_then(|i| args.get(i + 1))
            .and_then(|v| v.parse::<f64>().ok())
        {
            if let Some(l) = settings.lighting.as_mut() {
                if sol {
                    l.sun_intensity = v;
                } else {
                    l.sky_intensity = v;
                }
            }
        }
    }
    if args.iter().any(|a| a == "--sem-nuvens") {
        settings.atmosphere.clouds.density = 0.0;
        settings.atmosphere.clouds.cirrus = 0.0;
    }
    if args.iter().any(|a| a == "--sem-chao") {
        settings.ground.mode = render_core::settings::GroundMode::None;
    }
    let (w, h) = (1280_u32, 720_u32);
    let mut graph = FrameGraph::new(w, h).map_err(|e| e.to_string())?;

    if args.iter().any(|a| a == "--gi-off") {
        graph.set_gi_override(Some(false));
    }
    // Prévia: 200 quadros (repouso) e tempo médio dos últimos 60.
    let mut ultimo = None;
    let mut tempos = Vec::new();
    let total_quadros: usize = args
        .iter()
        .position(|a| a == "--quadros")
        .and_then(|i| args.get(i + 1))
        .and_then(|v| v.parse().ok())
        .unwrap_or(260);
    for i in 0..total_quadros {
        let t = Instant::now();
        let f = graph.run_frame(&snapshot, &camera, &settings).map_err(|e| e.to_string())?;
        if [1, 15, 30, 60, 120, 240, 480, 960, 1920].contains(&(i + 1)) {
            println!(
                "  quadro {:>4}: lum_linear={:.5} ev={:?}",
                i + 1,
                lum_linear(&f.pixels),
                graph.preview_exposure_ev()
            );
        }
        if i + 60 >= total_quadros {
            tempos.push(t.elapsed().as_secs_f64() * 1000.0);
        }
        ultimo = Some(f);
    }
    let previa = ultimo.ok_or("sem quadro")?;
    tempos.sort_by(f64::total_cmp);
    let ev_previa = previa.stats.exposure_ev.or_else(|| graph.preview_exposure_ev().map(f64::from));
    println!(
        "PREVIA  {w}x{h}: lum_linear={:.5} lum_srgb={:.2} ev={ev_previa:?} tempo mediano={:.2} ms",
        lum_linear(&previa.pixels),
        lum_srgb(&previa.pixels),
        tempos[tempos.len() / 2]
    );
    render_post::write_png_atomic_srgb_overwriting(&out.join(format!("{cena}-previa{sufixo}.png")), w, h, &previa.pixels).map_err(|e| e.to_string())?;

    // Captura final (mesma rota do botão), reaproveitando o grafo quente da prévia como o app faz.
    let mut opts = TiledCaptureOptions {
        target_w: w,
        target_h: h,
        explicit_samples: Some(64),
        live: None,
        cancel: &|| false,
        stop: &|| false,
        deadline_at: None,
        on_progress: &mut |_, _| {},
        run_final_oidn: true,
        base: None,
    };
    graph.set_gi_override(None);
    graph.set_capture_exposure_ev(ev_previa.map(|e| e as f32));
    let t = Instant::now();
    let cap = graph.run_tiled_capture(&snapshot, &camera, &settings, &mut opts).map_err(|e| e.to_string())?;
    println!(
        "CAPTURA {w}x{h}: lum_linear={:.5} lum_srgb={:.2} ev={:?} ({:.1} s)",
        lum_linear(&cap.frame.pixels),
        lum_srgb(&cap.frame.pixels),
        cap.frame.stats.exposure_ev,
        t.elapsed().as_secs_f64()
    );
    render_post::write_png_atomic_srgb_overwriting(&out.join(format!("{cena}-captura{sufixo}.png")), w, h, &cap.frame.pixels).map_err(|e| e.to_string())?;
    let (lp, lc) = (lum_linear(&previa.pixels), lum_linear(&cap.frame.pixels));
    println!("RAZAO prévia/captura (linear) = {:.3}  (alvo 0,80–1,20)", lp / lc);
    Ok(())
}
