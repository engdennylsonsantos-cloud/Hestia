//! Testes de integração do sidecar para os critérios R1–R3 (0.2.8).
//!
//! Executa contra o binário real `hestia-renderer` via WebSocket (`HESTIA_PREVIEW=ws`).
//! Variáveis opcionais de bancada:
//! - `HESTIA_SCENE_DIR=<pasta>` contendo `cena.json`, `settings.json`, `camera.json`;
//! - `HESTIA_R1_LIMIT_MS=<ms>` (padrão `1000` para cenas leves/luminárias; `2000` para pesado).

mod common;

use std::io::{BufRead, BufReader};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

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
            eprintln!("progressivo_r1_r3 ({teste}): ignorado — sem GPU/wgpu ({error})");
            false
        }
    }
}

struct Sidecar {
    child: Child,
    stdout: Arc<Mutex<Vec<String>>>,
    log_path: PathBuf,
    dir: PathBuf,
    ready: Option<Value>,
}

impl Sidecar {
    fn start(nome: &str, envs: &[(&str, &str)]) -> Self {
        let dir = std::env::temp_dir().join(format!("hestia-r1r3-{nome}-{}", std::process::id()));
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
            .arg("--no-require-token")
            .envs(envs.iter().copied())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = command.spawn().expect("binário hestia-renderer");
        let stdout = Arc::new(Mutex::new(Vec::new()));
        let out = Arc::clone(&stdout);
        let mut out_pipe = child.stdout.take().unwrap();
        let mut err_pipe = child.stderr.take().unwrap();
        std::thread::spawn(move || {
            let reader = BufReader::new(&mut out_pipe);
            for line in reader.lines().map_while(Result::ok) {
                out.lock().unwrap().push(line);
            }
        });
        std::thread::spawn(move || {
            let reader = BufReader::new(&mut err_pipe);
            for _ in reader.lines().map_while(Result::ok) {}
        });
        let mut s = Self {
            child,
            stdout,
            log_path,
            dir,
            ready: None,
        };
        s.wait_ready();
        s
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
                panic!("sidecar saiu antes do ready ({status})");
            }
            assert!(Instant::now() < deadline, "sem ready em 10 s: {lines:?}");
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    fn wait_log(&self, needle: &str, timeout: Duration) {
        let deadline = Instant::now() + timeout;
        loop {
            let text = std::fs::read_to_string(&self.log_path).unwrap_or_default();
            if text.contains(needle) {
                return;
            }
            assert!(Instant::now() < deadline, "log sem {needle:?} em {timeout:?}");
            std::thread::sleep(Duration::from_millis(20));
        }
    }

    fn connect(&mut self) -> Ws {
        let port = u16::try_from(self.wait_ready()["port"].as_u64().expect("port")).unwrap();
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

fn recv_json(ws: &mut Ws) -> Value {
    loop {
        match ws.read().expect("ws read") {
            Message::Text(text) => {
                let v: Value = serde_json::from_str(&text).expect("json");
                ack_numbered(ws, &v);
                return v;
            }
            Message::Binary(_) | Message::Ping(_) | Message::Pong(_) | Message::Frame(_) => {}
            Message::Close(c) => panic!("ws fechado: {c:?}"),
        }
    }
}

fn wait_ack(ws: &mut Ws, expected_seq: u32) {
    loop {
        let v = recv_json(ws);
        if v["t"] == "ack" && v["ack"] == expected_seq {
            return;
        }
        if v["t"] == "error" || v["t"] == "fatal" {
            panic!("esperado ack {expected_seq}, recebido erro {v}");
        }
    }
}

struct LoadedScene {
    snapshot: Value,
    settings: Value,
    camera: Value,
}

fn load_scene_from_env_or_builtin() -> LoadedScene {
    if let Ok(dir) = std::env::var("HESTIA_SCENE_DIR") {
        let p = Path::new(&dir);
        let cena_raw: Value = serde_json::from_str(&std::fs::read_to_string(p.join("cena.json")).expect("cena.json")).expect("cena json");
        let settings_raw: Value = serde_json::from_str(&std::fs::read_to_string(p.join("settings.json")).expect("settings.json")).expect("settings json");
        let camera_raw: Value = serde_json::from_str(&std::fs::read_to_string(p.join("camera.json")).expect("camera.json")).expect("camera json");
        return LoadedScene {
            snapshot: cena_raw.get("snapshot").cloned().unwrap_or(cena_raw),
            settings: settings_raw.get("settings").cloned().unwrap_or(settings_raw),
            camera: camera_raw.get("camera").cloned().unwrap_or(camera_raw),
        };
    }

    let (arrays, mut groups) = common::quad_arrays();
    if let Some(group) = groups.first_mut() {
        group.material_id = Some("m_piso".to_owned());
    }
    let ent = common::inline_mesh_entity("piso_r1", arrays, groups);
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
    LoadedScene { snapshot, settings, camera }
}

fn handshake_and_open(ws: &mut Ws, scene: &LoadedScene, seq: &mut u32, session_id: &str) -> Duration {
    let scene_rev = scene.snapshot["revision"].as_u64().unwrap_or(1);
    let s1 = *seq;
    *seq += 1;
    let t_open = Instant::now();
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
                "sceneRevision": scene_rev,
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
    ws.send(Message::text(
        json!({ "t": "scene.snapshot", "seq": s2, "snapshot": scene.snapshot }).to_string(),
    ))
    .unwrap();
    wait_ack(ws, s2);

    let s3 = *seq;
    *seq += 1;
    ws.send(Message::text(
        json!({ "t": "render.settings.set", "seq": s3, "settingsRev": 1, "settings": scene.settings }).to_string(),
    ))
    .unwrap();
    wait_ack(ws, s3);

    let s4 = *seq;
    *seq += 1;
    ws.send(Message::text(
        json!({ "t": "camera.update", "seq": s4, "cameraRev": 1, "origin": "hestia", "camera": scene.camera }).to_string(),
    ))
    .unwrap();
    wait_ack(ws, s4);

    let deadline = Instant::now() + Duration::from_secs(10);
    if let MaybeTlsStream::Plain(stream) = ws.get_ref() {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(20)));
    }
    loop {
        assert!(Instant::now() < deadline, "timeout aguardando primeiro quadro binário");
        match ws.read() {
            Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => return t_open.elapsed(),
            Ok(Message::Text(txt)) => {
                if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                    ack_numbered(ws, &v);
                }
            }
            Ok(Message::Close(c)) => panic!("ws fechado antes do 1º quadro: {c:?}"),
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
            Err(e) => panic!("erro ws antes do 1º quadro: {e}"),
        }
    }
}

fn send_bye(sidecar: &mut Sidecar, ws: &mut Ws, _seq: u32) {
    let _ = ws.send(Message::text(json!({ "t": "bye", "reason": "test_done" }).to_string()));
    if let MaybeTlsStream::Plain(stream) = ws.get_ref() {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(50)));
    }
    let deadline = Instant::now() + Duration::from_secs(5);
    while Instant::now() < deadline {
        match ws.read() {
            Ok(Message::Close(_)) | Err(_) => break,
            Ok(_) => {}
        }
    }
    while Instant::now() < deadline {
        if sidecar.child.try_wait().ok().flatten().is_some() {
            return;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let _ = sidecar.child.kill();
    let _ = sidecar.child.wait();
}

fn percentile(values: &[f64], frac: f64) -> f64 {
    let mut sorted = values.to_vec();
    sorted.sort_by(f64::total_cmp);
    let idx = ((sorted.len() - 1) as f64 * frac.clamp(0.0, 1.0)).ceil() as usize;
    sorted[idx]
}

fn mean_luminance_preview(ws_frame: &[u8]) -> Option<f64> {
    if ws_frame.len() <= 32 || !ws::is_preview_frame(ws_frame) {
        return None;
    }
    let pixels = &ws_frame[32..];
    if pixels.len() < 4 || !pixels.len().is_multiple_of(4) {
        return None;
    }
    let mut sum = 0.0_f64;
    let count = pixels.len() / 4;
    for px in pixels.chunks_exact(4) {
        sum += 0.2126 * f64::from(px[0]) + 0.7152 * f64::from(px[1]) + 0.0722 * f64::from(px[2]);
    }
    Some(sum / count as f64)
}

#[test]
fn r1_abertura_primeiro_quadro_dentro_do_limite() {
    if !gpu_available("r1_abertura_primeiro_quadro_dentro_do_limite") {
        return;
    }
    let limit_ms: u64 = std::env::var("HESTIA_R1_LIMIT_MS")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(1_000);
    let scene = load_scene_from_env_or_builtin();
    let mut sidecar = Sidecar::start("r1", &[("HESTIA_PREVIEW", "ws"), ("HESTIA_PREWARM_GPU", "1")]);
    sidecar.wait_log("pré-aquecimento GPU iniciado", Duration::from_secs(10));
    std::thread::sleep(Duration::from_millis(800));
    let mut ws = sidecar.connect();
    let hello = recv_json(&mut ws);
    ack_numbered(&mut ws, &hello);
    let mut seq = 1_u32;
    let elapsed = handshake_and_open(&mut ws, &scene, &mut seq, "r1_s1");
    let elapsed_ms = elapsed.as_secs_f64() * 1_000.0;
    println!("R1 abertura (sidecar prewarm pronto -> 1º quadro): {elapsed_ms:.1} ms (limite {limit_ms} ms)");
    assert!(
        elapsed_ms <= limit_ms as f64,
        "R1 falhou: {elapsed_ms:.1} ms > limite {limit_ms} ms"
    );
    send_bye(&mut sidecar, &mut ws, seq);
}

#[test]
fn r2_e_r3_movimento_10s_e_repouso_continuo() {
    if !gpu_available("r2_e_r3_movimento_10s_e_repouso_continuo") {
        return;
    }
    let scene = load_scene_from_env_or_builtin();
    let mut sidecar = Sidecar::start(
        "r2r3",
        &[("HESTIA_PREVIEW", "ws"), ("HESTIA_PREWARM_GPU", "1"), ("HESTIA_PREVIEW_PERFIL", "1")],
    );
    sidecar.wait_log("pré-aquecimento GPU iniciado", Duration::from_secs(10));
    std::thread::sleep(Duration::from_millis(800));
    let mut ws = sidecar.connect();
    let hello = recv_json(&mut ws);
    ack_numbered(&mut ws, &hello);
    let mut seq = 1_u32;
    let _ = handshake_and_open(&mut ws, &scene, &mut seq, "r2r3_s1");

    let base_pos = [
        scene.camera["position"]["x"].as_f64().unwrap_or(4.0),
        scene.camera["position"]["y"].as_f64().unwrap_or(-4.0),
        scene.camera["position"]["z"].as_f64().unwrap_or(2.5),
    ];
    let target = [
        scene.camera["target"]["x"].as_f64().unwrap_or(0.5),
        scene.camera["target"]["y"].as_f64().unwrap_or(0.5),
        scene.camera["target"]["z"].as_f64().unwrap_or(0.0),
    ];

    if let MaybeTlsStream::Plain(stream) = ws.get_ref() {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(2)));
    }

    // R2: movimento contínuo por 10 s @ 60 Hz camera.update.
    let mov_started = Instant::now();
    let mut next_cam = mov_started;
    let mut cam_rev = 2_u32;
    let mut frame_times = Vec::with_capacity(800);
    let mut slow_frames: Vec<(u128, f64)> = Vec::new();
    let mut prev_frame_at: Option<Instant> = None;
    let warmup_cutoff = Duration::from_millis(500);
    while mov_started.elapsed() < Duration::from_secs(10) {
        if Instant::now() >= next_cam {
            let ang = (cam_rev as f64 * 0.06).sin() * 0.12;
            let dx = base_pos[0] - target[0];
            let dy = base_pos[1] - target[1];
            let (s, c) = ang.sin_cos();
            let mut cam = scene.camera.clone();
            cam["position"]["x"] = json!(target[0] + dx * c - dy * s);
            cam["position"]["y"] = json!(target[1] + dx * s + dy * c);
            let s_cam = seq;
            seq += 1;
            ws.send(Message::text(
                json!({ "t": "camera.update", "seq": s_cam, "cameraRev": cam_rev, "origin": "hestia", "camera": cam }).to_string(),
            ))
            .unwrap();
            cam_rev += 1;
            next_cam += Duration::from_millis(16);
        }
        loop {
            match ws.read() {
                Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => {
                    let now = Instant::now();
                    if mov_started.elapsed() >= warmup_cutoff {
                        if let Some(prev) = prev_frame_at {
                            let dt = (now - prev).as_secs_f64() * 1_000.0;
                            if dt > 50.0 {
                                slow_frames.push((mov_started.elapsed().as_millis(), dt));
                            }
                            frame_times.push(dt);
                        }
                    }
                    prev_frame_at = Some(now);
                }
                Ok(Message::Text(txt)) => {
                    if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                        ack_numbered(&mut ws, &v);
                    }
                }
                Ok(Message::Close(c)) => panic!("ws fechado em R2: {c:?}"),
                Ok(_) => {}
                Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => break,
                Err(e) => panic!("erro ws em R2: {e}"),
            }
        }
        std::thread::sleep(Duration::from_millis(1));
    }

    assert!(!frame_times.is_empty(), "nenhum quadro recebido durante os 10 s de movimento R2");
    let p50 = percentile(&frame_times, 0.50);
    let p95 = percentile(&frame_times, 0.95);
    let p99 = percentile(&frame_times, 0.99);
    let max_dt = frame_times.iter().copied().fold(0.0_f64, f64::max);
    let gt100 = frame_times.iter().filter(|&&dt| dt > 100.0).count();
    println!("R2 movimento 10s (n={}): p50={p50:.2} ms, p95={p95:.2} ms, p99={p99:.2} ms, max={max_dt:.2} ms, >100ms={gt100}", frame_times.len());
    if p99 > 50.0 || gt100 > 0 {
        println!("R2 quadros >50ms: {slow_frames:?}");
        let log_txt = std::fs::read_to_string(&sidecar.log_path).unwrap_or_default();
        for line in log_txt.lines().filter(|l| l.contains("\"perfil\"") || l.contains("readback")) {
            println!("  [sidecar] {line}");
        }
    }
    assert!(p95 <= 33.0, "R2 falhou p95={p95:.2} ms > 33 ms");
    assert!(p99 <= 50.0, "R2 falhou p99={p99:.2} ms > 50 ms");
    assert_eq!(gt100, 0, "R2 falhou: {gt100} quadros > 100 ms (max={max_dt:.2} ms)");

    // R3: parar a câmera e observar acumulação contínua até 8 s.
    let stop_started = Instant::now();
    let mut prev_lum: Option<f64> = None;
    let mut max_delta_after_500ms = 0.0_f64;
    let mut frames_after_500ms = 0_u32;
    let mut idle_intervals = Vec::new();
    let mut prev_idle_at: Option<Instant> = None;
    while stop_started.elapsed() < Duration::from_secs(8) {
        match ws.read() {
            Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => {
                let elapsed = stop_started.elapsed();
                let now = Instant::now();
                if elapsed > Duration::from_millis(500) {
                    if let Some(prev_at) = prev_idle_at {
                        idle_intervals.push((now - prev_at).as_secs_f64() * 1_000.0);
                    }
                    prev_idle_at = Some(now);
                }
                if let Some(lum) = mean_luminance_preview(&bytes) {
                    if elapsed > Duration::from_millis(500) {
                        frames_after_500ms += 1;
                        if let Some(p) = prev_lum {
                            max_delta_after_500ms = max_delta_after_500ms.max((lum - p).abs());
                        }
                    }
                    prev_lum = Some(lum);
                }
            }
            Ok(Message::Text(txt)) => {
                if let Ok(v) = serde_json::from_str::<Value>(&txt) {
                    ack_numbered(&mut ws, &v);
                }
            }
            Ok(Message::Close(c)) => panic!("ws fechado em R3: {c:?}"),
            Ok(_) => {}
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {
                std::thread::sleep(Duration::from_millis(2));
            }
            Err(e) => panic!("erro ws em R3: {e}"),
        }
    }
    let max_idle_dt = idle_intervals.iter().copied().fold(0.0_f64, f64::max);
    println!("R3 repouso contínuo (frames>500ms={frames_after_500ms}): max_delta_lum={max_delta_after_500ms:.3}/255, max_interval={max_idle_dt:.2} ms");
    assert!(frames_after_500ms >= 10, "R3 recebeu poucos quadros em repouso ({frames_after_500ms})");
    assert!(
        max_delta_after_500ms <= 1.0,
        "R3 falhou: salto de luminância consecutivo {max_delta_after_500ms:.3}/255 > 1.0/255 após 500 ms"
    );

    send_bye(&mut sidecar, &mut ws, seq);
}
