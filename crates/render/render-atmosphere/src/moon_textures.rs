//! Decodificação em CPU do mosaico lunar público (albedo e mapa de normais em espaço tangente).

use std::io::Cursor;

pub const MOON_TEX_WIDTH: u32 = 1024;
pub const MOON_TEX_HEIGHT: u32 = 512;
pub const MOON_HD_TEX_WIDTH: u32 = 2048;
pub const MOON_HD_TEX_HEIGHT: u32 = 1024;

const MOON_ALBEDO_PNG: &[u8] = include_bytes!("../assets/moon/moon_albedo.png");
const MOON_NORMAL_PNG: &[u8] = include_bytes!("../assets/moon/moon_normal.png");
const MOON_ALBEDO_HD_PNG: &[u8] = include_bytes!("../assets/moon/moon_albedo_hd.png");
const MOON_NORMAL_HEIGHT_HD_PNG: &[u8] = include_bytes!("../assets/moon/moon_normal_height_hd.png");

fn decode_rgba8(bytes: &[u8], expected_w: u32, expected_h: u32) -> Vec<u8> {
    let mut decoder = png::Decoder::new(Cursor::new(bytes));
    decoder.set_transformations(png::Transformations::EXPAND | png::Transformations::STRIP_16);
    let mut reader = decoder.read_info().expect("PNG lunar válido");
    let info = reader.info();
    assert_eq!(info.width, expected_w, "largura inesperada da textura lunar");
    assert_eq!(info.height, expected_h, "altura inesperada da textura lunar");
    let mut buf = vec![0u8; reader.output_buffer_size()];
    let out = reader.next_frame(&mut buf).expect("quadro PNG lunar válido");
    let data = &buf[..out.buffer_size()];
    match out.color_type {
        png::ColorType::Rgba => data.to_vec(),
        png::ColorType::Rgb => {
            let mut rgba = Vec::with_capacity((expected_w * expected_h * 4) as usize);
            for px in data.chunks_exact(3) {
                rgba.extend_from_slice(&[px[0], px[1], px[2], 255]);
            }
            rgba
        }
        png::ColorType::Grayscale => {
            let mut rgba = Vec::with_capacity((expected_w * expected_h * 4) as usize);
            for &g in data {
                rgba.extend_from_slice(&[g, g, g, 255]);
            }
            rgba
        }
        png::ColorType::GrayscaleAlpha => {
            let mut rgba = Vec::with_capacity((expected_w * expected_h * 4) as usize);
            for px in data.chunks_exact(2) {
                rgba.extend_from_slice(&[px[0], px[0], px[0], px[1]]);
            }
            rgba
        }
        other => panic!("formato PNG lunar não suportado: {other:?}"),
    }
}

/// Texturas lunares decodificadas em RGBA8 (`1024×512` padrão ou `2048×1024` sob demanda).
pub struct MoonMaps {
    pub width: u32,
    pub height: u32,
    pub albedo_rgba: Vec<u8>,
    pub normal_rgba: Vec<u8>,
}

impl MoonMaps {
    #[must_use]
    pub fn load() -> Self {
        Self {
            width: MOON_TEX_WIDTH,
            height: MOON_TEX_HEIGHT,
            albedo_rgba: decode_rgba8(MOON_ALBEDO_PNG, MOON_TEX_WIDTH, MOON_TEX_HEIGHT),
            normal_rgba: decode_rgba8(MOON_NORMAL_PNG, MOON_TEX_WIDTH, MOON_TEX_HEIGHT),
        }
    }

    /// Carrega o mosaico lunar de alta resolução (`2048×1024`, albedo + normais/altura) sob demanda.
    #[must_use]
    pub fn load_hd() -> Self {
        Self {
            width: MOON_HD_TEX_WIDTH,
            height: MOON_HD_TEX_HEIGHT,
            albedo_rgba: decode_rgba8(MOON_ALBEDO_HD_PNG, MOON_HD_TEX_WIDTH, MOON_HD_TEX_HEIGHT),
            normal_rgba: decode_rgba8(MOON_NORMAL_HEIGHT_HD_PNG, MOON_HD_TEX_WIDTH, MOON_HD_TEX_HEIGHT),
        }
    }
}

/// Gera a cadeia completa de mipmaps RGBA8 em CPU para evitar pixelização e aliasing com Lua ampliada.
#[must_use]
pub fn generate_mip_chain_rgba8(base: &[u8], width: u32, height: u32, is_normal_height: bool, is_srgb: bool) -> Vec<(u32, u32, Vec<u8>)> {
    let mut chain = Vec::new();
    chain.push((width, height, base.to_vec()));
    let mut cw = width;
    let mut ch = height;
    while cw > 1 || ch > 1 {
        let nw = (cw / 2).max(1);
        let nh = (ch / 2).max(1);
        let prev = &chain.last().expect("mip anterior").2;
        let mut next = vec![0_u8; (nw * nh * 4) as usize];
        for y in 0..nh {
            for x in 0..nw {
                let mut sum = [0.0_f32; 4];
                let mut count = 0.0_f32;
                for dy in 0..2 {
                    let sy = (y * 2 + dy).min(ch - 1);
                    for dx in 0..2 {
                        let sx = (x * 2 + dx).min(cw - 1);
                        let i = ((sy * cw + sx) * 4) as usize;
                        if is_normal_height {
                            sum[0] += f32::from(prev[i]) * (2.0 / 255.0) - 1.0;
                            sum[1] += f32::from(prev[i + 1]) * (2.0 / 255.0) - 1.0;
                            sum[2] += f32::from(prev[i + 2]) * (2.0 / 255.0) - 1.0;
                            sum[3] += f32::from(prev[i + 3]) / 255.0;
                        } else if is_srgb {
                            for c in 0..3 {
                                sum[c] += (f32::from(prev[i + c]) / 255.0).powf(2.2);
                            }
                            sum[3] += f32::from(prev[i + 3]) / 255.0;
                        } else {
                            for c in 0..4 {
                                sum[c] += f32::from(prev[i + c]) / 255.0;
                            }
                        }
                        count += 1.0;
                    }
                }
                let o = ((y * nw + x) * 4) as usize;
                if is_normal_height {
                    let nx = sum[0] / count;
                    let ny = sum[1] / count;
                    let nz = sum[2] / count;
                    let len = (nx * nx + ny * ny + nz * nz).sqrt().max(1e-5);
                    next[o] = (((nx / len) * 0.5 + 0.5).clamp(0.0, 1.0) * 255.0).round() as u8;
                    next[o + 1] = (((ny / len) * 0.5 + 0.5).clamp(0.0, 1.0) * 255.0).round() as u8;
                    next[o + 2] = (((nz / len) * 0.5 + 0.5).clamp(0.0, 1.0) * 255.0).round() as u8;
                    next[o + 3] = ((sum[3] / count).clamp(0.0, 1.0) * 255.0).round() as u8;
                } else if is_srgb {
                    for c in 0..3 {
                        next[o + c] = ((sum[c] / count).max(0.0).powf(1.0 / 2.2).clamp(0.0, 1.0) * 255.0).round() as u8;
                    }
                    next[o + 3] = ((sum[3] / count).clamp(0.0, 1.0) * 255.0).round() as u8;
                } else {
                    for c in 0..4 {
                        next[o + c] = ((sum[c] / count).clamp(0.0, 1.0) * 255.0).round() as u8;
                    }
                }
            }
        }
        chain.push((nw, nh, next));
        cw = nw;
        ch = nh;
    }
    chain
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn texturas_lunares_embutidas_decodificam_com_variacao() {
        let maps = MoonMaps::load();
        let expected_len = (MOON_TEX_WIDTH * MOON_TEX_HEIGHT * 4) as usize;
        assert_eq!(maps.albedo_rgba.len(), expected_len);
        assert_eq!(maps.normal_rgba.len(), expected_len);
        let a_min = maps.albedo_rgba.iter().copied().min().unwrap();
        let a_max = maps.albedo_rgba.iter().copied().max().unwrap();
        assert!(a_max > a_min + 40, "albedo lunar sem contraste: {a_min}..{a_max}");
    }
}
