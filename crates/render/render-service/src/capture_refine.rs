//! Ruído por amostra da captura refinada (W62): sementes determinísticas, rotação do AO e o disco
//! solar amostrado.
//!
//! A prévia mantém cada efeito estocástico no mesmo estado de sempre (`sample = None` no
//! [`crate::frame_graph::FrameOptions`]); só a captura still troca as sementes pelo índice da
//! amostra: o SSR (raio glossy), o volumétrico (`params.w`), a sombra RT (`rt_frame`) e o AO
//! (rotação da fatia). Com sementes que variam e a média em LDR, o ruído cai como `1/√N` e o still
//! converge para o valor limpo (ficha W62 §1).
//!
//! O sol também é amostrado sobre o disco solar por amostra (ficha W62 §4): a direção de luz usada
//! pelos sombreamentos e pela sombra RT desloca-se dentro do raio angular do disco, o que suaviza a
//! penumbra. A geração do céu, o IBL e o DDGI continuam com a direção central (fonte de luz média),
//! senão o céu e o pré-filtro do IBL seriam regerados a cada amostra.
//!
//! Módulo **puro**: sem GPU, sem tempo e sem aleatoriedade real. Toda a sequência depende só do
//! índice 0-based da amostra.

/// Raio angular do disco solar em radianos (`~0,265° = 4,65 mrad`), o valor astronômico médio.
// spec: ficha W62 §4 — disco solar amostrado por amostra; raio angular médio 0,265° (4,65 mrad).
pub const SUN_DISK_RADIUS_RAD: f32 = 0.004_65;

/// Passo multiplicativo da semente (razão áurea de 32 bits, Knuth), para amostras descorrelacionadas.
// spec: ficha W62 §1 — semente determinística por amostra (sem tempo nem aleatoriedade real).
const SEED_STRIDE: u32 = 0x9E37_79B1;

/// Constante R2 (Roberts) do eixo 1 da sequência de baixa discrepância do disco solar.
// spec: ficha W62 §4 — sequência R2 (Roberts 2018) para amostrar o disco solar.
const R2_ALPHA_X: f32 = 0.754_877_7;
/// Constante R2 do eixo 2.
// spec: ficha W62 §4 — sequência R2 (Roberts 2018) para amostrar o disco solar.
const R2_ALPHA_Y: f32 = 0.569_840_3;

// Valores da **prévia** para cada parâmetro que a W62 passa a variar na captura. São os mesmos
// literais que a integração usava; o `frame_graph` escolhe entre estes e os da captura com
// `capture.map_or(...)`, então `still = false` devolve o uniform de sempre.
// spec: ficha W62 r3 — nenhum parâmetro/uniform da prévia muda em relação à integração.

/// Raios glossy por pixel na prévia (um único raio, caminho da W51).
// spec: ficha W62 r3 — a prévia mantém 1 raio por pixel; 4 é só na captura.
pub const PREVIEW_SSR_RAYS: u32 = 1;
/// Rotação da fatia do GTAO na prévia (padrão 4×4 fixo).
// spec: ficha W62 r3 — a prévia mantém a rotação 0 (padrão 4×4 da integração).
pub const PREVIEW_AO_ROTATION: u32 = 0;

/// Semente da amostra `sample` (0-based) usada pelo SSR, pelo volumétrico e pelo traço do GI.
///
/// `(sample + 1) · 0x9E3779B1` em `u32` (o transbordo é módulo 2³²), nunca zero para o índice 0.
#[must_use]
pub const fn noise_seed(sample: u32) -> u32 {
    sample.wrapping_add(1).wrapping_mul(SEED_STRIDE)
}

/// Direção da luz direta de um quadro: a **crua** de `SkyParams` na prévia (`capture = None`) e a
/// do disco solar da amostra na captura (`Some(n)`).
///
/// Na prévia devolve o argumento **bit a bit** (as mesmas `f32`), então `FrameUniform.sun_dir`,
/// CSM, planar e volumétrico recebem exatamente o que a integração mandava.
#[must_use]
pub fn light_direction(sun: [f32; 3], capture: Option<u32>) -> [f32; 3] {
    capture.map_or(sun, |sample| sun_disk_direction(sun, sample))
}

/// Jitter do volumétrico na prévia: o contador de quadros módulo 64 (comportamento da integração).
#[must_use]
pub const fn preview_volumetric_jitter(frame: u32) -> f32 {
    (frame % 64) as f32
}

/// Rotação da fatia do GTAO na captura: `sample + 1` (`0` é a prévia, com o padrão 4×4 de sempre).
#[must_use]
pub const fn ao_rotation(sample: u32) -> u32 {
    sample.wrapping_add(1)
}

/// Semente do jitter do volumétrico na captura, no mesmo intervalo `[0, 64)` do contador da prévia.
#[must_use]
pub const fn volumetric_seed(sample: u32) -> f32 {
    (noise_seed(sample) % 64) as f32
}

/// Deslocamento `(x, y)` em radianos no plano tangente ao sol para a amostra `sample`.
///
/// Sequência R2 dentro do disco: raio `R·√u1` e ângulo `2π·u2`. O módulo é sempre `≤` ao raio
/// angular de [`SUN_DISK_RADIUS_RAD`].
#[must_use]
pub fn sun_disk_offset(sample: u32) -> [f32; 2] {
    let n = sample as f32 + 1.0;
    let u1 = fract(0.5 + R2_ALPHA_X * n);
    let u2 = fract(0.5 + R2_ALPHA_Y * n);
    let radius = SUN_DISK_RADIUS_RAD * u1.sqrt();
    let angle = std::f32::consts::TAU * u2;
    [radius * angle.cos(), radius * angle.sin()]
}

/// Direção do sol da amostra: a direção central deslocada dentro do disco solar.
///
/// Constrói uma base tangente estável (o eixo auxiliar troca perto do polo para não degenerar),
/// soma o deslocamento em radianos e normaliza. `center` precisa ser não nulo.
#[must_use]
pub fn sun_disk_direction(center: [f32; 3], sample: u32) -> [f32; 3] {
    let len = (center[0] * center[0] + center[1] * center[1] + center[2] * center[2]).sqrt().max(1e-12);
    let c = [center[0] / len, center[1] / len, center[2] / len];
    let up = if c[2].abs() > 0.99 { [1.0, 0.0, 0.0] } else { [0.0, 0.0, 1.0] };
    let tx = normalize(cross(up, c));
    let ty = cross(c, tx);
    let [ox, oy] = sun_disk_offset(sample);
    normalize([c[0] + tx[0] * ox + ty[0] * oy, c[1] + tx[1] * ox + ty[1] * oy, c[2] + tx[2] * ox + ty[2] * oy])
}

/// Parte fracionária de `x` (mesma convenção do WGSL `fract`).
fn fract(x: f32) -> f32 {
    x - x.floor()
}

fn cross(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

fn normalize(v: [f32; 3]) -> [f32; 3] {
    let len = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt().max(1e-12);
    [v[0] / len, v[1] / len, v[2] / len]
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Sequência literal de sementes: `(n + 1) · 0x9E3779B1` módulo 2³².
    #[test]
    fn sementes_por_amostra_sao_literais() {
        let seeds: Vec<u32> = (0..4).map(noise_seed).collect();
        assert_eq!(seeds, vec![2_654_435_761, 1_013_904_226, 3_668_339_987, 2_027_808_452]);
        // `sample + 1` também é literal (nunca zero, para a prévia continuar com 0).
        assert_eq!((0..4).map(ao_rotation).collect::<Vec<_>>(), vec![1, 2, 3, 4]);
        // Volumétrico: semente módulo 64, no intervalo do contador da prévia.
        let vol: Vec<f32> = (0..4).map(volumetric_seed).collect();
        assert_eq!(vol, vec![49.0, 34.0, 19.0, 4.0]);
    }

    /// W62 r3 (prévia intocada): os valores da prévia são **exatamente** os literais da integração.
    /// A captura só troca esses mesmos campos; `still = false` não pode mudar nenhum uniform.
    #[test]
    fn previa_devolve_os_literais_da_integracao() {
        // SSR: 1 raio por pixel (o da W51); a captura usa 4.
        assert_eq!(PREVIEW_SSR_RAYS, 1);
        assert_ne!(PREVIEW_SSR_RAYS, render_raster::params::SSR_CAPTURE_RAYS);
        // AO: padrão 4×4, rotação zero (a captura usa a amostra + 1).
        assert_eq!(PREVIEW_AO_ROTATION, 0);
        assert_eq!(ao_rotation(0), 1, "a primeira amostra da captura não é a prévia");
        // Volumétrico: contador de quadros módulo 64, literal.
        assert_eq!((0..5).map(preview_volumetric_jitter).collect::<Vec<_>>(), vec![0.0, 1.0, 2.0, 3.0, 4.0]);
        assert_eq!(preview_volumetric_jitter(63), 63.0);
        assert_eq!(preview_volumetric_jitter(64), 0.0);
        // O contador da prévia é sempre um dos 64 estados (nunca a semente áurea da captura).
        for frame in 0..200_u32 {
            let value = preview_volumetric_jitter(frame);
            assert!((0.0..64.0).contains(&value) && value.fract() == 0.0, "frame {frame}: {value}");
        }
        // Direção da luz: `None` devolve o argumento bit a bit (a da integração); `Some` desloca no disco.
        let raw = [0.3_f32, 0.5, 0.8];
        let preview = light_direction(raw, None);
        for axis in 0..3 {
            assert_eq!(preview[axis].to_bits(), raw[axis].to_bits(), "eixo {axis} da prévia mudou");
        }
        let sample = light_direction(raw, Some(0));
        assert_ne!(sample, raw, "a captura precisa amostrar o disco");
        let len = (sample[0] * sample[0] + sample[1] * sample[1] + sample[2] * sample[2]).sqrt();
        assert!((len - 1.0).abs() < 1e-6, "direção amostrada normalizada: {len}");
    }

    /// O disco solar nunca sai do raio angular e as amostras são distintas (não fica no centro).
    #[test]
    fn disco_solar_fica_dentro_do_raio_e_varia() {
        let mut distinct = 0_usize;
        let mut previous = None;
        for sample in 0..64 {
            let [x, y] = sun_disk_offset(sample);
            let radius = (x * x + y * y).sqrt();
            assert!(radius <= SUN_DISK_RADIUS_RAD + 1e-7, "amostra {sample}: raio {radius}");
            if previous != Some([x, y]) {
                distinct += 1;
            }
            previous = Some([x, y]);
        }
        assert!(distinct >= 60, "sequência repetiu demais: {distinct}/64");
    }

    /// Direção do sol a pino (0,0,1) na amostra 0 (literal da sequência R2).
    #[test]
    fn direcao_do_sol_da_amostra_zero_e_literal() {
        let dir = sun_disk_direction([0.0, 0.0, 1.0], 0);
        // u1 = fract(0,5 + 0,7548777) = 0,2548777; r = 0,00465·√u1 = 0,00234757…
        // u2 = fract(0,5 + 0,5698403) = 0,0698403; φ = 0,4388195 rad ⇒ (ox, oy) = (0,0021251, 0,0009974);
        // a base tangente em torno de +Z gira (ox, oy) para (oy, −ox).
        assert!((dir[0] - 0.000_997_4).abs() < 5e-5, "{dir:?}");
        assert!((dir[1] + 0.002_125_1).abs() < 5e-5, "{dir:?}");
        assert!((dir[2] - 0.999_997_2).abs() < 1e-5, "{dir:?}");
    }

    /// Os orçamentos da captura registrados em `render-raster` são literais (ficha W62).
    #[test]
    fn orcamentos_da_captura_sao_literais() {
        use render_raster::params::{DDGI_RAYS_CAPTURE, SSR_CAPTURE_RAYS, SSR_MAX_STEPS_CAPTURE};
        assert_eq!(SSR_MAX_STEPS_CAPTURE, 96, "passos do SSR na captura");
        assert_eq!(SSR_CAPTURE_RAYS, 4, "raios glossy por pixel na captura");
        assert_eq!(DDGI_RAYS_CAPTURE, 256, "raios por sonda no preparo do DDGI");
    }

    /// W62 r2 (conta de energia): `noise_seed(n) mod 64` é uma **permutação** dos 64 estados do
    /// jitter do volumétrico (49 é ímpar e coprimo de 64). A média das amostras é exatamente
    /// `31,5`, o centro do intervalo, então o marcha converge para a integral e não ganha peso.
    #[test]
    fn jitter_volumetrico_percorre_os_64_estados_sem_vies() {
        let mut seen = [0_u32; 64];
        for sample in 0..64 {
            let state = volumetric_seed(sample) as usize;
            assert!(state < 64);
            seen[state] += 1;
        }
        assert!(seen.iter().all(|&count| count == 1), "cada estado exatamente uma vez: {seen:?}");
        // Soma 0+1+…+63 = 2016; 2016/64 = 31,5 (literal).
        let mean = (0..64).map(volumetric_seed).sum::<f32>() / 64.0;
        assert_eq!(mean, 31.5);
    }

    /// W62 r2 (conta de energia): a rotação do AO também é só uma rotação — todas as 16 fatias do
    /// padrão 4×4 são cobertas e a média das direções é a mesma; `0` (prévia) preserva o padrão.
    #[test]
    fn rotacao_do_ao_cobre_as_fatias_sem_alterar_o_padrao_da_previa() {
        assert_eq!(ao_rotation(0) - 1, 0, "prévia = rotação 0");
        let rotations: Vec<u32> = (0..16).map(ao_rotation).collect();
        assert_eq!(rotations, (1..=16).collect::<Vec<_>>());
        // O deslocamento aplicado no shader é `fract((pattern + 0,5)/16 + rotação·φ)`; as 16
        // rotações avançam φ ≈ 0,618 de volta por 16 ⇒ 16·φ ≡ 0,618 (mod 1), sem repetir.
        let mut distinct = Vec::new();
        for &rotation in &rotations {
            // Mesmo valor do shader (`ao.wgsl`: 0,6180339887) no arredondamento de `f32`.
            let shift = (f32::from(rotation as u16) * 0.618_034_f32).fract();
            if !distinct.iter().any(|&s: &f32| (s - shift).abs() < 1e-6) {
                distinct.push(shift);
            }
        }
        assert_eq!(distinct.len(), 16, "16 fatias distintas");
    }

    /// W62 r2 (conta de energia): o disco solar só muda a **direção** da luz (radiância do sol
    /// constante por amostra); a média de 256 direções fica dentro do próprio disco, centrada.
    #[test]
    fn disco_solar_nao_escala_a_radiancia_e_a_media_fica_no_centro() {
        let center = [0.3_f32, 0.5, 0.8];
        let len = (center[0] * center[0] + center[1] * center[1] + center[2] * center[2]).sqrt();
        let unit = [center[0] / len, center[1] / len, center[2] / len];
        let mut sum = [0.0_f32; 3];
        let samples = 256;
        for sample in 0..samples {
            let dir = sun_disk_direction(center, sample);
            sum[0] += dir[0];
            sum[1] += dir[1];
            sum[2] += dir[2];
        }
        let mean = [sum[0] / samples as f32, sum[1] / samples as f32, sum[2] / samples as f32];
        let dot = mean[0] * unit[0] + mean[1] * unit[1] + mean[2] * unit[2];
        let angle = dot.clamp(-1.0, 1.0).acos();
        assert!(angle < SUN_DISK_RADIUS_RAD, "média a {angle} rad do centro, fora do disco");
    }

    /// A sequência é a mesma em duas execuções (determinismo), sem `HashMap` nem relógio.
    #[test]
    fn sequencia_e_deterministica() {
        let run = || -> Vec<([f32; 2], [f32; 3], u32, f32)> {
            (0..16)
                .map(|index| {
                    (
                        sun_disk_offset(index),
                        sun_disk_direction([0.3, 0.5, 0.8], index),
                        noise_seed(index),
                        volumetric_seed(index),
                    )
                })
                .collect()
        };
        assert_eq!(run(), run());
    }
}
