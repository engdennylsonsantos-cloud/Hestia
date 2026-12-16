// Tonemap local (G-foto): pirâmide leve de luminância + filtro bilateral separável 9-tap para
// separar camada base e detalhe sem halos entre janelas claras e interiores em sombra.

struct LocalToneParams {
    dims: vec4<u32>,
    settings: vec4<f32>,
}

@group(0) @binding(0) var<uniform> params: LocalToneParams;
@group(1) @binding(0) var src_tex: texture_2d<f32>;
@group(1) @binding(1) var dst_tex: texture_storage_2d<rgba16float, write>;

const REC709_LUMA: vec3<f32> = vec3<f32>(0.2126, 0.7152, 0.0722);
const SIGMA_S: f32 = 2.6;

fn safe_log_luma(c: vec3<f32>) -> f32 {
    let luma = max(dot(max(c, vec3<f32>(0.0)), REC709_LUMA), 1.0e-4);
    return log2(luma);
}

fn safe_log_peak(c: vec3<f32>) -> f32 {
    let clamped = max(c, vec3<f32>(0.0));
    let luma = dot(clamped, REC709_LUMA);
    let ch_max = max(clamped.r, max(clamped.g, clamped.b));
    return log2(max(max(luma, ch_max), 1.0e-4));
}

@compute @workgroup_size(8, 8, 1)
fn cs_downsample(@builtin(global_invocation_id) gid: vec3<u32>) {
    let dst_dims = vec2<u32>(params.dims.z, params.dims.w);
    if (gid.x >= dst_dims.x || gid.y >= dst_dims.y) {
        return;
    }
    let src_max = vec2<i32>(i32(params.dims.x), i32(params.dims.y)) - vec2<i32>(1);
    let base = vec2<i32>(gid.xy) * 4;
    var acc_l = 0.0;
    var acc_p = 0.0;
    var count = 0.0;
    for (var dy = 0; dy < 4; dy = dy + 1) {
        for (var dx = 0; dx < 4; dx = dx + 1) {
            let p = clamp(base + vec2<i32>(dx, dy), vec2<i32>(0), src_max);
            let rgb = textureLoad(src_tex, p, 0).rgb;
            let bits = bitcast<vec3<u32>>(rgb);
            if (all((bits & vec3<u32>(0x7f800000u)) != vec3<u32>(0x7f800000u))) {
                acc_l += safe_log_luma(rgb);
                acc_p += safe_log_peak(rgb);
                count += 1.0;
            }
        }
    }
    let log_l = select(-2.4739312, acc_l / max(count, 1.0), count > 0.0);
    let log_p = select(-2.4739312, acc_p / max(count, 1.0), count > 0.0);
    textureStore(dst_tex, vec2<i32>(gid.xy), vec4<f32>(log_l, log_p, log_p, 1.0));
}

fn bilateral_1d_xyz(coord: vec2<i32>, step_dir: vec2<i32>, dims: vec2<i32>) -> vec3<f32> {
    let max_c = dims - vec2<i32>(1);
    let center = textureLoad(src_tex, clamp(coord, vec2<i32>(0), max_c), 0).xyz;
    let sigma_r = max(params.settings.y, 0.05);
    let inv_2r2 = -0.5 / (sigma_r * sigma_r);
    let inv_2s2 = -0.5 / (SIGMA_S * SIGMA_S);
    var sum_xy = center.xy;
    var w_xy = vec2<f32>(1.0);
    var sum_z = center.z;
    var w_z = 1.0;
    for (var i = -4; i <= 4; i = i + 1) {
        if (i == 0) {
            continue;
        }
        let sample_c = clamp(coord + step_dir * i, vec2<i32>(0), max_c);
        let sample_v = textureLoad(src_tex, sample_c, 0).xyz;
        let diff = sample_v.xy - center.xy;
        let w_s = exp(f32(i * i) * inv_2s2);
        let w_r = exp(diff * diff * inv_2r2);
        let w = w_s * w_r;
        sum_xy += sample_v.xy * w;
        w_xy += w;
        sum_z += sample_v.z * w_s;
        w_z += w_s;
    }
    return vec3<f32>(sum_xy / max(w_xy, vec2<f32>(1.0e-5)), sum_z / max(w_z, 1.0e-5));
}

@compute @workgroup_size(8, 8, 1)
fn cs_bilateral_h(@builtin(global_invocation_id) gid: vec3<u32>) {
    let dst_dims = vec2<u32>(params.dims.z, params.dims.w);
    if (gid.x >= dst_dims.x || gid.y >= dst_dims.y) {
        return;
    }
    let stride = max(i32(dst_dims.y) / 180, 1);
    let out_v = bilateral_1d_xyz(vec2<i32>(gid.xy), vec2<i32>(stride, 0), vec2<i32>(dst_dims));
    textureStore(dst_tex, vec2<i32>(gid.xy), vec4<f32>(out_v, 1.0));
}

@compute @workgroup_size(8, 8, 1)
fn cs_bilateral_v(@builtin(global_invocation_id) gid: vec3<u32>) {
    let dst_dims = vec2<u32>(params.dims.z, params.dims.w);
    if (gid.x >= dst_dims.x || gid.y >= dst_dims.y) {
        return;
    }
    let stride = max(i32(dst_dims.y) / 180, 1);
    let out_v = bilateral_1d_xyz(vec2<i32>(gid.xy), vec2<i32>(0, stride), vec2<i32>(dst_dims));
    textureStore(dst_tex, vec2<i32>(gid.xy), vec4<f32>(out_v, 1.0));
}

@compute @workgroup_size(8, 8, 1)
fn cs_bilateral_h2(@builtin(global_invocation_id) gid: vec3<u32>) {
    let dst_dims = vec2<u32>(params.dims.z, params.dims.w);
    if (gid.x >= dst_dims.x || gid.y >= dst_dims.y) {
        return;
    }
    let stride = max(i32(dst_dims.y) / 180, 1) * 3;
    let out_v = bilateral_1d_xyz(vec2<i32>(gid.xy), vec2<i32>(stride, 0), vec2<i32>(dst_dims));
    textureStore(dst_tex, vec2<i32>(gid.xy), vec4<f32>(out_v, 1.0));
}

@compute @workgroup_size(8, 8, 1)
fn cs_bilateral_v2(@builtin(global_invocation_id) gid: vec3<u32>) {
    let dst_dims = vec2<u32>(params.dims.z, params.dims.w);
    if (gid.x >= dst_dims.x || gid.y >= dst_dims.y) {
        return;
    }
    let stride = max(i32(dst_dims.y) / 180, 1) * 3;
    let out_v = bilateral_1d_xyz(vec2<i32>(gid.xy), vec2<i32>(0, stride), vec2<i32>(dst_dims));
    textureStore(dst_tex, vec2<i32>(gid.xy), vec4<f32>(out_v, 1.0));
}
