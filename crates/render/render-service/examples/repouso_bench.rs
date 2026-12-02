//! Banco de prova do refino contínuo progressivo (0.2.8 / `G-repouso`, GPU real).
//!
//! Executa em uma cena exportada (`cena.json`, `settings.json`, `camera.json`):
//! 1. **Movimento contínuo (10 s)**: órbita contínua em 60 Hz com `--mode grainy` (100 % nativo,
//!    padrão) ou `--mode smooth` (escala adaptativa reduzida); mede mediana, p95, p99, máximo e
//!    quadros > 100 ms, gravando `frame_times_movimento.csv`.
//! 2. **Repouso contínuo (10 s)**: para a câmera e acumula continuamente em caminho único até
//!    convergir para a captura padrão, medindo o maior salto consecutivo de luminância após 500 ms,
//!    MAE RGB vs captura e gravando `frame_times_repouso.csv` + PNGs.
//! 3. **Captura unificada + retomada imediata**: mede handoff/captura e tempo até o 1º quadro
//!    interativo ao voltar a mover.
//!
//! Uso (com o app fechado):
//! `cargo run --release -p render-service --example repouso_bench -- <pasta_cena> [pasta_saida] [--mode grainy|smooth]`

use std::fmt::Write as _;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use render_core::scene::SceneSnapshot;
use render_core::settings::{MotionMode, RenderSettings};
use render_core::Camera;
use render_service::frame_graph::{FrameGraph, ReadbackFrame};
use render_service::orcamento::{mediana, p95};
use render_service::orcamento_quadro::{ControladorOrcamento, Economia};
use render_service::preview_render::{AdaptivePreview, PreviewKey};
use render_service::repouso::{EstagioRepouso, PlanoRepouso, RefinoConfig, RefinoRepouso};
use serde_json::Value;

const LARGURA: u32 = 1_280;
const ALTURA: u32 = 720;
const QUADROS_AQUECIMENTO: u32 = 30;
const DURACAO_MOVIMENTO_S: u64 = 10;
const MIN_QUADROS_MOVIMENTO: usize = 120;
const DURACAO_REPOUSO_MS: u64 = 10_000;
const PASSO_TICK_MS: u64 = 16;

fn ler(pasta: &Path, nome: &str) -> Value {
    let texto = std::fs::read_to_string(pasta.join(nome)).unwrap_or_else(|e| panic!("{nome}: {e}"));
    serde_json::from_str(&texto).unwrap_or_else(|e| panic!("{nome}: {e}"))
}

fn percentil(amostras: &[f64], frac: f64) -> Option<f64> {
    if amostras.is_empty() {
        return None;
    }
    let mut ordenadas = amostras.to_vec();
    ordenadas.sort_by(f64::total_cmp);
    let idx = ((ordenadas.len() - 1) as f64 * frac.clamp(0.0, 1.0)).ceil() as usize;
    ordenadas.get(idx).copied()
}

fn camera_oscilando(base: Camera, passo: u32, delta_rad: f32) -> Camera {
    let mut cam = base;
    let dx = cam.position.x - cam.target.x;
    let dy = cam.position.y - cam.target.y;
    let ang = (passo as f32 * 0.15).sin() * delta_rad;
    let (s, c) = ang.sin_cos();
    cam.position.x = cam.target.x + dx * c - dy * s;
    cam.position.y = cam.target.y + dx * s + dy * c;
    cam
}

fn esperar_readback(graph: &mut FrameGraph) -> ReadbackFrame {
    let limite = Instant::now() + Duration::from_secs(10);
    loop {
        if let Some(frame) = graph.poll_preview_readback().expect("poll_preview_readback") {
            return frame;
        }
        assert!(Instant::now() < limite, "timeout aguardando readback da prévia");
        std::thread::sleep(Duration::from_millis(1));
    }
}

fn esperar_seq(graph: &mut FrameGraph, seq_min: u64) -> ReadbackFrame {
    let limite = Instant::now() + Duration::from_secs(10);
    loop {
        if let Some(frame) = graph.poll_preview_readback().expect("poll_preview_readback") {
            if frame.seq >= seq_min {
                return frame;
            }
        }
        assert!(Instant::now() < limite, "timeout aguardando quadro seq >= {seq_min}");
        std::thread::sleep(Duration::from_millis(1));
    }
}

fn mae_rgb(a: &[u8], b: &[u8]) -> f64 {
    if a.len() != b.len() || a.is_empty() {
        return f64::NAN;
    }
    let mut soma = 0.0_f64;
    let mut canais = 0_u64;
    for (pa, pb) in a.chunks_exact(4).zip(b.chunks_exact(4)) {
        for c in 0..3 {
            soma += (f64::from(pa[c]) - f64::from(pb[c])).abs();
            canais += 1;
        }
    }
    soma / canais.max(1) as f64
}

fn luminancia_media(pixels: &[u8]) -> f64 {
    let mut soma = 0.0_f64;
    for px in pixels.chunks_exact(4) {
        soma += 0.2126 * f64::from(px[0]) + 0.7152 * f64::from(px[1]) + 0.0722 * f64::from(px[2]);
    }
    soma / (pixels.len() / 4).max(1) as f64
}

fn parse_args() -> (PathBuf, PathBuf, MotionMode) {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mut pos = Vec::new();
    let mut mode = MotionMode::Grainy;
    let mut i = 0;
    while i < args.len() {
        if args[i] == "--mode" {
            let val = args.get(i + 1).expect("falta valor para --mode (grainy|smooth)");
            mode = match val.as_str() {
                "grainy" => MotionMode::Grainy,
                "smooth" => MotionMode::Smooth,
                outro => panic!("modo inválido para --mode: {outro} (use grainy ou smooth)"),
            };
            i += 2;
        } else {
            pos.push(args[i].clone());
            i += 1;
        }
    }
    let pasta_cena = PathBuf::from(pos.first().expect("uso: repouso_bench <pasta_cena> [pasta_saida] [--mode grainy|smooth]"));
    let pasta_saida = PathBuf::from(pos.get(1).map_or("/tmp/repouso-bench", String::as_str));
    (pasta_cena, pasta_saida, mode)
}

fn main() {
    let (pasta_cena, pasta_saida, motion_mode) = parse_args();
    std::fs::create_dir_all(&pasta_saida).expect("criar pasta de saída");

    let cena = ler(&pasta_cena, "cena.json");
    let mut scene: SceneSnapshot = serde_json::from_value(cena["snapshot"].clone()).expect("snapshot");
    let settings_json = ler(&pasta_cena, "settings.json");
    let mut settings: RenderSettings = serde_json::from_value(settings_json.get("settings").cloned().unwrap_or(settings_json)).expect("settings");
    settings.quality.motion_mode = Some(motion_mode);
    let camera_json = ler(&pasta_cena, "camera.json");
    let camera_base: Camera = serde_json::from_value(camera_json.get("camera").cloned().unwrap_or(camera_json)).expect("camera");
    scene.camera = camera_base;

    let base_geo = render_service::preview::header::Geometry::with_format(
        LARGURA,
        ALTURA,
        render_service::preview::header::Geometry::preview_1080p().format,
        render_service::preview::header::Geometry::preview_1080p().color_space,
    )
    .expect("geometria");
    let mut graph = FrameGraph::new(LARGURA, ALTURA).expect("GPU prévia");
    println!(
        "repouso_bench: adaptador = {} ({}), mode={motion_mode:?}",
        graph.adapter().name,
        graph.adapter().backend
    );
    let mut adaptive = AdaptivePreview::new(base_geo);
    let mut orcamento = ControladorOrcamento::novo();
    let mut repouso = RefinoRepouso::novo();
    let cfg = RefinoConfig::from_quality(&settings.quality);

    // 0. Aquecimento rápido na pose base (sincroniza caches iniciais e mede EV base).
    for _ in 0..QUADROS_AQUECIMENTO {
        let _ = graph
            .run_preview_frame_com_repouso(&scene, &camera_base, &settings, Economia::CHEIO, &PlanoRepouso::inativo())
            .expect("aquecimento inicial");
        let _ = esperar_readback(&mut graph);
    }

    // 1. Movimento contínuo por 10 s.
    let mut now_ms = 0_u64;
    let mut render_scale_atual = 100_u32;
    let mut tempos_movimento = Vec::with_capacity(700);
    let mut cpu_movimento = Vec::with_capacity(700);
    let mut csv_mov = String::from("frame,wall_ms,cpu_ms,width,height,economia_nivel\n");

    let mov_started = Instant::now();
    let mut i = 0_u32;
    let mut last_mov_pixels: Option<(u32, u32, Vec<u8>)> = None;
    while mov_started.elapsed() < Duration::from_secs(DURACAO_MOVIMENTO_S) || tempos_movimento.len() < MIN_QUADROS_MOVIMENTO {
        now_ms += PASSO_TICK_MS;
        let cam = camera_oscilando(camera_base, i, 0.08);
        let key = PreviewKey {
            scene_revision: 1,
            materials_revision: 0,
            camera_revision: i + 1,
            settings_revision: 1,
            overrides: 0,
        };
        let _acao = repouso.observar(now_ms, true, &cfg);
        let econ = orcamento.economia();
        let _ = adaptive.observe(now_ms, key);
        let desired_scale = match motion_mode {
            MotionMode::Grainy => 100,
            MotionMode::Smooth => ((f64::from(settings.quality.moving_render_scale_pct()) * econ.escala_adaptativa()).round() as u32).clamp(50, 100),
        };
        if desired_scale != render_scale_atual {
            graph.resize_with_render_scale(LARGURA, ALTURA, desired_scale);
            render_scale_atual = desired_scale;
        }
        let t0 = Instant::now();
        let f_mov = graph
            .run_preview_frame_com_repouso(&scene, &cam, &settings, econ, &PlanoRepouso::inativo())
            .expect("quadro movimento");
        let ready = esperar_readback(&mut graph);
        let ms = t0.elapsed().as_secs_f64() * 1000.0;
        let _ = orcamento.observar(now_ms, Some(ms), true);
        if i >= 10 {
            let dims = graph.render_dimensions();
            let _ = writeln!(
                csv_mov,
                "{},{ms:.3},{:.3},{},{},{}",
                tempos_movimento.len(),
                f_mov.stats.cpu_ms,
                dims.0,
                dims.1,
                econ.nivel()
            );
            tempos_movimento.push(ms);
            cpu_movimento.push(f_mov.stats.cpu_ms);
        }
        last_mov_pixels = Some((ready.width, ready.height, ready.pixels));
        i = i.saturating_add(1);
    }
    if let Some((w, h, px)) = last_mov_pixels {
        render_post::write_png_atomic_srgb_overwriting(&pasta_saida.join("movimento.png"), w, h, &px).expect("salvar movimento.png");
        println!("movimento último quadro ({w}x{h}): lum={:.1}/255", luminancia_media(&px));
    }
    std::fs::write(pasta_saida.join("frame_times_movimento.csv"), &csv_mov).expect("gravar csv movimento");

    let med_mov = mediana(&tempos_movimento).expect("mediana");
    let med_cpu = mediana(&cpu_movimento).expect("mediana cpu");
    let p95_mov = p95(&tempos_movimento).expect("p95");
    let p99_mov = percentil(&tempos_movimento, 0.99).expect("p99");
    let max_mov = tempos_movimento.iter().copied().fold(0.0_f64, f64::max);
    let gt100_mov = tempos_movimento.iter().filter(|&&ms| ms > 100.0).count();
    let dims_mov = graph.render_dimensions();
    println!(
        "(a) Movimento ({}q @ {}x{}): mediana={med_mov:.2} ms (cpu={med_cpu:.2} ms, {:.1} fps), p95={p95_mov:.2} ms, p99={p99_mov:.2} ms, max={max_mov:.2} ms, >100ms={gt100_mov}",
        tempos_movimento.len(),
        dims_mov.0,
        dims_mov.1,
        1000.0 / med_mov.max(0.01)
    );

    // 2. Parar a câmera por 10 s e medir acumulação progressiva contínua.
    let marcos: [(u64, &str); 5] = [
        (250, "repouso_0250ms.png"),
        (500, "repouso_0500ms.png"),
        (1_000, "repouso_1000ms.png"),
        (3_000, "repouso_3000ms.png"),
        (5_000, "repouso_5000ms.png"),
    ];
    let cam_parada = camera_base;
    if render_scale_atual != 100 {
        graph.resize_with_render_scale(LARGURA, ALTURA, 100);
        render_scale_atual = 100;
    }
    let mut base_pixels: Option<Vec<u8>> = None;
    for _ in 0..30 {
        let _ = graph
            .run_preview_frame_com_repouso(&scene, &cam_parada, &settings, Economia::CHEIO, &PlanoRepouso::inativo())
            .expect("aquecimento pose parada");
        let ready = esperar_readback(&mut graph);
        if ready.width == LARGURA && ready.height == ALTURA {
            base_pixels = Some(ready.pixels);
        }
    }
    if let Some(ref px) = base_pixels {
        render_post::write_png_atomic_srgb_overwriting(&pasta_saida.join("previa_base.png"), LARGURA, ALTURA, px).expect("salvar previa_base.png");
    }

    let preview_ev = graph.preview_exposure_ev();
    let preview_clouds = graph.cloud_preview_snapshot();
    let mut graph_ref = FrameGraph::new(LARGURA, ALTURA).expect("GPU referência");
    graph_ref.set_capture_exposure_ev(preview_ev);
    graph_ref.set_capture_cloud_snapshot(preview_clouds);
    let t_cold_cap = Instant::now();
    let captura_pre = graph_ref.run_capture_frame(&scene, &cam_parada, &settings).expect("captura still");
    let cold_cap_ms = t_cold_cap.elapsed().as_secs_f64() * 1000.0;
    println!(
        "captura still fria inicial ({cold_cap_ms:.1} ms): {}x{}, lum={:.1}/255 ev={:?} (previa_ev={preview_ev:?})",
        captura_pre.width,
        captura_pre.height,
        luminancia_media(&captura_pre.pixels),
        captura_pre.stats.exposure_ev
    );

    let inicio_repouso_ms = now_ms + PASSO_TICK_MS;
    let _ = repouso.observar(inicio_repouso_ms, true, &cfg);
    let _ = graph
        .run_preview_frame_com_repouso(&scene, &cam_parada, &settings, Economia::CHEIO, &PlanoRepouso::inativo())
        .expect("pose parada inicial");
    let _ = esperar_readback(&mut graph);

    struct MarcoSalvo {
        alvo_ms: u64,
        arquivo: &'static str,
        estagio: u8,
        amostra: u32,
        ev: Option<f64>,
        frame_ms: f64,
        pixels: Vec<u8>,
    }
    let mut marco_idx = 0usize;
    let mut ultimo_estagio4_pixels: Option<Vec<u8>> = None;
    let mut ultimo_estagio4_amostras = 0_u32;
    let mut marcos_salvos: Vec<MarcoSalvo> = Vec::new();
    let mut ultimo_ready: Option<ReadbackFrame> = None;
    let mut ultimo_frame_ms = 0.0_f64;
    let mut ultima_ev: Option<f64> = None;
    let mut repouso_frame_ms = Vec::new();
    let mut prev_lum: Option<f64> = None;
    let mut max_delta_after_500ms = 0.0_f64;
    let mut csv_rep = String::from("step,elapsed_ms,frame_ms,estagio,amostra,lum,delta_lum\n");

    let max_steps = (DURACAO_REPOUSO_MS / PASSO_TICK_MS).max(320);
    for step in 1_u64..=max_steps {
        let decorrido_ms = step * PASSO_TICK_MS;
        let tick_ms = inicio_repouso_ms + decorrido_ms;
        let acao = repouso.observar(tick_ms, false, &cfg);
        let plano = acao.plano;
        if plano.forca_resolucao_cheia && render_scale_atual != 100 {
            graph.resize_with_render_scale(LARGURA, ALTURA, 100);
            render_scale_atual = 100;
        }
        if !plano.concluido {
            let econ = plano.economia_override.unwrap_or(Economia::CHEIO);
            let t_f = Instant::now();
            let frame = graph
                .run_preview_frame_com_repouso(&scene, &cam_parada, &settings, econ, &plano)
                .expect("quadro repouso");
            repouso.registrar_quadro_submetido();
            let ready = esperar_readback(&mut graph);
            let frame_ms = t_f.elapsed().as_secs_f64() * 1000.0;
            let lum = luminancia_media(&ready.pixels);
            let delta_lum = prev_lum.map_or(0.0, |p| (lum - p).abs());
            if decorrido_ms > 500 && prev_lum.is_some() {
                max_delta_after_500ms = max_delta_after_500ms.max(delta_lum);
            }
            prev_lum = Some(lum);
            let _ = writeln!(
                csv_rep,
                "{step},{decorrido_ms},{frame_ms:.3},{},{},{lum:.4},{delta_lum:.4}",
                plano.estagio.nivel(),
                plano.amostra_indice
            );
            ultimo_frame_ms = frame_ms;
            ultima_ev = frame.stats.exposure_ev;
            if plano.estagio.em_repouso() {
                repouso_frame_ms.push(frame_ms);
                ultimo_estagio4_pixels = Some(ready.pixels.clone());
                ultimo_estagio4_amostras = plano.amostra_indice.saturating_add(1);
            }
            ultimo_ready = Some(ready);
        }

        while marco_idx < marcos.len() && decorrido_ms >= marcos[marco_idx].0 {
            if let Some(ref ready) = ultimo_ready {
                let (alvo_ms, arquivo) = marcos[marco_idx];
                render_post::write_png_atomic_srgb_overwriting(&pasta_saida.join(arquivo), ready.width, ready.height, &ready.pixels).expect("salvar marco png");
                marcos_salvos.push(MarcoSalvo {
                    alvo_ms,
                    arquivo,
                    estagio: plano.estagio.nivel(),
                    amostra: ultimo_estagio4_amostras.max(plano.amostra_indice),
                    ev: ultima_ev,
                    frame_ms: ultimo_frame_ms,
                    pixels: ready.pixels.clone(),
                });
            }
            marco_idx += 1;
        }
        if plano.concluido && marco_idx >= marcos.len() {
            break;
        }
    }
    std::fs::write(pasta_saida.join("frame_times_repouso.csv"), &csv_rep).expect("gravar csv repouso");

    if let Some(med_rep) = mediana(&repouso_frame_ms) {
        let p95_rep = p95(&repouso_frame_ms).unwrap_or(med_rep);
        let max_rep = repouso_frame_ms.iter().copied().fold(0.0_f64, f64::max);
        println!(
            "(b+) Repouso progressivo frame_ms: med={med_rep:.2} ms, p95={p95_rep:.2} ms, max={max_rep:.2} ms (razão sobre movimento={:.2}x) | max_delta_lum_apos_500ms={max_delta_after_500ms:.3}/255",
            med_rep / med_mov.max(0.01)
        );
    }

    let clouds_pos_repouso = graph.cloud_preview_snapshot();
    let ev_pos_repouso = graph.preview_exposure_ev();
    graph.set_capture_exposure_ev(ev_pos_repouso);
    graph.set_capture_cloud_snapshot(clouds_pos_repouso);
    let cap_plan = render_core::QualityPlan::for_capture(&settings);
    let clouds_warm = graph.is_cloud_cache_warm(&settings, &cap_plan);
    let t_same = Instant::now();
    let captura = graph
        .run_capture_frame(&scene, &cam_parada, &settings)
        .expect("captura ref no instante do clique");
    let cap_same_ms = t_same.elapsed().as_secs_f64() * 1000.0;
    render_post::write_png_atomic_srgb_overwriting(&pasta_saida.join("captura.png"), captura.width, captura.height, &captura.pixels)
        .expect("salvar captura.png");
    println!(
        "captura still no clique ({cap_same_ms:.1} ms, clouds_warm={clouds_warm}): lum={:.1}/255 ev={:?} | mae_vs_fria_inicial={:.2}/255",
        luminancia_media(&captura.pixels),
        captura.stats.exposure_ev,
        mae_rgb(&captura.pixels, &captura_pre.pixels),
    );
    drop(graph_ref);

    if let Some(ref px) = base_pixels {
        println!(
            "(b0) previa_base.png (prévia normal 1280x720): MAE_RGB={:.2}/255 lum={:.1}/255",
            mae_rgb(px, &captura.pixels),
            luminancia_media(px)
        );
    }
    for marco in &marcos_salvos {
        let mae = mae_rgb(&marco.pixels, &captura.pixels);
        let lum = luminancia_media(&marco.pixels);
        println!(
            "(b) {} (t={} ms, estagio={}, amostra={}, ev={:?}, frame_ms={:.2}): MAE_RGB={mae:.2}/255 lum={lum:.1}/255",
            marco.arquivo, marco.alvo_ms, marco.estagio, marco.amostra, marco.ev, marco.frame_ms
        );
    }

    // 3. Captura instantânea direto do repouso convergido.
    use render_service::job::{
        still::{CaptureControl, CaptureHandoff, CaptureSeed, CaptureTarget, GpuStillRenderer, StillRenderer},
        CancelToken, LiveOutput, StopToken,
    };
    let seed_pixels = ultimo_estagio4_pixels.unwrap_or_else(|| vec![0; (LARGURA as usize) * (ALTURA as usize) * 4]);
    let seed = CaptureSeed {
        width: LARGURA,
        height: ALTURA,
        samples: ultimo_estagio4_amostras.max(1),
        pixels: seed_pixels,
    };
    let cancel = CancelToken::new();
    let stop = StopToken::new();
    let live = LiveOutput::default();
    let t_d1 = Instant::now();
    let mut first_sample_d1 = None;
    let mut on_sample_d1 = |tick: render_service::job::still::CaptureTick| {
        if first_sample_d1.is_none() && tick.samples_done >= 1 {
            first_sample_d1 = Some(t_d1.elapsed().as_secs_f64() * 1000.0);
        }
    };
    let mut renderer = GpuStillRenderer::new_with_handoff(
        clouds_pos_repouso,
        ev_pos_repouso,
        Some(CaptureHandoff {
            graph: Some(graph),
            seed: Some(seed),
        }),
        None,
    );
    let mut ctrl_d1 = CaptureControl {
        target: CaptureTarget::Fixed(64),
        cancel: &cancel,
        stop: &stop,
        deadline_at: None,
        live: &live,
        on_sample: &mut on_sample_d1,
        on_prepare: &mut |_| {},
    };
    let res_d1 = renderer
        .render_capture(LARGURA, ALTURA, &scene, &cam_parada, &settings, &mut ctrl_d1)
        .expect("captura d1");
    let total_d1_ms = t_d1.elapsed().as_secs_f64() * 1000.0;
    println!(
        "(d1) Captura quente mesma res ({}x{}, 64a): 1a_amostra={:.1} ms, total={total_d1_ms:.1} ms, mae={:.2}/255",
        res_d1.width,
        res_d1.height,
        first_sample_d1.unwrap_or(total_d1_ms),
        mae_rgb(&res_d1.pixels, &captura.pixels)
    );

    let (w_4k, h_4k) = (3_840, 2_160);
    let warm_graph = renderer.take_graph();
    let mut renderer_4k = GpuStillRenderer::new_with_handoff(clouds_pos_repouso, ev_pos_repouso, Some(CaptureHandoff { graph: warm_graph, seed: None }), None);
    let t_d2 = Instant::now();
    let mut first_sample_d2 = None;
    let mut on_sample_d2 = |tick: render_service::job::still::CaptureTick| {
        if first_sample_d2.is_none() && tick.samples_done >= 1 {
            first_sample_d2 = Some(t_d2.elapsed().as_secs_f64() * 1000.0);
        }
    };
    let mut ctrl_d2 = CaptureControl {
        target: CaptureTarget::Fixed(4),
        cancel: &cancel,
        stop: &stop,
        deadline_at: None,
        live: &live,
        on_sample: &mut on_sample_d2,
        on_prepare: &mut |_| {},
    };
    let _ = renderer_4k
        .render_capture(w_4k, h_4k, &scene, &cam_parada, &settings, &mut ctrl_d2)
        .expect("captura 4K quente");
    let four_ms = t_d2.elapsed().as_secs_f64() * 1000.0;
    let first_4k_ms = first_sample_d2.unwrap_or(four_ms);
    let est_64_4k_ms = first_4k_ms + (four_ms - first_4k_ms) * (63.0 / 3.0);
    println!(
        "(d2) Captura quente 4K ({}x{}): clique->1a_amostra={first_4k_ms:.1} ms, 4a={four_ms:.1} ms, est_64a={est_64_4k_ms:.0} ms",
        w_4k, h_4k
    );
    let mut graph = renderer_4k.take_graph().expect("devolve grafo quente");
    graph.resize_with_render_scale(LARGURA, ALTURA, 100);

    // 4. Retomada de movimento imediata após repouso.
    let tick_repouso = inicio_repouso_ms + 2_000;
    let acao_rep = repouso.observar(tick_repouso, false, &cfg);
    assert!(acao_rep.estagio.em_repouso());
    let _ = graph
        .run_preview_frame_com_repouso(&scene, &cam_parada, &settings, Economia::CHEIO, &acao_rep.plano)
        .expect("aquecer seq repouso");
    let seq_rep = esperar_readback(&mut graph).seq;
    let _ = graph
        .run_preview_frame_com_repouso(&scene, &cam_parada, &settings, Economia::CHEIO, &acao_rep.plano)
        .expect("quadro repouso em voo");
    repouso.registrar_quadro_submetido();

    let tick_retomada = tick_repouso + PASSO_TICK_MS;
    let cam_retomada = camera_oscilando(camera_base, 1, 0.08);
    let acao_retomada = repouso.observar(tick_retomada, true, &cfg);
    assert_eq!(acao_retomada.estagio, EstagioRepouso::Movendo);
    assert!(acao_retomada.saiu_do_repouso);

    let desired_ret = match motion_mode {
        MotionMode::Grainy => 100,
        MotionMode::Smooth => settings.quality.moving_render_scale_pct(),
    };
    let t_poll = Instant::now();
    let _ = graph.poll_preview_readback().expect("poll não bloqueante");
    let poll_ms = t_poll.elapsed().as_secs_f64() * 1000.0;
    let t_resize = Instant::now();
    graph.resize_with_render_scale(LARGURA, ALTURA, desired_ret);
    let resize_ms = t_resize.elapsed().as_secs_f64() * 1000.0;
    let t_submit = Instant::now();
    let econ_mov = orcamento.economia();
    let f1 = graph
        .run_preview_frame_com_repouso(&scene, &cam_retomada, &settings, econ_mov, &acao_retomada.plano)
        .expect("primeiro quadro retomada");
    let submit_ms = t_submit.elapsed().as_secs_f64() * 1000.0;
    let ready_ret = esperar_seq(&mut graph, seq_rep + 2);
    let wall_retomada_ms = t_poll.elapsed().as_secs_f64() * 1000.0;
    let t_seg = Instant::now();
    let f2 = graph
        .run_preview_frame_com_repouso(&scene, &cam_retomada, &settings, econ_mov, &acao_retomada.plano)
        .expect("segundo quadro retomada");
    let _ = esperar_readback(&mut graph);
    let seg_ms = t_seg.elapsed().as_secs_f64() * 1000.0;
    let mut seq_mov = Vec::new();
    for k in 2_u32..12 {
        let cam_k = camera_oscilando(camera_base, k, 0.08);
        let t_k = Instant::now();
        let _ = graph
            .run_preview_frame_com_repouso(&scene, &cam_k, &settings, econ_mov, &acao_retomada.plano)
            .expect("quadro retomada k");
        let _ = esperar_readback(&mut graph);
        seq_mov.push(t_k.elapsed().as_secs_f64() * 1000.0);
    }
    let med_seq = mediana(&seq_mov).unwrap_or(seg_ms);
    let dims_ret = graph.render_dimensions();
    println!(
        "(c) Retomada ({}x{}, economia={}): cpu_poll={poll_ms:.2} ms resize={resize_ms:.2} ms submit={submit_ms:.2} ms (f1.cpu={:.2}) wall_1o_mov={wall_retomada_ms:.2} ms (seq={}) | 2o_mov={seg_ms:.2} ms (f2.cpu={:.2}) | med_3..12={med_seq:.2} ms (ref={med_mov:.2} ms)",
        dims_ret.0,
        dims_ret.1,
        econ_mov.nivel(),
        f1.stats.cpu_ms,
        ready_ret.seq,
        f2.stats.cpu_ms,
    );
}
