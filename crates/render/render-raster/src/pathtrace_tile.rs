//! Planejamento por blocos (`64×64`, do centro para fora) e controle de amostragem adaptativa
//! por variância Welford para a captura final (`G-captura-blocos`, estilo V-Ray).
//!
//! Módulo **puro** (sem GPU nem I/O): gera a ordem em espiral centrada, calcula o orçamento por
//! predefinição e avalia a convergência estatística de cada bloco pela variância acumulada no
//! canal `.w` do acumulador do path tracer.

use render_core::settings::CaptureQuality;

/// Tamanho nominal dos blocos de captura (`~64×64`, equilibrando latência, AA e granularidade).
// spec: G-captura-blocos (2026-12-05) — blocos ~64×64 com memória limitada por bloco.
pub const CAPTURE_TILE_SIZE: u32 = 64;
/// Lado dos blocos do path tracer na captura final (`run_tiled_capture`). Blocos de 64 px despachavam só 64 grupos de
/// trabalho por lote e deixavam a GPU subutilizada (medido: 256 px é 2,7x mais rápido a 720p, 128 spp, RX 580); 256 px
/// ainda cabe em poucas centenas de ms por lote (longe do limite de tempo do driver) e usa ~4 MB de alvos por bloco.
// spec: render-plano-029 item 2 (2026-12-11) — blocos de 256 px na captura; `CAPTURE_TILE_SIZE` fica como grade lógica.
pub const CAPTURE_PT_TILE_SIZE: u32 = 256;
/// Largura máxima da passada inicial rápida (granulada) exibida imediatamente na tela.
// spec: G-captura-blocos (2026-12-05) — passada inicial leve (~0,15 s na RX 580) em até 960×540.
pub const COARSE_PASS_MAX_WIDTH: u32 = 960;
/// Altura máxima da passada inicial rápida.
pub const COARSE_PASS_MAX_HEIGHT: u32 = 540;
/// Amostras por pixel na passada inicial granulada.
pub const COARSE_PASS_SPP: u32 = 2;

/// Um bloco retangular da imagem final em coordenadas de pixel `(x, y, width, height)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct BlocoCaptura {
    pub id: u32,
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

impl BlocoCaptura {
    /// Área em pixels deste bloco.
    #[must_use]
    pub const fn pixel_count(self) -> usize {
        (self.width as usize) * (self.height as usize)
    }
}

/// Divide `(width × height)` em blocos `<= tile_size × tile_size` ordenados do **centro para fora**
/// (em espiral horária crescente de distância ao centro da imagem).
#[must_use]
pub fn gerar_blocos_centro_para_fora(width: u32, height: u32, tile_size: u32) -> Vec<BlocoCaptura> {
    let w = width.max(1);
    let h = height.max(1);
    let ts = tile_size.max(8);
    let cx = f64::from(w) * 0.5;
    let cy = f64::from(h) * 0.5;

    let mut tiles = Vec::new();
    let mut y = 0_u32;
    while y < h {
        let th = (h - y).min(ts);
        let mut x = 0_u32;
        while x < w {
            let tw = (w - x).min(ts);
            let tx = f64::from(x) + f64::from(tw) * 0.5 - cx;
            let ty = f64::from(y) + f64::from(th) * 0.5 - cy;
            let dist2 = tx * tx + ty * ty;
            // Desempate por ângulo horário (`atan2(ty, tx)`) produz varredura em espiral previsível.
            let angle = ty.atan2(tx);
            tiles.push((dist2, angle, x, y, tw, th));
            x = x.saturating_add(ts);
        }
        y = y.saturating_add(ts);
    }

    tiles.sort_by(|a, b| {
        a.0.total_cmp(&b.0)
            .then_with(|| a.1.total_cmp(&b.1))
            .then_with(|| a.3.cmp(&b.3))
            .then_with(|| a.2.cmp(&b.2))
    });

    tiles
        .into_iter()
        .enumerate()
        .map(|(id, (_, _, x, y, tw, th))| BlocoCaptura {
            id: u32::try_from(id).unwrap_or(u32::MAX),
            x,
            y,
            width: tw,
            height: th,
        })
        .collect()
}

/// Orçamento adaptativo por bloco derivado da predefinição de qualidade + amostras pedidas.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OrcamentoAdaptativo {
    /// Mínimo de amostras antes de liberar blocos opacos convergidos (ex.: paredes lisas).
    pub min_spp: u32,
    /// Mínimo de amostras para blocos compostos exclusivamente por céu (`depth <= 0`).
    pub min_sky_spp: u32,
    /// Teto máximo de amostras em regiões ruidosas (cantos, sombras, reflexos, vidro).
    pub max_spp: u32,
    /// Amostras por lote inicial e sub-passos dentro de um bloco.
    pub batch_spp: u32,
    /// Meta de erro padrão relativo p95 (`sqrt(var / n) / max(luma, 0.08)`).
    pub noise_target: f32,
    /// Número máximo de vértices do caminho (`1` primário + indiretos).
    pub max_bounces: u32,
    /// Quantil (`0..1`) do erro relativo do bloco comparado a `noise_target`. `0,95` é o critério estrito (sem
    /// denoise); com OIDN usa-se a mediana alta, pois os pixels de aresta têm variância própria do antisserrilhado.
    pub rse_quantile: f32,
}

impl OrcamentoAdaptativo {
    /// Tamanho do próximo lote dado `samples_done` já acumulado no bloco (`0` quando atingiu `max_spp`).
    #[must_use]
    pub fn next_batch_spp(self, samples_done: u32) -> u32 {
        if samples_done >= self.max_spp {
            return 0;
        }
        let step = if samples_done < self.min_sky_spp {
            self.min_sky_spp - samples_done
        } else if samples_done < self.min_spp {
            self.min_spp - samples_done
        } else {
            self.batch_spp.max(1)
        };
        step.min(self.max_spp - samples_done).max(1)
    }
}

/// Calcula o orçamento adaptativo por bloco respeitando as predefinições existentes e `output.samples`.
#[must_use]
pub fn orcamento_adaptativo(preset: CaptureQuality, output_samples: u32, has_glass: bool) -> OrcamentoAdaptativo {
    let extra_glass = u32::from(has_glass);
    if output_samples > 0 {
        let max_spp = output_samples.clamp(4, 1_024);
        let min_spp = (max_spp / 4).clamp(4, 16).min(max_spp);
        let min_sky_spp = 4_u32.min(min_spp);
        let batch_spp = if max_spp <= 16 { 4 } else { 8 }.min(max_spp);
        let noise_target = (0.025 * (24.0 / max_spp as f32).sqrt()).clamp(0.008, 0.055);
        let base_bounces = match preset {
            CaptureQuality::Draft => 3,
            CaptureQuality::Medium => 3,
            CaptureQuality::High | CaptureQuality::Capture | CaptureQuality::Ultra => 4,
        };
        return OrcamentoAdaptativo {
            min_spp,
            min_sky_spp,
            max_spp,
            batch_spp,
            noise_target,
            max_bounces: base_bounces + extra_glass,
            rse_quantile: RSE_QUANTILE_STRICT,
        };
    }

    match preset {
        CaptureQuality::Draft => OrcamentoAdaptativo {
            min_spp: 4,
            min_sky_spp: 4,
            max_spp: 12,
            batch_spp: 4,
            noise_target: 0.055,
            max_bounces: 3 + extra_glass,
            rse_quantile: RSE_QUANTILE_STRICT,
        },
        CaptureQuality::Medium => OrcamentoAdaptativo {
            min_spp: 6,
            min_sky_spp: 4,
            max_spp: 20,
            batch_spp: 4,
            noise_target: 0.036,
            max_bounces: 3 + extra_glass,
            rse_quantile: RSE_QUANTILE_STRICT,
        },
        // "Boa" (`High` / `Capture` padrão): rápido (≤ 30 s @ 1080p na RX 580) com convergência limpa + OIDN.
        CaptureQuality::High | CaptureQuality::Capture => OrcamentoAdaptativo {
            min_spp: 8,
            min_sky_spp: 4,
            max_spp: 28,
            batch_spp: 8,
            noise_target: 0.026,
            max_bounces: 4 + extra_glass,
            rse_quantile: RSE_QUANTILE_STRICT,
        },
        CaptureQuality::Ultra => OrcamentoAdaptativo {
            min_spp: 12,
            min_sky_spp: 4,
            max_spp: 64,
            batch_spp: 8,
            noise_target: 0.016,
            max_bounces: 4 + extra_glass,
            rse_quantile: RSE_QUANTILE_STRICT,
        },
    }
}

/// Quantil do critério estrito de convergência (sem denoise).
pub const RSE_QUANTILE_STRICT: f32 = 0.95;
/// Quantil do critério com denoise por IA.
pub const RSE_QUANTILE_DENOISED: f32 = 0.75;

/// Orçamento adaptativo para quando o denoise por IA (OIDN) vai limpar a imagem depois. `output_samples` é o teto do nível
/// (Rápido 8, Bom 16, Alto 32, Máximo 64–128); o bloco para antes se a mediana alta do erro relativo do mean já estiver
/// abaixo da tolerância do denoiser. O critério estrito de [`orcamento_adaptativo`] (1 % no p95) nunca era atingido na prática:
/// o erro padrão relativo de uma cena de interior fica em 10–20 % mesmo com 120 amostras.
#[must_use]
pub fn orcamento_adaptativo_denoise(preset: CaptureQuality, output_samples: u32, has_glass: bool) -> OrcamentoAdaptativo {
    let mut orc = orcamento_adaptativo(preset, output_samples, has_glass);
    orc.noise_target = (OIDN_NOISE_TARGET_AT_32 * (32.0 / orc.max_spp as f32).sqrt()).clamp(0.05, 0.4);
    orc.rse_quantile = RSE_QUANTILE_DENOISED;
    orc
}

/// Tolerância de erro relativo (mediana alta do bloco) com 32 amostras de teto; escala com `1/sqrt(teto)`.
pub const OIDN_NOISE_TARGET_AT_32: f32 = 0.16;

/// Avalia se o bloco convergiu usando Welford `M2` armazenado em `accum[px].w` e RGB médio em `.xyz`.
///
/// Devolve `(convergiu, rse_p95)` onde `rse_p95` é o percentil 95 do erro padrão relativo.
#[must_use]
pub fn avaliar_convergencia_bloco(accum_rgba: &[[f32; 4]], samples_done: u32, orc: OrcamentoAdaptativo, all_sky: bool) -> (bool, f32) {
    if samples_done >= orc.max_spp {
        return (true, 0.0);
    }
    if all_sky {
        return (samples_done >= orc.min_sky_spp, 0.0);
    }
    if samples_done < orc.min_spp || samples_done < 2 || accum_rgba.is_empty() {
        return (false, f32::INFINITY);
    }

    let n = samples_done as f32;
    let inv_n_n1 = 1.0 / (n * (n - 1.0));
    let mut errors: Vec<f32> = Vec::with_capacity(accum_rgba.len());
    for px in accum_rgba {
        let luma = 0.2126 * px[0].max(0.0) + 0.7152 * px[1].max(0.0) + 0.0722 * px[2].max(0.0);
        let m2 = px[3].max(0.0);
        let stderr = (m2 * inv_n_n1).sqrt();
        // Normaliza pela luminância perceptualmente ancorada (evita perseguir ruído invisível no preto).
        let rel = stderr / luma.max(0.025);
        errors.push(if rel.is_finite() { rel } else { orc.noise_target * 2.0 });
    }
    let idx = ((errors.len() as f32 * orc.rse_quantile.clamp(0.0, 1.0)) as usize).min(errors.len().saturating_sub(1));
    errors.select_nth_unstable_by(idx, |a, b| a.total_cmp(b));
    let p95 = errors[idx];
    (p95 <= orc.noise_target, p95)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn grade_centro_para_fora_cobre_todos_os_pixels_sem_sobreposicao() {
        let w = 1920_u32;
        let h = 1080_u32;
        let blocos = gerar_blocos_centro_para_fora(w, h, CAPTURE_TILE_SIZE);
        assert_eq!(blocos.len(), 30 * 17);

        let mut grid = vec![0_u8; (w * h) as usize];
        for (idx, b) in blocos.iter().enumerate() {
            assert_eq!(b.id, idx as u32);
            assert!(b.width > 0 && b.width <= CAPTURE_TILE_SIZE);
            assert!(b.height > 0 && b.height <= CAPTURE_TILE_SIZE);
            for yy in b.y..b.y + b.height {
                for xx in b.x..b.x + b.width {
                    let slot = &mut grid[(yy * w + xx) as usize];
                    *slot = slot.saturating_add(1);
                }
            }
        }
        assert!(grid.iter().all(|&c| c == 1), "todo pixel deve estar em exatamente 1 bloco");

        // O primeiro bloco deve estar no centro; o último, próximo de um canto.
        let dist2 = |b: &BlocoCaptura| {
            let dx = f64::from(b.x) + f64::from(b.width) * 0.5 - f64::from(w) * 0.5;
            let dy = f64::from(b.y) + f64::from(b.height) * 0.5 - f64::from(h) * 0.5;
            dx * dx + dy * dy
        };
        assert!(dist2(&blocos[0]) <= dist2(blocos.last().unwrap()));
        for pair in blocos.windows(2) {
            assert!(dist2(&pair[0]) <= dist2(&pair[1]) + 1e-6);
        }
    }

    #[test]
    fn adaptativo_para_cedo_em_ceu_e_parede_lisa_mas_estende_ruido() {
        let orc = orcamento_adaptativo(CaptureQuality::Capture, 0, false);
        assert!(orc.max_spp >= 24 && orc.min_spp <= 12);

        // Céu puro sai imediatamente em min_sky_spp.
        let sky = vec![[1.0, 1.5, 2.5, 0.0]; 64 * 64];
        assert!(avaliar_convergencia_bloco(&sky, orc.min_sky_spp, orc, true).0);

        // Parede lisa (M2 baixo) converge em min_spp.
        let flat = vec![[0.6, 0.6, 0.6, 0.002]; 64 * 64];
        let (done_flat, rse_flat) = avaliar_convergencia_bloco(&flat, orc.min_spp, orc, false);
        assert!(done_flat, "rse_flat={rse_flat} deveria <= {}", orc.noise_target);

        // Bloco ruidoso (M2 alto em sombras/vidro) continua até o teto max_spp.
        let noisy = vec![[0.5, 0.5, 0.5, 1.2]; 64 * 64];
        assert!(!avaliar_convergencia_bloco(&noisy, orc.min_spp, orc, false).0);
        assert!(avaliar_convergencia_bloco(&noisy, orc.max_spp, orc, false).0);
    }

    #[test]
    fn orcamento_com_denoise_tolera_mais_ruido_e_usa_mediana_alta() {
        let estrito = orcamento_adaptativo(CaptureQuality::Capture, 32, false);
        let ia = orcamento_adaptativo_denoise(CaptureQuality::Capture, 32, false);
        assert_eq!(ia.max_spp, 32);
        assert_eq!(ia.min_spp, estrito.min_spp);
        assert!(ia.noise_target > estrito.noise_target * 4.0);
        assert!((ia.rse_quantile - RSE_QUANTILE_DENOISED).abs() < 1e-6);
        // Mais amostras de teto => tolerância menor (Máximo exige mais que Rápido).
        let rapido = orcamento_adaptativo_denoise(CaptureQuality::Capture, 8, false);
        let maximo = orcamento_adaptativo_denoise(CaptureQuality::Capture, 128, false);
        assert!(rapido.noise_target > ia.noise_target && ia.noise_target > maximo.noise_target);
    }

    #[test]
    fn mediana_alta_ignora_poucos_pixels_de_aresta() {
        let orc = orcamento_adaptativo_denoise(CaptureQuality::Capture, 32, false);
        // 80 % de pixels limpos e 20 % de aresta com variância alta: p95 reprova, o quantil do denoise aprova.
        let mut bloco = vec![[0.6, 0.6, 0.6, 0.002]; 1000];
        for px in bloco.iter_mut().take(200) {
            *px = [0.5, 0.5, 0.5, 40.0];
        }
        assert!(
            !avaliar_convergencia_bloco(
                &bloco,
                orc.min_spp,
                OrcamentoAdaptativo {
                    rse_quantile: RSE_QUANTILE_STRICT,
                    ..orc
                },
                false
            )
            .0
        );
        assert!(avaliar_convergencia_bloco(&bloco, orc.min_spp, orc, false).0);
    }
}
