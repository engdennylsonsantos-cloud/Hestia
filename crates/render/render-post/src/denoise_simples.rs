//! Filtro de reserva da captura quando o denoiser por IA (OIDN) não carrega: à-trous guiado em CPU sobre o HDR linear.
//!
//! Filtra a irradiância (cor dividida pelo albedo, para não borrar texturas) com 5 iterações de kernel B3 (passo 1, 2, 4,
//! 8, 16), parando nas arestas pela normal e pelo albedo e, com tolerância decrescente, pela luminância comprimida.
//! É bem mais simples que o OIDN (sem rede treinada): serve para a imagem não sair crua, não para igualar a qualidade.

use crate::oidn::OidnBuffers;

const ITERATIONS: u32 = 5;
const KERNEL: [f32; 3] = [1.0, 2.0 / 3.0, 1.0 / 6.0];
const ALBEDO_FLOOR: f32 = 0.04;

#[inline]
fn compressed_luma(c: [f32; 3]) -> f32 {
    let l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    l / (1.0 + l)
}

/// Filtra `buffers.color_rgb` no lugar. Sem albedo e normal (guias ausentes) não faz nada e devolve `false`.
pub fn denoise_guided_hdr(buffers: &mut OidnBuffers) -> bool {
    let (w, h) = (buffers.width as usize, buffers.height as usize);
    let (Some(albedo), Some(normal)) = (buffers.albedo_rgb.as_ref(), buffers.normal_rgb.as_ref()) else {
        return false;
    };
    let n = w * h;
    if w == 0 || h == 0 || buffers.color_rgb.len() != n * 3 || albedo.len() != n * 3 || normal.len() != n * 3 {
        return false;
    }
    let guard = |p: usize| {
        [
            albedo[p * 3].max(ALBEDO_FLOOR),
            albedo[p * 3 + 1].max(ALBEDO_FLOOR),
            albedo[p * 3 + 2].max(ALBEDO_FLOOR),
        ]
    };
    let mut current: Vec<[f32; 3]> = (0..n)
        .map(|p| {
            let a = guard(p);
            [
                buffers.color_rgb[p * 3] / a[0],
                buffers.color_rgb[p * 3 + 1] / a[1],
                buffers.color_rgb[p * 3 + 2] / a[2],
            ]
        })
        .collect();
    let threads = std::thread::available_parallelism().map_or(2, std::num::NonZeroUsize::get).clamp(1, 16);
    let rows_per_chunk = h.div_ceil(threads).max(1);
    for iter in 0..ITERATIONS {
        let step = 1_i64 << iter;
        let sigma_l = 0.35 / (1 << iter) as f32 + 0.02;
        let mut next = vec![[0.0_f32; 3]; n];
        let src = &current;
        std::thread::scope(|scope| {
            for (chunk_index, rows) in next.chunks_mut(rows_per_chunk * w).enumerate() {
                let y0 = chunk_index * rows_per_chunk;
                scope.spawn(move || {
                    for (local, out) in rows.iter_mut().enumerate() {
                        let (x, y) = ((local % w) as i64, (y0 + local / w) as i64);
                        let p = y as usize * w + x as usize;
                        let (np, ap, lp) = ([normal[p * 3], normal[p * 3 + 1], normal[p * 3 + 2]], guard(p), compressed_luma(src[p]));
                        let mut sum = [0.0_f32; 3];
                        let mut wsum = 0.0_f32;
                        for dy in -2_i64..=2 {
                            let yy = y + dy * step;
                            if yy < 0 || yy >= h as i64 {
                                continue;
                            }
                            for dx in -2_i64..=2 {
                                let xx = x + dx * step;
                                if xx < 0 || xx >= w as i64 {
                                    continue;
                                }
                                let q = yy as usize * w + xx as usize;
                                let k = KERNEL[dx.unsigned_abs() as usize] * KERNEL[dy.unsigned_abs() as usize];
                                let nq = [normal[q * 3], normal[q * 3 + 1], normal[q * 3 + 2]];
                                let wn = (np[0] * nq[0] + np[1] * nq[1] + np[2] * nq[2]).max(0.0).powi(32);
                                let aq = guard(q);
                                let da = (ap[0] - aq[0]).abs() + (ap[1] - aq[1]).abs() + (ap[2] - aq[2]).abs();
                                let wa = (-da * 8.0).exp();
                                let dl = compressed_luma(src[q]) - lp;
                                let wl = (-(dl * dl) / (2.0 * sigma_l * sigma_l)).exp();
                                let wgt = k * wn * wa * wl;
                                wsum += wgt;
                                sum[0] += wgt * src[q][0];
                                sum[1] += wgt * src[q][1];
                                sum[2] += wgt * src[q][2];
                            }
                        }
                        *out = if wsum > 1e-6 { [sum[0] / wsum, sum[1] / wsum, sum[2] / wsum] } else { src[p] };
                    }
                });
            }
        });
        current = next;
    }
    for (p, c) in current.iter().enumerate().take(n) {
        let a = guard(p);
        buffers.color_rgb[p * 3] = c[0] * a[0];
        buffers.color_rgb[p * 3 + 1] = c[1] * a[1];
        buffers.color_rgb[p * 3 + 2] = c[2] * a[2];
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ruido(seed: &mut u32) -> f32 {
        *seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        ((*seed >> 8) as f32 / 16_777_216.0) - 0.5
    }

    #[test]
    fn reduz_ruido_em_superficie_plana_e_preserva_a_aresta_de_albedo() {
        let (w, h) = (64_usize, 32_usize);
        let mut seed = 7_u32;
        let mut color = Vec::new();
        let mut albedo = Vec::new();
        for _y in 0..h {
            for x in 0..w {
                let a = if x < w / 2 { 0.2 } else { 0.8 };
                let base = 2.0 * a;
                let v = base * (1.0 + 0.6 * ruido(&mut seed));
                color.extend_from_slice(&[v, v, v]);
                albedo.extend_from_slice(&[a, a, a]);
            }
        }
        let normal: Vec<f32> = (0..w * h).flat_map(|_| [0.0, 0.0, 1.0]).collect();
        let mut buffers = OidnBuffers {
            width: w as u32,
            height: h as u32,
            color_rgb: color.clone(),
            albedo_rgb: Some(albedo),
            normal_rgb: Some(normal),
        };
        assert!(denoise_guided_hdr(&mut buffers));
        let desvio = |data: &[f32], x0: usize, x1: usize, base: f32| -> f32 {
            let mut soma = 0.0;
            let mut cont = 0.0;
            for y in 0..h {
                for x in x0..x1 {
                    let d = data[(y * w + x) * 3] - base;
                    soma += d * d;
                    cont += 1.0;
                }
            }
            (soma / cont).sqrt()
        };
        assert!(desvio(&buffers.color_rgb, 4, 28, 0.4) < 0.3 * desvio(&color, 4, 28, 0.4));
        // A aresta de albedo (x = 32) continua nítida: os dois lados mantêm a média de cada lado.
        let lado = |x: usize| buffers.color_rgb[(h / 2 * w + x) * 3];
        assert!((lado(24) - 0.4).abs() < 0.08 && (lado(40) - 1.6).abs() < 0.3, "{} {}", lado(24), lado(40));
    }

    #[test]
    fn sem_guias_nao_mexe() {
        let mut b = OidnBuffers {
            width: 2,
            height: 2,
            color_rgb: vec![1.0; 12],
            albedo_rgb: None,
            normal_rgb: None,
        };
        assert!(!denoise_guided_hdr(&mut b));
    }
}
