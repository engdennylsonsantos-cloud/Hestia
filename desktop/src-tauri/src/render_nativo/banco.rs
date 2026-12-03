//! Bancada manual da prévia nativa (0.2.8, F1): abre o app de verdade, sobe o render no processo,
//! envia uma cena exportada pelo protocolo 1.2 (como a interface faz) e mede fps, tempo de quadro,
//! convergência, CPU, RAM e VRAM com a janela filha desenhando.
//!
//! **Uso (precisa de GPU e de X11):**
//! `HESTIA_RENDER_NATIVO=1 HESTIA_NATIVO_BANCO=<pasta com cena.json/settings.json/camera.json> \
//!  cargo run --features render-nativo` (pasta exportada pelo vitest, a mesma do `banco_previa`).
//! `HESTIA_NATIVO_BANCO_SAIDA=<pasta>` recebe `nativo-banco.json` (padrão: pasta temporária) e
//! `HESTIA_NATIVO_BANCO_FOTO=1` tira capturas da tela com Python/Pillow (`ImageGrab`), se existir.
//! O app fecha sozinho ao terminar.

use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Listener, Manager};
use tungstenite::client::IntoClientRequest;
use tungstenite::http::HeaderValue;
use tungstenite::stream::MaybeTlsStream;
use tungstenite::{Message, WebSocket};

use super::ativo::aplicar_rect;
use super::{iniciar_em_processo, RectCss};

type Ws = WebSocket<MaybeTlsStream<TcpStream>>;

/// Câmera a 60 Hz, como a interface.
const HZ_CAMERA: f64 = 60.0;
const ORBITA_MS: f64 = 6_000.0;
const PARADO_MS: f64 = 20_000.0;
const REDIMENSIONA_MS: f64 = 3_000.0;

/// Liga a bancada se `HESTIA_NATIVO_BANCO` aponta para uma pasta exportada. Roda numa thread.
pub fn se_pedido(app: AppHandle) {
    let Some(pasta) = std::env::var_os("HESTIA_NATIVO_BANCO").map(PathBuf::from) else {
        return;
    };
    std::thread::Builder::new()
        .name("hestia-nativo-banco".to_owned())
        .spawn(move || {
            let resultado = executar(&app, &pasta);
            if let Err(erro) = &resultado {
                eprintln!("[banco nativo] ERRO: {erro}");
            }
            super::encerrar();
            app.exit(i32::from(resultado.is_err()));
        })
        .ok();
}

fn ler_json(pasta: &Path, nome: &str) -> Result<Value, String> {
    let texto = std::fs::read_to_string(pasta.join(nome)).map_err(|e| format!("{nome}: {e}"))?;
    serde_json::from_str(&texto).map_err(|e| format!("{nome}: {e}"))
}

fn enviar(ws: &mut Ws, value: &Value) -> Result<(), String> {
    ws.send(Message::text(value.to_string()))
        .map_err(|e| format!("envio: {e}"))
}

fn timeout(ws: &mut Ws, ms: u64) {
    if let MaybeTlsStream::Plain(s) = ws.get_ref() {
        let _ = s.set_read_timeout(Some(Duration::from_millis(ms)));
    }
}

/// `ping` -> `pong` e `ack` de toda mensagem numerada, como a interface; devolve o JSON lido.
fn ler_e_responder(ws: &mut Ws) -> Result<Option<Value>, String> {
    match ws.read() {
        Ok(Message::Text(t)) => {
            let v: Value = serde_json::from_str(&t).map_err(|e| format!("JSON no fio: {e}"))?;
            if v["t"] == "ping" {
                enviar(ws, &json!({ "t": "pong", "n": v["n"] }))?;
            }
            if let Some(seq) = v["seq"].as_u64() {
                if v["t"] != "ack" && v["t"] != "pong" {
                    enviar(ws, &json!({ "t": "ack", "ack": seq }))?;
                }
            }
            Ok(Some(v))
        }
        Ok(Message::Close(f)) => Err(format!("render fechou: {f:?}")),
        Ok(_) => Ok(None),
        Err(tungstenite::Error::Io(e))
            if matches!(
                e.kind(),
                std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut
            ) =>
        {
            Ok(None)
        }
        Err(e) => Err(format!("fio: {e}")),
    }
}

fn esperar_ack(ws: &mut Ws, seq: u32) -> Result<(), String> {
    let limite = Instant::now() + Duration::from_secs(60);
    while Instant::now() < limite {
        if let Some(v) = ler_e_responder(ws)? {
            if v["ack"].as_u64() == Some(u64::from(seq)) {
                return Ok(());
            }
            if v["t"] == "error" {
                return Err(format!("render recusou seq {seq}: {v}"));
            }
        }
    }
    Err(format!("ack {seq} não chegou em 60 s"))
}

/// Rotação de `v` em torno de `eixo` (Rodrigues).
fn girar(v: [f64; 3], eixo: [f64; 3], ang: f64) -> [f64; 3] {
    let n = (eixo[0] * eixo[0] + eixo[1] * eixo[1] + eixo[2] * eixo[2])
        .sqrt()
        .max(1e-9);
    let k = [eixo[0] / n, eixo[1] / n, eixo[2] / n];
    let (s, c) = ang.sin_cos();
    let kv = [
        k[1] * v[2] - k[2] * v[1],
        k[2] * v[0] - k[0] * v[2],
        k[0] * v[1] - k[1] * v[0],
    ];
    let kd = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
    [
        v[0] * c + kv[0] * s + k[0] * kd * (1.0 - c),
        v[1] * c + kv[1] * s + k[1] * kd * (1.0 - c),
        v[2] * c + kv[2] * s + k[2] * kd * (1.0 - c),
    ]
}

fn v3(v: &Value) -> [f64; 3] {
    [
        v["x"].as_f64().unwrap_or(0.0),
        v["y"].as_f64().unwrap_or(0.0),
        v["z"].as_f64().unwrap_or(0.0),
    ]
}

fn cpu_ticks() -> u64 {
    std::fs::read_to_string("/proc/self/stat")
        .ok()
        .and_then(|s| {
            let resto = s.rsplit_once(')')?.1.to_owned();
            let campos: Vec<&str> = resto.split_whitespace().collect();
            Some(campos.get(11)?.parse::<u64>().ok()? + campos.get(12)?.parse::<u64>().ok()?)
        })
        .unwrap_or(0)
}

fn rss_mib() -> f64 {
    std::fs::read_to_string("/proc/self/statm")
        .ok()
        .and_then(|s| s.split_whitespace().nth(1)?.parse::<f64>().ok())
        .map_or(0.0, |paginas| paginas * 4.0 / 1024.0)
}

fn vram_mib() -> Option<f64> {
    for entrada in std::fs::read_dir("/sys/class/drm").ok()?.flatten() {
        let caminho = entrada.path().join("device/mem_info_vram_used");
        if let Ok(texto) = std::fs::read_to_string(caminho) {
            return Some(texto.trim().parse::<f64>().ok()? / 1_048_576.0);
        }
    }
    None
}

fn mediana(v: &mut [f64]) -> Option<f64> {
    if v.is_empty() {
        return None;
    }
    v.sort_by(f64::total_cmp);
    Some(v[v.len() / 2])
}

fn arredonda(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

#[derive(Clone)]
struct Evento {
    t_ms: f64,
    nome: &'static str,
    dados: Value,
}

/// Resume os eventos `render:stats` de uma fase.
fn resumo_fase(eventos: &[Evento], de_ms: f64, ate_ms: f64) -> Value {
    let stats: Vec<&Evento> = eventos
        .iter()
        .filter(|e| e.nome == "stats" && e.t_ms >= de_ms && e.t_ms < ate_ms)
        .collect();
    let mut fps: Vec<f64> = stats
        .iter()
        .filter_map(|e| e.dados["fps"].as_f64())
        .collect();
    let mut quadro: Vec<f64> = stats
        .iter()
        .filter_map(|e| e.dados["frameMs"].as_f64())
        .collect();
    let mut gpu: Vec<f64> = stats
        .iter()
        .filter_map(|e| e.dados["gpuMs"].as_f64())
        .collect();
    let escala: Vec<f64> = stats
        .iter()
        .filter_map(|e| e.dados["renderScale"].as_f64())
        .collect();
    json!({
        "janelas_stats": stats.len(),
        "fps_mediana": mediana(&mut fps).map(arredonda),
        "fps_min": fps.first().copied().map(arredonda),
        "fps_max": fps.last().copied().map(arredonda),
        "frame_ms_mediana": mediana(&mut quadro).map(arredonda),
        "frame_ms_max": quadro.last().copied().map(arredonda),
        "gpu_ms_mediana": mediana(&mut gpu).map(arredonda),
        "escala_render_media": (!escala.is_empty()).then(|| arredonda(escala.iter().sum::<f64>() / escala.len() as f64)),
        "tamanho": stats.last().map(|e| json!([e.dados["width"], e.dados["height"]])),
    })
}

fn foto(destino: &Path, nome: &str) -> Option<String> {
    std::env::var_os("HESTIA_NATIVO_BANCO_FOTO")?;
    let caminho = destino.join(format!("{nome}.png"));
    let ok = std::process::Command::new("python3")
        .args([
            "-I",
            "-c",
            "import sys; from PIL import ImageGrab; ImageGrab.grab().save(sys.argv[1])",
        ])
        .arg(&caminho)
        .status()
        .is_ok_and(|s| s.success());
    ok.then(|| caminho.display().to_string())
}

fn executar(app: &AppHandle, pasta: &Path) -> Result<(), String> {
    let saida = std::env::var_os("HESTIA_NATIVO_BANCO_SAIDA")
        .map_or_else(std::env::temp_dir, PathBuf::from);
    let _ = std::fs::create_dir_all(&saida);
    let snapshot = ler_json(pasta, "cena.json")?
        .get("snapshot")
        .cloned()
        .ok_or("cena.json sem `snapshot`")?;
    let settings = ler_json(pasta, "settings.json")?
        .get("settings")
        .cloned()
        .ok_or("settings.json sem `settings`")?;
    let camera0 = ler_json(pasta, "camera.json")?
        .get("camera")
        .cloned()
        .ok_or("camera.json sem `camera`")?;
    let contrato = snapshot["contract"]
        .as_str()
        .unwrap_or("render-scene/1.2")
        .to_owned();

    // Eventos do render, com o relógio da bancada.
    let inicio = Instant::now();
    let eventos: Arc<Mutex<Vec<Evento>>> = Arc::new(Mutex::new(Vec::new()));
    for (canal, nome) in [("render:state", "state"), ("render:stats", "stats")] {
        let eventos = Arc::clone(&eventos);
        app.listen(canal, move |ev| {
            if let Ok(dados) = serde_json::from_str::<Value>(ev.payload()) {
                eventos.lock().unwrap().push(Evento {
                    t_ms: inicio.elapsed().as_secs_f64() * 1_000.0,
                    nome,
                    dados,
                });
            }
        });
    }

    // Retângulo da imagem: a janela menos um painel de 240 px à esquerda e 200 à direita (CSS).
    std::thread::sleep(Duration::from_millis(1_500));
    let janela = app.get_webview_window("main").ok_or("sem janela main")?;
    let escala = janela.scale_factor().map_err(|e| e.to_string())?;
    let tam = janela.inner_size().map_err(|e| e.to_string())?;
    let (largura, altura) = (
        f64::from(tam.width) / escala,
        f64::from(tam.height) / escala,
    );
    let rect = |largura_img: f64| RectCss {
        x: 240.0,
        y: 40.0,
        width: largura_img,
        height: altura - 70.0,
        scale: escala,
        visible: true,
        occluders: Vec::new(),
    };
    let largura_img = largura - 440.0;
    aplicar_rect(rect(largura_img));
    let vram_antes = vram_mib();
    let rss_antes = rss_mib();

    let token = saida.join("nativo-banco-token");
    let porta = iniciar_em_processo(app, token, vec!["tauri://localhost".to_owned()], true)?;
    // O retângulo já existia: reaplica para o apresentador recém-criado (também cobre a ordem inversa).
    aplicar_rect(rect(largura_img));

    // Conexão e sessão, como a interface.
    let mut pedido = format!("ws://127.0.0.1:{porta}/")
        .into_client_request()
        .map_err(|e| e.to_string())?;
    pedido
        .headers_mut()
        .insert("Origin", HeaderValue::from_static("tauri://localhost"));
    let (mut ws, _) = tungstenite::connect(pedido).map_err(|e| format!("handshake: {e}"))?;
    timeout(&mut ws, 20_000);
    let hello = loop {
        if let Some(v) = ler_e_responder(&mut ws)? {
            break v;
        }
    };
    if hello["t"] != "hello" {
        return Err(format!("primeira mensagem não é hello: {hello}"));
    }
    let previa_anunciada = hello["render"]["preview"].clone();
    enviar(
        &mut ws,
        &json!({
            "t": "welcome", "seq": 1, "protocol": "1.2", "api": "1.0", "sessionId": "s_banco_nativo",
            "granted": ["scene.read", "events.subscribe", "camera.read", "camera.write", "render.control"],
            "denied": [], "heartbeatMs": 5000, "cameraMode": "follow-hestia",
            "render": { "contract": contrato, "sceneRevision": 1, "settingsRev": 1, "outputRoots": [saida.display().to_string()], "preview": "none" },
            "resumed": false
        }),
    )?;
    esperar_ack(&mut ws, 1)?;
    enviar(
        &mut ws,
        &json!({ "t": "scene.snapshot", "seq": 2, "snapshot": snapshot }),
    )?;
    esperar_ack(&mut ws, 2)?;
    enviar(
        &mut ws,
        &json!({ "t": "render.settings.set", "seq": 3, "settingsRev": 1, "settings": settings }),
    )?;
    esperar_ack(&mut ws, 3)?;
    timeout(&mut ws, 2);

    let mut seq = 3_u32;
    let mut camera_rev = 0_u32;
    let mut mandar_camera = |ws: &mut Ws, camera: &Value| -> Result<(), String> {
        seq += 1;
        camera_rev += 1;
        enviar(
            ws,
            &json!({ "t": "camera.update", "seq": seq, "cameraRev": camera_rev, "origin": "hestia", "camera": camera }),
        )
    };
    let t_camera0 = inicio.elapsed().as_secs_f64() * 1_000.0;
    mandar_camera(&mut ws, &camera0)?;

    // Roteiro: abertura (até o 1º quadro apresentado), órbita, parado, janela redimensionando.
    let pos0 = v3(&camera0["position"]);
    let alvo = v3(&camera0["target"]);
    let up = v3(&camera0["up"]);
    let offset0 = [pos0[0] - alvo[0], pos0[1] - alvo[1], pos0[2] - alvo[2]];
    let camera_em = |ang: f64| {
        let o = girar(offset0, up, ang);
        let mut c = camera0.clone();
        c["position"] = json!({ "x": alvo[0] + o[0], "y": alvo[1] + o[1], "z": alvo[2] + o[2] });
        c
    };
    let mut bombear =
        |ws: &mut Ws, ms: f64, cam: &mut dyn FnMut(f64) -> Option<Value>| -> Result<(), String> {
            let t0 = Instant::now();
            let mut prox = 0.0;
            while t0.elapsed().as_secs_f64() * 1_000.0 < ms {
                let dec = t0.elapsed().as_secs_f64() * 1_000.0;
                if dec >= prox {
                    if let Some(c) = cam(dec) {
                        mandar_camera(ws, &c)?;
                    }
                    prox = dec + 1_000.0 / HZ_CAMERA;
                }
                ler_e_responder(ws)?;
            }
            Ok(())
        };

    // Abertura: espera o primeiro `render:state` (primeiro quadro na janela).
    let limite = Instant::now() + Duration::from_secs(90);
    let primeiro_ms = loop {
        ler_e_responder(&mut ws)?;
        if let Some(e) = eventos.lock().unwrap().iter().find(|e| e.nome == "state") {
            break e.t_ms - t_camera0;
        }
        if Instant::now() > limite {
            return Err("nenhum quadro apresentado em 90 s (veja o log do render)".to_owned());
        }
    };
    let fotos_pos_abertura = foto(&saida, "1-abertura");

    let t_orbita = inicio.elapsed().as_secs_f64() * 1_000.0;
    bombear(&mut ws, ORBITA_MS, &mut |dec| {
        Some(camera_em(std::f64::consts::TAU * dec / ORBITA_MS))
    })?;
    let t_parado = inicio.elapsed().as_secs_f64() * 1_000.0;
    let ticks0 = cpu_ticks();
    let mut ultima = camera_em(std::f64::consts::TAU);
    ultima["cameraRev"] = json!(0);
    bombear(&mut ws, 300.0, &mut |_| None)?;
    bombear(&mut ws, PARADO_MS, &mut |_| None)?;
    let t_fim_parado = inicio.elapsed().as_secs_f64() * 1_000.0;
    let ticks1 = cpu_ticks();
    let foto_parado = foto(&saida, "2-parado");

    // Última janela de 3 s do parado: se convergiu, a GPU está em repouso.
    // Repouso: duas janelas de 5 s depois de parado. A primeira ainda pode ter quadros do teto de
    // convergência da prévia (W32); na segunda, convergido, a GPU deve estar parada.
    let mut repouso = Vec::new();
    for _ in 0..2 {
        let t_ini = inicio.elapsed().as_secs_f64() * 1_000.0;
        let a = cpu_ticks();
        bombear(&mut ws, 5_000.0, &mut |_| None)?;
        let t_fim = inicio.elapsed().as_secs_f64() * 1_000.0;
        let cpu = (cpu_ticks() - a) as f64 / 100.0 / ((t_fim - t_ini) / 1_000.0) * 100.0;
        let n = eventos
            .lock()
            .unwrap()
            .iter()
            .filter(|e| e.nome == "stats" && e.t_ms >= t_ini && e.t_ms < t_fim)
            .count();
        repouso.push(json!({ "cpu_pct_app": arredonda(cpu), "janelas_stats": n }));
    }
    let t_rep1 = inicio.elapsed().as_secs_f64() * 1_000.0;
    let t_resize = t_rep1;
    let ticks_r0 = cpu_ticks();
    {
        let t0 = Instant::now();
        let mut ultimo_envio = 0.0;
        while t0.elapsed().as_secs_f64() * 1_000.0 < REDIMENSIONA_MS {
            let dec = t0.elapsed().as_secs_f64() * 1_000.0;
            if dec - ultimo_envio >= 16.0 {
                let fase = (dec / REDIMENSIONA_MS * std::f64::consts::TAU * 2.0).sin() * 0.5 + 0.5;
                aplicar_rect(rect(largura_img * (0.55 + 0.45 * fase)));
                ultimo_envio = dec;
            }
            ler_e_responder(&mut ws)?;
        }
    }
    let t_fim_resize = inicio.elapsed().as_secs_f64() * 1_000.0;
    let ticks_r1 = cpu_ticks();
    aplicar_rect(rect(largura_img));
    bombear(&mut ws, 1_500.0, &mut |_| None)?;
    let foto_final = foto(&saida, "3-depois-do-resize");

    let eventos = eventos.lock().unwrap().clone();
    let estados: Vec<Value> = eventos
        .iter()
        .filter(|e| e.nome == "state")
        .map(|e| json!({ "t_ms": arredonda(e.t_ms - t_camera0), "mode": e.dados["mode"], "samples": e.dados["samples"], "target": e.dados["targetSamples"] }))
        .collect();
    let convergiu_ms = eventos
        .iter()
        .find(|e| e.nome == "state" && e.dados["mode"] == "converged" && e.t_ms > t_parado)
        .map(|e| arredonda(e.t_ms - t_parado));
    let resultado = json!({
        "data": "2026-12-02",
        "janela_css": [arredonda(largura), arredonda(altura)],
        "escala": escala,
        "imagem_css": [arredonda(largura_img), arredonda(altura - 70.0)],
        "previa_anunciada_no_hello": previa_anunciada,
        "primeiro_quadro_ms_desde_camera": arredonda(primeiro_ms),
        "orbita": resumo_fase(&eventos, t_orbita, t_parado),
        "parado": resumo_fase(&eventos, t_parado, t_fim_parado),
        "redimensionando": resumo_fase(&eventos, t_resize, t_fim_resize),
        "convergiu_depois_de_ms": convergiu_ms,
        "cpu_pct_app_parado_total": arredonda((ticks1 - ticks0) as f64 / 100.0 / ((t_fim_parado - t_parado) / 1_000.0) * 100.0),
        // Janelas de `render.stats` por janela de repouso: 0 = nenhum quadro apresentado (GPU parada).
        "repouso_5s_e_5s": repouso,
        "cpu_pct_app_redimensionando": arredonda((ticks_r1 - ticks_r0) as f64 / 100.0 / ((t_fim_resize - t_resize) / 1_000.0) * 100.0),
        "rss_app_mib": { "antes": arredonda(rss_antes), "depois": arredonda(rss_mib()) },
        "vram_usada_mib": { "antes": vram_antes.map(arredonda), "depois": vram_mib().map(arredonda) },
        "transicoes_de_estado": estados,
        "fotos": [fotos_pos_abertura, foto_parado, foto_final],
    });
    let texto = serde_json::to_string_pretty(&resultado).map_err(|e| e.to_string())?;
    let destino = saida.join("nativo-banco.json");
    std::fs::write(&destino, &texto).map_err(|e| format!("{}: {e}", destino.display()))?;
    eprintln!("[banco nativo] resultado em {}\n{texto}", destino.display());
    let _ = ws.close(None);
    Ok(())
}
