//! Captura progressiva em blocos centro-para-fora (`V-Ray style`) para imagem final ("Capturar imagem").
//!
//! Pipeline em três passos limitando VRAM por bloco (mesmo em 4K na RX 580):
//! 0. **Prévia granulada imediata** (`<= 960×540`, `2 spp`): quadro completo rascunhado publicado logo
//!    no início em `LiveOutput` e na superfície nativa.
//! 1. **Blocos 64×64 do centro para as bordas**: sub-frustum exato em `TileCaptureTargets` (`64×64`),
//!    amostragem adaptativa por variância Welford + fio de CPU paralelo com [`render_post::oidn::OidnSession`]
//!    limpando e substituindo bloco a bloco na tela (mantendo prévia limpa durante a renderização).
//! 2. **Finalização sem costuras**: uma passada global de [`render_post::oidn::OidnSession`] sobre o buffer HDR linear
//!    completo (se habilitado) + pós-processamento/tonemap Hestia na resolução alvo.

use std::sync::mpsc::{self, Receiver};
use std::time::{Duration, Instant};

use render_post::oidn::{f32_to_f16_bits, OidnBuffers};
use render_raster::pathtrace_tile::{gerar_blocos_centro_para_fora, BlocoCaptura, COARSE_PASS_MAX_HEIGHT, COARSE_PASS_MAX_WIDTH};

use crate::frame_graph::{Frame, FrameStats};
use crate::job::{LiveFrame, LiveOutput};

/// Intervalo mínimo (~12 Hz) entre publicações de tela durante a substituição dos blocos.
pub const CAPTURE_BLOCK_PUBLISH_INTERVAL_MS: u64 = 80;
/// Largura máxima da prévia ao vivo durante captura 4K (`LiveOutput` WS/SHM não desperdiça banda).
pub const CAPTURE_LIVE_PREVIEW_MAX_W: u32 = 1920;
/// Altura máxima da prévia ao vivo durante captura 4K.
pub const CAPTURE_LIVE_PREVIEW_MAX_H: u32 = 1080;

/// Estado retido quando a Pass 2 (OIDN global + tonemap final) corre numa fase separada do job (`Denoising`).
pub struct PendingTiledOidn {
    pub width: u32,
    pub height: u32,
    pub buffers: OidnBuffers,
    pub frozen_ev: Option<f32>,
    pub awb_bytes: Option<[u8; 16]>,
    pub stats_base: FrameStats,
}

/// Parâmetros de execução da captura em blocos sobre [`crate::frame_graph::FrameGraph`].
pub struct TiledCaptureOptions<'a> {
    pub target_w: u32,
    pub target_h: u32,
    /// Contagem de amostras pedida explicitamente pelo cliente (`Some(n)` em `still_smoke`); `None` = adaptativo.
    pub explicit_samples: Option<u32>,
    pub live: Option<&'a LiveOutput>,
    pub cancel: &'a dyn Fn() -> bool,
    pub stop: &'a dyn Fn() -> bool,
    pub deadline_at: Option<Instant>,
    /// Recebe `(blocos_concluidos, total_de_blocos)` para o progresso do job.
    pub on_progress: &'a mut dyn FnMut(u32, u32),
    /// Se `true`, executa a Pass 2 (OIDN global + tonemap final) antes de retornar `frame`.
    /// Se `false` (quando `GpuStillRenderer` rodará `denoise_capture`), retorna `pending_oidn`.
    pub run_final_oidn: bool,
}

/// Resultado de `FrameGraph::run_tiled_capture`.
pub struct TiledCaptureResult {
    pub frame: Frame,
    pub pending_oidn: Option<PendingTiledOidn>,
}

/// Calcula as dimensões da Pass 0 (prévia granulada inicial `<= 960×540`), preservando a proporção.
#[must_use]
pub fn coarse_dimensions(target_w: u32, target_h: u32) -> (u32, u32) {
    clamp_dimensions_aspect(target_w, target_h, COARSE_PASS_MAX_WIDTH, COARSE_PASS_MAX_HEIGHT)
}

/// Calcula o tamanho do canvas de prévia ao vivo (`<= 1920×1080`), preservando a proporção.
#[must_use]
pub fn preview_canvas_dimensions(target_w: u32, target_h: u32) -> (u32, u32) {
    clamp_dimensions_aspect(target_w, target_h, CAPTURE_LIVE_PREVIEW_MAX_W, CAPTURE_LIVE_PREVIEW_MAX_H)
}

fn clamp_dimensions_aspect(w: u32, h: u32, max_w: u32, max_h: u32) -> (u32, u32) {
    let w = w.max(2);
    let h = h.max(2);
    if w <= max_w && h <= max_h {
        return (w, h);
    }
    let scale = (max_w as f64 / w as f64).min(max_h as f64 / h as f64);
    let out_w = ((w as f64 * scale).round() as u32).clamp(2, max_w);
    let out_h = ((h as f64 * scale).round() as u32).clamp(2, max_h);
    (out_w, out_h)
}

/// Reamostra um quadro `RGBA8` (`src_w × src_h`) para (`dst_w × dst_h`) por interpolação bilinear na CPU.
#[must_use]
pub fn upscale_rgba8_bilinear(src: &[u8], src_w: u32, src_h: u32, dst_w: u32, dst_h: u32) -> Vec<u8> {
    let dst_w = dst_w.max(1);
    let dst_h = dst_h.max(1);
    let expected_src = (src_w as usize).saturating_mul(src_h as usize).saturating_mul(4);
    if src_w == 0 || src_h == 0 || src.len() < expected_src {
        return vec![0; (dst_w as usize) * (dst_h as usize) * 4];
    }
    if src_w == dst_w && src_h == dst_h {
        return src[..expected_src].to_vec();
    }
    let mut out = vec![0_u8; (dst_w as usize) * (dst_h as usize) * 4];
    let scale_x = src_w as f32 / dst_w as f32;
    let scale_y = src_h as f32 / dst_h as f32;
    for dy in 0..dst_h {
        let sy = ((dy as f32 + 0.5) * scale_y - 0.5).clamp(0.0, (src_h - 1) as f32);
        let y0 = sy.floor() as u32;
        let y1 = (y0 + 1).min(src_h - 1);
        let fy = sy - y0 as f32;
        for dx in 0..dst_w {
            let sx = ((dx as f32 + 0.5) * scale_x - 0.5).clamp(0.0, (src_w - 1) as f32);
            let x0 = sx.floor() as u32;
            let x1 = (x0 + 1).min(src_w - 1);
            let fx = sx - x0 as f32;
            let i00 = ((y0 * src_w + x0) * 4) as usize;
            let i10 = ((y0 * src_w + x1) * 4) as usize;
            let i01 = ((y1 * src_w + x0) * 4) as usize;
            let i11 = ((y1 * src_w + x1) * 4) as usize;
            let dst_idx = ((dy * dst_w + dx) * 4) as usize;
            for c in 0..4 {
                let top = f32::from(src[i00 + c]) * (1.0 - fx) + f32::from(src[i10 + c]) * fx;
                let bot = f32::from(src[i01 + c]) * (1.0 - fx) + f32::from(src[i11 + c]) * fx;
                out[dst_idx + c] = (top * (1.0 - fy) + bot * fy).round().clamp(0.0, 255.0) as u8;
            }
        }
    }
    out
}

/// Curva fílmica rápida para exibição ao vivo dos blocos 64×64 limpos enquanto a captura progride.
/// A imagem final usa o [`render_post::TonemapPass`] completo do Hestia (LUT/grade/bloom/local tonemap).
#[must_use]
pub fn preview_tonemap_tile_rgba8(hdr_rgb: &[f32], w: u32, h: u32, exposure_ev: f32) -> Vec<u8> {
    let pixels = (w as usize).saturating_mul(h as usize);
    let mut out = Vec::with_capacity(pixels * 4);
    let ev_scale = if exposure_ev.is_finite() { 2.0_f32.powf(exposure_ev) } else { 1.0 };
    for px in hdr_rgb.chunks_exact(3).take(pixels) {
        for &ch in px {
            let x = (ch.max(0.0) * ev_scale).min(65_504.0);
            // Curva ACES filmic aproximada (Narkowicz) para manter contraste coerente na prévia por bloco.
            let mapped = ((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)).clamp(0.0, 1.0);
            let srgb = if mapped <= 0.003_130_8 {
                12.92 * mapped
            } else {
                1.055 * mapped.powf(1.0 / 2.4) - 0.055
            };
            out.push((srgb.clamp(0.0, 1.0) * 255.0).round() as u8);
        }
        out.push(255);
    }
    out
}

/// Grava um bloco `RGBA8` (`tile.width × tile.height` na imagem alvo) dentro do canvas de prévia (`dst_w × dst_h`).
pub fn blit_tile_into_preview(tile: BlocoCaptura, tile_rgba8: &[u8], dst: &mut [u8], target_w: u32, target_h: u32, dst_w: u32, dst_h: u32) {
    if target_w == 0 || target_h == 0 || dst_w == 0 || dst_h == 0 || tile.width == 0 || tile.height == 0 {
        return;
    }
    if tile_rgba8.len() < (tile.width as usize) * (tile.height as usize) * 4 {
        return;
    }
    if target_w == dst_w && target_h == dst_h {
        let row_bytes = (tile.width as usize) * 4;
        for ly in 0..tile.height {
            let gy = tile.y + ly;
            if gy >= dst_h {
                break;
            }
            let src_start = (ly as usize) * row_bytes;
            let dst_start = ((gy * dst_w + tile.x) as usize) * 4;
            let avail = row_bytes.min(dst.len().saturating_sub(dst_start));
            dst[dst_start..dst_start + avail].copy_from_slice(&tile_rgba8[src_start..src_start + avail]);
        }
        return;
    }

    let x0 = ((u64::from(tile.x) * u64::from(dst_w)) / u64::from(target_w)) as u32;
    let x1 = (((u64::from(tile.x + tile.width) * u64::from(dst_w)).div_ceil(u64::from(target_w))) as u32).min(dst_w);
    let y0 = ((u64::from(tile.y) * u64::from(dst_h)) / u64::from(target_h)) as u32;
    let y1 = (((u64::from(tile.y + tile.height) * u64::from(dst_h)).div_ceil(u64::from(target_h))) as u32).min(dst_h);
    for dy in y0..y1 {
        let fy = ((u64::from(dy) * u64::from(target_h)) / u64::from(dst_h)) as u32;
        let ly = fy.saturating_sub(tile.y).min(tile.height - 1);
        for dx in x0..x1 {
            let fx = ((u64::from(dx) * u64::from(target_w)) / u64::from(dst_w)) as u32;
            let lx = fx.saturating_sub(tile.x).min(tile.width - 1);
            let s_idx = ((ly * tile.width + lx) * 4) as usize;
            let d_idx = ((dy * dst_w + dx) * 4) as usize;
            dst[d_idx..d_idx + 4].copy_from_slice(&tile_rgba8[s_idx..s_idx + 4]);
        }
    }
}

/// Copia um bloco `(tile.width × tile.height)` de HDR + guias (`albedo`/`normal`) para os buffers completos
/// da imagem e opcionalmente retorna as cópias contíguas para o worker OIDN de tela.
#[allow(clippy::too_many_arguments)]
pub fn extract_tile_to_full_buffers(
    tile: BlocoCaptura,
    tile_stride_w: u32,
    tile_accum: &[[f32; 4]],
    tile_albedo_rgb: &[f32],
    tile_normal_rgb: &[f32],
    full_w: u32,
    full_hdr_rgb: &mut [f32],
    full_albedo_rgb: &mut [f32],
    full_normal_rgb: &mut [f32],
    build_worker_copy: bool,
) -> Option<(Vec<f32>, Vec<f32>, Vec<f32>)> {
    let n_px = tile.pixel_count();
    let (mut t_hdr, mut t_alb, mut t_nrm) = if build_worker_copy {
        (Vec::with_capacity(n_px * 3), Vec::with_capacity(n_px * 3), Vec::with_capacity(n_px * 3))
    } else {
        (Vec::new(), Vec::new(), Vec::new())
    };

    for ly in 0..tile.height {
        let gy = (tile.y + ly) as usize;
        let gx0 = tile.x as usize;
        for lx in 0..tile.width {
            let s_px = (ly * tile_stride_w + lx) as usize;
            let s3 = s_px * 3;
            let d3 = (gy * (full_w as usize) + gx0 + lx as usize) * 3;
            let acc = tile_accum[s_px];
            let hdr = [
                if acc[0].is_finite() { acc[0].clamp(0.0, 65_504.0) } else { 0.0 },
                if acc[1].is_finite() { acc[1].clamp(0.0, 65_504.0) } else { 0.0 },
                if acc[2].is_finite() { acc[2].clamp(0.0, 65_504.0) } else { 0.0 },
            ];
            let alb = [tile_albedo_rgb[s3], tile_albedo_rgb[s3 + 1], tile_albedo_rgb[s3 + 2]];
            let nrm = [tile_normal_rgb[s3], tile_normal_rgb[s3 + 1], tile_normal_rgb[s3 + 2]];
            full_hdr_rgb[d3..d3 + 3].copy_from_slice(&hdr);
            full_albedo_rgb[d3..d3 + 3].copy_from_slice(&alb);
            full_normal_rgb[d3..d3 + 3].copy_from_slice(&nrm);
            if build_worker_copy {
                t_hdr.extend_from_slice(&hdr);
                t_alb.extend_from_slice(&alb);
                t_nrm.extend_from_slice(&nrm);
            }
        }
    }
    build_worker_copy.then_some((t_hdr, t_alb, t_nrm))
}

/// Extrai somente a região válida `(0..tile.width, 0..tile.height)` do acumulador `tile_stride_w × tile_stride_h`
/// para a checagem de convergência Welford sem incluir pixels residuais fora da borda do bloco.
#[must_use]
pub fn extract_valid_accum(tile: BlocoCaptura, tile_stride_w: u32, accum: &[[f32; 4]]) -> Vec<[f32; 4]> {
    if tile.width == tile_stride_w && accum.len() == tile.pixel_count() {
        return accum.to_vec();
    }
    let mut out = Vec::with_capacity(tile.pixel_count());
    for ly in 0..tile.height {
        let start = (ly * tile_stride_w) as usize;
        let end = start + tile.width as usize;
        if end <= accum.len() {
            out.extend_from_slice(&accum[start..end]);
        }
    }
    out
}

/// Empacota `width × height × 3` `f32` lineares em bytes `Rgba16Float` (alfa `1.0`) para upload GPU.
#[must_use]
pub fn pack_rgb32_to_rgba16f(rgb: &[f32], width: u32, height: u32) -> Vec<u8> {
    let pixels = (width as usize).saturating_mul(height as usize);
    let mut out = Vec::with_capacity(pixels * 8);
    let one_bits = f32_to_f16_bits(1.0).to_le_bytes();
    for px in rgb.chunks_exact(3).take(pixels) {
        out.extend_from_slice(&f32_to_f16_bits(px[0]).to_le_bytes());
        out.extend_from_slice(&f32_to_f16_bits(px[1]).to_le_bytes());
        out.extend_from_slice(&f32_to_f16_bits(px[2]).to_le_bytes());
        out.extend_from_slice(&one_bits);
    }
    out
}

/// Mensagem enviada ao worker paralelo de CPU para limpar e converter um bloco para prévia.
pub struct TileDenoiseTask {
    pub tile: BlocoCaptura,
    pub buffers: OidnBuffers,
}

/// Bloco já filtrado e tonemapeado em `RGBA8`, pronto para entrar no canvas ao vivo.
pub struct DenoisedTilePreview {
    pub tile: BlocoCaptura,
    pub rgba8: Vec<u8>,
}

/// Drena os blocos prontos do worker OIDN, aplica no canvas de prévia e retorna `true` se publicou agora.
#[allow(clippy::too_many_arguments)]
pub fn drain_tile_previews(
    rx: &Receiver<DenoisedTilePreview>,
    canvas: &mut [u8],
    target_w: u32,
    target_h: u32,
    preview_w: u32,
    preview_h: u32,
    live: Option<&LiveOutput>,
    last_publish: &mut Instant,
    force_publish: bool,
) -> bool {
    let mut updated = false;
    while let Ok(done) = rx.try_recv() {
        blit_tile_into_preview(done.tile, &done.rgba8, canvas, target_w, target_h, preview_w, preview_h);
        updated = true;
    }
    if (updated || force_publish) && (force_publish || last_publish.elapsed() >= Duration::from_millis(CAPTURE_BLOCK_PUBLISH_INTERVAL_MS)) {
        if let Some(live) = live {
            live.store(LiveFrame {
                width: preview_w,
                height: preview_h,
                pixels: canvas.to_vec(),
            });
        }
        *last_publish = Instant::now();
        return updated || force_publish;
    }
    false
}

/// Tripla `(cor RGB, albedo RGB, normal RGB)` em f32 linear de uma captura/bloco em blocos.
pub type BufferAovTriplo = (Vec<f32>, Vec<f32>, Vec<f32>);

/// Núcleo puro testável sem GPU que valida a ordem canônica:
/// Pass 0 (prévia granulada inteira) → Pass 1 (blocos 64×64 centro-para-fora + worker paralelo) → Pass 2 (final).
#[allow(clippy::too_many_arguments)]
pub fn executar_captura_blocos_abstrata<RCoarse, RTile, DTiles, DFinal, PLive, PProg>(
    target_w: u32,
    target_h: u32,
    tile_size: u32,
    exposure_ev: f32,
    cancel: &dyn Fn() -> bool,
    stop: &dyn Fn() -> bool,
    mut render_coarse: RCoarse,
    mut render_tile: RTile,
    mut denoise_tile_fn: DTiles,
    mut denoise_final_fn: DFinal,
    mut on_live: PLive,
    mut on_progress: PProg,
) -> Result<BufferAovTriplo, &'static str>
where
    RCoarse: FnMut(u32, u32) -> Result<Vec<u8>, &'static str>,
    RTile: FnMut(BlocoCaptura) -> Result<BufferAovTriplo, &'static str>,
    DTiles: FnMut(&mut OidnBuffers) + Send,
    DFinal: FnMut(&mut OidnBuffers) -> Result<(), &'static str>,
    PLive: FnMut(u32, u32, &[u8]),
    PProg: FnMut(u32, u32),
{
    if cancel() {
        return Err("cancelled");
    }
    let (cw, ch) = coarse_dimensions(target_w, target_h);
    let (pw, ph) = preview_canvas_dimensions(target_w, target_h);
    let coarse_rgba = render_coarse(cw, ch)?;
    let mut canvas = upscale_rgba8_bilinear(&coarse_rgba, cw, ch, pw, ph);
    on_live(pw, ph, &canvas);

    let tiles = gerar_blocos_centro_para_fora(target_w, target_h, tile_size);
    let total_tiles = tiles.len() as u32;
    let total_px = (target_w as usize) * (target_h as usize);
    let mut full_hdr = vec![0.0_f32; total_px * 3];
    let mut full_alb = vec![0.0_f32; total_px * 3];
    let mut full_nrm = vec![0.0_f32; total_px * 3];

    let mut aborted = false;
    std::thread::scope(|scope| {
        let (task_tx, task_rx) = mpsc::sync_channel::<TileDenoiseTask>(4);
        let (done_tx, done_rx) = mpsc::sync_channel::<DenoisedTilePreview>(8);

        let worker = scope.spawn(move || {
            while let Ok(mut task) = task_rx.recv() {
                denoise_tile_fn(&mut task.buffers);
                let rgba8 = preview_tonemap_tile_rgba8(&task.buffers.color_rgb, task.buffers.width, task.buffers.height, exposure_ev);
                let _ = done_tx.send(DenoisedTilePreview { tile: task.tile, rgba8 });
            }
        });

        for (idx, tile) in tiles.iter().copied().enumerate() {
            if cancel() || stop() {
                aborted = true;
                break;
            }
            let Ok((th, ta, tn)) = render_tile(tile) else {
                aborted = true;
                break;
            };
            for ly in 0..tile.height as usize {
                let row_src = ly * (tile.width as usize) * 3;
                let row_dst = ((tile.y as usize + ly) * (target_w as usize) + tile.x as usize) * 3;
                let row_len = (tile.width as usize) * 3;
                full_hdr[row_dst..row_dst + row_len].copy_from_slice(&th[row_src..row_src + row_len]);
                full_alb[row_dst..row_dst + row_len].copy_from_slice(&ta[row_src..row_src + row_len]);
                full_nrm[row_dst..row_dst + row_len].copy_from_slice(&tn[row_src..row_src + row_len]);
            }
            let _ = task_tx.send(TileDenoiseTask {
                tile,
                buffers: OidnBuffers {
                    width: tile.width,
                    height: tile.height,
                    color_rgb: th,
                    albedo_rgb: Some(ta),
                    normal_rgb: Some(tn),
                },
            });
            let mut flush = false;
            while let Ok(done) = done_rx.try_recv() {
                blit_tile_into_preview(done.tile, &done.rgba8, &mut canvas, target_w, target_h, pw, ph);
                flush = true;
            }
            if flush {
                on_live(pw, ph, &canvas);
            }
            on_progress((idx as u32) + 1, total_tiles);
        }

        drop(task_tx);
        let _ = worker.join();
        if !aborted {
            let mut flush = false;
            while let Ok(done) = done_rx.try_recv() {
                blit_tile_into_preview(done.tile, &done.rgba8, &mut canvas, target_w, target_h, pw, ph);
                flush = true;
            }
            if flush {
                on_live(pw, ph, &canvas);
            }
        }
    });

    if cancel() || aborted {
        return Err("cancelled");
    }
    let mut final_buf = OidnBuffers {
        width: target_w,
        height: target_h,
        color_rgb: full_hdr,
        albedo_rgb: Some(full_alb),
        normal_rgb: Some(full_nrm),
    };
    denoise_final_fn(&mut final_buf)?;
    Ok((
        final_buf.color_rgb,
        final_buf.albedo_rgb.unwrap_or_default(),
        final_buf.normal_rgb.unwrap_or_default(),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

    #[test]
    fn dimensoes_coarse_preservam_proporcao_e_teto() {
        assert_eq!(coarse_dimensions(1920, 1080), (960, 540));
        assert_eq!(coarse_dimensions(3840, 2160), (960, 540));
        assert_eq!(coarse_dimensions(1280, 720), (960, 540));
        assert_eq!(coarse_dimensions(640, 360), (640, 360));
        assert_eq!(preview_canvas_dimensions(3840, 2160), (1920, 1080));
        assert_eq!(preview_canvas_dimensions(1280, 720), (1280, 720));
    }

    #[test]
    fn orquestracao_blocos_emite_previa_coarse_depois_centro_para_fora_e_pass2_final() {
        let events = std::cell::RefCell::new(Vec::<String>::new());
        let mut live_sizes = Vec::new();
        let mut progress_steps = Vec::new();
        let tile_order = std::sync::Mutex::new(Vec::new());
        let final_called = AtomicBool::new(false);

        let res = executar_captura_blocos_abstrata(
            192,
            128,
            64,
            0.0,
            &|| false,
            &|| false,
            |cw, ch| {
                events.borrow_mut().push(format!("coarse:{cw}x{ch}"));
                Ok(vec![128; (cw * ch * 4) as usize])
            },
            |tile| {
                events.borrow_mut().push(format!("tile:{},{}", tile.x, tile.y));
                let n = tile.pixel_count() * 3;
                Ok((vec![0.5; n], vec![0.4; n], vec![0.0; n]))
            },
            |buf| {
                tile_order.lock().unwrap().push((buf.width, buf.height));
                for v in &mut buf.color_rgb {
                    *v = 0.75;
                }
            },
            |full_buf| {
                final_called.store(true, Ordering::SeqCst);
                assert_eq!((full_buf.width, full_buf.height), (192, 128));
                Ok(())
            },
            |pw, ph, rgba| {
                live_sizes.push((pw, ph, rgba[0]));
            },
            |done, total| {
                progress_steps.push((done, total));
            },
        )
        .expect("captura simulada conclui");

        let events = events.into_inner();
        assert!(events.first().unwrap().starts_with("coarse:192x128"));
        assert!(final_called.load(Ordering::SeqCst));
        assert_eq!(res.0.len(), 192 * 128 * 3);
        assert_eq!(progress_steps.last().copied(), Some((6, 6)));
        assert!(!live_sizes.is_empty());
        // Os primeiros blocos vêm da coluna central (64,0) e (64,64), empatados à mesma distância do centro.
        assert_eq!(events[1], "tile:64,0");
        assert_eq!(events[2], "tile:64,64");
    }

    #[test]
    fn cancelamento_interrompe_antes_de_processar_todos_os_blocos() {
        let cancel_after_one = AtomicBool::new(false);
        let rendered_tiles = AtomicUsize::new(0);

        let res = executar_captura_blocos_abstrata(
            256,
            256,
            64,
            0.0,
            &|| cancel_after_one.load(Ordering::SeqCst),
            &|| false,
            |cw, ch| Ok(vec![100; (cw * ch * 4) as usize]),
            |tile| {
                rendered_tiles.fetch_add(1, Ordering::SeqCst);
                cancel_after_one.store(true, Ordering::SeqCst);
                let n = tile.pixel_count() * 3;
                Ok((vec![0.3; n], vec![0.3; n], vec![0.0; n]))
            },
            |_buf| {},
            |_full| panic!("Pass 2 não deve rodar quando cancelado"),
            |_pw, _ph, _rgba| {},
            |_done, _total| {},
        );

        assert_eq!(res.err(), Some("cancelled"));
        assert_eq!(rendered_tiles.load(Ordering::SeqCst), 1);
    }
}
