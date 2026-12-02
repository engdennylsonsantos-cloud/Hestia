//! Testes de regressão da frente `g-host-sinal`:
//! 1) Reconexão com sessão em `Preview` retida: o sidecar **não** abre prévia nem envia
//!    `render.prepare.stage`/quadros antes da prova `auth`/`auth.ok` (corrige loop de `auth_timeout`).
//! 2) Controle de fluxo WS (`preview.ack`): o sidecar limita quadros em voo por `preview.ack` e
//!    continua atendendo `ping`/`pong` sem saturar o socket.

mod common;

use std::io::{BufRead, BufReader};
use std::net::TcpStream;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use render_service::auth;
use render_service::frame_graph::FrameGraph;
use render_service::preview::ws;
use serde_json::{json, Value};
use tungstenite::client::IntoClientRequest;
use tungstenite::http::HeaderValue;
use tungstenite::stream::MaybeTlsStream;
use tungstenite::{Message, WebSocket};

type Ws = WebSocket<MaybeTlsStream<TcpStream>>;

fn gpu_available(teste: &str) -> bool {
    static AVAILABLE: std::sync::OnceLock<Result<(), String>> = std::sync::OnceLock::new();
    match AVAILABLE.get_or_init(|| FrameGraph::new(64, 48).map(|_| ()).map_err(|e| e.to_string())) {
        Ok(()) => true,
        Err(error) => {
            eprintln!("reconexao_auth_sinal ({teste}): teste ignorado — sem GPU/wgpu ({error})");
            false
        }
    }
}

struct Sidecar {
    child: Child,
    stdout: Arc<Mutex<Vec<String>>>,
    token_path: PathBuf,
    dir: PathBuf,
    ready: Option<Value>,
}

impl Sidecar {
    fn start(nome: &str, envs: &[(&str, &str)]) -> Self {
        let dir = std::env::temp_dir().join(format!("hestia-host-sinal-{nome}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let token_path = dir.join("token");
        let log_path = dir.join("sidecar.log");
        let mut command = Command::new(env!("CARGO_BIN_EXE_hestia-renderer"));
        command
            .arg("--port")
            .arg("0")
            .arg("--token-file")
            .arg(&token_path)
            .arg("--log-file")
            .arg(&log_path)
            .arg("--log-level")
            .arg("info")
            .envs(envs.iter().copied())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        let mut child = command.spawn().expect("binário hestia-renderer");
        let stdout = Arc::new(Mutex::new(Vec::new()));
        let out = Arc::clone(&stdout);
        let mut out_pipe = child.stdout.take().unwrap();
        std::thread::spawn(move || {
            for line in BufReader::new(&mut out_pipe).lines().map_while(Result::ok) {
                out.lock().unwrap().push(line);
            }
        });
        let mut sidecar = Self {
            child,
            stdout,
            token_path,
            dir,
            ready: None,
        };
        sidecar.wait_ready();
        sidecar
    }

    fn wait_ready(&mut self) -> Value {
        let deadline = Instant::now() + Duration::from_secs(10);
        loop {
            if let Some(ready) = &self.ready {
                return ready.clone();
            }
            let lines = self.stdout.lock().unwrap().clone();
            if let Some(ready) = lines.iter().find_map(|line| {
                let value: Value = serde_json::from_str(line).ok()?;
                (value["t"] == "ready").then_some(value)
            }) {
                self.ready = Some(ready.clone());
                return ready;
            }
            if let Some(status) = self.child.try_wait().unwrap() {
                panic!("sidecar saiu antes do ready ({status}): {lines:?}");
            }
            assert!(Instant::now() < deadline, "sem ready em 10 s: {lines:?}");
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    fn port(&mut self) -> u16 {
        u16::try_from(self.wait_ready()["port"].as_u64().expect("porta no ready")).unwrap()
    }

    fn token(&self) -> String {
        std::fs::read_to_string(&self.token_path)
            .expect("token gerado")
            .trim()
            .to_owned()
    }

    fn connect(&mut self) -> Ws {
        let port = self.port();
        let mut request = format!("ws://127.0.0.1:{port}/").into_client_request().unwrap();
        request.headers_mut().insert("Origin", HeaderValue::from_static("tauri://localhost"));
        let (ws, _) = tungstenite::connect(request).unwrap();
        if let MaybeTlsStream::Plain(stream) = ws.get_ref() {
            let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
        }
        ws
    }
}

impl Drop for Sidecar {
    fn drop(&mut self) {
        if self.child.try_wait().ok().flatten().is_none() {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn ack_numbered(ws: &mut Ws, value: &Value) {
    if let Some(seq) = value["seq"].as_u64().and_then(|n| u32::try_from(n).ok()) {
        let _ = ws.send(Message::text(json!({ "t": "ack", "ack": seq }).to_string()));
    }
}

fn set_read_timeout(ws: &Ws, ms: u64) {
    if let MaybeTlsStream::Plain(stream) = ws.get_ref() {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(ms)));
    }
}

fn recv_json(ws: &mut Ws) -> Value {
    loop {
        match ws.read().expect("ws read") {
            Message::Text(txt) => {
                let v: Value = serde_json::from_str(&txt).expect("JSON");
                ack_numbered(ws, &v);
                return v;
            }
            Message::Binary(bytes) if ws::is_preview_frame(&bytes) => continue,
            Message::Close(c) => panic!("ws fechado: {c:?}"),
            _ => {}
        }
    }
}

fn wait_ack(ws: &mut Ws, expected_seq: u32) {
    let deadline = Instant::now() + Duration::from_secs(10);
    set_read_timeout(ws, 100);
    while Instant::now() < deadline {
        match ws.read() {
            Ok(Message::Text(txt)) => {
                let v: Value = serde_json::from_str(&txt).expect("JSON");
                ack_numbered(ws, &v);
                if v["t"] == "ack" && v["ack"] == expected_seq {
                    return;
                }
            }
            Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => {}
            Ok(Message::Close(c)) => panic!("ws fechado antes do ack {expected_seq}: {c:?}"),
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(e) => panic!("erro aguardando ack {expected_seq}: {e}"),
        }
    }
    panic!("timeout aguardando ack {expected_seq}");
}

fn read_hello(ws: &mut Ws) -> Value {
    let hello = recv_json(ws);
    assert_eq!(hello["t"], "hello", "esperava hello, recebi {hello}");
    hello
}

fn authenticate(ws: &mut Ws, token: &str, nonce_plugin: &str) {
    let nonce_host = auth::novo_nonce();
    let proof = auth::prova(token, "hestia-host", nonce_plugin, &nonce_host);
    ws.send(Message::text(json!({ "t": "auth", "nonce": nonce_host, "proof": proof }).to_string()))
        .unwrap();
    let deadline = Instant::now() + Duration::from_secs(5);
    set_read_timeout(ws, 100);
    while Instant::now() < deadline {
        match ws.read() {
            Ok(Message::Text(txt)) => {
                let v: Value = serde_json::from_str(&txt).expect("JSON");
                ack_numbered(ws, &v);
                if v["t"] == "auth.ok" {
                    return;
                }
                if v["t"] == "error" {
                    panic!("auth retornou erro inesperado: {v}");
                }
            }
            Ok(Message::Binary(bytes)) => {
                panic!("quadro binário não pode sair antes de auth.ok ({} bytes)", bytes.len());
            }
            Ok(Message::Close(c)) => panic!("socket fechou antes de auth.ok: {c:?}"),
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(e) => panic!("erro ws durante auth: {e}"),
        }
    }
    panic!("timeout esperando auth.ok");
}

fn setup_preview_scene(ws: &mut Ws, seq: &mut u32, session_id: &str) {
    let (arrays, mut groups) = common::quad_arrays();
    if let Some(group) = groups.first_mut() {
        group.material_id = Some("m_piso".to_owned());
    }
    let ent = common::inline_mesh_entity("piso_recon", arrays, groups);
    let mut snap = common::empty_snapshot(1);
    snap.entities = vec![ent];
    snap.materials = vec![common::material("m_piso")];
    snap.scene_hash = render_core::scene::SceneHash::sha256(render_core::scene_hash(&snap));
    let snapshot = serde_json::to_value(&snap).unwrap();
    let settings = render_core::settings::RenderSettings::default().to_wire_value();
    let camera = json!({
        "projection": "perspective",
        "position": {"x": 4.0, "y": -4.0, "z": 2.5},
        "target": {"x": 0.5, "y": 0.5, "z": 0.0},
        "up": {"x": 0.0, "y": 0.0, "z": 1.0},
        "fovY": 0.8726646259971648,
        "orthoHeight": 0.0,
        "near": 0.1,
        "far": 1000.0
    });

    let s1 = *seq;
    *seq += 1;
    ws.send(Message::text(
        json!({
            "t": "welcome",
            "seq": s1,
            "protocol": "1.2",
            "api": "1.0",
            "sessionId": session_id,
            "granted": ["scene.read", "events.subscribe", "camera.read", "camera.write", "render.control", "render.still"],
            "denied": [],
            "heartbeatMs": 5000,
            "cameraMode": "follow-hestia",
            "render": {
                "contract": "render-scene/1.2",
                "sceneRevision": 1,
                "settingsRev": 1,
                "outputRoots": [std::env::temp_dir().display().to_string()],
                "preview": "ws"
            },
            "resumed": false
        })
        .to_string(),
    ))
    .unwrap();
    wait_ack(ws, s1);

    let s2 = *seq;
    *seq += 1;
    ws.send(Message::text(json!({ "t": "scene.snapshot", "seq": s2, "snapshot": snapshot }).to_string())).unwrap();
    wait_ack(ws, s2);

    let s3 = *seq;
    *seq += 1;
    ws.send(Message::text(
        json!({ "t": "render.settings.set", "seq": s3, "settingsRev": 1, "settings": settings }).to_string(),
    ))
    .unwrap();
    wait_ack(ws, s3);

    let s4 = *seq;
    *seq += 1;
    ws.send(Message::text(
        json!({ "t": "camera.update", "seq": s4, "cameraRev": 1, "origin": "hestia", "camera": camera }).to_string(),
    ))
    .unwrap();
    wait_ack(ws, s4);
}

fn wait_preview_frame(ws: &mut Ws, timeout: Duration) -> Vec<u8> {
    let deadline = Instant::now() + timeout;
    set_read_timeout(ws, 40);
    while Instant::now() < deadline {
        match ws.read() {
            Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => return bytes.to_vec(),
            Ok(Message::Text(txt)) => {
                if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                    ack_numbered(ws, &v);
                }
            }
            Ok(Message::Close(c)) => panic!("ws fechou esperando prévia: {c:?}"),
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(e) => panic!("erro ws esperando prévia: {e}"),
        }
    }
    panic!("timeout esperando frame binário da prévia");
}

#[test]
fn reconexao_em_fase_preview_nao_envia_quadros_nem_estagios_antes_de_auth() {
    if !gpu_available("reconexao_em_fase_preview_nao_envia_quadros_nem_estagios_antes_de_auth") {
        return;
    }
    let mut sidecar = Sidecar::start("reconn-pre-auth", &[("HESTIA_PREVIEW", "ws")]);
    let mut ws1 = sidecar.connect();
    let hello1 = read_hello(&mut ws1);
    let token = sidecar.token();
    authenticate(&mut ws1, &token, hello1["auth"]["nonce"].as_str().unwrap());

    let mut seq = 1;
    setup_preview_scene(&mut ws1, &mut seq, "sessao-reconn-1");
    let _frame1 = wait_preview_frame(&mut ws1, Duration::from_secs(10));

    // Derruba abruptamente o TCP mantendo o processo vivo (fase `Preview` retida).
    drop(ws1);
    std::thread::sleep(Duration::from_millis(80));

    let mut ws2 = sidecar.connect();
    let hello2 = read_hello(&mut ws2);
    let nonce2 = hello2["auth"]["nonce"].as_str().unwrap().to_owned();

    // Segura o `auth` por 400 ms: antes da correção, o sidecar começava `render_preview` aqui,
    // mandando `render.prepare.stage` + 8 MB binários e causando `auth_timeout` em loop.
    set_read_timeout(&mut ws2, 40);
    let hold_until = Instant::now() + Duration::from_millis(400);
    while Instant::now() < hold_until {
        match ws2.read() {
            Ok(Message::Text(txt)) => {
                panic!("nenhuma mensagem de texto deveria sair antes de auth: {txt}");
            }
            Ok(Message::Binary(bytes)) => {
                panic!("nenhum quadro binário deveria sair antes de auth ({} B)", bytes.len());
            }
            Ok(Message::Close(c)) => panic!("conexão fechou antes do auth com < 400ms: {c:?}"),
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(e) => panic!("erro ws pré-auth: {e}"),
        }
    }

    // Envia auth válido: deve autenticar de primeira sem `auth_timeout`.
    authenticate(&mut ws2, &token, &nonce2);

    // Reabre sessão limpa via welcome + snapshot + settings + camera e garante novo quadro de prévia.
    let mut seq2 = 1;
    setup_preview_scene(&mut ws2, &mut seq2, "sessao-reconn-2");

    let _frame2 = wait_preview_frame(&mut ws2, Duration::from_secs(10));
    let _ = ws2.send(Message::text(json!({ "t": "bye", "reason": "test_done" }).to_string()));
}

#[test]
fn controle_de_fluxo_preview_ack_limita_quadros_em_voo() {
    if !gpu_available("controle_de_fluxo_preview_ack_limita_quadros_em_voo") {
        return;
    }
    let mut sidecar = Sidecar::start("ws-flow", &[("HESTIA_PREVIEW", "ws")]);
    let mut ws = sidecar.connect();
    let hello = read_hello(&mut ws);
    let token = sidecar.token();
    authenticate(&mut ws, &token, hello["auth"]["nonce"].as_str().unwrap());

    let mut seq = 1;
    setup_preview_scene(&mut ws, &mut seq, "sessao-flow");
    let _frame1 = wait_preview_frame(&mut ws, Duration::from_secs(10));

    // Ativa controle cooperativo de fluxo (`preview.ack` com `n=1`).
    ws.send(Message::text(json!({ "t": "preview.ack", "n": 1 }).to_string())).unwrap();

    // Dispara 8 mudanças de câmera contínuas SEM enviar novos `preview.ack`.
    for i in 2..=9_u32 {
        let angle = f64::from(i) * 0.25;
        let cam = json!({
            "projection": "perspective",
            "position": {"x": 4.0 * angle.cos(), "y": -4.0 * angle.sin(), "z": 2.5},
            "target": {"x": 0.5, "y": 0.5, "z": 0.0},
            "up": {"x": 0.0, "y": 0.0, "z": 1.0},
            "fovY": 0.8726646259971648,
            "orthoHeight": 0.0,
            "near": 0.1,
            "far": 1000.0
        });
        ws.send(Message::text(
            json!({ "t": "camera.update", "seq": seq, "cameraRev": i, "origin": "hestia", "camera": cam }).to_string(),
        ))
        .unwrap();
        seq += 1;
        std::thread::sleep(Duration::from_millis(35));
    }

    // Drena por 600 ms: com crédito máx = 2 em voo, não pode despejar > 3 quadros extras sem novos acks.
    set_read_timeout(&mut ws, 40);
    let until = Instant::now() + Duration::from_millis(600);
    let mut extra_frames = 0_u32;
    while Instant::now() < until {
        match ws.read() {
            Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => extra_frames += 1,
            Ok(Message::Text(txt)) => {
                if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                    ack_numbered(&mut ws, &v);
                }
            }
            Ok(Message::Close(c)) => panic!("ws fechou durante backpressure: {c:?}"),
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(e) => panic!("erro ws backpressure: {e}"),
        }
    }
    assert!(
        extra_frames <= 2,
        "sem novos preview.ack, sidecar deveria limitar a <=2 quadros em voo, mas enviou {extra_frames}"
    );

    // Continua respondendo ping/pong imediatamente mesmo sob retenção de quadros.
    ws.send(Message::text(json!({ "t": "ping", "n": 99 }).to_string())).unwrap();
    let deadline = Instant::now() + Duration::from_secs(2);
    let mut got_pong = false;
    while Instant::now() < deadline {
        match ws.read() {
            Ok(Message::Text(txt)) => {
                if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                    ack_numbered(&mut ws, &v);
                    if v["t"] == "pong" && v["n"] == 99 {
                        got_pong = true;
                        break;
                    }
                }
            }
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(e) => panic!("erro aguardando pong: {e}"),
        }
    }
    assert!(got_pong, "sidecar não respondeu pong em 2 s");
    let _ = ws.send(Message::text(json!({ "t": "bye", "reason": "test_done" }).to_string()));
}

#[test]
fn abrir_e_fechar_vista_20_vezes_chega_a_previa_todas_as_vezes() {
    if !gpu_available("abrir_e_fechar_vista_20_vezes_chega_a_previa_todas_as_vezes") {
        return;
    }
    let mut sidecar = Sidecar::start("abrir-fechar-20x", &[("HESTIA_PREVIEW", "ws")]);
    let token = sidecar.token();
    let log_path = sidecar.dir.join("sidecar.log");

    for iter in 1..=20_u32 {
        let mut ws = sidecar.connect();
        let hello = read_hello(&mut ws);
        let nonce = hello["auth"]["nonce"].as_str().expect("nonce em hello");
        authenticate(&mut ws, &token, nonce);

        let mut seq = 1;
        setup_preview_scene(&mut ws, &mut seq, &format!("sessao-abre-fecha-{iter}"));
        let frame = wait_preview_frame(&mut ws, Duration::from_secs(10));
        assert!(!frame.is_empty(), "frame vazio na abertura {iter}/20");
        ws.send(Message::text(json!({ "t": "preview.ack", "n": 1 }).to_string()))
            .unwrap();

        if iter == 20 {
            let _ = ws.send(Message::text(json!({ "t": "bye", "reason": "test_done" }).to_string()));
        } else {
            let _ = ws.close(None);
            drop(ws);
            std::thread::sleep(Duration::from_millis(25));
        }
    }

    let log = std::fs::read_to_string(log_path).unwrap_or_default();
    assert!(!log.contains("auth_timeout"), "auth_timeout encontrado nos logs: {log}");
    assert!(!log.contains("heartbeat_timeout"), "heartbeat_timeout encontrado nos logs: {log}");
}

#[test]
fn camera_em_movimento_continuo_com_preview_ack_mantem_heartbeat() {
    if !gpu_available("camera_em_movimento_continuo_com_preview_ack_mantem_heartbeat") {
        return;
    }
    let mut sidecar = Sidecar::start("cam-movimento-hb", &[("HESTIA_PREVIEW", "ws")]);
    let token = sidecar.token();
    let log_path = sidecar.dir.join("sidecar.log");
    let mut ws = sidecar.connect();
    let hello = read_hello(&mut ws);
    authenticate(&mut ws, &token, hello["auth"]["nonce"].as_str().unwrap());

    let mut seq = 1;
    setup_preview_scene(&mut ws, &mut seq, "sessao-cam-movimento");
    let _first = wait_preview_frame(&mut ws, Duration::from_secs(10));
    ws.send(Message::text(json!({ "t": "preview.ack", "n": 1 }).to_string()))
        .unwrap();

    set_read_timeout(&mut ws, 15);
    let started = Instant::now();
    let duration = Duration::from_millis(14_500);
    let mut next_cam_at = started;
    let mut next_ping_at = started + Duration::from_millis(2_500);
    let mut camera_rev = 2_u32;
    let mut ping_n = 1_u64;
    let mut pings_sent = 0_u32;
    let mut frames_received = 1_u64;
    let mut client_pongs = 0_u32;
    let mut server_pings = 0_u32;
    let mut text_types: Vec<String> = Vec::new();

    while Instant::now() < started + duration {
        let now = Instant::now();
        if now >= next_cam_at {
            let angle = f64::from(camera_rev) * 0.08;
            let cam = json!({
                "projection": "perspective",
                "position": {"x": 4.0 * angle.cos(), "y": -4.0 * angle.sin(), "z": 2.5},
                "target": {"x": 0.5, "y": 0.5, "z": 0.0},
                "up": {"x": 0.0, "y": 0.0, "z": 1.0},
                "fovY": 0.8726646259971648,
                "orthoHeight": 0.0,
                "near": 0.1,
                "far": 1000.0
            });
            ws.send(Message::text(
                json!({
                    "t": "camera.update",
                    "seq": seq,
                    "cameraRev": camera_rev,
                    "origin": "hestia",
                    "camera": cam
                })
                .to_string(),
            ))
            .unwrap();
            seq += 1;
            camera_rev += 1;
            next_cam_at = now + Duration::from_millis(33);
        }
        if now >= next_ping_at {
            ws.send(Message::text(json!({ "t": "ping", "n": ping_n }).to_string()))
                .unwrap();
            ping_n += 1;
            pings_sent += 1;
            next_ping_at = now + Duration::from_millis(2_500);
        }

        for _ in 0..8 {
            if Instant::now() >= next_cam_at || Instant::now() >= next_ping_at || Instant::now() >= started + duration {
                break;
            }
            match ws.read() {
                Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => {
                    frames_received += 1;
                    ws.send(Message::text(json!({ "t": "preview.ack", "n": frames_received }).to_string()))
                        .unwrap();
                }
                Ok(Message::Text(txt)) => {
                    if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                        ack_numbered(&mut ws, &v);
                        match v["t"].as_str() {
                            Some("ping") => {
                                server_pings += 1;
                                ws.send(Message::text(json!({ "t": "pong", "n": v["n"] }).to_string()))
                                    .unwrap();
                            }
                            Some("pong") => {
                                client_pongs += 1;
                            }
                            Some("error") => {
                                panic!("erro inesperado durante movimento contínuo da câmera: {v}");
                            }
                            Some(other) => {
                                if text_types.len() < 30 {
                                    text_types.push(format!("{other}:{v}"));
                                }
                            }
                            None => {}
                        }
                    }
                }
                Ok(Message::Close(c)) => panic!("socket fechou durante movimento contínuo da câmera: {c:?}"),
                Ok(_) => {}
                Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => break,
                Err(e) => panic!("erro ws durante movimento contínuo da câmera: {e}"),
            }
        }
    }

    let drain_until = Instant::now() + Duration::from_millis(500);
    while Instant::now() < drain_until {
        match ws.read() {
            Ok(Message::Text(txt)) => {
                if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                    ack_numbered(&mut ws, &v);
                    if v["t"] == "pong" {
                        client_pongs += 1;
                    } else if v["t"] == "ping" {
                        server_pings += 1;
                        ws.send(Message::text(json!({ "t": "pong", "n": v["n"] }).to_string()))
                            .unwrap();
                    }
                }
            }
            Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => {
                frames_received += 1;
                ws.send(Message::text(json!({ "t": "preview.ack", "n": frames_received }).to_string()))
                    .unwrap();
            }
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => break,
            Err(_) => break,
        }
    }

    assert!(pings_sent >= 4, "esperava >=4 pings enviados pelo cliente, enviei {pings_sent}");

    assert!(frames_received >= 20, "esperava >=20 quadros sob movimento contínuo, recebi {frames_received}");
    assert!(
        client_pongs >= 4,
        "esperava >=4 pongs do ping proativo, recebi {client_pongs} (pings_sent={pings_sent}, server_pings={server_pings}, frames={frames_received}, textos={text_types:?})"
    );
    let _ = ws.send(Message::text(json!({ "t": "bye", "reason": "test_done" }).to_string()));
    drop(ws);
    std::thread::sleep(Duration::from_millis(50));

    let log = std::fs::read_to_string(log_path).unwrap_or_default();
    assert!(!log.contains("heartbeat_timeout"), "heartbeat_timeout encontrado nos logs: {log}");
    assert!(!log.contains("auth_timeout"), "auth_timeout encontrado nos logs: {log}");
}
