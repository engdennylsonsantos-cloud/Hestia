//! Banco de prova do refino progressivo em repouso a 1080p (frente F6).
//!
//! Mede em GPU real a 1920×1080 (`REF-praca-v1` e `REF-praca-heavy`):
//! - Movimento (67% escala): mediana, p95 e FPS.
//! - Quadro 0 do refino vs quadro interativo (MAE contra a captura canônica do mesmo grafo quente).
//! - Tempo e amostras até "imagem boa" (em <= 1 s e convergência completa em <= 5 s).
//! - Tempo total até convergir (`amostras_refino_max` do nível da máquina), FPS e ms/quadro durante o refino.
//! - Estado `Convergido`: confirma 0 quadros desenhados após convergir.
//!
//! Uso:
//! `cargo run --release -p render-service --example refino_bench -- [--saida <json>] [--max-s <f64>]`

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use render_core::scene::SceneSnapshot;
use render_core::settings::RenderSettings;
use render_core::Camera;
use render_service::frame_graph::{FrameGraph, ReadbackFrame};
use render_service::orcamento::{arredondar, mediana, p95};
use render_service::orcamento_quadro::{ControladorOrcamento, Economia};
use render_service::preview_render::detectar_orcamento_do_adaptador;
use render_service::repouso::{EstagioRepouso, PlanoRepouso, RefinoConfig, RefinoRepouso};
use serde_json::{json, Value};

const LARGURA: u32 = 1_920;
const ALTURA: u32 = 1_080;
const PASSO_TICK_MS: u64 = 16;
const QUADROS_AQUECIMENTO: u32 = 20;
const QUADROS_MOVIMENTO: u32 = 40;

struct Args {
    saida: PathBuf,
    max_s: f64,
    com_readback: bool,
}

fn ler_args() -> Args {
    let mut saida = PathBuf::from("/tmp/refino-bench.json");
    let mut max_s = 30.0_f64;
    let mut com_readback = false;
    let mut it = std::env::args().skip(1);
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "--saida" => {
                if let Some(v) = it.next() {
                    saida = PathBuf::from(v);
                }
            }
            "--max-s" => {
                if let Some(v) = it.next().and_then(|s| s.parse::<f64>().ok()) {
                    max_s = v.max(1.0);
                }
            }
            "--com-readback" => {
                com_readback = true;
            }
            _ => {}
        }
    }
    Args {
        saida,
        max_s,
        com_readback,
    }
}

fn carregar_cena(caminho: &Path) -> (SceneSnapshot, Camera) {
    let txt = std::fs::read_to_string(caminho).unwrap_or_else(|e| panic!("{}: {e}", caminho.display()));
    let env: Value = serde_json::from_str(&txt).expect("JSON cena");
    let snap: SceneSnapshot = serde_json::from_value(env["snapshot"].clone()).expect("snapshot");
    let cam = snap.camera;
    (snap, cam)
}

fn camera_aproximando(base: Camera, passo: u32, total: u32) -> Camera {
    let mut cam = base;
    let dx = cam.position.x - cam.target.x;
    let dy = cam.position.y - cam.target.y;
    let frac = if total > 1 { 1.0 - (passo as f32 / (total - 1) as f32) } else { 0.0 };
    let ang = frac * 0.06;
    let (s, c) = ang.sin_cos();
    cam.position.x = cam.target.x + dx * c - dy * s;
    cam.position.y = cam.target.y + dx * s + dy * c;
    cam
}

fn esperar_readback(graph: &mut FrameGraph) -> ReadbackFrame {
    let limite = Instant::now() + Duration::from_secs(15);
    loop {
        if let Some(frame) = graph.poll_preview_readback().expect("poll_preview_readback") {
            return frame;
        }
        assert!(Instant::now() < limite, "timeout aguardando readback");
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

#[allow(dead_code)]
#[derive(Clone)]
struct RegistroQuadro {
    tempo_sim_ms: u64,
    tempo_real_ms: f64,
    quadro_ms: f64,
    estagio: u8,
    economia: u8,
}

fn medir_cena(nome: &str, caminho: &Path, settings: &RenderSettings, max_s: f64, com_readback: bool) -> Value {
    let (scene, camera_base) = carregar_cena(caminho);
    let mut graph = FrameGraph::new(LARGURA, ALTURA).expect("FrameGraph 1080p");
    let vram_mb = (!graph.adapter().is_software).then_some(8_192);
    let orc_nivel = detectar_orcamento_do_adaptador(graph.adapter(), 8_192, vram_mb);
    let cfg = RefinoConfig::from_quality_and_orcamento(&settings.quality, orc_nivel);

    // 1. Aquecimento inicial para estabilizar EV, nuvens (thread de ruído + fade de abertura) e histórico antes da navegação.
    let mut aquecidos = 0_u32;
    let inicio_aq = Instant::now();
    while aquecidos < 180 {
        let frame = if com_readback {
            let f = graph
                .run_preview_frame_com_repouso(&scene, &camera_base, settings, Economia::CHEIO, &PlanoRepouso::inativo())
                .expect("aquecimento inicial");
            let _ = esperar_readback(&mut graph);
            f
        } else {
            let f = graph
                .run_preview_frame_sem_readback(&scene, &camera_base, settings, Economia::CHEIO, &PlanoRepouso::inativo())
                .expect("aquecimento inicial");
            graph.aguardar_gpu().expect("aguardar_gpu");
            f
        };
        aquecidos += 1;
        if aquecidos >= 40 && !frame.stats.settling && inicio_aq.elapsed() >= Duration::from_millis(1_500) {
            break;
        }
        if aquecidos < 60 {
            std::thread::sleep(Duration::from_millis(25));
        }
    }

    // 2. Movimento (67% escala interna -> saída 1920x1080).
    let mov_scale_pct = settings.quality.moving_render_scale_pct();
    graph.resize_with_render_scale(LARGURA, ALTURA, mov_scale_pct);
    let mut orcamento = ControladorOrcamento::novo();
    let mut repouso = RefinoRepouso::novo();

    let mut now_ms = 0_u64;
    let total_mov = QUADROS_AQUECIMENTO + QUADROS_MOVIMENTO;
    let mut mov_ms = Vec::with_capacity(QUADROS_MOVIMENTO as usize);
    let mut ultimo_mov_pixels: Vec<u8> = Vec::new();
    for i in 0..total_mov {
        let cam = camera_aproximando(camera_base, i, total_mov);
        let acao = repouso.observar(now_ms, i > 0, &cfg);
        assert_eq!(acao.estagio, EstagioRepouso::Movendo);
        let econ = orcamento.economia();
        let precisa_rb = com_readback || i + 1 == total_mov;
        let t0 = Instant::now();
        if precisa_rb {
            let _ = graph
                .run_preview_frame_com_repouso(&scene, &cam, settings, econ, &PlanoRepouso::inativo())
                .expect("movimento");
            let ready = esperar_readback(&mut graph);
            ultimo_mov_pixels = ready.pixels;
        } else {
            let _ = graph
                .run_preview_frame_sem_readback(&scene, &cam, settings, econ, &PlanoRepouso::inativo())
                .expect("movimento");
            graph.aguardar_gpu().expect("aguardar_gpu");
        }
        let ms = t0.elapsed().as_secs_f64() * 1_000.0;
        now_ms += ms.round().max(PASSO_TICK_MS as f64) as u64;
        let _ = orcamento.observar(now_ms, Some(ms), true);
        if i >= QUADROS_AQUECIMENTO && (com_readback || i + 1 < total_mov) {
            mov_ms.push(ms);
        }
    }
    let mov_med = mediana(&mov_ms).unwrap_or(0.0);
    let mov_p95 = p95(&mov_ms).unwrap_or(0.0);
    let mov_fps = 1_000.0 / mov_med.max(0.01);

    // 3. Parar câmera na `camera_base` e medir refino até convergir (ou `--max-s`).
    let inicio_repouso_sim_ms = now_ms;
    let mut decorrido_sim_ms = 0_u64;
    let mut registros: Vec<RegistroQuadro> = Vec::new();
    let mut quadro0_pixels: Option<Vec<u8>> = None;
    let mut quadro_1s: Option<(u32, u64, f64, Vec<u8>)> = None;
    let mut quadro_boa_candidatos: Vec<(u32, u64, f64, Vec<u8>)> = Vec::new();
    let mut ultimo_pixels = ultimo_mov_pixels.clone();
    let mut convergiu = false;
    let mut quadros_refino = 0_u32;
    let mut primeiro_refino_wall: Option<Instant> = None;
    let relogio_total = Instant::now();

    while decorrido_sim_ms < (max_s * 1_000.0) as u64 {
        let tick_ms = inicio_repouso_sim_ms + decorrido_sim_ms;
        let acao = repouso.observar(tick_ms, false, &cfg);
        let plano = acao.plano;
        if plano.concluido && plano.estagio != EstagioRepouso::Movendo {
            convergiu = true;
            break;
        }
        if plano.forca_resolucao_cheia {
            let desired = render_post::upscale_cpu::scaled_dimensions(LARGURA, ALTURA, plano.escala_max_pct);
            if graph.render_dimensions() != desired {
                graph.resize_with_render_scale(LARGURA, ALTURA, plano.escala_max_pct);
            }
        }
        let econ = if plano.forca_resolucao_cheia {
            plano.economia_override.unwrap_or_else(|| orcamento.economia())
        } else {
            orcamento.economia()
        };
        let precisa_rb = com_readback
            || (plano.em_repouso()
                && (quadros_refino == 0
                    || quadros_refino == 7
                    || quadros_refino == 15
                    || quadros_refino == 31
                    || quadros_refino == 63
                    || (decorrido_sim_ms + 20 >= 960 && quadro_1s.is_none())
                    || plano.amostra_indice + 1 >= plano.alvo_amostras));
        let t_f = Instant::now();
        if plano.em_repouso() && primeiro_refino_wall.is_none() {
            primeiro_refino_wall = Some(t_f);
        }
        let captured_pixels = if precisa_rb {
            let _ = graph
                .run_preview_frame_com_repouso(&scene, &camera_base, settings, econ, &plano)
                .expect("refino");
            repouso.registrar_quadro_submetido();
            Some(esperar_readback(&mut graph).pixels)
        } else {
            let _ = graph
                .run_preview_frame_sem_readback(&scene, &camera_base, settings, econ, &plano)
                .expect("refino");
            repouso.registrar_quadro_submetido();
            graph.aguardar_gpu().expect("aguardar_gpu");
            None
        };
        let frame_ms = t_f.elapsed().as_secs_f64() * 1_000.0;
        if plano.em_repouso() {
            if frame_ms > 50.0 {
                eprintln!("  [{nome}] PICO q={quadros_refino} econ={} frame_ms={frame_ms:.2}", plano.economia_refino);
            }
            repouso.registrar_tempo_quadro(frame_ms, f64::from(orc_nivel.ms_alvo_gpu));
        }
        let step_ms = frame_ms.round().max(PASSO_TICK_MS as f64) as u64;
        decorrido_sim_ms += step_ms;

        if plano.em_repouso() {
            let real_ms = primeiro_refino_wall.map_or(frame_ms, |t0| t0.elapsed().as_secs_f64() * 1_000.0);
            quadros_refino = quadros_refino.saturating_add(1);
            if let Some(px) = captured_pixels {
                if quadro0_pixels.is_none() {
                    quadro0_pixels = Some(px.clone());
                }
                if decorrido_sim_ms <= 1_000 || quadro_1s.is_none() && decorrido_sim_ms <= 1_050 {
                    quadro_1s = Some((quadros_refino, decorrido_sim_ms, real_ms, px.clone()));
                }
                if matches!(quadros_refino, 1 | 8 | 16 | 32 | 64) {
                    quadro_boa_candidatos.push((quadros_refino, decorrido_sim_ms, real_ms, px.clone()));
                }
                ultimo_pixels = px;
            }
            registros.push(RegistroQuadro {
                tempo_sim_ms: decorrido_sim_ms,
                tempo_real_ms: real_ms,
                quadro_ms: frame_ms,
                estagio: plano.estagio.nivel(),
                economia: plano.economia_refino,
            });
        }
    }

    // 4. Mede relógio ANTES de rodar a captura canônica (`run_capture_frame`) e valida Convergido = 0 quadros.
    let total_ref_wall_ms = primeiro_refino_wall.map_or(0.0, |t0| t0.elapsed().as_secs_f64() * 1_000.0);
    let total_com_atraso_ms = relogio_total.elapsed().as_secs_f64() * 1_000.0;
    let mut quadros_em_convergido = 0_u32;
    if convergiu {
        for k in 0..20_u64 {
            let acao = repouso.observar(inicio_repouso_sim_ms + decorrido_sim_ms + k * PASSO_TICK_MS, false, &cfg);
            if !acao.plano.concluido {
                quadros_em_convergido += 1;
            }
        }
    }

    // 5. Referência canônica de captura no mesmo grafo quente após convergir (EV + nuvens + DDGI).
    let ev_pos = graph.preview_exposure_ev();
    let clouds_pos = graph.cloud_preview_snapshot();
    graph.set_capture_exposure_ev(ev_pos);
    graph.set_capture_cloud_snapshot(clouds_pos);
    let captura = graph.run_capture_frame(&scene, &camera_base, settings).expect("captura ref quente");

    let mae_interativo = mae_rgb(&ultimo_mov_pixels, &captura.pixels);
    let mae_quadro0 = quadro0_pixels.as_ref().map_or(mae_interativo, |px| mae_rgb(px, &captura.pixels));
    let mae_convergido = mae_rgb(&ultimo_pixels, &captura.pixels);
    let mae_1s = quadro_1s.as_ref().map(|(q, sim_ms, real_ms, px)| (*q, *sim_ms, *real_ms, mae_rgb(px, &captura.pixels)));
    let limiar_boa = (mae_convergido + 0.5).max(1.5);
    let boa = quadro_boa_candidatos
        .iter()
        .map(|(q, sim_ms, real_ms, px)| (*q, *sim_ms, *real_ms, mae_rgb(px, &captura.pixels)))
        .find(|(_, _, _, mae)| *mae <= limiar_boa)
        .or(mae_1s);

    let ref_tempos: Vec<f64> = registros.iter().map(|r| r.quadro_ms).collect();
    let ref_med = mediana(&ref_tempos).unwrap_or(0.0);
    let ref_p95 = p95(&ref_tempos).unwrap_or(0.0);
    let ref_max = ref_tempos.iter().copied().fold(0.0_f64, f64::max);
    let fps_refino = if total_ref_wall_ms > 0.0 {
        f64::from(quadros_refino) / (total_ref_wall_ms / 1_000.0)
    } else {
        0.0
    };

    println!(
        "[{nome}] mov: {mov_med:.2} ms ({mov_fps:.1} fps), MAE_inter={mae_interativo:.2} | refino: {quadros_refino}/{}q em {decorrido_sim_ms}ms sim ({total_ref_wall_ms:.0}ms real), med={ref_med:.2}ms p95={ref_p95:.2}ms max={ref_max:.2}ms ({fps_refino:.1} fps) econ={:?} | ev_prev={ev_pos:?} ev_cap={:?} | q0_MAE={mae_quadro0:.2}, 1s_MAE={:?}, conv_MAE={mae_convergido:.2}, conv={convergiu}, q_apos_conv={quadros_em_convergido}",
        cfg.max_quadros,
        registros.last().map(|r| r.economia),
        captura.stats.exposure_ev,
        mae_1s.map(|(q, s, _, m)| format!("{q}q@{s}ms={m:.2}")),
    );

    json!({
        "cena": nome,
        "alvoAmostras": cfg.max_quadros,
        "movimento": {
            "medianaMs": arredondar(mov_med, 2),
            "p95Ms": arredondar(mov_p95, 2),
            "fps": arredondar(mov_fps, 1),
            "maeVsCaptura": arredondar(mae_interativo, 3),
        },
        "refino": {
            "convergiu": convergiu,
            "quadros": quadros_refino,
            "tempoSimMs": decorrido_sim_ms,
            "tempoRealMs": arredondar(total_ref_wall_ms, 1),
            "tempoTotalComAtrasoMs": arredondar(total_com_atraso_ms, 1),
            "fps": arredondar(fps_refino, 1),
            "quadroMedianaMs": arredondar(ref_med, 2),
            "quadroP95Ms": arredondar(ref_p95, 2),
            "quadroMaxMs": arredondar(ref_max, 2),
            "economiaFinal": registros.last().map_or(0, |r| r.economia),
            "maeQuadro0": arredondar(mae_quadro0, 3),
            "mae1s": mae_1s.map(|(_, _, _, m)| arredondar(m, 3)),
            "maeConvergido": arredondar(mae_convergido, 3),
            "limiarImagemBoaMae": arredondar(limiar_boa, 3),
            "primeiraImagemBoaSimMs": boa.map(|(_, s, _, _)| s),
            "primeiraImagemBoaRealMs": boa.map(|(_, _, r, _)| arredondar(r, 1)),
            "quadrosEmConvergido": quadros_em_convergido,
            "ultimoEstagio": registros.last().map_or(0, |r| r.estagio),
        }
    })
}

fn main() {
    let args = ler_args();
    let raiz = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let settings: RenderSettings =
        serde_json::from_str(include_str!("../../../../tests/render/contract/fixtures/settings.default.json")).expect("settings.default.json");

    let g_probe = FrameGraph::new(64, 48).expect("GPU probe");
    let adapter = g_probe.adapter().clone();
    drop(g_probe);

    println!(
        "refino_bench @ {LARGURA}×{ALTURA} [{}] em {} ({}, {})",
        if args.com_readback { "async-readback" } else { "nativo-sem-readback" },
        adapter.name,
        adapter.backend,
        adapter.device_type
    );

    let v1 = medir_cena(
        "REF-praca-v1",
        &raiz.join("tests/render/reference/scenes/REF-praca-v1.json"),
        &settings,
        args.max_s,
        args.com_readback,
    );
    let heavy = medir_cena(
        "REF-praca-heavy",
        &raiz.join("tests/render/reference/scenes/REF-praca-heavy.json"),
        &settings,
        args.max_s,
        args.com_readback,
    );

    let out = json!({
        "modo": if args.com_readback { "async-readback" } else { "nativo-sem-readback" },
        "resolucao": [LARGURA, ALTURA],
        "adaptador": {
            "nome": adapter.name,
            "backend": adapter.backend,
            "tipo": adapter.device_type,
        },
        "cenas": [v1, heavy],
    });
    std::fs::write(&args.saida, serde_json::to_string_pretty(&out).unwrap()).expect("gravar JSON");
    println!("json: {}", args.saida.display());
}
