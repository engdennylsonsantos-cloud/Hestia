// Indireta por raio da prévia PARADA (concatenado após `pathtrace.wgsl`: mesmas luzes, mesmo céu, mesmo vidro).
//
// Não é traçado de caminhos progressivo na tela: a prévia segue sendo raster (luz direta, sombras, materiais) e
// só troca duas parcelas que o raster não enxerga:
//   * difusa: coleta final por célula 2×2 (raio no hemisfério → luz direta no ponto atingido → segundo rebote →
//     sondas DDGI), sempre filtrada por à-trous antes de aparecer — nunca há grão na tela;
//   * especular: o que o vidro, a água e o piso polido refletem de verdade (casa fora da tela, beiral, céu visto).
//
// `pt.counts.z` = quadro do repouso; cada quadro visita 1 pixel de cada bloco 4×4. O acumulador guarda
// `[0, w·h)` = especular e `[w·h, …)` = difusa, em (média rgb, nº de amostras).

const IDLE_BLOCK: u32 = 4u;
const IDLE_CELL: u32 = 2u;
// Rugosidade até a qual o reflexo é traçado (a mesma do SSR: acima disso o lobo é quase difuso).
const IDLE_SPEC_MAX_ROUGHNESS: f32 = 0.59;
const IDLE_MAX_STEPS: u32 = 10u;
const IDLE_DIFFUSE_BOUNCES: u32 = 2u;
const IDLE_SPEC_BOUNCES: u32 = 1u;

@group(3) @binding(0) var idle_spec_out: texture_storage_2d<rgba16float, write>;
@group(3) @binding(1) var idle_diff_out: texture_storage_2d<rgba16float, write>;
@group(3) @binding(2) var idle_filter_in: texture_2d<f32>;
// Camada opaca (o que está atrás do vidro também reflete); a outra guarda só a lâmina da frente.
@group(3) @binding(3) var idle_opaque_out: texture_storage_2d<rgba16float, write>;
// Reflexo secundário em vidro abaixo deste Fresnel é desprezado (sorteá-lo só trocaria 8 % de luz por grão).
const IDLE_SECOND_FRESNEL_MIN: f32 = 0.15;

// Ordem dos 16 pixels do bloco: os 4 primeiros caem um em cada célula 2×2 (a difusa fecha uma volta em 4 quadros).
fn idle_block_offset(frame: u32) -> vec2<u32> {
    var order = array<u32, 16>(0u, 10u, 2u, 8u, 5u, 15u, 7u, 13u, 1u, 11u, 3u, 9u, 4u, 14u, 6u, 12u);
    let k = order[frame & 15u];
    return vec2<u32>(k & 3u, k >> 2u);
}

// Radiância que chega por `dir0`: atravessa/reflete vidro como a captura e termina nas sondas DDGI.
fn idle_radiance(origin0: vec3<f32>, dir0: vec3<f32>, specular: bool, lod: f32, lamps_visible: bool, rng: ptr<function, u32>) -> vec3<f32> {
    let clamp_ind = max(pt.lighting.z * (PT_INDIRECT_CLAMP / 24.0), 8.0);
    let clamp_emi = max(pt.lighting.z * (PT_EMISSIVE_INDIRECT_CLAMP / 24.0), PT_EMISSIVE_INDIRECT_CLAMP);
    let gi_gain = clamp(pt.sky_horizon.w, 0.0, 2.0);
    let max_bounces = select(IDLE_DIFFUSE_BOUNCES, IDLE_SPEC_BOUNCES, specular);
    let has_glass = (pt.flags.w & PT_FLAG_HAS_GLASS) != 0u;
    var origin = origin0;
    var dir = dir0;
    var thr = vec3<f32>(1.0);
    var rad = vec3<f32>(0.0);
    var sigma = vec3<f32>(0.0);
    var seen = specular;
    var bounces = 0u;
    for (var step = 0u; step < IDLE_MAX_STEPS; step = step + 1u) {
        let tr = traverse(origin, dir, 1e-3, PT_MAX_DIST, false);
        var dist = PT_MAX_DIST;
        var hit_tri = false;
        var hit_ground = false;
        if (tr.hit.prim != MISS) {
            dist = tr.hit.t;
            hit_tri = true;
        }
        if (pt.sun_dir.w > 0.5 && dir.z < -1e-5) {
            let tg = (PT_GROUND_Z_M - origin.z) / dir.z;
            if (tg > 1e-3 && tg < dist) {
                dist = tg;
                hit_tri = false;
                hit_ground = true;
            }
        }
        if (sigma.x + sigma.y + sigma.z > 0.0) {
            thr = thr * exp(-sigma * dist);
        }
        if (!hit_tri && !hit_ground) {
            if (seen) {
                rad = rad + pt_clamp_firefly(thr * pt_sky_specular(dir, lod), pt.lighting.z);
            } else {
                rad = rad + pt_clamp_firefly(thr * pt_sky_miss(dir), clamp_ind);
            }
            break;
        }
        let p = origin + dir * dist;
        var n = vec3<f32>(0.0, 0.0, 1.0);
        var albedo = pt.ground_color.rgb;
        var metal = 0.0;
        var rough = clamp(pt.ground_color.w, PT_ROUGHNESS_FLOOR, 1.0);
        if (hit_tri) {
            let surf = tri_surfaces[tr.hit.prim];
            let face_n = surf.normal_pad.xyz;
            let from_back = dot(dir, face_n) > 0.0;
            if (has_glass && pt_is_glass(surf)) {
                if (pt_is_fabric(surf)) {
                    // Voil: trama aberta + a fração difusa transmitida, sem desviar o raio.
                    let open = (1.0 - surf.albedo_metal.a) * PT_FABRIC_OPEN_PER_TRANSPARENCY;
                    let spread = clamp(surf.emissive_flags.w - PT_FABRIC_CLASS_BASE, 0.0, 1.0);
                    thr = thr * (vec3<f32>(open) + surf.albedo_metal.rgb * (spread * (1.0 - open)));
                    origin = p + dir * PT_RAY_BIAS_M;
                    continue;
                }
                let water = pt_is_water(surf);
                var gn = face_n;
                if (water) {
                    gn = pt_water_up_normal(surf, p);
                }
                let back = dot(dir, gn) > 0.0;
                let on = select(gn, -gn, back);
                let thin = pt_is_thin_glass(surf);
                let ior = pt_glass_ior(surf);
                let f0 = pow((1.0 - ior) / (1.0 + ior), 2.0);
                let f1 = pt_f_schlick(abs(dot(dir, on)), vec3<f32>(f0)).x;
                let fresnel = select(f1, (2.0 * f1) / (1.0 + f1), thin && !water);
                let skip_refl = specular && fresnel < IDLE_SECOND_FRESNEL_MIN;
                if (skip_refl) {
                    thr = thr * (1.0 - fresnel);
                }
                if (!skip_refl && pt_rand(rng) < fresnel) {
                    dir = reflect(dir, on);
                    origin = p + on * PT_RAY_BIAS_M;
                } else if (thin) {
                    thr = thr * pt_glass_tint(surf);
                    origin = p + dir * PT_RAY_BIAS_M;
                } else {
                    let refr = refract(dir, on, select(1.0 / ior, ior, back));
                    if (dot(refr, refr) < 1e-6) {
                        dir = reflect(dir, on);
                        origin = p + on * PT_RAY_BIAS_M;
                    } else {
                        dir = normalize(refr);
                        origin = p - on * PT_RAY_BIAS_M;
                        if (!back) {
                            thr = thr * pt_glass_tint(surf);
                        }
                        if (water) {
                            sigma = select(surf.albedo_metal.rgb, vec3<f32>(0.0), back);
                        }
                    }
                }
                continue;
            }
            if (from_back && abs(surf.emissive_flags.w) <= 0.5) {
                break;
            }
            n = select(face_n, -face_n, from_back);
            albedo = surf.albedo_metal.rgb;
            metal = surf.albedo_metal.a;
            rough = clamp(surf.normal_pad.w, PT_ROUGHNESS_FLOOR, 1.0);
            // Difusor de luminária com fonte própria (`w < -0,5`): já entra como luz direta.
            if (surf.emissive_flags.w >= -0.5 || lamps_visible) {
                rad = rad + pt_clamp_firefly(thr * surf.emissive_flags.rgb, clamp_emi);
            }
        }
        let f0s = pt_f0_de(albedo, metal, PT_GBUFFER_SPECULAR_UNORM);
        let direct = pt_eval_direct_nee(p, n, n, -dir, albedo, f0s, rough, metal, vec3<f32>(0.0), false, true, rng);
        rad = rad + pt_clamp_firefly(thr * direct, clamp_ind);
        let diffuse = albedo * (1.0 - metal);
        bounces = bounces + 1u;
        if (bounces >= max_bounces) {
            let gi = pt_eval_ddgi_cache(p, n, n, -dir);
            if (gi.w > 0.05) {
                rad = rad + pt_clamp_firefly(thr * diffuse * gi_gain * gi.rgb, clamp_ind);
            }
            break;
        }
        origin = p + n * PT_RAY_BIAS_M;
        if (metal > 0.5) {
            thr = thr * albedo;
            dir = reflect(dir, n);
        } else {
            thr = thr * diffuse * gi_gain;
            dir = pt_cosine_hemisphere(pt_rand(rng), pt_rand(rng), n);
        }
        seen = false;
    }
    return rad;
}

struct IdleSurface {
    valid: bool,
    pos: vec3<f32>,
    n: vec3<f32>,
    geom_n: vec3<f32>,
    view: vec3<f32>,
};

fn idle_world(coord: vec2<i32>, depth: f32) -> vec3<f32> {
    let uv = (vec2<f32>(coord) + vec2<f32>(0.5)) / vec2<f32>(f32(pt.counts.x), f32(pt.counts.y));
    let clip = pt.inv_view_proj * vec4<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, depth, 1.0);
    return clip.xyz / clip.w;
}

fn idle_surface(coord: vec2<i32>) -> IdleSurface {
    var out: IdleSurface;
    let depth = textureLoad(gbuffer_depth, coord, 0);
    if (depth <= 0.0) {
        return out;
    }
    out.valid = true;
    out.pos = idle_world(coord, depth);
    out.view = normalize(pt.camera_pos.xyz - out.pos);
    out.n = normalize(textureLoad(gbuffer_normal_rough, coord, 0).xyz);
    out.geom_n = pt_oct_decode(textureLoad(gbuffer_geom_normal, coord, 0).xy);
    if (dot(out.geom_n, out.view) < 0.0) {
        out.geom_n = -out.geom_n;
    }
    if (dot(out.n, out.view) < 0.0) {
        out.n = -out.n;
    }
    return out;
}

// Reflexo da lâmina da frente (vidro liso ou água): radiância e distância da câmera; 0 = não há lâmina.
fn idle_glass(coord: vec2<i32>, s: IdleSurface, rng: ptr<function, u32>) -> vec4<f32> {
    if ((pt.flags.w & PT_FLAG_HAS_GLASS) == 0u) {
        return vec4<f32>(0.0);
    }
    let uv = (vec2<f32>(coord) + vec2<f32>(0.5)) / vec2<f32>(f32(pt.counts.x), f32(pt.counts.y));
    let q = vec2<f32>(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
    let near = pt.inv_view_proj * vec4<f32>(q, 1.0, 1.0);
    let far = pt.inv_view_proj * vec4<f32>(q, 0.1, 1.0);
    let ro = near.xyz / near.w;
    let rd = normalize(far.xyz / far.w - ro);
    let max_t = select(PT_MAX_DIST, max(length(s.pos - ro) - 0.002, 1e-3), s.valid);
    let g = traverse(ro, rd, 1e-3, max_t, false);
    if (g.hit.prim == MISS || !pt_is_glass(tri_surfaces[g.hit.prim])) {
        return vec4<f32>(0.0);
    }
    let surf = tri_surfaces[g.hit.prim];
    // Vidro fosco e tecido espalham: ficam com o caminho do raster.
    if (pt_is_fabric(surf) || surf.normal_pad.w > 0.5) {
        return vec4<f32>(0.0);
    }
    let p = ro + rd * g.hit.t;
    var n = surf.normal_pad.xyz;
    if (pt_is_water(surf)) {
        n = pt_water_up_normal(surf, p);
    }
    if (dot(n, rd) > 0.0) {
        n = -n;
    }
    let rad = idle_radiance(p + n * PT_RAY_BIAS_M, reflect(rd, n), true, 0.0, true, rng);
    return vec4<f32>(rad, length(p - pt.camera_pos.xyz));
}

// Reflexo da superfície opaca polida do G-buffer (mesmo atrás de vidro); 0 = fosca ou céu.
fn idle_opaque(coord: vec2<i32>, s: IdleSurface, rng: ptr<function, u32>) -> vec4<f32> {
    if (!s.valid) {
        return vec4<f32>(0.0);
    }
    var rough = clamp(textureLoad(gbuffer_normal_rough, coord, 0).w, PT_ROUGHNESS_FLOOR, 1.0);
    let ext = textureLoad(gbuffer_ext, coord, 0);
    if (ext.r > 0.05) {
        rough = min(rough, max(ext.g * ext.g, PT_ROUGHNESS_FLOOR));
    }
    let mat = textureLoad(gbuffer_material, coord, 0);
    let no_spec = (u32(round(mat.a * 255.0)) & 1u) != 0u;
    if (rough >= IDLE_SPEC_MAX_ROUGHNESS || (no_spec && mat.r <= 0.0 && ext.r <= 0.0)) {
        return vec4<f32>(0.0);
    }
    let h = pt_ggx_sample_vndf(pt_rand(rng), pt_rand(rng), rough * rough, s.n, s.view);
    var dir = reflect(-s.view, h);
    if (dot(dir, s.geom_n) <= 0.0) {
        dir = reflect(-s.view, s.geom_n);
    }
    let rad = idle_radiance(s.pos + s.geom_n * PT_RAY_BIAS_M, dir, true, rough * 5.0, false, rng);
    return vec4<f32>(rad, length(s.pos - pt.camera_pos.xyz));
}

// Duas camadas especulares por pixel em inteiros de 15 bits (log2) dentro da mantissa de um f32 normal
// (45 bits no total em vec2<f32>, sem exigir extensão float16 do dispositivo).
const IDLE_PACK_LOG_MAX: f32 = 16.0;
const IDLE_PACK_Q_MAX: f32 = 32767.0;

fn idle_pack(c: vec3<f32>) -> vec2<f32> {
    let clamped = clamp(c, vec3<f32>(0.0), vec3<f32>(65535.0));
    let q = vec3<u32>(clamp(
        log2(vec3<f32>(1.0) + clamped) * (IDLE_PACK_Q_MAX / IDLE_PACK_LOG_MAX) + 0.5,
        vec3<f32>(0.0),
        vec3<f32>(IDLE_PACK_Q_MAX),
    ));
    let ux = 0x3F800000u | q.r | ((q.b & 0xFFu) << 15u);
    let uy = 0x3F800000u | q.g | ((q.b >> 8u) << 15u);
    return vec2<f32>(bitcast<f32>(ux), bitcast<f32>(uy));
}

fn idle_unpack(v: vec2<f32>) -> vec3<f32> {
    let ux = bitcast<u32>(v.x);
    let uy = bitcast<u32>(v.y);
    let qr = ux & 0x7FFFu;
    let qg = uy & 0x7FFFu;
    let qb = ((ux >> 15u) & 0xFFu) | (((uy >> 15u) & 0x7Fu) << 8u);
    return exp2(vec3<f32>(f32(qr), f32(qg), f32(qb)) * (IDLE_PACK_LOG_MAX / IDLE_PACK_Q_MAX)) - vec3<f32>(1.0);
}

@compute @workgroup_size(8, 8, 1)
fn cs_idle_trace(@builtin(global_invocation_id) gid: vec3<u32>) {
    let w = pt.counts.x;
    let h = pt.counts.y;
    let frame = pt.counts.z;
    // `tile.y` = primeira linha de blocos da fatia deste quadro (telas grandes varrem a tela em várias fatias).
    let base = (gid.xy + vec2<u32>(0u, pt.tile.y)) * IDLE_BLOCK;
    if (base.x >= w || base.y >= h) {
        return;
    }
    let off = idle_block_offset(frame);
    let px = min(base + off, vec2<u32>(w - 1u, h - 1u));
    var rng = pt_pcg_hash((px.y * w + px.x) ^ ((frame + 1u) * 1664525u + 1013904223u));

    // Coleta da captura (`flags.y = 1`): só a difusa; os reflexos ficam com o traceador.
    if (pt.flags.y == 0u) {
    // Especular: 1 visita a cada 16 quadros por pixel; na 1ª volta o valor preenche o resto do bloco.
    let here = idle_surface(vec2<i32>(px));
    let glass = idle_glass(vec2<i32>(px), here, &rng);
    let opaque = idle_opaque(vec2<i32>(px), here, &rng);
    let s_idx = px.y * w + px.x;
    let visits = f32(frame / 16u) + 1.0;
    var g_mean = glass.rgb;
    var o_mean = opaque.rgb;
    if (frame >= 16u) {
        let prev = accum[s_idx];
        g_mean = mix(idle_unpack(prev.xy), glass.rgb, 1.0 / visits);
        o_mean = mix(idle_unpack(prev.zw), opaque.rgb, 1.0 / visits);
    }
    accum[s_idx] = vec4<f32>(idle_pack(g_mean), idle_pack(o_mean));
    if (frame < 16u) {
        for (var k = frame + 1u; k < 16u; k = k + 1u) {
            let q = base + idle_block_offset(k);
            if (q.x < w && q.y < h && (frame == 0u || all(q / IDLE_CELL == px / IDLE_CELL))) {
                textureStore(idle_spec_out, vec2<i32>(q), vec4<f32>(g_mean, glass.w));
                textureStore(idle_opaque_out, vec2<i32>(q), vec4<f32>(o_mean, opaque.w));
            }
        }
    }
    textureStore(idle_spec_out, vec2<i32>(px), vec4<f32>(min(g_mean, vec3<f32>(PT_HDR_F16_MAX)), glass.w));
    textureStore(idle_opaque_out, vec2<i32>(px), vec4<f32>(min(o_mean, vec3<f32>(PT_HDR_F16_MAX)), opaque.w));

    }

    // Difusa: célula 2×2 do pixel, sempre no mesmo pixel representante (superfície estável).
    let cell = px / IDLE_CELL;
    let cw = (w + 1u) / IDLE_CELL;
    let rep = vec2<i32>(cell * IDLE_CELL);
    let s = idle_surface(rep);
    var d_out = vec4<f32>(0.0);
    let d_idx = w * h + cell.y * cw + cell.x;
    if (s.valid) {
        let first = frame < 4u;
        let d_prev = accum[d_idx];
        let d_n = select(d_prev.w, 0.0, first);
        let u = pt_lds2(cell.y * cw + cell.x, u32(d_n), 0u);
        let dir = pt_cosine_hemisphere(u.x, u.y, s.geom_n);
        let rad = idle_radiance(s.pos + s.geom_n * PT_RAY_BIAS_M, dir, false, 0.0, false, &rng);
        let mean = select(mix(d_prev.rgb, rad, 1.0 / (d_n + 1.0)), rad, first);
        accum[d_idx] = vec4<f32>(mean, d_n + 1.0);
        d_out = vec4<f32>(min(mean, vec3<f32>(PT_HDR_F16_MAX)), d_n + 1.0);
    }
    if (frame == 0u) {
        let c0 = base / IDLE_CELL;
        for (var k = 0u; k < 4u; k = k + 1u) {
            textureStore(idle_diff_out, vec2<i32>(c0 + vec2<u32>(k & 1u, k >> 1u)), vec4<f32>(d_out.rgb, d_out.a * 0.25));
        }
    }
    textureStore(idle_diff_out, vec2<i32>(cell), d_out);
}

// Filtro à-trous guiado pela geometria (3×3 com furo 1, 2, 4 e 8): tira o ruído da coleta antes da composição.
@compute @workgroup_size(8, 8, 1)
fn cs_idle_filter(@builtin(global_invocation_id) gid: vec3<u32>) {
    idle_filter(gid, 1);
}
@compute @workgroup_size(8, 8, 1)
fn cs_idle_filter_2(@builtin(global_invocation_id) gid: vec3<u32>) {
    idle_filter(gid, 2);
}
@compute @workgroup_size(8, 8, 1)
fn cs_idle_filter_4(@builtin(global_invocation_id) gid: vec3<u32>) {
    idle_filter(gid, 4);
}
@compute @workgroup_size(8, 8, 1)
fn cs_idle_filter_8(@builtin(global_invocation_id) gid: vec3<u32>) {
    idle_filter(gid, 8);
}

fn idle_filter(gid: vec3<u32>, stride: i32) {
    let dims = vec2<i32>(textureDimensions(idle_filter_in));
    let c = vec2<i32>(gid.xy);
    if (c.x >= dims.x || c.y >= dims.y) {
        return;
    }
    let center = textureLoad(idle_filter_in, c, 0);
    let s = idle_surface(c * i32(IDLE_CELL));
    if (!s.valid || center.a <= 0.0) {
        textureStore(idle_diff_out, c, center);
        return;
    }
    // Tolerância de plano proporcional à distância (um texel da célula em ~3 px).
    let tol = 0.006 + 0.004 * length(s.pos - pt.camera_pos.xyz);
    // Compressão de brilho: uma amostra forte isolada não pinta a vizinhança.
    var sum = center.rgb / (1.0 + pt_luma(center.rgb)) * 4.0;
    var sum_n = center.a * 4.0;
    var w_sum = 4.0;
    for (var dy = -1; dy <= 1; dy = dy + 1) {
        for (var dx = -1; dx <= 1; dx = dx + 1) {
            if (dx == 0 && dy == 0) {
                continue;
            }
            let q = c + vec2<i32>(dx, dy) * stride;
            if (q.x < 0 || q.y < 0 || q.x >= dims.x || q.y >= dims.y) {
                continue;
            }
            let t = textureLoad(idle_filter_in, q, 0);
            if (t.a <= 0.0) {
                continue;
            }
            let sq = idle_surface(q * i32(IDLE_CELL));
            let plane = abs(dot(sq.pos - s.pos, s.geom_n));
            let w_n = pow(max(dot(sq.geom_n, s.geom_n), 0.0), 32.0);
            let w_k = select(1.0, 2.0, dx == 0 || dy == 0);
            let w = w_k * w_n * exp(-plane / tol);
            sum = sum + t.rgb / (1.0 + pt_luma(t.rgb)) * w;
            sum_n = sum_n + t.a * w;
            w_sum = w_sum + w;
        }
    }
    let m = sum / w_sum;
    let rgb = m / max(1.0 - pt_luma(m), 1e-3);
    textureStore(idle_diff_out, c, vec4<f32>(min(rgb, vec3<f32>(PT_HDR_F16_MAX)), sum_n / w_sum));
}

// Coleta da captura em resolução cheia da coleta: irradiância reamostrada no plano do pixel + distância da câmera
// e normal geométrica (guias com que o bloco da captura escolhe os vizinhos certos).
@compute @workgroup_size(8, 8, 1)
fn cs_idle_resolve(@builtin(global_invocation_id) gid: vec3<u32>) {
    if (gid.x >= pt.counts.x || gid.y >= pt.counts.y) {
        return;
    }
    let coord = vec2<i32>(gid.xy);
    let s = idle_surface(coord);
    var irr = vec3<f32>(0.0);
    var w_sum = 0.0;
    if (s.valid) {
        let dims = vec2<i32>(textureDimensions(idle_filter_in));
        let dist = length(s.pos - pt.camera_pos.xyz);
        let tol = 0.006 + 0.004 * dist;
        let f = vec2<f32>(coord) * 0.5;
        let base = vec2<i32>(floor(f));
        for (var i = 0; i < 9; i = i + 1) {
            let off = vec2<i32>(i % 3 - 1, i / 3 - 1);
            let c = clamp(base + off, vec2<i32>(0), dims - vec2<i32>(1));
            let t = textureLoad(idle_filter_in, c, 0);
            let q = idle_surface(c * i32(IDLE_CELL));
            if (t.a <= 0.0 || !q.valid) {
                continue;
            }
            let tent = max(vec2<f32>(1.5) - abs(vec2<f32>(off) - (f - floor(f))), vec2<f32>(0.0));
            let w = tent.x * tent.y * pow(max(dot(q.geom_n, s.geom_n), 0.0), 16.0) * exp(-abs(dot(q.pos - s.pos, s.geom_n)) / tol);
            irr = irr + t.rgb * w;
            w_sum = w_sum + w;
        }
        if (w_sum > 1e-3) {
            textureStore(idle_spec_out, coord, vec4<f32>(irr / w_sum, dist));
            textureStore(idle_opaque_out, coord, vec4<f32>(s.geom_n, 1.0));
            return;
        }
    }
    textureStore(idle_spec_out, coord, vec4<f32>(0.0));
    textureStore(idle_opaque_out, coord, vec4<f32>(0.0));
}

// Saiu do repouso: zera os alvos (alfa 0 = quem compõe volta a DDGI + SSR).
@compute @workgroup_size(8, 8, 1)
fn cs_idle_clear(@builtin(global_invocation_id) gid: vec3<u32>) {
    textureStore(idle_spec_out, vec2<i32>(gid.xy), vec4<f32>(0.0));
    textureStore(idle_opaque_out, vec2<i32>(gid.xy), vec4<f32>(0.0));
    if (gid.x < (pt.counts.x + 1u) / IDLE_CELL && gid.y < (pt.counts.y + 1u) / IDLE_CELL) {
        textureStore(idle_diff_out, vec2<i32>(gid.xy), vec4<f32>(0.0));
    }
}
