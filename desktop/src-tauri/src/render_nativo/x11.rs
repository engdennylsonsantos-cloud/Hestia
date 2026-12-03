//! Apresentador nativo Linux X11 (0.2.8, F1): janela X filha do toplevel do Tauri.
//!
//! Desenho validado no spike F1a (`docs`/relatório): a webview não é uma janela X filha (o
//! WebKitGTK pinta dentro do toplevel), então a janela filha que criamos fica sempre por cima da
//! web naquela região; ela é posicionada no retângulo do `viewport.rect`, com **fundo "nenhum"**
//! (sem flash preto ao redimensionar), **forma X Shape/XFixes** com furos para os elementos web
//! que flutuam sobre a imagem (menus, popovers) e recebe o mouse direto do X.
//!
//! Threads e conexões (nunca se mistura o `Display*` do GTK):
//! - **thread da janela** (esta): `XOpenDisplay` próprio; cria/move/redimensiona a janela filha,
//!   aplica a forma, lê eventos (mouse, `Expose`) e os repassa;
//! - **thread de renderização** (a da sessão do render): outra conexão própria, aberta por
//!   [`abrir_alvo_de_render`], usada só pela superfície Vulkan. O ID da janela é global no servidor X,
//!   então as duas conexões enxergam a mesma janela.
//!
//! Mouse: **repassado** à interface como evento Tauri `render:input` (px CSS, formato de ponteiro do
//! DOM). A câmera continua toda na interface (`camera/*`: órbita, pan, zoom, inércia, pick); mover
//! essa lógica para o Rust duplicaria 3,6 mil linhas de TS sem ganho de latência perceptível (o
//! evento sai da thread da janela, sem passar pela thread principal do GTK).

use std::ffi::{c_int, c_ulong};
use std::ptr;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, OnceLock};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

use raw_window_handle::{RawDisplayHandle, RawWindowHandle, XlibDisplayHandle, XlibWindowHandle};
use render_service::nativo::{NativeShared, NativeTargetHandle, SurfaceTarget};
use tauri::{AppHandle, Emitter, Manager};
use x11_dl::xlib;

use super::{
    deve_focar_webview, evento_mouse, rect_fisico, regiao_visivel, OrdemCanais, RectCss, TipoMouse,
};

/// Espera entre rodadas da thread da janela quando nada chegou (latência máxima de um movimento).
const PASSO: Duration = Duration::from_millis(4);

/// `(tipo, x, y, botão X, estado X)` em pixels físicos da janela filha.
type EventoMouse = (TipoMouse, i32, i32, u32, u32);

/// Pixels crus lidos da janela filha (`largura × altura`, 4 bytes por pixel na ordem `ordem`).
pub struct QuadroX {
    pub largura: u32,
    pub altura: u32,
    pub ordem: OrdemCanais,
    pub pixels: Vec<u8>,
}

/// Quanto esperar a thread da janela responder a uma consulta (ela acorda a cada 4 ms).
const ESPERA_CONSULTA: Duration = Duration::from_secs(2);

enum Comando {
    Rect(RectCss),
    /// Posição do ponteiro em px físicos relativos à janela filha (`XQueryPointer`).
    Ponteiro(Sender<Option<(i32, i32)>>),
    /// Lê o conteúdo da janela filha (`XGetImage`).
    Captura(Sender<Result<Option<QuadroX>, String>>),
    Parar,
}

/// Alça clonável para consultar a thread da janela sem segurar o estado global.
#[derive(Clone)]
pub struct ClienteJanela {
    tx: Sender<Comando>,
}

impl ClienteJanela {
    /// Ponteiro em px físicos relativos à janela filha; `None` se a thread não respondeu.
    pub fn ponteiro(&self) -> Option<(i32, i32)> {
        let (rtx, rrx) = mpsc::channel();
        self.tx.send(Comando::Ponteiro(rtx)).ok()?;
        rrx.recv_timeout(ESPERA_CONSULTA).ok().flatten()
    }

    /// Pixels da janela filha; `Ok(None)` se não há o que ler (escondida, fora da tela, sem Xlib).
    pub fn capturar(&self) -> Result<Option<QuadroX>, String> {
        let (rtx, rrx) = mpsc::channel();
        self.tx
            .send(Comando::Captura(rtx))
            .map_err(|_| "a janela da prévia já foi encerrada".to_owned())?;
        rrx.recv_timeout(ESPERA_CONSULTA)
            .map_err(|_| "a janela da prévia não respondeu à captura".to_owned())?
    }
}

/// Janela filha e a thread que a mantém.
pub struct Apresentador {
    tx: Sender<Comando>,
    pub shared: Arc<NativeShared>,
    join: Option<JoinHandle<()>>,
}

/// ID X da janela filha, para a thread de renderização (um só apresentador por processo).
static FILHA: AtomicU64 = AtomicU64::new(0);

impl Apresentador {
    /// Cria a janela filha de `pai` (XID do toplevel do Tauri). `inicial` é o último retângulo da
    /// interface, se já chegou.
    pub fn iniciar(pai: u64, app: AppHandle, inicial: Option<RectCss>) -> Result<Self, String> {
        let shared = Arc::new(NativeShared::new());
        let (tx, rx) = mpsc::channel::<Comando>();
        let (pronto_tx, pronto_rx) = mpsc::channel::<Result<u64, String>>();
        let shared_thread = Arc::clone(&shared);
        let join = std::thread::Builder::new()
            .name("hestia-render-janela".to_owned())
            .spawn(move || thread_janela(pai, &app, &shared_thread, &rx, &pronto_tx, inicial))
            .map_err(|e| format!("thread da janela: {e}"))?;
        let filha = pronto_rx
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| "a janela filha não ficou pronta em 5 s".to_owned())??;
        FILHA.store(filha, Ordering::SeqCst);
        Ok(Self {
            tx,
            shared,
            join: Some(join),
        })
    }

    pub fn aplicar(&self, rect: RectCss) {
        let _ = self.tx.send(Comando::Rect(rect));
    }

    /// Alça para consultas à thread da janela (ponteiro, captura).
    #[must_use]
    pub fn cliente(&self) -> ClienteJanela {
        ClienteJanela {
            tx: self.tx.clone(),
        }
    }

    /// Destrói a janela filha e junta a thread (no máximo ~2 s).
    pub fn parar(&mut self) {
        self.shared.close();
        let _ = self.tx.send(Comando::Parar);
        FILHA.store(0, Ordering::SeqCst);
        if let Some(join) = self.join.take() {
            let fim = Instant::now() + Duration::from_secs(2);
            while !join.is_finished() && Instant::now() < fim {
                std::thread::sleep(Duration::from_millis(10));
            }
            if join.is_finished() {
                let _ = join.join();
            }
        }
    }
}

/// Fábrica do alvo da superfície, chamada na thread de renderização: conexão própria (aberta uma
/// vez e reaproveitada: o grafo pode sobreviver ao renderer durante um still).
pub fn abrir_alvo_de_render() -> Result<NativeTargetHandle, String> {
    // (`Display*` como inteiro, tela). Nunca fechado: vive até o fim do processo.
    static CONEXAO: OnceLock<(usize, c_int)> = OnceLock::new();
    let filha = FILHA.load(Ordering::SeqCst);
    if filha == 0 {
        return Err("a janela filha da prévia não existe".to_owned());
    }
    let (ptr, screen) = *CONEXAO.get_or_init(|| {
        let Ok(xl) = xlib::Xlib::open() else {
            return (0, 0);
        };
        // SAFETY: conexão nova e privada da thread de renderização.
        let (dpy, screen) = unsafe {
            let dpy = (xl.XOpenDisplay)(ptr::null());
            let screen = if dpy.is_null() {
                0
            } else {
                (xl.XDefaultScreen)(dpy)
            };
            (dpy, screen)
        };
        // `Xlib` (x11-dl) não descarrega a biblioteca ao cair: a conexão segue válida.
        (dpy as usize, screen)
    });
    if ptr == 0 {
        return Err("XOpenDisplay falhou para a thread de renderização".to_owned());
    }
    let dpy = ptr as *mut xlib::Display;
    let display = RawDisplayHandle::Xlib(XlibDisplayHandle::new(
        ptr::NonNull::new(dpy.cast()),
        screen,
    ));
    let window = RawWindowHandle::Xlib(XlibWindowHandle::new(filha));
    Ok(NativeTargetHandle {
        target: SurfaceTarget { display, window },
        keepalive: Box::new(()),
    })
}

struct X {
    xl: xlib::Xlib,
    dpy: *mut xlib::Display,
    screen: c_int,
    pai: u64,
    filha: u64,
    xf: Option<x11_dl::xfixes::Xlib>,
}

impl X {
    fn abrir(pai: u64) -> Result<Self, String> {
        let xl = xlib::Xlib::open().map_err(|e| format!("libX11: {e}"))?;
        // SAFETY: conexão nova e privada desta thread.
        let dpy = unsafe { (xl.XOpenDisplay)(ptr::null()) };
        if dpy.is_null() {
            return Err("XOpenDisplay falhou (sem servidor X?)".to_owned());
        }
        // SAFETY: `dpy` válido.
        let screen = unsafe { (xl.XDefaultScreen)(dpy) };
        let xf = x11_dl::xfixes::Xlib::open().ok();
        Ok(Self {
            xl,
            dpy,
            screen,
            pai,
            filha: 0,
            xf,
        })
    }

    fn criar_filha(&mut self) {
        // SAFETY: `dpy` e `pai` válidos; `filha` recém-criada.
        unsafe {
            let preto = (self.xl.XBlackPixel)(self.dpy, self.screen);
            self.filha =
                (self.xl.XCreateSimpleWindow)(self.dpy, self.pai, 0, 0, 16, 16, 0, 0, preto);
            (self.xl.XSelectInput)(
                self.dpy,
                self.filha,
                xlib::ButtonPressMask
                    | xlib::ButtonReleaseMask
                    | xlib::PointerMotionMask
                    | xlib::EnterWindowMask
                    | xlib::LeaveWindowMask
                    | xlib::ExposureMask,
            );
            // Fundo "nenhum": o X não limpa a janela (preto) a cada redimensionamento (spike 4.2).
            (self.xl.XSetWindowBackgroundPixmap)(self.dpy, self.filha, 0);
            (self.xl.XFlush)(self.dpy);
        }
    }

    fn tamanho_pai(&self) -> (u32, u32) {
        // SAFETY: `dpy`/`pai` válidos; `attr` é preenchido pelo X.
        unsafe {
            let mut attr: xlib::XWindowAttributes = std::mem::zeroed();
            (self.xl.XGetWindowAttributes)(self.dpy, self.pai, &mut attr);
            (attr.width.max(1) as u32, attr.height.max(1) as u32)
        }
    }

    fn posicionar(&self, x: i32, y: i32, w: u32, h: u32) {
        // SAFETY: `dpy`/`filha` válidos.
        unsafe {
            (self.xl.XMoveResizeWindow)(self.dpy, self.filha, x, y, w, h);
            (self.xl.XRaiseWindow)(self.dpy, self.filha);
            (self.xl.XFlush)(self.dpy);
        }
    }

    fn mapear(&self, ligar: bool) {
        // SAFETY: `dpy`/`filha` válidos.
        unsafe {
            if ligar {
                (self.xl.XMapRaised)(self.dpy, self.filha);
            } else {
                (self.xl.XUnmapWindow)(self.dpy, self.filha);
            }
            (self.xl.XFlush)(self.dpy);
        }
    }

    /// Forma da janela filha por XFixes: `None` = janela inteira; `Some(lista)` = só essas partes.
    fn forma(&self, regiao: Option<&[(i16, i16, u16, u16)]>) {
        let Some(xf) = self.xf.as_ref() else { return };
        // SAFETY: `dpy`/`filha` válidos; a região é criada e destruída aqui.
        unsafe {
            match regiao {
                None => (xf.XFixesSetWindowShapeRegion)(self.dpy, self.filha, 0, 0, 0, 0),
                Some(lista) => {
                    let mut v: Vec<xlib::XRectangle> = lista
                        .iter()
                        .map(|r| xlib::XRectangle {
                            x: r.0,
                            y: r.1,
                            width: r.2,
                            height: r.3,
                        })
                        .collect();
                    let regiao =
                        (xf.XFixesCreateRegion)(self.dpy, v.as_mut_ptr(), v.len() as c_int);
                    (xf.XFixesSetWindowShapeRegion)(self.dpy, self.filha, 0, 0, 0, regiao);
                    (xf.XFixesDestroyRegion)(self.dpy, regiao);
                }
            }
            (self.xl.XFlush)(self.dpy);
        }
    }

    /// Ponteiro em px físicos relativos à janela filha (pode cair fora dela).
    fn ponteiro(&self) -> Option<(i32, i32)> {
        let (mut raiz, mut filho) = (0_u64, 0_u64);
        let (mut rx, mut ry, mut wx, mut wy) = (0, 0, 0, 0);
        let mut mascara = 0_u32;
        // SAFETY: `dpy`/`filha` válidos; as saídas são locais.
        let mesma_tela = unsafe {
            (self.xl.XQueryPointer)(
                self.dpy,
                self.filha,
                &mut raiz,
                &mut filho,
                &mut rx,
                &mut ry,
                &mut wx,
                &mut wy,
                &mut mascara,
            )
        };
        (mesma_tela != 0).then_some((wx, wy))
    }

    /// Lê os pixels da janela filha. `Ok(None)` quando não dá para ler sem erro do servidor: janela
    /// não visível ou parcialmente fora da tela (o X devolve `BadMatch`, e o tratador padrão de erro
    /// do Xlib encerraria o processo — por isso essas condições são checadas antes e o tratador é
    /// trocado por um mudo só durante a leitura).
    fn capturar(&self) -> Result<Option<QuadroX>, String> {
        // SAFETY: `dpy`/`filha` válidos; a imagem devolvida é copiada e destruída aqui.
        unsafe {
            let mut attr: xlib::XWindowAttributes = std::mem::zeroed();
            if (self.xl.XGetWindowAttributes)(self.dpy, self.filha, &mut attr) == 0
                || attr.map_state != xlib::IsViewable
                || attr.width <= 0
                || attr.height <= 0
            {
                return Ok(None);
            }
            let raiz = (self.xl.XRootWindow)(self.dpy, self.screen);
            let (mut rx, mut ry, mut filho) = (0, 0, 0_u64);
            (self.xl.XTranslateCoordinates)(
                self.dpy, self.filha, raiz, 0, 0, &mut rx, &mut ry, &mut filho,
            );
            let (tela_l, tela_a) = (
                (self.xl.XDisplayWidth)(self.dpy, self.screen),
                (self.xl.XDisplayHeight)(self.dpy, self.screen),
            );
            if rx < 0 || ry < 0 || rx + attr.width > tela_l || ry + attr.height > tela_a {
                return Ok(None);
            }
            ERRO_X.store(false, Ordering::SeqCst);
            let anterior = (self.xl.XSetErrorHandler)(Some(ignorar_erro_x));
            let img = (self.xl.XGetImage)(
                self.dpy,
                self.filha,
                0,
                0,
                attr.width as u32,
                attr.height as u32,
                c_ulong::MAX,
                xlib::ZPixmap,
            );
            (self.xl.XSync)(self.dpy, 0);
            (self.xl.XSetErrorHandler)(anterior);
            if img.is_null() || ERRO_X.load(Ordering::SeqCst) {
                if !img.is_null() {
                    (self.xl.XDestroyImage)(img);
                }
                return Ok(None);
            }
            let resultado = copiar_ximage(&*img);
            (self.xl.XDestroyImage)(img);
            resultado.map(Some)
        }
    }

    /// Drena os eventos pendentes; devolve `(eventos de mouse, houve Expose)`. Movimentos
    /// consecutivos são fundidos no último (o X pode gerar centenas por segundo).
    fn eventos(&self) -> (Vec<EventoMouse>, bool) {
        let mut mouse: Vec<EventoMouse> = Vec::new();
        let mut expose = false;
        // SAFETY: `dpy` válido; `XNextEvent` só é chamado com evento pendente.
        unsafe {
            while (self.xl.XPending)(self.dpy) > 0 {
                let mut ev: xlib::XEvent = std::mem::zeroed();
                (self.xl.XNextEvent)(self.dpy, &mut ev);
                match ev.get_type() {
                    xlib::ButtonPress => {
                        let b = ev.button;
                        let tipo = if super::roda_dom(b.button).is_some() {
                            TipoMouse::Wheel
                        } else {
                            TipoMouse::Down
                        };
                        mouse.push((tipo, b.x, b.y, b.button, b.state));
                    }
                    xlib::ButtonRelease => {
                        let b = ev.button;
                        // A roda gera press+release: só o press conta.
                        if super::roda_dom(b.button).is_none() {
                            mouse.push((TipoMouse::Up, b.x, b.y, b.button, b.state));
                        }
                    }
                    xlib::MotionNotify => {
                        let m = ev.motion;
                        match mouse.last_mut() {
                            Some(ultimo) if ultimo.0 == TipoMouse::Move => {
                                *ultimo = (TipoMouse::Move, m.x, m.y, 0, m.state)
                            }
                            _ => mouse.push((TipoMouse::Move, m.x, m.y, 0, m.state)),
                        }
                    }
                    xlib::EnterNotify => {
                        let c = ev.crossing;
                        mouse.push((TipoMouse::Enter, c.x, c.y, 0, c.state));
                    }
                    xlib::LeaveNotify => {
                        let c = ev.crossing;
                        mouse.push((TipoMouse::Leave, c.x, c.y, 0, c.state));
                    }
                    xlib::Expose => expose = true,
                    _ => {}
                }
            }
        }
        (mouse, expose)
    }
}

/// Erro do servidor X durante a leitura da janela: só registra (ver [`X::capturar`]).
static ERRO_X: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

unsafe extern "C" fn ignorar_erro_x(_: *mut xlib::Display, _: *mut xlib::XErrorEvent) -> c_int {
    ERRO_X.store(true, Ordering::SeqCst);
    0
}

/// `XImage` ZPixmap de 32 bits por pixel -> bytes sem preenchimento de linha. Só entende as duas
/// ordens comuns (`0xff0000` = BGRX, `0xff` = RGBX); qualquer outra vira erro legível.
///
/// # Safety
/// `img.data` deve apontar para `bytes_per_line * height` bytes válidos (o que o `XGetImage` entrega).
unsafe fn copiar_ximage(img: &xlib::XImage) -> Result<QuadroX, String> {
    let ordem = match (img.bits_per_pixel, img.red_mask, img.byte_order) {
        (32, 0x00ff_0000, 0) => OrdemCanais::Bgrx,
        (32, 0x0000_00ff, 0) => OrdemCanais::Rgbx,
        (bpp, mascara, ordem_bytes) => {
            return Err(format!(
                "formato de imagem X não suportado (bpp {bpp}, máscara vermelha {mascara:#x}, ordem {ordem_bytes})"
            ))
        }
    };
    if img.width <= 0 || img.height <= 0 || img.data.is_null() {
        return Err("imagem X vazia".to_owned());
    }
    let (l, a, linha) = (
        img.width as usize,
        img.height as usize,
        img.bytes_per_line as usize,
    );
    if linha < l * 4 {
        return Err("linha da imagem X menor que o esperado".to_owned());
    }
    let bruto = std::slice::from_raw_parts(img.data.cast::<u8>(), linha * a);
    let mut pixels = Vec::with_capacity(l * a * 4);
    for y in 0..a {
        pixels.extend_from_slice(&bruto[y * linha..y * linha + l * 4]);
    }
    Ok(QuadroX {
        largura: l as u32,
        altura: a as u32,
        ordem,
        pixels,
    })
}

impl Drop for X {
    fn drop(&mut self) {
        // SAFETY: destrói só o que criamos e fecha a conexão desta thread.
        unsafe {
            if self.filha != 0 {
                (self.xl.XDestroyWindow)(self.dpy, self.filha);
            }
            (self.xl.XFlush)(self.dpy);
            (self.xl.XCloseDisplay)(self.dpy);
        }
    }
}

/// Aplica um retângulo: move/redimensiona a janela filha, recorta os oclusores e avisa a thread de
/// renderização (tamanho em px físicos e visibilidade).
fn aplicar(x: &X, rect: &RectCss, escala: &mut f64, shared: &NativeShared) {
    *escala = super::escala_valida(rect.scale);
    let Some(f) = rect_fisico(rect, x.tamanho_pai()) else {
        return;
    };
    x.posicionar(f.x, f.y, f.width, f.height);
    x.forma(regiao_visivel(&f, rect).as_deref());
    shared.set_size(f.width, f.height);
    shared.set_visible(rect.visible);
    x.mapear(rect.visible);
}

/// Responde às consultas da interface na própria thread da janela (a conexão X é só dela).
fn responder(x: &X, consulta: Comando) {
    match consulta {
        Comando::Ponteiro(resposta) => {
            let _ = resposta.send(x.ponteiro());
        }
        Comando::Captura(resposta) => {
            let _ = resposta.send(x.capturar());
        }
        Comando::Rect(_) | Comando::Parar => {}
    }
}

fn thread_janela(
    pai: u64,
    app: &AppHandle,
    shared: &Arc<NativeShared>,
    rx: &Receiver<Comando>,
    pronto: &Sender<Result<u64, String>>,
    inicial: Option<RectCss>,
) {
    let mut x = match X::abrir(pai) {
        Ok(x) => x,
        Err(e) => {
            let _ = pronto.send(Err(e));
            return;
        }
    };
    x.criar_filha();
    let _ = pronto.send(Ok(x.filha));
    let inicio = Instant::now();
    let mut escala = 1.0_f64;
    if let Some(rect) = inicial {
        aplicar(&x, &rect, &mut escala, shared);
    }
    loop {
        let mut ultimo: Option<RectCss> = None;
        let mut parar = false;
        match rx.recv_timeout(PASSO) {
            Ok(Comando::Rect(r)) => ultimo = Some(r),
            Ok(Comando::Parar) | Err(RecvTimeoutError::Disconnected) => parar = true,
            Ok(consulta) => responder(&x, consulta),
            Err(RecvTimeoutError::Timeout) => {}
        }
        // Retângulos que chegaram juntos colapsam no último (a interface manda um por quadro).
        while let Ok(c) = rx.try_recv() {
            match c {
                Comando::Rect(r) => ultimo = Some(r),
                Comando::Parar => parar = true,
                consulta => responder(&x, consulta),
            }
        }
        if parar || shared.is_closed() {
            break;
        }
        if let Some(rect) = ultimo {
            aplicar(&x, &rect, &mut escala, shared);
        }
        let (mouse, expose) = x.eventos();
        if expose {
            shared.request_redraw();
        }
        for (tipo, mx, my, botao, estado) in mouse {
            // r14/FP-10: a janela X filha não leva o foco de teclado ao webview; devolve-o ao
            // apertar um botão para WASD e atalhos continuarem chegando à interface.
            if deve_focar_webview(tipo) {
                if let Some(janela) = app.get_webview_window("main") {
                    let webview: &tauri::Webview = janela.as_ref();
                    let _ = webview.set_focus();
                }
            }
            let t = inicio.elapsed().as_millis() as u64;
            let _ = app.emit(
                "render:input",
                evento_mouse(tipo, mx, my, botao, estado, escala, t),
            );
        }
    }
    // `x` cai aqui: destrói a janela filha e fecha a conexão (antes da janela do Tauri).
}
