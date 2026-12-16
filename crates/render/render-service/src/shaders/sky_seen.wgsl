// Céu visto por vidros e espelhos: compõe o céu exibido (`fs_sky_seen`) com o cache direcional das nuvens
// e gera a cadeia de mips (rugosidade/anti-serrilhado). Os dois mapas têm a mesma parametrização
// octaédrica do hemisfério superior, então a composição é texel a texel.
// Saída: rgb = radiância na escala do raster, a = 1 (0 no mapa nunca gravado = quem lê cai no IBL).

struct SeenParams {
    // x = escala radiância das nuvens → raster; y = nuvens ligadas (0/1); z = fade de abertura; w livre.
    v: vec4<f32>,
};

@group(0) @binding(0) var<uniform> params: SeenParams;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var cloud_radiance: texture_2d<f32>;
@group(0) @binding(3) var cloud_transmittance: texture_2d<f32>;

// Mesmo teto de fundo do `atmosphere_sky_compose.wgsl` (o clarão do sol não vaza pela nuvem).
const SKY_BEHIND_CLOUD_MAX: f32 = 1.4;

@vertex
fn vs_seen(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
    let corner = vec2<f32>(f32((index << 1u) & 2u), f32(index & 2u));
    return vec4<f32>(corner * 2.0 - 1.0, 0.0, 1.0);
}

@fragment
fn fs_seen_compose(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let coord = vec2<i32>(position.xy);
    let sky = textureLoad(src, coord, 0).rgb;
    if (params.v.y < 0.5) {
        return vec4<f32>(sky, 1.0);
    }
    let dims = vec2<f32>(textureDimensions(src));
    let cloud_dims = vec2<f32>(textureDimensions(cloud_radiance));
    let cc = vec2<i32>(position.xy / dims * cloud_dims);
    let transmittance = textureLoad(cloud_transmittance, cc, 0).r;
    let radiance = textureLoad(cloud_radiance, cc, 0).rgb * params.v.x;
    let behind = sky * min(1.0, SKY_BEHIND_CLOUD_MAX / max(max(sky.r, max(sky.g, sky.b)), 1e-5));
    let lit = behind * clamp(transmittance, 0.0, 1.0) + max(radiance, vec3<f32>(0.0));
    return vec4<f32>(clamp(mix(sky, lit, clamp(params.v.z, 0.0, 1.0)), vec3<f32>(0.0), vec3<f32>(65504.0)), 1.0);
}

@fragment
fn fs_seen_down(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let base = vec2<i32>(position.xy) * 2;
    let sum = textureLoad(src, base, 0)
        + textureLoad(src, base + vec2<i32>(1, 0), 0)
        + textureLoad(src, base + vec2<i32>(0, 1), 0)
        + textureLoad(src, base + vec2<i32>(1, 1), 0);
    return sum * 0.25;
}
