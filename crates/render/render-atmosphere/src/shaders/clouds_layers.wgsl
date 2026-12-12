// 0.2.9 — céu em camadas: cúmulos baixos (volumétricos, base plana, topos em couve-flor), altocúmulos
// esparsos (laje fina) e cirros altos (lâmina 2D fibrosa e translúcida), com iluminação física
// aproximada (espalhamento múltiplo por oitavas, prata no contraluz, base escura, cor quente no
// pôr do sol) e sombra no chão coerente com as mesmas densidades.
//
// Este arquivo é concatenado DEPOIS de `clouds.wgsl` (usa o uniforme `frame`, o ruído de
// `cloud_noise.wgsl`, `noise2/fbm2`, `shape_value`, `detail_at`, `erode_coverage`, `hg`, `sun_octaves`,
// `powder_factor`, `slab_interval`, `horizon_fade`, `normalize3`). Só é executado com
// `frame.cirrus.z > 0,5` (opcional no projeto; ausente = o céu de antes, intacto).
//
// Campos do uniforme reaproveitados (os `w` livres; o tamanho de 240 B não muda):
//   cirrus.z = modo em camadas (1), cirrus.w = quantidade de altocúmulos (0..1);
//   (sun_light.w, sky_light.w, sky_light_top.w) = razão do sol RGB na altitude dos cirros sobre o sol
//   da laje baixa (o sol alto é mais branco/brilhante com o sol rasante);
//   ground_light.w = ângulo de um pixel/texel em rad (filtro de detalhe por distância).

// fonte: calibração visual 0.2.9 — alturas e escalas das camadas (m).
const LY_CU_SCALE_M: f32 = 2300.0;
const LY_CU_DOMAIN_M: f32 = 1500.0;
const LY_CU_SIGMA: f32 = 0.075;
const LY_ALTO_BASE_M: f32 = 4300.0;
const LY_ALTO_THICK_M: f32 = 500.0;
const LY_ALTO_SIGMA: f32 = 0.030;
const LY_CIRRUS_H_M: f32 = 9500.0;
const LY_SEED_A: u32 = 20241u;
const LY_SEED_B: u32 = 31013u;
const LY_SEED_C: u32 = 4177u;
const LY_SEED_D: u32 = 88771u;
const LY_SEED_E: u32 = 1999u;
const LY_MAX_DISTANCE_M: f32 = 40000.0;
const LY_AMBIENT_GAIN: f32 = 1.8;
// Perspectiva aérea do céu em camadas (m⁻¹): nuvens a 15–30 km se dissolvem na névoa do horizonte.
const LY_AERIAL_EXTINCTION: f32 = 0.000055;
// Fade do horizonte do céu em camadas: sin(7°).
const LY_HORIZON_SIN: f32 = 0.1219;
// Prévia ao vivo (1/4 da resolução, 1/16 dos texels por quadro): marcha de luz mais curta, mesma aparência geral.
var<private> ly_live: bool = false;

fn ly_rot(p: vec2<f32>, c: f32, s: f32) -> vec2<f32> {
    return vec2<f32>(p.x * c - p.y * s, p.x * s + p.y * c);
}

// Quantidade de nuvem (limiar) a partir de `density`: calibrado para cobertura ≈ density·0,9.
fn ly_threshold(density: f32) -> f32 {
    return mix(0.76, 0.27, clamp(density, 0.0, 1.0));
}

// Coluna dos cúmulos em `xy`: (cobertura em dome 0..1, fração da altura local do topo).
fn ly_cu_column(xy: vec2<f32>, h_rel: f32, fw: f32) -> vec2<f32> {
    if (frame.cloud.z < 0.02) {
        return vec2<f32>(0.0);
    }
    // Sem cisalhamento por altura: a coluna e a densidade usam o mesmo deslocamento (sem degraus no relevo).
    let off = vec2<f32>(frame.cloud_offset.x, frame.cloud_offset.y);
    let unused_h = h_rel;
    let q = (xy + off) / LY_CU_SCALE_M;
    let warp = vec2<f32>(noise2(q * 1.9 + vec2<f32>(3.1, 7.7), LY_SEED_C), noise2(q * 1.9 + vec2<f32>(9.3, 1.2), LY_SEED_D)) - vec2<f32>(0.5);
    let qw = q + warp * 0.55;
    let large = fbm2(qw, LY_SEED_A, 4u);
    let small = fbm2(qw * 3.9 + vec2<f32>(5.0, 2.0), LY_SEED_B, 3u);
    // Respiração lenta (nascimento/dissipação) com o relógio do projeto.
    let evo = frame.cirrus.y * 0.00006;
    let life = fbm2(qw * 0.7 + vec2<f32>(evo, -0.6 * evo), LY_SEED_E, 2u) - 0.5;
    // Terceira escala (~220 m): borda lateral irregular (couve-flor vista de lado), sem quadriculado.
    let ragged = fbm2(qw * 10.5 + vec2<f32>(2.0, 8.0), LY_SEED_D ^ 0x5bu, 3u) - 0.5;
    // Filtro por distância: a escala fina da borda some quando o pixel (×3) não a resolve (sem listras no horizonte).
    let w_small = 1.0 - smoothstep(150.0, 600.0, fw * 3.0);
    let w_ragged = mix(0.45, 1.0, 1.0 - smoothstep(30.0, 120.0, fw * 3.0)) * (1.0 - 0.65 * smoothstep(0.6, 0.95, frame.cloud.z));
    let mass = large + (small - 0.5) * 0.50 * mix(0.4, 1.0, w_small) + ragged * 0.34 * w_ragged + life * 0.30;
    let thr = ly_threshold(frame.cloud.z);
    // Cúpula: o topo sobe com a raiz da distância à borda (nuvem pequena = baixa e arredondada, grande = torre).
    // A altura do topo usa a massa SEM a escala fina (cúpulas largas); a escala fina só recorta a borda.
    let mass_soft = large + (small - 0.5) * 0.30 + life * 0.30;
    let grow = clamp((mass_soft - thr) / 0.36, 0.0, 1.0);
    let edge = clamp((mass - thr) / 0.34, 0.0, 1.0);
    let core = smoothstep(0.0, 0.40, edge);
    let flat_k = smoothstep(0.55, 0.95, frame.cloud.z);
    let top = mix(mix(0.10, 0.40, flat_k), mix(0.85, 0.36, flat_k), pow(grow, 0.7));
    return vec2<f32>(core, top);
}

// Densidade dos cúmulos (m⁻¹) no ponto `p` com a coluna já calculada. `fw` = largura de um pixel (m) na
// distância do ponto: só detalhes maiores que ela entram (sem serrilhado nem quadriculado).
fn ly_cu_density(p: vec3<f32>, col: vec2<f32>, fw: f32, fine: bool) -> f32 {
    let base = frame.cloud.x;
    let thick = frame.cloud.y;
    let h = (p.z - base) / thick;
    let hn = h / max(col.y, 0.05);
    if (col.x <= 0.0 || hn < 0.0 || hn >= 1.0) {
        return 0.0;
    }
    // Base plana (corte quase brusco) e topo em cúpula com gradiente suave (o relevo da couve-flor vem
    // do ruído que esculpe o topo e os flancos).
    let vert = (1.0 - pow(hn, 2.4)) * smoothstep(0.0, 0.035, hn);
    let prof = col.x * vert;
    if (prof <= 0.0) {
        return 0.0;
    }
    let evo_z = fract(frame.cirrus.y * CLOUD_EVOLVE_SHAPE_Z_RATE);
    let off = vec2<f32>(frame.cloud_offset.x, frame.cloud_offset.y);
    let d = vec3<f32>((p.x + off.x) / LY_CU_DOMAIN_M, (p.y + off.y) / LY_CU_DOMAIN_M, p.z / LY_CU_DOMAIN_M + evo_z);
    // Escalas: forma (~190 m), billows (~60 m) e detalhe (~35/17 m). Cada uma só entra se o pixel a resolve.
    // Forma em várias escalas: Perlin-Worley (grande) + Worley invertido de 8/16/32 células (~190/95/47 m) =
    // bolhas arredondadas (couve-flor); uma segunda amostra girada 3,3× mais fina entra quando o pixel a resolve.
    // A forma nunca some (só vira ruído sub-pixel que a média de passadas/amostras suaviza): sem platôs.
    let s0 = sample_cloud_shape(d);
    var billow = 0.5 * s0.g + 0.32 * s0.b + 0.18 * s0.a;
    if (fw < 110.0) {
        let d2 = vec3<f32>(d.y * 3.3 + 0.37, -d.x * 3.3 + 0.11, d.z * 3.3 + 0.53);
        let s1 = sample_cloud_shape(d2);
        let b2 = 0.5 * s1.g + 0.32 * s1.b + 0.18 * s1.a;
        billow = mix(billow, 0.55 * billow + 0.45 * b2, 1.0 - smoothstep(30.0, 110.0, fw));
    }
    let shape = clamp(0.40 * s0.r * CLOUD_SHAPE_GAIN + 0.60 * smoothstep(0.18, 0.80, billow), 0.0, 1.0);
    var carve = (1.0 - shape) * 0.62 * mix(1.0, 0.45, smoothstep(0.55, 0.95, frame.cloud.z));
    if (fine && fw < 60.0) {
        let det = detail_at(d);
        carve += (1.0 - det) * 0.22 * (1.0 - smoothstep(14.0, 60.0, fw));
    }
    let ratio = clamp((prof - carve) / 0.06, 0.0, 1.0);
    return LY_CU_SIGMA * ratio;
}

fn ly_cu_light_tau(p: vec3<f32>, sun: vec3<f32>, steps: u32, j: f32) -> f32 {
    if (sun.z <= -0.05) {
        return 0.0;
    }
    let base = frame.cloud.x;
    let top = base + frame.cloud.y;
    var step = 9.0;
    // Início do feixe de luz sorteado por amostra: a quantização do τ vira ruído fino (sem degraus de sombra).
    var t = (0.15 + 0.85 * j) * step;
    var tau = 0.0;
    for (var k = 0u; k < steps; k++) {
        let q = p + sun * t;
        if (q.z >= top || q.z < base) {
            break;
        }
        let col = ly_cu_column(vec2<f32>(q.x, q.y), (q.z - base) / frame.cloud.y, 75.0);
        tau += ly_cu_density(q, col, 75.0, false) * step;
        t += step;
        step *= 1.6;
    }
    return tau;
}

// Ambiente do céu na altura do ponto, com a oclusão da própria nuvem acima (base escura) e o
// reflexo do chão na base.
// Espalhamento múltiplo do céu em camadas (Wrenninge): extinção cai 0,35^i e o espalhamento 0,62^i — o miolo
// iluminado a contraluz continua brilhando (a luz atravessa pelas oitavas altas) e o relevo da luz aparece.
fn ly_sun_octaves(tau: f32, phases: array<vec3<f32>, CLOUD_MS_OCTAVES>) -> vec3<f32> {
    var sum = vec3<f32>(0.0);
    var extinction = 1.0;
    var scatter = 1.0;
    for (var octave = 0u; octave < CLOUD_MS_OCTAVES; octave++) {
        sum += scatter * sun_attenuation(tau * extinction) * phases[octave];
        extinction *= 0.35;
        scatter *= 0.62;
    }
    return sum;
}

// Crepúsculo: o céu do zênite é azul-esverdeado; as nuvens recebem a luz quente/neutra do horizonte.
fn ly_dusk(sky: vec3<f32>) -> vec3<f32> {
    let dusk = 1.0 - smoothstep(0.0, 0.14, frame.sun_dir.z);
    return mix(sky, vec3<f32>(dot(sky, vec3<f32>(0.2126, 0.7152, 0.0722))) * vec3<f32>(1.0, 0.82, 0.7), 0.7 * dusk);
}

fn ly_ambient(p: vec3<f32>, col: vec2<f32>) -> vec3<f32> {
    let thick = frame.cloud.y;
    let h = clamp((p.z - frame.cloud.x) / thick, 0.0, 1.0);
    let above = max(col.y * thick - (p.z - frame.cloud.x), 0.0);
    let occ = exp(-above * 0.0032 * clamp(col.x * 1.4, 0.2, 1.0));
    let sky = ly_dusk(mix(frame.sky_light.rgb, frame.sky_light_top.rgb, clamp(h / max(col.y, 0.1), 0.0, 1.0)));
    let ground = frame.ground_light.rgb * (1.0 - h) * 0.6;
    // Brilho do horizonte iluminado (pôr/nascer do sol): a base das nuvens recebe luz quente espalhada pela
    // atmosfera na direção do sol, sem depender do feixe direto.
    let low_sun = 1.0 - clamp(frame.sun_dir.z * 4.0, 0.0, 1.0);
    // Variação suave da luz que atravessa a nuvem (partes finas transmitem mais): a base não fica chapada.
    let var_a = 0.62 + 0.76 * noise2(vec2<f32>(p.x, p.y) / 340.0 + vec2<f32>(p.z / 650.0, 0.0), LY_SEED_B ^ 0x7u);
    let var_b = 0.80 + 0.40 * noise2(vec2<f32>(p.x, p.y) / 95.0 + vec2<f32>(0.0, p.z / 160.0), LY_SEED_E ^ 0x9u);
    let glow = frame.sun_light.rgb * vec3<f32>(1.0, 0.78, 0.6) * 0.07 * low_sun * (0.45 + 0.55 * (1.0 - h)) * var_a * var_b;
    return LY_AMBIENT_GAIN * CLOUD_AMBIENT * (sky * (0.22 + 0.95 * occ) + ground) * var_a * var_b + glow;
}

fn ly_footprint(t: f32) -> f32 {
    return max(frame.ground_light.w, 1e-5) * max(t, 1.0);
}

// Marcha dos cúmulos: devolve (radiância, transmitância no w), tau médio e cobertura de referência.
struct LyLayer {
    radiance: vec3<f32>,
    transmittance: f32,
    cov: f32,
    ref_lum: f32,
};

fn ly_march_cumulus(eye: vec3<f32>, dir: vec3<f32>, jitter: f32, phases: array<vec3<f32>, CLOUD_MS_OCTAVES>, mu: f32) -> LyLayer {
    var out = LyLayer(vec3<f32>(0.0), 1.0, 0.0, 0.0);
    let base = frame.cloud.x;
    let thick = frame.cloud.y;
    let sun = normalize3(frame.sun_dir.xyz);
    let interval = slab_interval(eye, dir, base, base + thick, LY_MAX_DISTANCE_M);
    if (interval.y <= interval.x) {
        return out;
    }
    let light_steps = select(min(frame.march.y, 8u), min(frame.march.y, 5u), ly_live);
    var t = interval.x;
    var first = true;
    var t_sum = 0.0;
    var w_sum = 0.0;
    var col = vec2<f32>(0.0);
    var col_xy = vec2<f32>(1.0e9);
    let max_iters = max(frame.march.x * 8u, 240u);
    var inside = false;
    var backed = false;
    var empty_run = 0u;
    for (var iter = 0u; iter < max_iters; iter++) {
        if (t >= interval.y || out.transmittance < 0.01) {
            break;
        }
        let coarse = select(clamp(t * 0.011, 6.0, 55.0), clamp(t * 0.018, 10.0, 85.0), ly_live);
        // Dentro da nuvem o passo é fino (a superfície não fica em degraus de um passo grosso).
        let step = select(coarse, max(coarse * 0.28, 3.0), inside);
        if (first) {
            t += jitter * coarse;
            first = false;
        }
        let p = eye + dir * t;
        if (distance(vec2<f32>(p.x, p.y), col_xy) > 30.0) {
            col = ly_cu_column(vec2<f32>(p.x, p.y), (p.z - base) / thick, ly_footprint(t));
            col_xy = vec2<f32>(p.x, p.y);
        }
        out.cov = max(out.cov, col.x);
        let hn = ((p.z - base) / thick) / max(col.y, 0.05);
        if (col.x <= 0.0 || hn < 0.0 || hn >= 1.0) {
            inside = false;
            backed = false;
            t += coarse * 2.5;
            continue;
        }
        let rho = ly_cu_density(p, col, ly_footprint(t), true);
        if (rho > 0.0004) {
            if (!inside) {
                inside = true;
                if (!backed) {
                    // Entrou: recua uma fração sorteada do passo grosso (uma vez por entrada) e refina; o
                    // sorteio por pixel espalha a posição da superfície (sem faixas regulares).
                    backed = true;
                    t = max(interval.x, t - coarse * (0.25 + 0.7 * fract(jitter * 5.17 + 0.31)));
                    continue;
                }
            }
            empty_run = 0u;
            let tau_sun = ly_cu_light_tau(p, sun, light_steps, fract(jitter * 7.31 + f32(iter) * 0.6180339));
            let sun_term = ly_sun_octaves(tau_sun, phases) * powder_factor(rho / LY_CU_SIGMA, mu);
            let source = sun_term * frame.sun_light.rgb + ly_ambient(p, col);
            let extinction = exp(-rho * step);
            let weight = out.transmittance * (1.0 - extinction);
            out.radiance += source * weight;
            out.transmittance *= extinction;
            t_sum += t * weight;
            w_sum += weight;
        } else if (inside) {
            empty_run += 1u;
            if (empty_run >= 3u) {
                inside = false;
                backed = false;
                empty_run = 0u;
            }
        }
        t += step * (0.8 + 0.4 * fract(jitter * 13.37 + f32(iter) * 0.7548777));
    }
    if (w_sum > 1e-6) {
        let aerial = exp(-(t_sum / w_sum) * LY_AERIAL_EXTINCTION);
        out.radiance *= aerial;
        out.transmittance = 1.0 + (out.transmittance - 1.0) * aerial;
    }
    return out;
}

// --- Altocúmulos: laje fina com cloudlets arredondados e espaços de céu entre eles ---

fn ly_alto_column(xy: vec2<f32>) -> f32 {
    let amount = frame.cirrus.w;
    let off = vec2<f32>(frame.cloud_offset.x + frame.cloud_offset_top.x, frame.cloud_offset.y + frame.cloud_offset_top.y);
    let q = (xy + off) / 14000.0;
    let m = fbm2(q + vec2<f32>(7.0, 3.0), LY_SEED_A ^ 0x51u, 3u);
    let thr = mix(0.70, 0.36, clamp(amount, 0.0, 1.0));
    let c = clamp((m - thr) / 0.22, 0.0, 1.0);
    return c * c * (3.0 - 2.0 * c);
}

fn ly_alto_density(p: vec3<f32>, cov: f32, fw: f32) -> f32 {
    let h = (p.z - LY_ALTO_BASE_M) / LY_ALTO_THICK_M;
    if (cov <= 0.0 || h <= 0.0 || h >= 1.0) {
        return 0.0;
    }
    let off = vec2<f32>(frame.cloud_offset.x + frame.cloud_offset_top.x, frame.cloud_offset.y + frame.cloud_offset_top.y);
    // Cloudlets em fileiras suaves: domínio esticado ao longo de um eixo e girado.
    let xy = ly_rot(vec2<f32>(p.x + off.x, p.y + off.y), 0.9063078, 0.4226183);
    let d = vec3<f32>(xy.x / 2600.0, xy.y / 1700.0, p.z / 2600.0 + fract(frame.cirrus.y * 0.00012));
    var shape = 0.5;
    if (fw < 220.0) {
        shape = shape_value(d);
    }
    let prof = smoothstep(0.0, 0.25, h) * (1.0 - smoothstep(0.55, 1.0, h));
    let ratio = clamp((cov * prof * 1.5 - 0.70 * (1.0 - shape)) / (1.0 - 0.70 * (1.0 - shape)), 0.0, 1.0);
    if (ratio <= 0.0) {
        return 0.0;
    }
    var eroded = ratio;
    if (fw < 50.0) {
        let k = 0.30 * (1.0 - detail_at(d * 1.3)) * (1.0 - smoothstep(12.0, 50.0, fw));
        eroded = clamp((ratio - k) / (1.0 - k), 0.0, 1.0);
    }
    return LY_ALTO_SIGMA * eroded;
}

fn ly_march_alto(eye: vec3<f32>, dir: vec3<f32>, jitter: f32, phases: array<vec3<f32>, CLOUD_MS_OCTAVES>, mu: f32) -> LyLayer {
    var out = LyLayer(vec3<f32>(0.0), 1.0, 0.0, 0.0);
    if (frame.cirrus.w <= 0.001) {
        return out;
    }
    let interval = slab_interval(eye, dir, LY_ALTO_BASE_M, LY_ALTO_BASE_M + LY_ALTO_THICK_M, 70000.0);
    if (interval.y <= interval.x) {
        return out;
    }
    let sun = normalize3(frame.sun_dir.xyz);
    let steps = 14u;
    let dt = (interval.y - interval.x) / f32(steps);
    var t_sum = 0.0;
    var w_sum = 0.0;
    for (var i = 0u; i < steps; i++) {
        if (out.transmittance < 0.01) {
            break;
        }
        let t = interval.x + (f32(i) + jitter) * dt;
        let p = eye + dir * t;
        let cov = ly_alto_column(vec2<f32>(p.x, p.y));
        let rho = ly_alto_density(p, cov, ly_footprint(t));
        if (rho > 0.0003) {
            // Luz: 3 passos até o sol dentro da laje fina.
            var tau_sun = 0.0;
            if (sun.z > 0.02) {
                let to_top = (LY_ALTO_BASE_M + LY_ALTO_THICK_M - p.z) / sun.z;
                let ls = min(to_top, 900.0) / 3.0;
                for (var k = 0u; k < 3u; k++) {
                    let q = p + sun * (f32(k) + 0.5) * ls;
                    tau_sun += ly_alto_density(q, cov, 400.0) * ls;
                }
            }
            let hh = clamp((p.z - LY_ALTO_BASE_M) / LY_ALTO_THICK_M, 0.0, 1.0);
            let sun_term = ly_sun_octaves(tau_sun, phases) * powder_factor(rho / LY_ALTO_SIGMA, mu);
            let sky = ly_dusk(mix(frame.sky_light_top.rgb, frame.sky_light_top.rgb * 1.25, hh));
            let source = sun_term * frame.sun_light.rgb * pow(vec3<f32>(frame.sun_light.w, frame.sky_light.w, frame.sky_light_top.w), vec3<f32>(0.5))
                + CLOUD_AMBIENT * (sky * (0.55 + 0.45 * hh) + frame.ground_light.rgb * 0.15 * (1.0 - hh));
            let extinction = exp(-rho * dt);
            let weight = out.transmittance * (1.0 - extinction);
            out.radiance += source * weight;
            out.transmittance *= extinction;
            t_sum += t * weight;
            w_sum += weight;
        }
        out.cov = max(out.cov, cov);
    }
    if (w_sum > 1e-6) {
        let aerial = exp(-(t_sum / w_sum) * CLOUD_AERIAL_EXTINCTION * 0.6);
        out.radiance *= aerial;
        out.transmittance = 1.0 + (out.transmittance - 1.0) * aerial;
    }
    return out;
}

// --- Cirros: lâmina 2D a ~9,5 km, fibrosa (estrias esticadas e curvadas) e translúcida ---

fn ly_cirrus_tau(dir: vec3<f32>) -> f32 {
    let amount = frame.cirrus.x;
    if (amount <= 0.0 || dir.z <= 0.0) {
        return 0.0;
    }
    let off = vec2<f32>(frame.cloud_offset.x + frame.cloud_offset_cirrus.x, frame.cloud_offset.y + frame.cloud_offset_cirrus.y);
    let dist = LY_CIRRUS_H_M / max(dir.z, 0.012);
    let plane = vec2<f32>(dir.x, dir.y) * dist + off * 1.3;
    // Largura do pixel projetada no plano (esticada pela inclinação).
    let fw = max(frame.ground_light.w, 1e-5) * dist / max(dir.z, 0.05);
    let rp0 = ly_rot(plane, CIRRUS_ROT_COS, CIRRUS_ROT_SIN);
    // Direção das fibras varia lentamente pelo céu (±~60°): cirros reais serpenteiam e se enroscam, não
    // saem de um ponto de fuga.
    let ang = (fbm2(rp0 / 52000.0 + vec2<f32>(6.1, 2.7), LY_SEED_B ^ 0x6du, 2u) - 0.5) * 1.1;
    let rp = rp0 + vec2<f32>(0.0, 0.0) * ang;
    // Curvatura das fibras em duas escalas (ondas de ~20 km e ~5 km), nos dois eixos.
    let w1 = fbm2(rp / 24000.0 + vec2<f32>(1.7, 9.2), LY_SEED_C ^ 0x77u, 3u) - 0.5;
    let w2 = fbm2(rp / 6500.0 + vec2<f32>(4.1, 2.3), LY_SEED_D ^ 0x33u, 3u) - 0.5;
    let w3 = fbm2(rp / 6500.0 + vec2<f32>(8.8, 5.3), LY_SEED_A ^ 0x19u, 2u) - 0.5;
    let u = rp.x + w1 * 4200.0 + w3 * 900.0;
    // O deslocamento transversal cresce devagar com `ang`: as fibras mudam de rumo suavemente pelo céu.
    let v = rp.y + w1 * 2400.0 + w2 * 900.0 + ang * 3500.0 * (fbm2(rp / 18000.0 + vec2<f32>(0.3, 0.9), LY_SEED_C, 2u) - 0.5);
    // Presença em manchas/bandas (controlada pela quantidade), com borda longa e difusa.
    let band = fbm2(vec2<f32>(u / 30000.0, v / 14000.0) + vec2<f32>(3.3, 5.5), LY_SEED_E ^ 0x11u, 3u);
    let thr = mix(0.80, 0.30, clamp(amount, 0.0, 1.0));
    let blob = smoothstep(thr, thr + 0.28, band);
    if (blob <= 0.0) {
        return 0.0;
    }
    // Fibras: cristas de ruído esticadas (~7:1) em 5 oitavas com razões não inteiras; o que o pixel não
    // resolve vira a média (não some). As cristas são suaves (nada de dentes de pente).
    var fib = 0.0;
    var amp = 1.0;
    var norm = 0.0;
    var f = vec2<f32>(u / 2100.0, v / 300.0);
    for (var o = 0u; o < 5u; o++) {
        let wavelength = 300.0 / pow(2.0, f32(o));
        let vis = 1.0 - smoothstep(0.35 * wavelength, 1.3 * wavelength, fw);
        let n = noise2(f, LY_SEED_A + o * 977u);
        let ridge = 1.0 - abs(2.0 * n - 1.0);
        fib += amp * (vis * ridge + (1.0 - vis) * 0.5);
        norm += amp;
        f = f * vec2<f32>(1.83, 2.07) + vec2<f32>(11.0, 5.0);
        amp *= 0.58;
    }
    fib = fib / max(norm, 1e-3);
    let strands = smoothstep(0.38, 0.82, fib);
    // Intermitência ao longo da fibra e véu muito fino e contínuo entre elas.
    let along = fbm2(vec2<f32>(u / 3600.0, v / 1900.0) + vec2<f32>(8.0, 1.0), LY_SEED_B ^ 0x2du, 3u);
    let gaps = smoothstep(0.28, 0.66, along);
    let veil = 0.018 + 0.05 * amount;
    let tau = blob * (veil + 0.42 * strands * (0.25 + 0.75 * gaps)) * (0.6 + 0.9 * amount);
    return tau;
}

fn ly_cirrus_result(dir: vec3<f32>, phases: array<vec3<f32>, CLOUD_MS_OCTAVES>) -> RayResult {
    let tau = ly_cirrus_tau(dir);
    if (tau <= 0.0) {
        return RayResult(vec3<f32>(0.0), 1.0, 0.0, 0.0, 0.0, 0.0);
    }
    let ratio = vec3<f32>(frame.sun_light.w, frame.sky_light.w, frame.sky_light_top.w);
    let sun_light = sun_octaves(0.002, phases);
    // Gelo: dispersão quase só para a frente, mas fina o bastante para brilhar de todo lado.
    let source = sun_light * frame.sun_light.rgb * ratio * 1.6 + CLOUD_AMBIENT * frame.sky_light_top.rgb * 1.6;
    let t = exp(-tau);
    return RayResult(source * (1.0 - t), t, 0.0, tau, 0.0, 0.0);
}

fn march_layers(eye: vec3<f32>, dir: vec3<f32>, jitter: f32) -> RayResult {
    let sun = normalize3(frame.sun_dir.xyz);
    let mu = dot(dir, sun);
    var phases: array<vec3<f32>, CLOUD_MS_OCTAVES>;
    for (var octave = 0u; octave < CLOUD_MS_OCTAVES; octave++) {
        phases[octave] = phase_octave(mu, octave);
    }
    var out = RayResult(vec3<f32>(0.0), 1.0, 0.0, 0.0, 0.0, 0.0);
    if (dir.z <= 0.0) {
        return out;
    }
    let fade = smooth_ramp(clamp(dir.z / LY_HORIZON_SIN, 0.0, 1.0));
    let cu = ly_march_cumulus(eye, dir, jitter, phases, mu);
    let al = ly_march_alto(eye, dir, fract(jitter * 7.13 + 0.37), phases, mu);
    let ci = ly_cirrus_result(dir, phases);
    // Ordem de baixo para cima: cúmulos, altocúmulos, cirros.
    out.radiance = cu.radiance + cu.transmittance * (al.radiance + al.transmittance * ci.radiance);
    out.transmittance = cu.transmittance * al.transmittance * ci.transmittance;
    out.cumulus_tau = -log(max(mix(1.0, cu.transmittance * al.transmittance, fade), 1e-4));
    out.cirrus_tau = ci.cirrus_tau * fade;
    out.base_cov = clamp(max(cu.cov, al.cov * 0.7), 0.0, 1.0) * fade;
    if (fade > 0.001) {
        let mid_p = vec3<f32>(0.0, 0.0, frame.cloud.x + 0.5 * frame.cloud.y);
        let ref_rgb = frame.sun_light.rgb * 0.15 + ly_ambient(mid_p, vec2<f32>(1.0, 1.0));
        out.ref_lum = (0.2126 * ref_rgb.r + 0.7152 * ref_rgb.g + 0.0722 * ref_rgb.b) * fade;
    }
    out.radiance *= fade;
    out.transmittance = mix(1.0, out.transmittance, fade);
    if (out.radiance.x != out.radiance.x || out.radiance.y != out.radiance.y || out.radiance.z != out.radiance.z || out.transmittance != out.transmittance) {
        out.radiance = vec3<f32>(3000.0, 0.0, 0.0);
        out.transmittance = 0.0;
    }
    return out;
}

// Sombra no chão: cúmulos (marcha curta no feixe do sol), altocúmulos e cirros num produto só.
fn ly_shadow_at(point: vec3<f32>, sun: vec3<f32>) -> f32 {
    if (sun.z <= 0.02) {
        return 1.0;
    }
    var tau = 0.0;
    let base = frame.cloud.x;
    let top = base + frame.cloud.y;
    let iv = slab_interval(point, sun, base, top, 60000.0);
    if (iv.y > iv.x) {
        let n = 28u;
        let dt = (iv.y - iv.x) / f32(n);
        for (var i = 0u; i < n; i++) {
            let q = point + sun * (iv.x + (f32(i) + 0.5) * dt);
            let col = ly_cu_column(vec2<f32>(q.x, q.y), (q.z - base) / frame.cloud.y, 150.0);
            tau += ly_cu_density(q, col, 120.0, false) * dt;
        }
    }
    if (frame.cirrus.w > 0.001) {
        let iva = slab_interval(point, sun, LY_ALTO_BASE_M, LY_ALTO_BASE_M + LY_ALTO_THICK_M, 90000.0);
        if (iva.y > iva.x) {
            let n = 6u;
            let dt = (iva.y - iva.x) / f32(n);
            for (var i = 0u; i < n; i++) {
                let q = point + sun * (iva.x + (f32(i) + 0.5) * dt);
                tau += ly_alto_density(q, ly_alto_column(vec2<f32>(q.x, q.y)), 150.0) * dt;
            }
        }
    }
    tau += ly_cirrus_tau(sun) * 0.5;
    return clamp(exp(-tau), 0.0, 1.0);
}
