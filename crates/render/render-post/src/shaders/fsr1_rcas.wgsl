// Copyright (c) 2022 Advanced Micro Devices, Inc. All rights reserved.
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in
// all copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
// THE SOFTWARE.
//
// Hestia — porte WGSL do RCAS (Robust Contrast Adaptive Sharpening) do
// FidelityFX Super Resolution 1.0 (`ffx_fsr1.h`). `con = exp2(-nitidez)` é o
// `FsrRcasCon` original: nitidez em stops, 0 = força máxima e 2 = mínima.
//
// O contraste local vem dos quatro vizinhos em cruz: a quantidade de afiação
// é limitada por `−3/16` (mantém `1 + 4·hit ≥ 1/4`, sem divisão por zero) e o
// resultado é preso entre o mínimo e o máximo locais, sem halo nem NaN em
// regiões planas (inclusive preto absoluto).

struct RcasCon {
    // `x = exp2(-nitidez)`; demais componentes reservadas (uniform de 16 B).
    con: vec4<f32>,
};

@group(0) @binding(0) var<uniform> con: RcasCon;
@group(1) @binding(0) var source: texture_2d<f32>;

@vertex
fn vs_fsr1_rcas(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
    var corners = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
    return vec4<f32>(corners[index], 0.0, 1.0);
}

/// Texel inteiro limitado às bordas da entrada.
fn load_clamped(coord: vec2<i32>, size: vec2<i32>) -> vec3<f32> {
    let clamped = clamp(coord, vec2<i32>(0, 0), size - vec2<i32>(1, 1));
    return textureLoad(source, clamped, 0).rgb;
}

@fragment
fn fs_fsr1_rcas(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let dims = vec2<i32>(textureDimensions(source, 0));
    let ip = vec2<i32>(floor(position.xy));
    let e = load_clamped(ip, dims);
    let b = load_clamped(ip + vec2<i32>(0, -1), dims);
    let d = load_clamped(ip + vec2<i32>(-1, 0), dims);
    let f = load_clamped(ip + vec2<i32>(1, 0), dims);
    let h = load_clamped(ip + vec2<i32>(0, 1), dims);

    let mn4 = min(min(b, d), min(f, h));
    let mx4 = max(max(b, d), max(f, h));
    let mn2 = min(mn4, e);
    let mx2 = max(mx4, e);

    // `hit_min`/`hit_max` são o CAS original; os denominadores limitados
    // trocam o 0/0 de uma região plana preta por um valor finito.
    let hit_min = mn4 / max(4.0 * mx4, vec3<f32>(1.0e-5));
    let hit_max = (vec3<f32>(1.0) - mx4) / min(4.0 * mn4 - vec3<f32>(4.0), vec3<f32>(-1.0e-5));
    var hit = max(-hit_min, hit_max);
    // Afiação só (hit ≤ 0) e no máximo 3/16, como no CAS da AMD.
    hit = clamp(hit, vec3<f32>(-0.1875), vec3<f32>(0.0));
    hit = hit * con.con.x;
    let sharpened = (e + hit * (b + d + f + h)) / (vec3<f32>(1.0) + 4.0 * hit);
    let color = clamp(sharpened, mn2, mx2);
    return vec4<f32>(max(color, vec3<f32>(0.0)), 1.0);
}
