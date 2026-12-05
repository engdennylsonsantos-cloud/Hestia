//! Captura "Capturar imagem" no **sidecar real** (processo `hestia-renderer`, GPU, WebSocket):
//! cancelamento rápido sem travar a prévia e remoção de ruído (OIDN) na imagem final.
//!
//! Estes testes existem porque o dublê de renderer (`tests/cancel.rs`) não pega o que o app mostrou:
//! depois de cancelar a captura a vista congelava e, ao voltar do plano, o primeiro quadro nunca
//! chegava. Sem adaptador wgpu (CI sem GPU) os testes avisam e saem sem falhar.

#[allow(dead_code)]
#[path = "../examples/blender_bench/convert.rs"]
mod convert;
#[allow(dead_code)]
#[path = "../examples/blender_bench/primitives.rs"]
mod primitives;
#[allow(dead_code)]
#[path = "../examples/blender_bench/scene_spec.rs"]
mod scene_spec;

use std::io::{BufRead, BufReader};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use render_core::scene::SceneSnapshot;
use render_service::frame_graph::FrameGraph;
use render_service::preview::ws;
use serde_json::{json, Value};
use tungstenite::client::IntoClientRequest;
use tungstenite::http::HeaderValue;
use tungstenite::stream::MaybeTlsStream;
use tungstenite::{Message, WebSocket};

type Ws = WebSocket<MaybeTlsStream<TcpStream>>;

fn raiz() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
}

/// Pasta do OIDN empacotado no app (`desktop/src-tauri/resources/oidn`); `None` sem a biblioteca.
pub fn oidn_empacotado() -> Option<PathBuf> {
    let dir = raiz().join("desktop/src-tauri/resources/oidn");
    dir.join("libOpenImageDenoise.so.2").is_file().then_some(dir.canonicalize().unwrap_or(dir))
}

fn gpu_disponivel(teste: &str) -> bool {
    match FrameGraph::new(64, 48) {
        Ok(_) => true,
        Err(erro) => {
            eprintln!("captura_sidecar ({teste}): ignorado — sem GPU/wgpu nesta máquina ({erro})");
            false
        }
    }
}

struct Sidecar {
    child: Child,
    stdout: Arc<Mutex<Vec<String>>>,
    stderr: Arc<Mutex<Vec<String>>>,
    log_path: PathBuf,
    dir: PathBuf,
    port: u16,
}

impl Sidecar {
    fn iniciar(nome: &str, envs: &[(&str, &str)]) -> Self {
        let dir = std::env::temp_dir().join(format!("hestia-captura-{nome}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let log_path = dir.join("sidecar.log");
        let mut comando = Command::new(env!("CARGO_BIN_EXE_hestia-renderer"));
        comando
            .arg("--port")
            .arg("0")
            .arg("--token-file")
            .arg(dir.join("token"))
            .arg("--no-require-token")
            .arg("--log-file")
            .arg(&log_path)
            .arg("--log-level")
            .arg("info")
            .env("HESTIA_PREWARM_GPU", "1")
            .envs(envs.iter().copied())
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = comando.spawn().expect("binário do sidecar");
        let stdout = Arc::new(Mutex::new(Vec::new()));
        let stderr = Arc::new(Mutex::new(Vec::new()));
        for (cano, destino) in [
            (child.stdout.take().map(|c| Box::new(c) as Box<dyn std::io::Read + Send>), Arc::clone(&stdout)),
            (child.stderr.take().map(|c| Box::new(c) as Box<dyn std::io::Read + Send>), Arc::clone(&stderr)),
        ] {
            let mut cano = cano.expect("cano");
            std::thread::spawn(move || {
                for linha in BufReader::new(&mut cano).lines().map_while(Result::ok) {
                    destino.lock().unwrap().push(linha);
                }
            });
        }
        let limite = Instant::now() + Duration::from_secs(15);
        let port = loop {
            let linhas = stdout.lock().unwrap().clone();
            if let Some(porta) = linhas.iter().find_map(|l| {
                let v: Value = serde_json::from_str(l).ok()?;
                (v["t"] == "ready").then(|| v["port"].as_u64())?
            }) {
                break u16::try_from(porta).unwrap();
            }
            assert!(Instant::now() < limite, "sem ready em 15 s: {linhas:?}");
            std::thread::sleep(Duration::from_millis(10));
        };
        Self {
            child,
            stdout,
            stderr,
            log_path,
            dir,
            port,
        }
    }

    fn conectar(&self) -> Ws {
        let mut pedido = format!("ws://127.0.0.1:{}/", self.port).into_client_request().unwrap();
        pedido.headers_mut().insert("Origin", HeaderValue::from_static("tauri://localhost"));
        let (ws, _) = tungstenite::connect(pedido).expect("handshake aceito");
        if let MaybeTlsStream::Plain(stream) = ws.get_ref() {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(40)));
        }
        ws
    }

    fn log(&self) -> String {
        std::fs::read_to_string(&self.log_path).unwrap_or_default()
    }

    fn vivo(&mut self) -> bool {
        self.child.try_wait().ok().flatten().is_none()
    }
}

impl Drop for Sidecar {
    fn drop(&mut self) {
        if self.vivo() {
            let _ = self.child.kill();
            let _ = self.child.wait();
        }
        if std::thread::panicking() {
            let tail = |v: &Mutex<Vec<String>>| v.lock().unwrap().iter().rev().take(25).rev().cloned().collect::<Vec<_>>().join("\n");
            eprintln!("--- stderr do sidecar ---\n{}\n--- stdout ---\n{}\n--- log ---\n{}", tail(&self.stderr), tail(&self.stdout), self.log().lines().rev().take(15).collect::<Vec<_>>().join("\n"));
        }
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// O que chegou do sidecar numa leitura.
enum Evento {
    Json(Value),
    Previa(Vec<u8>),
}

/// Sessão de teste do lado do host/front: lê, responde `ping`, confirma `seq` e conta quadros.
struct Sessao {
    ws: Ws,
    seq: u32,
    previas: u64,
    ultima_previa: Option<Vec<u8>>,
    mensagens: Vec<Value>,
}

impl Sessao {
    fn nova(sidecar: &Sidecar) -> Self {
        let mut s = Self {
            ws: sidecar.conectar(),
            seq: 0,
            previas: 0,
            ultima_previa: None,
            mensagens: Vec::new(),
        };
        // `hello` do sidecar.
        let ate = Instant::now() + Duration::from_secs(10);
        loop {
            match s.ler() {
                Some(Evento::Json(v)) if v["t"] == "hello" => break,
                _ => assert!(Instant::now() < ate, "sem hello"),
            }
        }
        s
    }

    fn ler(&mut self) -> Option<Evento> {
        match self.ws.read() {
            Ok(Message::Text(texto)) => {
                let valor: Value = serde_json::from_str(&texto).expect("JSON no fio");
                if valor["t"] == "ping" {
                    if let Some(n) = valor["n"].as_u64() {
                        let _ = self.ws.send(Message::text(json!({"t": "pong", "n": n}).to_string()));
                    }
                }
                if let Some(seq) = valor["seq"].as_u64().and_then(|n| u32::try_from(n).ok()) {
                    let _ = self.ws.send(Message::text(json!({"t": "ack", "ack": seq}).to_string()));
                }
                self.mensagens.push(valor.clone());
                Some(Evento::Json(valor))
            }
            Ok(Message::Binary(bytes)) if ws::is_preview_frame(&bytes) => {
                self.previas += 1;
                self.ultima_previa = Some(bytes.clone());
                Some(Evento::Previa(bytes))
            }
            Ok(Message::Close(quadro)) => panic!("sidecar fechou a conexão: {quadro:?}"),
            Ok(_) => None,
            Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => None,
            Err(e) => panic!("erro no fio: {e}"),
        }
    }

    fn enviar(&mut self, mut mensagem: Value) -> u32 {
        self.seq += 1;
        mensagem["seq"] = json!(self.seq);
        self.ws.send(Message::text(mensagem.to_string())).expect("envio ao sidecar");
        self.seq
    }

    /// Lê até `pred` casar com uma mensagem JSON. `None` no estouro do prazo.
    fn esperar_json(&mut self, prazo: Duration, mut pred: impl FnMut(&Value) -> bool) -> Option<Value> {
        let limite = Instant::now() + prazo;
        while Instant::now() < limite {
            if let Some(Evento::Json(v)) = self.ler() {
                if pred(&v) {
                    return Some(v);
                }
            }
        }
        None
    }

    fn esperar_ack(&mut self, seq: u32) {
        let v = self.esperar_json(Duration::from_secs(30), |v| v["t"] == "ack" && v["ack"] == seq);
        assert!(v.is_some(), "sem ack {seq}");
    }

    /// Espera um quadro de prévia **novo** (posterior a esta chamada). Devolve o tempo gasto.
    fn esperar_previa_nova(&mut self, prazo: Duration) -> Option<Duration> {
        let inicio = Instant::now();
        let base = self.previas;
        while inicio.elapsed() < prazo {
            self.ler();
            if self.previas > base {
                return Some(inicio.elapsed());
            }
        }
        None
    }

    fn drenar(&mut self, janela: Duration) {
        let limite = Instant::now() + janela;
        while Instant::now() < limite {
            self.ler();
        }
    }
}

/// Cena de teste: `05-sala-dia-janela` do banco (interior de dia com o sol entrando pela janela).
struct CenaSala {
    snapshot: SceneSnapshot,
    settings: Value,
    camera: Value,
}

fn cena_sala(ruido_ligado: bool) -> CenaSala {
    let caminho = raiz().join("tests/render/blender-bench/scenes/05-sala-dia-janela.json");
    let bruto = std::fs::read_to_string(&caminho).expect("cena do banco");
    let spec = scene_spec::parse_scene_json(&bruto).expect("spec");
    let (snapshot, mut settings, camera) = convert::to_hestia_scene(&spec, None).expect("cena Hestia");
    settings.quality.ai_denoise = Some(ruido_ligado);
    CenaSala {
        camera: serde_json::to_value(camera).expect("câmera"),
        settings: settings.to_wire_value(),
        snapshot,
    }
}

fn mensagem_snapshot(snapshot: &SceneSnapshot) -> Value {
    json!({"t": "scene.snapshot", "snapshot": snapshot})
}

/// Abre a sessão como o front: welcome → cena → settings → câmera, e espera o primeiro quadro.
fn abrir_sessao(s: &mut Sessao, sala: &CenaSala, nome: &str) -> Duration {
    let inicio = Instant::now();
    let raiz_saida = std::env::temp_dir().display().to_string();
    let n = s.enviar(json!({
        "t": "welcome", "protocol": "1.2", "api": "1.0", "sessionId": nome,
        "granted": ["scene.read", "events.subscribe", "camera.read", "camera.write", "render.control", "render.still", "render.preview"],
        "denied": [], "heartbeatMs": 5000, "cameraMode": "follow-hestia",
        "render": {"contract": "render-scene/1.2", "sceneRevision": sala.snapshot.revision, "settingsRev": 1, "outputRoots": [raiz_saida], "preview": "ws"},
        "resumed": false
    }));
    s.esperar_ack(n);
    let n = s.enviar(mensagem_snapshot(&sala.snapshot));
    s.esperar_ack(n);
    let n = s.enviar(json!({"t": "render.settings.set", "settingsRev": 1, "settings": sala.settings}));
    s.esperar_ack(n);
    let n = s.enviar(json!({"t": "camera.update", "cameraRev": 1, "origin": "hestia", "camera": sala.camera}));
    s.esperar_ack(n);
    let previa = s.esperar_previa_nova(Duration::from_secs(60));
    assert!(previa.is_some(), "o primeiro quadro de prévia não chegou em 60 s");
    inicio.elapsed()
}

fn pedido_still(s: &mut Sessao, job: &str, sala: &CenaSala, camera_rev: u32, largura: u32, altura: u32, amostras: u32, basename: &str) -> u32 {
    s.enviar(json!({
        "t": "render.still.request", "id": job, "jobId": job,
        "sceneRevision": sala.snapshot.revision, "cameraRev": camera_rev, "camera": sala.camera,
        "settingsRev": 1, "settings": sala.settings,
        "output": {"dir": std::env::temp_dir().display().to_string(), "basename": basename, "width": largura, "height": altura,
                   "formats": ["png"], "samples": amostras, "alpha": false, "layers": [], "layerFormat": "exr", "objectIdMap": false},
        "deterministic": true, "seed": 42, "deadlineMs": 300_000
    }))
}

/// Inicia um still e espera o `accepted`.
fn iniciar_still(s: &mut Sessao, job: &str, sala: &CenaSala, camera_rev: u32, largura: u32, altura: u32, amostras: u32) {
    let basename = format!("hestia_captura_{job}_{}", std::process::id());
    let n = pedido_still(s, job, sala, camera_rev, largura, altura, amostras, &basename);
    let aceito = s.esperar_json(Duration::from_secs(20), |v| v["t"] == "render.job.accepted" || v["t"] == "render.job.error");
    let aceito = aceito.unwrap_or_else(|| panic!("sem accepted do job {job}"));
    assert_eq!(aceito["t"], "render.job.accepted", "job {job} recusado: {aceito}");
    s.esperar_ack(n);
}

/// Espera o job chegar à fase `rendering` com pelo menos `blocos` blocos feitos.
fn esperar_blocos(s: &mut Sessao, job: &str, blocos: u64, prazo: Duration) {
    let v = s.esperar_json(prazo, |v| {
        v["t"] == "render.job.progress" && v["jobId"] == job && v["phase"] == "rendering" && v["done"].as_u64().unwrap_or(0) >= blocos
    });
    assert!(v.is_some(), "o job {job} não chegou a {blocos} blocos em {prazo:?}");
}

fn cancelar(s: &mut Sessao, job: &str) -> (Duration, Value) {
    let inicio = Instant::now();
    s.enviar(json!({"t": "render.cancel", "id": format!("cancel_{job}"), "jobId": job}));
    let terminal = s
        .esperar_json(Duration::from_secs(30), |v| (v["t"] == "render.job.error" || v["t"] == "render.job.done") && v["jobId"] == job)
        .unwrap_or_else(|| panic!("o cancelamento do job {job} não terminou em 30 s"));
    (inicio.elapsed(), terminal)
}

fn esperar_done(s: &mut Sessao, job: &str, prazo: Duration) -> Value {
    let terminal = s
        .esperar_json(prazo, |v| (v["t"] == "render.job.error" || v["t"] == "render.job.done") && v["jobId"] == job)
        .unwrap_or_else(|| panic!("o job {job} não terminou em {prazo:?}"));
    assert_eq!(terminal["t"], "render.job.done", "job {job} terminou em erro: {terminal}");
    terminal
}

fn sidecar_encerra(mut sidecar: Sidecar, mut s: Sessao) {
    let _ = s.ws.send(Message::text(json!({"t": "bye", "reason": "test_done"}).to_string()));
    let limite = Instant::now() + Duration::from_secs(10);
    while Instant::now() < limite && sidecar.vivo() {
        // Depois do `bye` o sidecar fecha o socket: erro de leitura aqui é o fim esperado.
        if matches!(s.ws.read(), Err(tungstenite::Error::ConnectionClosed | tungstenite::Error::Protocol(_) | tungstenite::Error::AlreadyClosed)) {
            std::thread::sleep(Duration::from_millis(20));
        }
    }
    assert!(!sidecar.vivo(), "o sidecar não encerrou depois do bye (laço travado?)\nlog:\n{}", sidecar.log());
}

/// Defeito 1 do app: cancelar a captura no meio dos blocos congelava a prévia (o grafo da GPU era
/// descartado no cancelamento e nunca mais voltava). O teste cobre o roteiro do dono: capturar →
/// cancelar → voltar a ver a prévia, mexer na câmera, trocar a cena e capturar de novo.
#[test]
fn cancelar_a_captura_nao_trava_a_previa_e_a_proxima_captura_funciona() {
    if !gpu_disponivel("cancelar") {
        return;
    }
    let sala = cena_sala(true);
    let sidecar = Sidecar::iniciar("cancelar", &[]);
    let mut s = Sessao::nova(&sidecar);
    let abertura = abrir_sessao(&mut s, &sala, "s_cancelar");
    eprintln!("[cancelar] primeiro quadro em {abertura:?}");

    // 1) Captura 1280×720 cancelada depois de alguns blocos.
    iniciar_still(&mut s, "job_c1", &sala, 1, 1280, 720, 32);
    esperar_blocos(&mut s, "job_c1", 3, Duration::from_secs(120));
    let (tempo, terminal) = cancelar(&mut s, "job_c1");
    eprintln!("[cancelar] cancelamento no meio dos blocos: {tempo:?}");
    assert_eq!(terminal["code"], "cancelled", "terminal do cancelamento: {terminal}");
    assert!(tempo < Duration::from_secs(1), "cancelar levou {tempo:?} (limite 1 s)");

    // 2) Sem mexer em nada, a prévia precisa voltar sozinha (quadro de prévia depois do terminal).
    s.drenar(Duration::from_millis(300));
    let volta = s.esperar_previa_nova(Duration::from_secs(5));
    assert!(volta.is_some(), "depois do cancelamento nenhum quadro de prévia chegou em 5 s (vista congelada)\nlog:\n{}", sidecar.log());
    eprintln!("[cancelar] prévia voltou em {:?}", volta.unwrap());

    // 3) Câmera nova → quadro de prévia em poucos segundos.
    let mut camera2 = sala.camera.clone();
    camera2["position"]["x"] = json!(-1.2);
    let n = s.enviar(json!({"t": "camera.update", "cameraRev": 2, "origin": "hestia", "camera": camera2}));
    s.esperar_ack(n);
    let t = s.esperar_previa_nova(Duration::from_secs(5));
    assert!(t.is_some(), "câmera nova depois do cancelamento: nenhum quadro em 5 s");
    eprintln!("[cancelar] quadro depois da câmera nova em {:?}", t.unwrap());

    // 4) Cena nova (revisão seguinte) → quadro de prévia.
    let mut outra = sala.snapshot.clone();
    outra.revision += 1;
    outra.entities.truncate(outra.entities.len().saturating_sub(1));
    outra.scene_hash = render_core::scene::SceneHash::sha256(render_core::scene_hash(&outra));
    let n = s.enviar(mensagem_snapshot(&outra));
    s.esperar_ack(n);
    let t = s.esperar_previa_nova(Duration::from_secs(8));
    assert!(t.is_some(), "cena nova depois do cancelamento: nenhum quadro em 8 s");
    eprintln!("[cancelar] quadro depois da cena nova em {:?}", t.unwrap());

    // 5) Capturar → cancelar → capturar de novo → cancelar → capturar até o fim (pequena).
    let sala2 = CenaSala {
        snapshot: outra,
        settings: sala.settings.clone(),
        camera: camera2,
    };
    for (i, job) in ["job_c2", "job_c3"].into_iter().enumerate() {
        iniciar_still(&mut s, job, &sala2, 2, 960, 540, 32);
        esperar_blocos(&mut s, job, 2, Duration::from_secs(120));
        let (tempo, terminal) = cancelar(&mut s, job);
        eprintln!("[cancelar] repetição {i}: cancelamento em {tempo:?}");
        assert_eq!(terminal["code"], "cancelled");
        assert!(tempo < Duration::from_secs(1), "cancelar a repetição {i} levou {tempo:?}");
        s.drenar(Duration::from_millis(300));
        assert!(s.esperar_previa_nova(Duration::from_secs(5)).is_some(), "sem prévia depois do cancelamento {i}");
    }
    iniciar_still(&mut s, "job_c4", &sala2, 2, 640, 360, 16);
    let feito = esperar_done(&mut s, "job_c4", Duration::from_secs(180));
    assert!(feito["outputs"][0]["path"].is_string(), "done sem arquivo: {feito}");
    if let Some(caminho) = feito["outputs"][0]["path"].as_str() {
        let _ = std::fs::remove_file(caminho);
    }
    assert!(s.esperar_previa_nova(Duration::from_secs(5)).is_some(), "sem prévia depois da captura completa");

    sidecar_encerra(sidecar, s);
}

/// Espera uma fase do job (`preparing`, `denoising`…).
fn esperar_fase(s: &mut Sessao, job: &str, fase: &str, prazo: Duration) {
    let v = s.esperar_json(prazo, |v| v["t"] == "render.job.progress" && v["jobId"] == job && v["phase"] == fase);
    assert!(v.is_some(), "o job {job} não chegou à fase {fase} em {prazo:?}");
}

/// O cancelamento também precisa ser rápido (< 1 s) no preparo e no filtro OIDN global (que é uma
/// chamada bloqueante da biblioteca), não só entre blocos.
#[test]
fn cancelar_no_preparo_e_no_denoise_global_tambem_leva_menos_de_1s() {
    if !gpu_disponivel("cancelar fases") {
        return;
    }
    let sala = cena_sala(true);
    let dir_oidn = oidn_empacotado();
    let envs: Vec<(&str, String)> = dir_oidn.iter().map(|d| ("HESTIA_OIDN_DIR", d.display().to_string())).collect();
    let envs_ref: Vec<(&str, &str)> = envs.iter().map(|(k, v)| (*k, v.as_str())).collect();
    let sidecar = Sidecar::iniciar("cancelar-fases", &envs_ref);
    let mut s = Sessao::nova(&sidecar);
    abrir_sessao(&mut s, &sala, "s_fases");

    // Preparo: cancela assim que o job existe.
    iniciar_still(&mut s, "job_p1", &sala, 1, 1920, 1080, 32);
    let (tempo, terminal) = cancelar(&mut s, "job_p1");
    eprintln!("[fases] cancelamento no preparo: {tempo:?}");
    assert_eq!(terminal["code"], "cancelled");
    assert!(tempo < Duration::from_secs(1), "cancelar no preparo levou {tempo:?}");
    s.drenar(Duration::from_millis(200));
    assert!(s.esperar_previa_nova(Duration::from_secs(5)).is_some(), "sem prévia depois de cancelar no preparo");

    // Denoise global (só existe com o OIDN carregado).
    if dir_oidn.is_some() {
        iniciar_still(&mut s, "job_p2", &sala, 1, 1920, 1080, 32);
        esperar_fase(&mut s, "job_p2", "denoising", Duration::from_secs(180));
        s.drenar(Duration::from_millis(150));
        let (tempo, terminal) = cancelar(&mut s, "job_p2");
        eprintln!("[fases] cancelamento no denoise global: {tempo:?}");
        assert_eq!(terminal["code"], "cancelled");
        assert!(tempo < Duration::from_secs(1), "cancelar no denoise global levou {tempo:?}");
        s.drenar(Duration::from_millis(200));
        assert!(s.esperar_previa_nova(Duration::from_secs(5)).is_some(), "sem prévia depois de cancelar no denoise");
    }
    sidecar_encerra(sidecar, s);
}

#[allow(dead_code)]
fn _usa(_: &Path) {}
