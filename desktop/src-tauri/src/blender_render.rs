//! Execucao headless do Blender Cycles a partir de cenas glTF 2.0 (.glb).
//!
//! Ordem de procura do binario (sem caminhos pessoais fixos no codigo):
//! 1. Variavel `HESTIA_BLENDER_BIN` (apenas para testes/diagnostico);
//! 2. Caminho escolhido pelo usuario (`<app_config_dir>/blender-render-config.json`);
//! 3. Executavel `blender` no `PATH`;
//! 4. Caminhos comuns de instalacao por SO (Linux, macOS, Windows).
//!    Se ausente, devolve `available: false` com o link oficial `https://www.blender.org/download/`.

use std::collections::VecDeque;
use std::ffi::OsStr;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use base64::Engine as _;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

use crate::render::{self, CapturaMetadados, PastaProjeto};

const BLENDER_SCRIPT: &str = include_str!("../../../scripts/render-blender/render_glb_cycles.py");

pub const BLENDER_DOWNLOAD_URL: &str = "https://www.blender.org/download/";
const CONFIG_FILE: &str = "blender-render-config.json";
const MAX_GLB_BYTES: usize = 256 * 1024 * 1024;
const STDERR_TAIL_LIMIT: usize = 40;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BlenderResolution {
    Found { path: PathBuf, source: &'static str },
    Missing,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct BlenderUserConfig {
    executable_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlenderStatus {
    pub available: bool,
    pub source: &'static str,
    pub path: Option<String>,
    pub version: Option<String>,
    pub download_url: &'static str,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlenderRenderRequest {
    pub glb_base64: String,
    pub width: u32,
    pub height: u32,
    pub samples: u32,
    pub format: Option<String>,
    pub output_dir: Option<String>,
    pub projeto: Option<PastaProjeto>,
    pub sky_mode: Option<String>,
    pub sun_dir: Option<[f64; 3]>,
    pub sun_lux: Option<f64>,
    pub sun_angle_deg: Option<f64>,
    pub sun_color: Option<String>,
    pub sky_strength: Option<f64>,
    pub sky_color: Option<String>,
    pub fog_density: Option<f64>,
    pub fog_height: Option<f64>,
    pub time_of_day: Option<f64>,
    pub date: Option<String>,
    pub lat: Option<f64>,
    pub lon: Option<f64>,
    pub tz: Option<f64>,
    pub north_offset: Option<f64>,
    pub exposure_ev: Option<f64>,
    pub tonemapping: Option<String>,
    pub metadados: Option<CapturaMetadados>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BlenderJobSnapshot {
    pub job_id: u64,
    pub status: String, // "idle" | "running" | "done" | "cancelled" | "error"
    pub phase: String,
    pub fraction: f64,
    pub sample: u32,
    pub total_samples: u32,
    pub elapsed_ms: u64,
    pub output_path: Option<String>,
    pub output_dir: Option<String>,
    pub file_name: Option<String>,
    pub error: Option<String>,
    pub download_url: Option<&'static str>,
}

impl Default for BlenderJobSnapshot {
    fn default() -> Self {
        Self {
            job_id: 0,
            status: "idle".to_owned(),
            phase: "idle".to_owned(),
            fraction: 0.0,
            sample: 0,
            total_samples: 0,
            elapsed_ms: 0,
            output_path: None,
            output_dir: None,
            file_name: None,
            error: None,
            download_url: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ProgressUpdate {
    pub phase: String,
    pub fraction: f64,
    pub sample: u32,
    pub total_samples: u32,
}

#[derive(Default)]
struct BlenderRuntime {
    next_job_id: u64,
    snapshot: BlenderJobSnapshot,
    active_pid: Option<u32>,
    cancel_flag: Option<Arc<AtomicBool>>,
    child: Option<Arc<Mutex<Option<Child>>>>,
    temp_dir: Option<PathBuf>,
}

fn runtime() -> &'static Mutex<BlenderRuntime> {
    static STATE: OnceLock<Mutex<BlenderRuntime>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(BlenderRuntime::default()))
}

fn config_file(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join(CONFIG_FILE))
}

fn read_configured_path(app: &AppHandle) -> Option<PathBuf> {
    let path = config_file(app)?;
    let text = std::fs::read_to_string(path).ok()?;
    let cfg: BlenderUserConfig = serde_json::from_str(&text).ok()?;
    cfg.executable_path
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
}

fn write_configured_path(app: &AppHandle, path: Option<String>) -> Result<(), String> {
    let file = config_file(app).ok_or_else(|| "pasta de configuracao indisponivel".to_owned())?;
    if let Some(parent) = file.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("falha criando pasta de config: {e}"))?;
    }
    let cfg = BlenderUserConfig {
        executable_path: path,
    };
    let json = serde_json::to_string_pretty(&cfg).map_err(|e| format!("config invalida: {e}"))?;
    std::fs::write(&file, json.as_bytes()).map_err(|e| format!("falha ao salvar config: {e}"))
}

#[must_use]
pub fn common_os_candidates() -> Vec<PathBuf> {
    #[cfg(target_os = "linux")]
    {
        vec![
            PathBuf::from("/usr/bin/blender"),
            PathBuf::from("/usr/local/bin/blender"),
            PathBuf::from("/snap/bin/blender"),
            PathBuf::from("/opt/blender/blender"),
            PathBuf::from("/var/lib/flatpak/exports/bin/org.blender.Blender"),
        ]
    }
    #[cfg(target_os = "macos")]
    {
        vec![
            PathBuf::from("/Applications/Blender.app/Contents/MacOS/Blender"),
            PathBuf::from("/opt/homebrew/bin/blender"),
            PathBuf::from("/usr/local/bin/blender"),
        ]
    }
    #[cfg(target_os = "windows")]
    {
        let mut out = Vec::new();
        for env_key in ["ProgramFiles", "ProgramFiles(x86)"] {
            if let Ok(pf) = std::env::var(env_key) {
                let foundation = PathBuf::from(&pf).join("Blender Foundation");
                if let Ok(entries) = std::fs::read_dir(&foundation) {
                    let mut dirs: Vec<PathBuf> = entries
                        .filter_map(Result::ok)
                        .map(|e| e.path().join("blender.exe"))
                        .collect();
                    dirs.sort_by(|a, b| b.cmp(a));
                    out.extend(dirs);
                }
                out.push(foundation.join("Blender").join("blender.exe"));
            }
        }
        out
    }
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        Vec::new()
    }
}

/// Resolve o executavel do Blender pela ordem: env override -> config do usuario -> PATH -> SO comum.
#[must_use]
pub fn resolve_blender_binary(
    configured: Option<&Path>,
    env_override: Option<&Path>,
    path_env: Option<&OsStr>,
    os_candidates: &[PathBuf],
) -> BlenderResolution {
    if let Some(env_bin) = env_override {
        if env_bin.is_file() {
            return BlenderResolution::Found {
                path: env_bin.to_path_buf(),
                source: "env",
            };
        }
    }
    if let Some(cfg) = configured {
        if cfg.is_file() {
            return BlenderResolution::Found {
                path: cfg.to_path_buf(),
                source: "config",
            };
        }
    }
    let exe_name = if cfg!(target_os = "windows") {
        "blender.exe"
    } else {
        "blender"
    };
    if let Some(raw_path) = path_env {
        for dir in std::env::split_paths(raw_path) {
            let candidate = dir.join(exe_name);
            if candidate.is_file() {
                return BlenderResolution::Found {
                    path: candidate,
                    source: "path",
                };
            }
        }
    }
    for candidate in os_candidates {
        if candidate.is_file() {
            return BlenderResolution::Found {
                path: candidate.clone(),
                source: "system",
            };
        }
    }
    BlenderResolution::Missing
}

fn resolve_for_app(app: &AppHandle) -> BlenderResolution {
    let env_bin = std::env::var_os("HESTIA_BLENDER_BIN").map(PathBuf::from);
    let configured = read_configured_path(app);
    let path_env = std::env::var_os("PATH");
    let os_cands = common_os_candidates();
    resolve_blender_binary(
        configured.as_deref(),
        env_bin.as_deref(),
        path_env.as_deref(),
        &os_cands,
    )
}

fn probe_blender_version(bin: &Path) -> Option<String> {
    let output = Command::new(bin)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines()
        .next()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

/// Interpreta linhas de progresso do `render_glb_cycles.py` (`HESTIA_BLENDER_PROGRESS`) ou stdout Cycles (`Sample X/Y`).
#[must_use]
pub fn parse_progress_line(line: &str, total_samples: u32) -> Option<ProgressUpdate> {
    let trimmed = line.trim();
    if let Some(rest) = trimmed.strip_prefix("HESTIA_BLENDER_PROGRESS ") {
        let v: serde_json::Value = serde_json::from_str(rest).ok()?;
        let phase = v["phase"].as_str().unwrap_or("rendering").to_owned();
        let fraction = v["fraction"].as_f64().unwrap_or(0.0).clamp(0.0, 1.0);
        let sample = u32::try_from(v["sample"].as_u64().unwrap_or(0)).unwrap_or(0);
        let total = u32::try_from(
            v["totalSamples"]
                .as_u64()
                .unwrap_or(u64::from(total_samples)),
        )
        .unwrap_or(total_samples);
        return Some(ProgressUpdate {
            phase,
            fraction,
            sample,
            total_samples: total.max(1),
        });
    }
    if let Some(pos) = trimmed.find("Sample ") {
        let after = &trimmed[pos + 7..];
        let token = after
            .split(|c: char| !c.is_ascii_digit() && c != '/')
            .next()?;
        let mut parts = token.split('/');
        let done: u32 = parts.next()?.parse().ok()?;
        let total: u32 = parts.next()?.parse().ok()?;
        if total > 0 {
            let ratio = (f64::from(done) / f64::from(total)).clamp(0.0, 1.0);
            return Some(ProgressUpdate {
                phase: "rendering".to_owned(),
                fraction: 0.15 + 0.80 * ratio,
                sample: done.min(total),
                total_samples: total,
            });
        }
    }
    None
}

/// Monta os argumentos CLI do `blender -b --factory-startup -P script.py -- ...`.
#[must_use]
pub fn build_blender_args(
    script_path: &Path,
    glb_path: &Path,
    out_path: &Path,
    req: &BlenderRenderRequest,
) -> Vec<String> {
    let fmt = req
        .format
        .as_deref()
        .map(str::trim)
        .filter(|s| s.eq_ignore_ascii_case("EXR"))
        .map(|_| "EXR")
        .unwrap_or("PNG");

    let mut args = vec![
        "-b".to_owned(),
        "--factory-startup".to_owned(),
        "-P".to_owned(),
        script_path.to_string_lossy().into_owned(),
        "--".to_owned(),
        "--glb".to_owned(),
        glb_path.to_string_lossy().into_owned(),
        "--out".to_owned(),
        out_path.to_string_lossy().into_owned(),
        "--width".to_owned(),
        req.width.clamp(64, 8192).to_string(),
        "--height".to_owned(),
        req.height.clamp(64, 8192).to_string(),
        "--samples".to_owned(),
        req.samples.clamp(1, 65536).to_string(),
        "--format".to_owned(),
        fmt.to_owned(),
    ];

    if let Some(mode) = &req.sky_mode {
        args.push("--sky-mode".to_owned());
        args.push(mode.clone());
    }
    if let Some(dir) = req.sun_dir {
        args.push("--sun-dir".to_owned());
        args.push(format!("{},{},{}", dir[0], dir[1], dir[2]));
    }
    if let Some(v) = req.sun_lux {
        args.push("--sun-lux".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = req.sun_angle_deg {
        args.push("--sun-angle-deg".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = &req.sun_color {
        args.push("--sun-color".to_owned());
        args.push(v.clone());
    }
    if let Some(v) = req.sky_strength {
        args.push("--sky-strength".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = &req.sky_color {
        args.push("--sky-color".to_owned());
        args.push(v.clone());
    }
    if let Some(v) = req.fog_density {
        args.push("--fog-density".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = req.fog_height {
        args.push("--fog-height".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = req.time_of_day {
        args.push("--time-of-day".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = &req.date {
        args.push("--date".to_owned());
        args.push(v.clone());
    }
    if let Some(v) = req.lat {
        args.push("--lat".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = req.lon {
        args.push("--lon".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = req.tz {
        args.push("--tz".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = req.north_offset {
        args.push("--north-offset".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = req.exposure_ev {
        args.push("--exposure-ev".to_owned());
        args.push(v.to_string());
    }
    if let Some(v) = &req.tonemapping {
        args.push("--tonemapping".to_owned());
        args.push(v.clone());
    }
    args
}

fn apply_low_priority(cmd: &mut Command) {
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        unsafe {
            cmd.pre_exec(|| {
                libc::setpriority(libc::PRIO_PROCESS, 0, 10);
                Ok(())
            });
        }
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(BELOW_NORMAL_PRIORITY_CLASS | CREATE_NO_WINDOW);
    }
}

fn terminate_process(pid: u32, child_arc: &Option<Arc<Mutex<Option<Child>>>>) {
    #[cfg(unix)]
    {
        unsafe {
            libc::kill(pid as libc::pid_t, libc::SIGTERM);
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
        if let Some(arc) = child_arc {
            if let Ok(mut guard) = arc.lock() {
                if let Some(child) = guard.as_mut() {
                    if child.try_wait().ok().flatten().is_none() {
                        let _ = child.kill();
                    }
                }
            }
        }
    }
    #[cfg(not(unix))]
    {
        let _ = pid;
        if let Some(arc) = child_arc {
            if let Ok(mut guard) = arc.lock() {
                if let Some(child) = guard.as_mut() {
                    let _ = child.kill();
                }
            }
        }
    }
}

pub fn encerrar_no_exit() {
    let (pid, child_arc, temp_dir, cancel_flag) = {
        let mut st = runtime().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(flag) = &st.cancel_flag {
            flag.store(true, Ordering::SeqCst);
        }
        (
            st.active_pid.take(),
            st.child.take(),
            st.temp_dir.take(),
            st.cancel_flag.take(),
        )
    };
    let _ = cancel_flag;
    if let Some(p) = pid {
        terminate_process(p, &child_arc);
    }
    if let Some(dir) = temp_dir {
        let _ = std::fs::remove_dir_all(dir);
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(0))
        .unwrap_or(0)
}

fn next_unique_filename(dir: &Path, ext: &str) -> String {
    let ts = now_ms();
    for seq in 0..1000_u32 {
        let name = if seq == 0 {
            format!("blender_{ts}.{ext}")
        } else {
            format!("blender_{ts}_{seq}.{ext}")
        };
        if !dir.join(&name).exists() {
            return name;
        }
    }
    format!("blender_{ts}.final.{ext}")
}

fn resolve_output_dir(app: &AppHandle, req: &BlenderRenderRequest) -> Result<PathBuf, String> {
    if let Some(raw) = &req.output_dir {
        let trimmed = raw.trim();
        if !trimmed.is_empty() {
            let path = PathBuf::from(trimmed);
            if !path.is_absolute() {
                return Err("pasta de saida precisa ser absoluta".to_owned());
            }
            std::fs::create_dir_all(&path)
                .map_err(|e| format!("nao foi possivel criar pasta {}: {e}", path.display()))?;
            return path
                .canonicalize()
                .map_err(|e| format!("pasta de saida invalida {}: {e}", path.display()));
        }
    }
    render::resolver_pasta_capturas_pub(app, req.projeto.as_ref())
}

#[tauri::command]
pub async fn blender_status(app: AppHandle) -> Result<BlenderStatus, String> {
    tauri::async_runtime::spawn_blocking(move || match resolve_for_app(&app) {
        BlenderResolution::Found { path, source } => {
            let version = probe_blender_version(&path);
            BlenderStatus {
                available: true,
                source,
                path: Some(path.to_string_lossy().into_owned()),
                version,
                download_url: BLENDER_DOWNLOAD_URL,
            }
        }
        BlenderResolution::Missing => BlenderStatus {
            available: false,
            source: "missing",
            path: None,
            version: None,
            download_url: BLENDER_DOWNLOAD_URL,
        },
    })
    .await
    .map_err(|e| format!("falha ao verificar Blender: {e}"))
}

#[tauri::command]
pub async fn blender_set_path(
    app: AppHandle,
    path: Option<String>,
) -> Result<BlenderStatus, String> {
    let cleaned = path.map(|s| s.trim().to_owned()).filter(|s| !s.is_empty());
    if let Some(p) = &cleaned {
        let pb = PathBuf::from(p);
        if !pb.is_file() {
            return Err("caminho informado nao e um arquivo executavel existente".to_owned());
        }
    }
    write_configured_path(&app, cleaned)?;
    blender_status(app).await
}

#[tauri::command]
pub async fn blender_pick_executable(app: AppHandle) -> Result<Option<String>, String> {
    let app_dlg = app.clone();
    let picked =
        tauri::async_runtime::spawn_blocking(move || app_dlg.dialog().file().blocking_pick_file())
            .await
            .map_err(|e| format!("seletor de arquivo falhou: {e}"))?;
    let Some(file) = picked else {
        return Ok(None);
    };
    let path = file
        .into_path()
        .map_err(|e| format!("caminho invalido: {e}"))?;
    if !path.is_file() {
        return Err("a escolha nao e um arquivo valido".to_owned());
    }
    let text = path.to_string_lossy().into_owned();
    write_configured_path(&app, Some(text.clone()))?;
    Ok(Some(text))
}

#[tauri::command]
pub async fn blender_pick_output_dir(app: AppHandle) -> Result<Option<String>, String> {
    let picked =
        tauri::async_runtime::spawn_blocking(move || app.dialog().file().blocking_pick_folder())
            .await
            .map_err(|e| format!("seletor de pastas falhou: {e}"))?;
    let Some(folder) = picked else {
        return Ok(None);
    };
    let path = folder
        .into_path()
        .map_err(|e| format!("caminho invalido: {e}"))?;
    if !path.is_dir() {
        return Err("a escolha nao e uma pasta".to_owned());
    }
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
pub async fn blender_render_start(
    app: AppHandle,
    request: BlenderRenderRequest,
) -> Result<BlenderJobSnapshot, String> {
    let resolution = tauri::async_runtime::spawn_blocking({
        let app_c = app.clone();
        move || resolve_for_app(&app_c)
    })
    .await
    .map_err(|e| format!("falha interna ao buscar Blender: {e}"))?;

    let blender_bin = match resolution {
        BlenderResolution::Found { path, .. } => path,
        BlenderResolution::Missing => {
            return Err(format!(
                "Blender nao encontrado. Baixe em {BLENDER_DOWNLOAD_URL} ou selecione o executavel."
            ));
        }
    };

    if request.glb_base64.trim().is_empty() {
        return Err("cena glTF (.glb) vazia".to_owned());
    }
    let glb_bytes = base64::engine::general_purpose::STANDARD
        .decode(request.glb_base64.trim())
        .map_err(|e| format!("base64 do .glb invalido: {e}"))?;
    if glb_bytes.len() > MAX_GLB_BYTES {
        return Err("arquivo .glb acima do limite permitido".to_owned());
    }

    let out_dir = tauri::async_runtime::spawn_blocking({
        let app_c = app.clone();
        let req_c = request.clone();
        move || resolve_output_dir(&app_c, &req_c)
    })
    .await
    .map_err(|e| format!("falha interna na pasta de saida: {e}"))??;

    let ext = if request
        .format
        .as_deref()
        .is_some_and(|s| s.eq_ignore_ascii_case("EXR"))
    {
        "exr"
    } else {
        "png"
    };
    let file_name = next_unique_filename(&out_dir, ext);
    let out_path = out_dir.join(&file_name);

    let (job_id, cancel_flag, temp_dir) = {
        let mut st = runtime().lock().unwrap_or_else(|e| e.into_inner());
        if st.snapshot.status == "running" {
            return Err("ja existe uma renderizacao no Blender em andamento".to_owned());
        }
        st.next_job_id = st.next_job_id.saturating_add(1);
        let id = st.next_job_id;
        let flag = Arc::new(AtomicBool::new(false));
        let tmp =
            std::env::temp_dir().join(format!("hestia-blender-job-{}-{}", std::process::id(), id));
        std::fs::create_dir_all(&tmp)
            .map_err(|e| format!("falha criando pasta temporaria: {e}"))?;
        st.cancel_flag = Some(Arc::clone(&flag));
        st.temp_dir = Some(tmp.clone());
        st.snapshot = BlenderJobSnapshot {
            job_id: id,
            status: "running".to_owned(),
            phase: "exporting".to_owned(),
            fraction: 0.02,
            sample: 0,
            total_samples: request.samples.clamp(1, 65536),
            elapsed_ms: 0,
            output_path: Some(out_path.to_string_lossy().into_owned()),
            output_dir: Some(out_dir.to_string_lossy().into_owned()),
            file_name: Some(file_name.clone()),
            error: None,
            download_url: None,
        };
        (id, flag, tmp)
    };

    let glb_path = temp_dir.join("scene.glb");
    let script_path = temp_dir.join("render_glb_cycles.py");
    if let Err(err) = std::fs::write(&glb_path, &glb_bytes)
        .and_then(|_| std::fs::write(&script_path, BLENDER_SCRIPT))
    {
        let _ = std::fs::remove_dir_all(&temp_dir);
        let mut st = runtime().lock().unwrap_or_else(|e| e.into_inner());
        st.snapshot.status = "error".to_owned();
        st.snapshot.phase = "error".to_owned();
        st.snapshot.error = Some(format!("falha preparando arquivos temporarios: {err}"));
        return Err(st.snapshot.error.clone().unwrap_or_default());
    }

    let args = build_blender_args(&script_path, &glb_path, &out_path, &request);
    let mut cmd = Command::new(&blender_bin);
    cmd.args(&args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    apply_low_priority(&mut cmd);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&temp_dir);
            let mut st = runtime().lock().unwrap_or_else(|e| e.into_inner());
            st.snapshot.status = "error".to_owned();
            st.snapshot.phase = "error".to_owned();
            st.snapshot.error = Some(format!("nao foi possivel iniciar o Blender: {err}"));
            return Err(st.snapshot.error.clone().unwrap_or_default());
        }
    };

    let pid = child.id();
    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let child_arc = Arc::new(Mutex::new(Some(child)));

    let initial_snapshot = {
        let mut st = runtime().lock().unwrap_or_else(|e| e.into_inner());
        st.active_pid = Some(pid);
        st.child = Some(Arc::clone(&child_arc));
        st.snapshot.clone()
    };

    let started = Instant::now();
    let total_samples = request.samples.clamp(1, 65536);

    std::thread::spawn(move || {
        let stderr_tail = Arc::new(Mutex::new(VecDeque::<String>::with_capacity(
            STDERR_TAIL_LIMIT,
        )));
        let stderr_handle = stderr.map(|err_pipe| {
            let tail = Arc::clone(&stderr_tail);
            std::thread::spawn(move || {
                for line in BufReader::new(err_pipe).lines().map_while(Result::ok) {
                    if let Ok(mut buf) = tail.lock() {
                        if buf.len() >= STDERR_TAIL_LIMIT {
                            buf.pop_front();
                        }
                        buf.push_back(line);
                    }
                }
            })
        });

        if let Some(out_pipe) = stdout {
            for line in BufReader::new(out_pipe).lines().map_while(Result::ok) {
                if cancel_flag.load(Ordering::SeqCst) {
                    break;
                }
                if let Some(upd) = parse_progress_line(&line, total_samples) {
                    let mut st = runtime().lock().unwrap_or_else(|e| e.into_inner());
                    if st.snapshot.job_id == job_id && st.snapshot.status == "running" {
                        st.snapshot.phase = upd.phase;
                        st.snapshot.fraction = upd.fraction.max(st.snapshot.fraction).min(0.99);
                        st.snapshot.sample = upd.sample;
                        st.snapshot.total_samples = upd.total_samples;
                        st.snapshot.elapsed_ms =
                            u64::try_from(started.elapsed().as_millis()).unwrap_or(0);
                    }
                }
            }
        }

        let exit_status = loop {
            let done = {
                if let Ok(mut guard) = child_arc.lock() {
                    guard.as_mut().and_then(|c| c.try_wait().ok().flatten())
                } else {
                    None
                }
            };
            if let Some(status) = done {
                break Some(status);
            }
            if cancel_flag.load(Ordering::SeqCst) {
                terminate_process(pid, &Some(Arc::clone(&child_arc)));
                if let Ok(mut guard) = child_arc.lock() {
                    if let Some(mut c) = guard.take() {
                        break c.wait().ok();
                    }
                }
                break None;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        };

        if let Some(h) = stderr_handle {
            let _ = h.join();
        }
        let _ = std::fs::remove_dir_all(&temp_dir);

        let was_cancelled = cancel_flag.load(Ordering::SeqCst);
        let elapsed_ms = u64::try_from(started.elapsed().as_millis()).unwrap_or(0);
        let success =
            !was_cancelled && exit_status.is_some_and(|s| s.success()) && out_path.is_file();

        if success {
            if let Some(mut meta) = request.metadados {
                meta.criado_em_epoch_ms = now_ms();
                let _ = render::gravar_metadados_pub(&out_dir, &file_name, meta);
            }
        } else if was_cancelled && out_path.is_file() {
            let _ = std::fs::remove_file(&out_path);
        }

        let tail_text = stderr_tail
            .lock()
            .ok()
            .map(|q| q.iter().cloned().collect::<Vec<_>>().join("\n"))
            .unwrap_or_default();

        let mut st = runtime().lock().unwrap_or_else(|e| e.into_inner());
        if st.snapshot.job_id == job_id {
            st.active_pid = None;
            st.child = None;
            st.cancel_flag = None;
            st.temp_dir = None;
            st.snapshot.elapsed_ms = elapsed_ms;
            if was_cancelled {
                st.snapshot.status = "cancelled".to_owned();
                st.snapshot.phase = "cancelled".to_owned();
            } else if success {
                st.snapshot.status = "done".to_owned();
                st.snapshot.phase = "done".to_owned();
                st.snapshot.fraction = 1.0;
                st.snapshot.sample = total_samples;
            } else {
                st.snapshot.status = "error".to_owned();
                st.snapshot.phase = "error".to_owned();
                let code = exit_status.and_then(|s| s.code());
                st.snapshot.error = Some(if tail_text.trim().is_empty() {
                    format!("Blender encerrou com falha (codigo {:?})", code)
                } else {
                    format!(
                        "Blender falhou (codigo {:?}): {}",
                        code,
                        tail_text.lines().last().unwrap_or_default()
                    )
                });
            }
        }
    });

    Ok(initial_snapshot)
}

#[tauri::command]
pub fn blender_render_poll() -> BlenderJobSnapshot {
    let st = runtime().lock().unwrap_or_else(|e| e.into_inner());
    st.snapshot.clone()
}

#[tauri::command]
pub async fn blender_render_cancel() -> Result<BlenderJobSnapshot, String> {
    let (pid, child_arc) = {
        let mut st = runtime().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(flag) = &st.cancel_flag {
            flag.store(true, Ordering::SeqCst);
        }
        if st.snapshot.status == "running" {
            st.snapshot.status = "cancelled".to_owned();
            st.snapshot.phase = "cancelled".to_owned();
        }
        (st.active_pid, st.child.clone())
    };
    if let Some(p) = pid {
        tauri::async_runtime::spawn_blocking(move || terminate_process(p, &child_arc))
            .await
            .map_err(|e| format!("falha ao cancelar Blender: {e}"))?;
    }
    Ok(blender_render_poll())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(nome: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("hestia-blender-test-{nome}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn resolve_blender_respeita_ordem_env_config_path_so() {
        let root = temp_dir("ordem");
        let env_bin = root.join("env-blender");
        let cfg_bin = root.join("cfg-blender");
        let path_dir = root.join("bin");
        std::fs::create_dir_all(&path_dir).unwrap();
        let exe = if cfg!(target_os = "windows") {
            "blender.exe"
        } else {
            "blender"
        };
        let path_bin = path_dir.join(exe);
        let os_bin = root.join("os-blender");
        for f in [&env_bin, &cfg_bin, &path_bin, &os_bin] {
            std::fs::write(f, b"fake").unwrap();
        }

        assert_eq!(
            resolve_blender_binary(
                Some(&cfg_bin),
                Some(&env_bin),
                Some(path_dir.as_os_str()),
                std::slice::from_ref(&os_bin)
            ),
            BlenderResolution::Found {
                path: env_bin.clone(),
                source: "env"
            }
        );
        assert_eq!(
            resolve_blender_binary(
                Some(&cfg_bin),
                None,
                Some(path_dir.as_os_str()),
                std::slice::from_ref(&os_bin)
            ),
            BlenderResolution::Found {
                path: cfg_bin,
                source: "config"
            }
        );
        assert_eq!(
            resolve_blender_binary(
                None,
                None,
                Some(path_dir.as_os_str()),
                std::slice::from_ref(&os_bin)
            ),
            BlenderResolution::Found {
                path: path_bin,
                source: "path"
            }
        );
        assert_eq!(
            resolve_blender_binary(None, None, None, std::slice::from_ref(&os_bin)),
            BlenderResolution::Found {
                path: os_bin,
                source: "system"
            }
        );
        assert_eq!(
            resolve_blender_binary(None, None, None, &[root.join("inexistente")]),
            BlenderResolution::Missing
        );
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn caminhos_comuns_nunca_contem_pasta_pessoal() {
        for cand in common_os_candidates() {
            let s = cand.to_string_lossy();
            assert!(!s.contains("/home/"), "caminho pessoal proibido em {s}");
        }
        assert_eq!(BLENDER_DOWNLOAD_URL, "https://www.blender.org/download/");
    }

    #[test]
    fn parser_le_json_do_script_e_linhas_cycles() {
        let p1 = parse_progress_line(
            r#"HESTIA_BLENDER_PROGRESS {"phase":"importing","fraction":0.05,"sample":0,"totalSamples":64}"#,
            64,
        )
        .unwrap();
        assert_eq!(p1.phase, "importing");
        assert!((p1.fraction - 0.05).abs() < 1e-6);

        let p2 =
            parse_progress_line("Fra:1 Mem:10M | Scene, ViewLayer | Sample 16/64", 64).unwrap();
        assert_eq!(p2.phase, "rendering");
        assert_eq!(p2.sample, 16);
        assert_eq!(p2.total_samples, 64);
        assert!((p2.fraction - (0.15 + 0.80 * 0.25)).abs() < 1e-6);

        assert!(parse_progress_line("linha comum sem progresso", 64).is_none());
    }

    #[test]
    fn build_blender_args_inclui_parametros_fisicos_e_limite_de_resolucao() {
        let req = BlenderRenderRequest {
            glb_base64: "Z2xURg==".to_owned(),
            width: 1920,
            height: 1080,
            samples: 128,
            format: Some("exr".to_owned()),
            output_dir: None,
            projeto: None,
            sky_mode: Some("physical".to_owned()),
            sun_dir: Some([0.5, -0.5, 0.7]),
            sun_lux: Some(95000.0),
            sun_angle_deg: Some(0.533),
            sun_color: Some("#ffffff".to_owned()),
            sky_strength: Some(1.0),
            sky_color: None,
            fog_density: None,
            fog_height: None,
            time_of_day: Some(15.0),
            date: Some("2026-03-20".to_owned()),
            lat: Some(-23.55),
            lon: Some(-46.63),
            tz: Some(-3.0),
            north_offset: Some(10.0),
            exposure_ev: Some(-0.5),
            tonemapping: Some("agx".to_owned()),
            metadados: None,
        };
        let args = build_blender_args(
            Path::new("/tmp/s.py"),
            Path::new("/tmp/c.glb"),
            Path::new("/tmp/o.exr"),
            &req,
        );
        assert!(args.windows(2).any(|w| w == ["--width", "1920"]));
        assert!(args.windows(2).any(|w| w == ["--samples", "128"]));
        assert!(args.windows(2).any(|w| w == ["--format", "EXR"]));
        assert!(args.windows(2).any(|w| w == ["--exposure-ev", "-0.5"]));
        assert!(args.windows(2).any(|w| w == ["--tonemapping", "agx"]));
    }
}
