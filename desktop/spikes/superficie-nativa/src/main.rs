//! Spike F1a (render 0.2.8): uma superficie wgpu numa AREA da janela Tauri (Linux X11), com a
//! interface web ao redor. Isolado do app real: nada aqui e usado pelo Hestia.
//!
//! Modos (env `SPIKE_MODE`):
//! - `child` (padrao): janela X11 filha do toplevel, posicionada no retangulo do `viewport.rect`;
//!   a superficie wgpu e criada nessa janela filha.
//! - `toplevel`: superficie wgpu criada direto no toplevel do Tauri, desenhando so no retangulo
//!   (viewport + scissor); a webview fica por cima (usado para testar webview transparente).
//! Outras env: `SPIKE_AUTO=1` (roda a sequencia de medicao e sai), `SPIKE_OUT` (pasta do JSON),
//! `SPIKE_TAG` (sufixo do arquivo), `SPIKE_NORENDER=1` (controle: sem render), `SPIKE_TRANSPARENT=1`
//! (janela/webview transparentes), `SPIKE_PRESENT` (fifo|mailbox|immediate), `SPIKE_TIMEOUT` (s).
#![cfg_attr(not(target_os = "linux"), allow(unused))]

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use raw_window_handle::{HasDisplayHandle, HasWindowHandle, RawDisplayHandle, RawWindowHandle};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// Contrato `viewport.rect` simulado: x,y,width,height em px CSS (relativos a area da webview),
/// `scale` = devicePixelRatio, `visible` liga/desliga o desenho.
#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct Rect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
    scale: f64,
    visible: bool,
    /// Retangulos (x,y,w,h em px CSS, coordenadas da webview) de elementos web que ficam POR CIMA
    /// da area (menus, popovers, painel flutuante): viram buracos na janela filha (X Shape).
    #[serde(default)]
    occluders: Vec<[f64; 4]>,
}

#[derive(Default)]
struct Shared {
    rect: Mutex<Rect>,
    rect_gen: AtomicU64,
    phase: Mutex<String>,
    phase_gen: AtomicU64,
    results: Mutex<BTreeMap<String, Value>>,
    live: Mutex<Value>,
    child_buttons: AtomicU64,
    child_motion: AtomicU64,
    pending_input: Mutex<Option<(f64, f64, f64, f64)>>,
    input_done: AtomicBool,
    info: Mutex<Value>,
    stop: AtomicBool,
}

fn env(name: &str) -> Option<String> {
    std::env::var(name).ok().filter(|v| !v.is_empty())
}

#[tauri::command]
fn config() -> Value {
    json!({
        "auto": env("SPIKE_AUTO").is_some(),
        "transparent": env("SPIKE_TRANSPARENT").is_some(),
        "mode": env("SPIKE_MODE").unwrap_or_else(|| "child".into()),
        "norender": env("SPIKE_NORENDER").is_some(),
    })
}

#[tauri::command]
fn viewport_rect(rect: Rect, state: tauri::State<'_, Arc<Shared>>) {
    *state.rect.lock().unwrap() = rect;
    state.rect_gen.fetch_add(1, Ordering::SeqCst);
}

#[tauri::command]
fn set_phase(name: String, state: tauri::State<'_, Arc<Shared>>) {
    *state.phase.lock().unwrap() = name;
    state.phase_gen.fetch_add(1, Ordering::SeqCst);
}

#[tauri::command]
fn web_report(phase: String, data: Value, state: tauri::State<'_, Arc<Shared>>) {
    let mut results = state.results.lock().unwrap();
    let entry = results.entry(phase).or_insert_with(|| json!({}));
    entry["web"] = data;
}

#[tauri::command]
fn live_stats(state: tauri::State<'_, Arc<Shared>>) -> Value {
    state.live.lock().unwrap().clone()
}

#[tauri::command]
fn resize_window(width: f64, height: f64, window: tauri::WebviewWindow) {
    let _ = window.set_size(tauri::LogicalSize::new(width, height));
}

/// Pede um clique falso (XTest) no centro da janela filha e outro na area web; devolve contagens.
#[tauri::command]
fn input_test(web_x: f64, web_y: f64, state: tauri::State<'_, Arc<Shared>>) -> Value {
    state.input_done.store(false, Ordering::SeqCst);
    *state.pending_input.lock().unwrap() = Some((web_x, web_y, 0.0, 0.0));
    let t0 = Instant::now();
    while !state.input_done.load(Ordering::SeqCst) && t0.elapsed() < Duration::from_secs(3) {
        std::thread::sleep(Duration::from_millis(20));
    }
    json!({
        "child_buttons": state.child_buttons.load(Ordering::SeqCst),
        "child_motion": state.child_motion.load(Ordering::SeqCst),
    })
}

#[tauri::command]
fn finish(app: tauri::AppHandle, state: tauri::State<'_, Arc<Shared>>) {
    let results = state.results.lock().unwrap().clone();
    let info = state.info.lock().unwrap().clone();
    let out = json!({ "info": info, "fases": results });
    let dir = env("SPIKE_OUT").unwrap_or_else(|| ".".into());
    let tag = env("SPIKE_TAG").unwrap_or_else(|| "run".into());
    let path = format!("{dir}/resultado-{tag}.json");
    let _ = std::fs::write(&path, serde_json::to_string_pretty(&out).unwrap());
    eprintln!("[spike] resultado gravado em {path}");
    state.stop.store(true, Ordering::SeqCst);
    app.exit(0);
}

fn main() {
    let shared = Arc::new(Shared::default());
    let timeout = env("SPIKE_TIMEOUT").and_then(|v| v.parse().ok()).unwrap_or(150u64);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(timeout));
        eprintln!("[spike] tempo limite ({timeout}s): encerrando");
        std::process::exit(3);
    });

    let shared_setup = shared.clone();
    tauri::Builder::default()
        .manage(shared.clone())
        .invoke_handler(tauri::generate_handler![
            config, viewport_rect, set_phase, web_report, live_stats, resize_window, input_test, finish
        ])
        .setup(move |app| {
            let transparent = env("SPIKE_TRANSPARENT").is_some();
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Spike superficie nativa")
                .inner_size(1280.0, 800.0)
                .transparent(transparent);
            if env("SPIKE_TOP").is_some() {
                // So para capturar a tela sem outras janelas por cima: fixa no topo e no canto.
                builder = builder.always_on_top(true).position(0.0, 0.0);
            }
            let window = builder.build()?;
            if env("SPIKE_NORENDER").is_some() {
                let shared = shared_setup.clone();
                std::thread::spawn(move || linux::stats_only(shared));
            } else {
                #[cfg(target_os = "linux")]
                {
                    let wh = window.window_handle()?.as_raw();
                    let dh = window.display_handle()?.as_raw();
                    let kind = format!("{wh:?} / {dh:?}");
                    eprintln!("[spike] handles do Tauri: {kind}");
                    let parent: u64 = match wh {
                        RawWindowHandle::Xlib(h) => h.window as u64,
                        RawWindowHandle::Xcb(h) => h.window.get() as u64,
                        other => panic!("handle nao e X11: {other:?}"),
                    };
                    let _ = dh;
                    let shared = shared_setup.clone();
                    shared.info.lock().unwrap()["handles_tauri"] = json!(kind);
                    std::thread::Builder::new()
                        .name("render".into())
                        .spawn(move || linux::render_thread(parent, shared))
                        .unwrap();
                }
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("erro ao rodar o spike");
}

fn percentile(sorted: &[f32], p: f32) -> f32 {
    if sorted.is_empty() {
        return 0.0;
    }
    let idx = ((sorted.len() - 1) as f32 * p).round() as usize;
    sorted[idx]
}

fn summarize(v: &mut Vec<f32>) -> Value {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let mean = if v.is_empty() { 0.0 } else { v.iter().sum::<f32>() / v.len() as f32 };
    json!({
        "mean": round2(mean), "p50": round2(percentile(v, 0.5)), "p95": round2(percentile(v, 0.95)),
        "p99": round2(percentile(v, 0.99)), "max": round2(v.last().copied().unwrap_or(0.0)),
    })
}

fn round2(x: f32) -> f64 {
    (f64::from(x) * 100.0).round() / 100.0
}

#[cfg(target_os = "linux")]
mod linux {
    use super::*;
    use std::ptr;
    use x11_dl::xlib;

    // ---- estatisticas de processo -------------------------------------------------------------
    fn proc_stat(pid: u32) -> Option<(u32, u64, u64)> {
        let s = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
        let rest = &s[s.rfind(')')? + 2..];
        let f: Vec<&str> = rest.split_whitespace().collect();
        let ppid: u32 = f.get(1)?.parse().ok()?;
        let ticks: u64 = f.get(11)?.parse::<u64>().ok()? + f.get(12)?.parse::<u64>().ok()?;
        let rss_pages: u64 = f.get(21)?.parse().ok()?;
        Some((ppid, ticks, rss_pages * 4096))
    }

    /// (ticks e RSS do proprio processo), (ticks e RSS dos descendentes: WebKit etc.)
    fn family() -> ((u64, u64), (u64, u64), usize) {
        let me = std::process::id();
        let mut all: Vec<(u32, u32, u64, u64)> = Vec::new();
        if let Ok(rd) = std::fs::read_dir("/proc") {
            for e in rd.flatten() {
                if let Some(pid) = e.file_name().to_str().and_then(|n| n.parse::<u32>().ok()) {
                    if let Some((ppid, t, r)) = proc_stat(pid) {
                        all.push((pid, ppid, t, r));
                    }
                }
            }
        }
        let mut set = vec![me];
        loop {
            let before = set.len();
            for &(pid, ppid, _, _) in &all {
                if set.contains(&ppid) && !set.contains(&pid) {
                    set.push(pid);
                }
            }
            if set.len() == before {
                break;
            }
        }
        let mut own = (0, 0);
        let mut kids = (0, 0);
        for &(pid, _, t, r) in &all {
            if pid == me {
                own = (t, r);
            } else if set.contains(&pid) {
                kids.0 += t;
                kids.1 += r;
            }
        }
        (own, kids, set.len() - 1)
    }

    fn vram_used_mib() -> Option<f64> {
        for card in 0..4 {
            let p = format!("/sys/class/drm/card{card}/device/mem_info_vram_used");
            if let Ok(s) = std::fs::read_to_string(p) {
                if let Ok(b) = s.trim().parse::<f64>() {
                    return Some((b / 1048576.0 * 10.0).round() / 10.0);
                }
            }
        }
        None
    }

    fn mem_available_mib() -> f64 {
        std::fs::read_to_string("/proc/meminfo")
            .ok()
            .and_then(|s| {
                s.lines().find(|l| l.starts_with("MemAvailable")).and_then(|l| l.split_whitespace().nth(1).and_then(|v| v.parse::<f64>().ok()))
            })
            .map_or(0.0, |kb| kb / 1024.0)
    }

    /// Retangulo `a` menos o retangulo `b` (x0,y0,x1,y1): ate 4 retangulos.
    fn subtract(a: (i32, i32, i32, i32), b: (i32, i32, i32, i32)) -> Vec<(i32, i32, i32, i32)> {
        let (ix0, iy0, ix1, iy1) = (a.0.max(b.0), a.1.max(b.1), a.2.min(b.2), a.3.min(b.3));
        if ix0 >= ix1 || iy0 >= iy1 {
            return vec![a];
        }
        let mut out = Vec::new();
        if a.1 < iy0 { out.push((a.0, a.1, a.2, iy0)); }
        if iy1 < a.3 { out.push((a.0, iy1, a.2, a.3)); }
        if a.0 < ix0 { out.push((a.0, iy0, ix0, iy1)); }
        if ix1 < a.2 { out.push((ix1, iy0, a.2, iy1)); }
        out
    }

    // ---- acumulador por fase ------------------------------------------------------------------
    struct Acc {
        name: String,
        t0: Instant,
        frames: u64,
        intervals: Vec<f32>,
        work: Vec<f32>,
        cfg_changes: u64,
        ticks0: ((u64, u64), (u64, u64)),
    }

    impl Acc {
        fn new(name: String) -> Self {
            let (own, kids, _) = family();
            Self { name, t0: Instant::now(), frames: 0, intervals: Vec::new(), work: Vec::new(), cfg_changes: 0, ticks0: (own, kids) }
        }

        fn flush(&mut self, shared: &Shared) {
            let el = self.t0.elapsed().as_secs_f64().max(1e-3);
            let (own, kids, nkids) = family();
            let hz = 100.0;
            let cpu_own = (own.0 - self.ticks0.0 .0) as f64 / hz / el * 100.0;
            let cpu_kids = (kids.0 - self.ticks0.1 .0.min(kids.0)) as f64 / hz / el * 100.0;
            let data = json!({
                "duracao_s": round2(el as f32),
                "quadros": self.frames,
                "fps": round2((self.frames as f64 / el) as f32),
                "intervalo_ms": summarize(&mut self.intervals),
                "trabalho_cpu_ms": summarize(&mut self.work),
                "reconfigs_superficie": self.cfg_changes,
                "cpu_pct_app": round2(cpu_own as f32),
                "cpu_pct_webkit": round2(cpu_kids as f32),
                "rss_app_mib": round2(own.1 as f32 / 1048576.0),
                "rss_webkit_mib": round2(kids.1 as f32 / 1048576.0),
                "processos_filhos": nkids,
                "vram_usada_mib": vram_used_mib(),
                "mem_disponivel_mib": mem_available_mib().round(),
            });
            shared.results.lock().unwrap().entry(self.name.clone()).or_insert_with(|| json!({}))["render"] = data;
        }
    }

    fn strat() -> u32 {
        env("SPIKE_STRAT").and_then(|v| v.parse().ok()).unwrap_or(1)
    }

    // ---- X11: janela filha --------------------------------------------------------------------
    struct X {
        xl: xlib::Xlib,
        dpy: *mut xlib::Display,
        screen: i32,
        win: u64,
        parent: u64,
    }

    impl X {
        fn open(parent: u64) -> Self {
            let xl = xlib::Xlib::open().expect("libX11");
            unsafe {
                let dpy = (xl.XOpenDisplay)(ptr::null());
                assert!(!dpy.is_null(), "XOpenDisplay falhou");
                let screen = (xl.XDefaultScreen)(dpy);
                Self { xl, dpy, screen, win: 0, parent }
            }
        }

        fn create_child(&mut self, x: i32, y: i32, w: u32, h: u32) {
            unsafe {
                let black = (self.xl.XBlackPixel)(self.dpy, self.screen);
                self.win = (self.xl.XCreateSimpleWindow)(self.dpy, self.parent, x, y, w, h, 0, 0, black);
                (self.xl.XSelectInput)(
                    self.dpy,
                    self.win,
                    xlib::ButtonPressMask | xlib::ButtonReleaseMask | xlib::PointerMotionMask | xlib::KeyPressMask,
                );
                if strat() & 1 != 0 {
                    // Sem fundo: o X nao limpa a janela (preto) a cada redimensionamento.
                    (self.xl.XSetWindowBackgroundPixmap)(self.dpy, self.win, 0);
                }
                (self.xl.XMapRaised)(self.dpy, self.win);
                (self.xl.XFlush)(self.dpy);
            }
        }

        fn move_resize(&self, x: i32, y: i32, w: u32, h: u32) {
            unsafe {
                (self.xl.XMoveResizeWindow)(self.dpy, self.win, x, y, w, h);
                (self.xl.XRaiseWindow)(self.dpy, self.win);
                (self.xl.XFlush)(self.dpy);
            }
        }

        /// Define a forma da janela filha (regiao visivel) por XFixes; lista vazia = sem forma.
        fn set_shape(&self, rects: Option<&[(i16, i16, u16, u16)]>) {
            unsafe {
                let Ok(xf) = x11_dl::xfixes::Xlib::open() else { return };
                match rects {
                    None => (xf.XFixesSetWindowShapeRegion)(self.dpy, self.win, 0, 0, 0, 0),
                    Some(list) => {
                        let mut v: Vec<xlib::XRectangle> =
                            list.iter().map(|r| xlib::XRectangle { x: r.0, y: r.1, width: r.2, height: r.3 }).collect();
                        let region = (xf.XFixesCreateRegion)(self.dpy, v.as_mut_ptr(), v.len() as i32);
                        (xf.XFixesSetWindowShapeRegion)(self.dpy, self.win, 0, 0, 0, region);
                        (xf.XFixesDestroyRegion)(self.dpy, region);
                    }
                }
                (self.xl.XFlush)(self.dpy);
            }
        }

        fn set_mapped(&self, on: bool) {
            unsafe {
                if on {
                    (self.xl.XMapRaised)(self.dpy, self.win);
                } else {
                    (self.xl.XUnmapWindow)(self.dpy, self.win);
                }
                (self.xl.XFlush)(self.dpy);
            }
        }

        fn parent_size(&self) -> (u32, u32) {
            unsafe {
                let mut attr: xlib::XWindowAttributes = std::mem::zeroed();
                (self.xl.XGetWindowAttributes)(self.dpy, self.parent, &mut attr);
                (attr.width.max(1) as u32, attr.height.max(1) as u32)
            }
        }

        fn drain_events(&self, shared: &Shared) {
            unsafe {
                while (self.xl.XPending)(self.dpy) > 0 {
                    let mut ev: xlib::XEvent = std::mem::zeroed();
                    (self.xl.XNextEvent)(self.dpy, &mut ev);
                    match ev.get_type() {
                        xlib::ButtonPress => {
                            shared.child_buttons.fetch_add(1, Ordering::SeqCst);
                        }
                        xlib::MotionNotify => {
                            shared.child_motion.fetch_add(1, Ordering::SeqCst);
                        }
                        _ => {}
                    }
                }
            }
        }

        /// Clique falso (XTest) em coordenadas relativas a uma janela.
        fn fake_click(&self, win: u64, lx: i32, ly: i32) {
            unsafe {
                let root = (self.xl.XDefaultRootWindow)(self.dpy);
                let (mut rx, mut ry, mut child) = (0, 0, 0);
                (self.xl.XTranslateCoordinates)(self.dpy, win, root, lx, ly, &mut rx, &mut ry, &mut child);
                if let Ok(t) = x11_dl::xtest::Xf86vmode::open() {
                    (t.XTestFakeMotionEvent)(self.dpy, self.screen, rx, ry, 0);
                    (self.xl.XFlush)(self.dpy);
                    std::thread::sleep(Duration::from_millis(60));
                    (t.XTestFakeButtonEvent)(self.dpy, 1, 1, 0);
                    (t.XTestFakeButtonEvent)(self.dpy, 1, 0, 0);
                    (self.xl.XFlush)(self.dpy);
                    std::thread::sleep(Duration::from_millis(120));
                } else {
                    eprintln!("[spike] XTest indisponivel");
                }
            }
        }
    }

    // ---- wgpu ---------------------------------------------------------------------------------
    const SHADER: &str = r#"
struct U { t: f32, aspect: f32, n: f32, pad: f32 };
@group(0) @binding(0) var<uniform> u: U;
struct VOut { @builtin(position) pos: vec4<f32>, @location(0) col: vec3<f32> };

@vertex fn vs_tri(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
    let f = f32(ii) / u.n;
    let a = u.t * (0.4 + 1.6 * f) + f * 6.2831853;
    let r = 0.18 + 0.75 * f;
    let sz = 0.10 + 0.07 * f;
    var corner = array<vec2<f32>, 3>(vec2<f32>(0.0, 1.0), vec2<f32>(-0.87, -0.5), vec2<f32>(0.87, -0.5));
    let c = corner[vi] * sz;
    let ra = a * 2.0;
    let rot = vec2<f32>(c.x * cos(ra) - c.y * sin(ra), c.x * sin(ra) + c.y * cos(ra));
    var p = vec2<f32>(cos(a), sin(a)) * r + rot;
    p.x = p.x / u.aspect;
    var o: VOut;
    o.pos = vec4<f32>(p, 0.0, 1.0);
    o.col = 0.5 + 0.5 * cos(6.2831853 * (f + vec3<f32>(0.0, 0.33, 0.67)));
    return o;
}

@vertex fn vs_bg(@builtin(vertex_index) vi: u32) -> VOut {
    var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
    var o: VOut;
    o.pos = vec4<f32>(p[vi], 0.0, 1.0);
    o.col = vec3<f32>(0.04, 0.16, 0.20);
    return o;
}

@fragment fn fs_main(i: VOut) -> @location(0) vec4<f32> { return vec4<f32>(i.col, 1.0); }
"#;

    #[repr(C)]
    #[derive(Clone, Copy, bytemuck::Pod, bytemuck::Zeroable)]
    struct Uniforms {
        t: f32,
        aspect: f32,
        n: f32,
        pad: f32,
    }

    const N_TRI: u32 = 64;

    /// Controle (SPIKE_NORENDER): so mede CPU/RAM por fase, sem desenhar.
    pub fn stats_only(shared: Arc<Shared>) {
        let mut seen = 0u64;
        let mut acc = Acc::new("inicio".into());
        while !shared.stop.load(Ordering::SeqCst) {
            let pg = shared.phase_gen.load(Ordering::SeqCst);
            if pg != seen {
                acc.flush(&shared);
                seen = pg;
                acc = Acc::new(shared.phase.lock().unwrap().clone());
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        acc.flush(&shared);
    }

    pub fn render_thread(parent: u64, shared: Arc<Shared>) {
        let mode = env("SPIKE_MODE").unwrap_or_else(|| "child".into());
        let child_mode = mode != "toplevel";
        let transparent = env("SPIKE_TRANSPARENT").is_some();
        let mut x = X::open(parent);
        let (pw, ph) = x.parent_size();
        if child_mode {
            x.create_child(0, 0, 320, 240);
        }
        let target_win = if child_mode { x.win } else { parent };

        let mut desc = wgpu::InstanceDescriptor::new_without_display_handle();
        desc.backends = wgpu::Backends::VULKAN;
        let instance = wgpu::Instance::new(desc);
        let raw_display = RawDisplayHandle::Xlib(raw_window_handle::XlibDisplayHandle::new(
            ptr::NonNull::new(x.dpy.cast()),
            x.screen,
        ));
        let raw_window = RawWindowHandle::Xlib(raw_window_handle::XlibWindowHandle::new(target_win));
        let t_surface = Instant::now();
        let surface = unsafe {
            instance
                .create_surface_unsafe(wgpu::SurfaceTargetUnsafe::RawHandle {
                    raw_display_handle: Some(raw_display),
                    raw_window_handle: raw_window,
                })
                .expect("create_surface")
        };
        let t_surface_ms = t_surface.elapsed().as_secs_f64() * 1000.0;
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            force_fallback_adapter: false,
            compatible_surface: Some(&surface),
            apply_limit_buckets: false,
        }))
        .expect("adaptador compativel com a superficie");
        let ai = adapter.get_info();
        eprintln!("[spike] adaptador: {} ({:?}, {:?}) superficie em {t_surface_ms:.1} ms", ai.name, ai.backend, ai.device_type);
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor {
            label: Some("spike"),
            required_features: wgpu::Features::empty(),
            required_limits: wgpu::Limits::default(),
            experimental_features: wgpu::ExperimentalFeatures::disabled(),
            memory_hints: wgpu::MemoryHints::Performance,
            trace: wgpu::Trace::Off,
        }))
        .expect("device");

        let caps = surface.get_capabilities(&adapter);
        let present_mode = match env("SPIKE_PRESENT").as_deref() {
            Some("mailbox") => wgpu::PresentMode::Mailbox,
            Some("immediate") => wgpu::PresentMode::Immediate,
            _ => wgpu::PresentMode::Fifo,
        };
        let format = caps
            .formats
            .iter()
            .copied()
            .find(|f| *f == wgpu::TextureFormat::Bgra8Unorm)
            .unwrap_or(caps.formats[0]);
        let alpha_mode = if transparent && !child_mode && caps.alpha_modes.contains(&wgpu::CompositeAlphaMode::PreMultiplied) {
            wgpu::CompositeAlphaMode::PreMultiplied
        } else {
            caps.alpha_modes[0]
        };
        {
            let mut info = shared.info.lock().unwrap();
            *info = json!({
                "handles_tauri": info.get("handles_tauri").cloned().unwrap_or(Value::Null),
                "modo": mode,
                "adaptador": ai.name, "backend": format!("{:?}", ai.backend), "driver": ai.driver,
                "formatos": format!("{:?}", caps.formats), "present_modes": format!("{:?}", caps.present_modes),
                "alpha_modes": format!("{:?}", caps.alpha_modes), "alpha_escolhido": format!("{alpha_mode:?}"),
                "present_escolhido": format!("{present_mode:?}"), "formato_escolhido": format!("{format:?}"),
                "tempo_criar_superficie_ms": (t_surface_ms * 10.0).round() / 10.0,
                "janela_pai_px": [pw, ph],
            });
        }

        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("spike"),
            source: wgpu::ShaderSource::Wgsl(SHADER.into()),
        });
        let ubuf = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("u"),
            size: std::mem::size_of::<Uniforms>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: None,
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::VERTEX,
                ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None },
                count: None,
            }],
        });
        let bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &bgl,
            entries: &[wgpu::BindGroupEntry { binding: 0, resource: ubuf.as_entire_binding() }],
        });
        let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: None,
            bind_group_layouts: &[Some(&bgl)],
            immediate_size: 0,
        });
        let make = |entry: &str| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some(entry),
                layout: Some(&layout),
                vertex: wgpu::VertexState { module: &shader, entry_point: Some(entry), compilation_options: Default::default(), buffers: &[] },
                primitive: wgpu::PrimitiveState::default(),
                depth_stencil: None,
                multisample: wgpu::MultisampleState::default(),
                fragment: Some(wgpu::FragmentState {
                    module: &shader,
                    entry_point: Some("fs_main"),
                    compilation_options: Default::default(),
                    targets: &[Some(wgpu::ColorTargetState { format, blend: None, write_mask: wgpu::ColorWrites::ALL })],
                }),
                multiview_mask: None,
                cache: None,
            })
        };
        let pipe_tri = make("vs_tri");
        let pipe_bg = make("vs_bg");

        // estado do laco
        let mut config = surface.get_default_config(&adapter, 320, 240).expect("config");
        config.format = format;
        config.present_mode = present_mode;
        config.alpha_mode = alpha_mode;
        config.desired_maximum_frame_latency = 2;
        let mut cur_size = (0u32, 0u32);
        let mut rect_gen_seen = u64::MAX;
        let mut phase_gen_seen = 0u64;
        let mut acc = Acc::new("inicio".into());
        let mut visible = true;
        let mut cfg_prev = 0u64;
        // viewport (px fisicos relativos a janela pai) e tamanho da superficie
        let mut vp = (0u32, 0u32, 320u32, 240u32);
        let start = Instant::now();
        let mut last = Instant::now();
        let mut last_live = Instant::now();
        let mut first_frame_ms: Option<f64> = None;

        while !shared.stop.load(Ordering::SeqCst) {
            x.drain_events(&shared);

            // entrada falsa pedida pela web
            if let Some((wx, wy, _, _)) = shared.pending_input.lock().unwrap().take() {
                let (cw, ch) = (vp.2 as i32, vp.3 as i32);
                x.fake_click(x.win, cw / 2, ch / 2);
                x.fake_click(x.parent, wx as i32, wy as i32);
                x.drain_events(&shared);
                shared.input_done.store(true, Ordering::SeqCst);
            }

            // fase
            let pg = shared.phase_gen.load(Ordering::SeqCst);
            if pg != phase_gen_seen {
                acc.flush(&shared);
                phase_gen_seen = pg;
                acc = Acc::new(shared.phase.lock().unwrap().clone());
                last = Instant::now();
            }

            // retangulo vindo da web
            let rg = shared.rect_gen.load(Ordering::SeqCst);
            if rg != rect_gen_seen {
                rect_gen_seen = rg;
                let r = shared.rect.lock().unwrap().clone();
                let s = if r.scale > 0.0 { r.scale } else { 1.0 };
                let (pw, ph) = x.parent_size();
                let rx = (r.x * s).round().max(0.0) as u32;
                let ry = (r.y * s).round().max(0.0) as u32;
                let rw = ((r.width * s).round() as u32).clamp(1, pw.saturating_sub(rx).max(1));
                let rh = ((r.height * s).round() as u32).clamp(1, ph.saturating_sub(ry).max(1));
                if child_mode {
                    x.move_resize(rx as i32, ry as i32, rw, rh);
                    vp = (0, 0, rw, rh);
                    if r.occluders.is_empty() {
                        x.set_shape(None);
                    } else {
                        let mut parts = vec![(0i32, 0i32, rw as i32, rh as i32)];
                        for o in &r.occluders {
                            let b = (
                                (o[0] * s).round() as i32 - rx as i32,
                                (o[1] * s).round() as i32 - ry as i32,
                                ((o[0] + o[2]) * s).round() as i32 - rx as i32,
                                ((o[1] + o[3]) * s).round() as i32 - ry as i32,
                            );
                            parts = parts.into_iter().flat_map(|p| subtract(p, b)).collect();
                        }
                        let list: Vec<(i16, i16, u16, u16)> =
                            parts.iter().map(|p| (p.0 as i16, p.1 as i16, (p.2 - p.0) as u16, (p.3 - p.1) as u16)).collect();
                        x.set_shape(Some(&list));
                    }
                } else {
                    vp = (rx, ry, rw, rh);
                }
                if visible != r.visible {
                    visible = r.visible;
                    if child_mode {
                        x.set_mapped(visible);
                    }
                }
            }

            if !visible {
                std::thread::sleep(Duration::from_millis(100));
                last = Instant::now();
                continue;
            }

            // tamanho da superficie: child = tamanho da janela filha; toplevel = tamanho do pai
            let want = if child_mode { (vp.2, vp.3) } else { x.parent_size() };
            if want != cur_size {
                config.width = want.0;
                config.height = want.1;
                surface.configure(&device, &config);
                cur_size = want;
                acc.cfg_changes += 1;
            }

            let frame = match surface.get_current_texture() {
                wgpu::CurrentSurfaceTexture::Success(f) => f,
                wgpu::CurrentSurfaceTexture::Suboptimal(f) => {
                    drop(f);
                    cur_size = (0, 0);
                    continue;
                }
                wgpu::CurrentSurfaceTexture::Outdated | wgpu::CurrentSurfaceTexture::Lost => {
                    cur_size = (0, 0);
                    continue;
                }
                _ => {
                    std::thread::sleep(Duration::from_millis(4));
                    continue;
                }
            };
            let t_acq = Instant::now();
            let reconfigured = acc.cfg_changes != cfg_prev;
            cfg_prev = acc.cfg_changes;
            let view = frame.texture.create_view(&wgpu::TextureViewDescriptor::default());
            let t = start.elapsed().as_secs_f32();
            let (vx, vy, vw, vh) = if child_mode { (0, 0, cur_size.0, cur_size.1) } else {
                let vw = vp.2.min(cur_size.0.saturating_sub(vp.0)).max(1);
                let vh = vp.3.min(cur_size.1.saturating_sub(vp.1)).max(1);
                (vp.0.min(cur_size.0.saturating_sub(1)), vp.1.min(cur_size.1.saturating_sub(1)), vw, vh)
            };
            queue.write_buffer(&ubuf, 0, bytemuck::bytes_of(&Uniforms { t, aspect: vw as f32 / vh as f32, n: N_TRI as f32, pad: 0.0 }));
            let mut enc = device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: None });
            {
                let clear = if child_mode { wgpu::Color { r: 0.0, g: 0.0, b: 0.0, a: 1.0 } } else { wgpu::Color::TRANSPARENT };
                let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: None,
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view: &view,
                        depth_slice: None,
                        resolve_target: None,
                        ops: wgpu::Operations { load: wgpu::LoadOp::Clear(clear), store: wgpu::StoreOp::Store },
                    })],
                    depth_stencil_attachment: None,
                    timestamp_writes: None,
                    occlusion_query_set: None,
                    multiview_mask: None,
                });
                pass.set_viewport(vx as f32, vy as f32, vw as f32, vh as f32, 0.0, 1.0);
                pass.set_scissor_rect(vx, vy, vw, vh);
                pass.set_bind_group(0, &bind, &[]);
                pass.set_pipeline(&pipe_bg);
                pass.draw(0..3, 0..1);
                pass.set_pipeline(&pipe_tri);
                pass.draw(0..3, 0..N_TRI);
            }
            queue.submit(Some(enc.finish()));
            queue.present(frame);
            if reconfigured && strat() & 4 != 0 {
                // Swapchain nova nao bloqueia no vsync: completa 16,6 ms para nao passar de 60 quadros/s.
                let spent = t_acq.elapsed();
                if spent < Duration::from_micros(16_000) {
                    std::thread::sleep(Duration::from_micros(16_000) - spent);
                }
            }
            let t_end = Instant::now();

            if first_frame_ms.is_none() {
                let ms = start.elapsed().as_secs_f64() * 1000.0;
                first_frame_ms = Some(ms);
                shared.info.lock().unwrap()["primeiro_quadro_ms_desde_thread"] = json!((ms * 10.0).round() / 10.0);
            }
            acc.frames += 1;
            acc.intervals.push(t_acq.duration_since(last).as_secs_f32() * 1000.0);
            acc.work.push(t_end.duration_since(t_acq).as_secs_f32() * 1000.0);
            last = t_acq;

            if last_live.elapsed() > Duration::from_millis(500) {
                last_live = Instant::now();
                let n = acc.intervals.len();
                let recent: Vec<f32> = acc.intervals[n.saturating_sub(30)..].to_vec();
                let avg = recent.iter().sum::<f32>() / recent.len().max(1) as f32;
                *shared.live.lock().unwrap() = json!({
                    "fps": if avg > 0.0 { (1000.0 / avg * 10.0).round() / 10.0 } else { 0.0 },
                    "ms": (avg * 100.0).round() / 100.0, "w": cur_size.0, "h": cur_size.1, "fase": acc.name,
                });
            }
        }
        acc.flush(&shared);
    }
}
