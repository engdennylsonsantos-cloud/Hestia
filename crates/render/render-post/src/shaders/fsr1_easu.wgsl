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
// Hestia — porte WGSL do EASU (Edge Adaptive Spatial Upsampling) do FidelityFX
// Super Resolution 1.0. A geometria de amostragem segue `FsrEasuCon`
// (`ffx_fsr1.h`): `con0` leva a razão entrada/saída e o deslocamento de meio
// pixel, `con1..con3` levam os passos recíprocos do bloco 4x4. Em vez de
// `textureGather`, as 12 amostras (bloco 4x4 sem os quatro cantos) são lidas
// com `textureLoad` inteiro e limitado: o resultado não depende do filtro do
// sampler nem da precisão de coordenadas do driver.
//
// O filtro é adaptativo à borda: o gradiente local escolhe a direção e a
// anisotropia do lobo Lanczos-2 (esticado ao longo da aresta, estreito através
// dela), e o resultado é preso à faixa local dos 4 texels mais próximos para
// não gerar halo. Roda no espaço de cor codificado da textura (como o FSR 1.0
// original), sem converter para linear.

struct EasuCon {
    // `con0 = (entrada/saída, 0.5·entrada/saída − 0.5)` para x e y.
    con0: vec4<f32>,
    // `con1 = (1/entrada_w, 1/entrada_h, 1/entrada_w, −1/entrada_h)`.
    con1: vec4<f32>,
    // `con2 = (−1/entrada_w, 2/entrada_h, 1/entrada_w, 2/entrada_h)`.
    con2: vec4<f32>,
    // `con3 = (0, 4/entrada_h, 0, 0)`.
    con3: vec4<f32>,
};

@group(0) @binding(0) var<uniform> con: EasuCon;
@group(1) @binding(0) var source: texture_2d<f32>;

const LUMA: vec3<f32> = vec3<f32>(0.2126, 0.7152, 0.0722);
const PI: f32 = 3.141592653589793;

@vertex
fn vs_fsr1_easu(@builtin(vertex_index) index: u32) -> @builtin(position) vec4<f32> {
    var corners = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
    return vec4<f32>(corners[index], 0.0, 1.0);
}

/// Texel inteiro limitado às bordas da entrada.
fn load_clamped(coord: vec2<i32>, size: vec2<i32>) -> vec3<f32> {
    let clamped = clamp(coord, vec2<i32>(0, 0), size - vec2<i32>(1, 1));
    return textureLoad(source, clamped, 0).rgb;
}

/// Lobo Lanczos-2 (raio 2) usado como peso espacial do EASU.
fn lanczos2(radius: f32) -> f32 {
    if radius < 1.0e-5 {
        return 1.0;
    }
    if radius >= 2.0 {
        return 0.0;
    }
    let pi_r = PI * radius;
    return (sin(pi_r) / pi_r) * (sin(0.5 * pi_r) / (0.5 * pi_r));
}

@fragment
fn fs_fsr1_easu(@builtin(position) position: vec4<f32>) -> @location(0) vec4<f32> {
    let dims = vec2<i32>(textureDimensions(source, 0));
    // `pp` é a coordenada contínua na entrada, com centro de texel em inteiro.
    let pp = floor(position.xy) * con.con0.xy + con.con0.zw;
    let base = vec2<i32>(floor(pp));
    let frac = pp - floor(pp);

    // Bloco 4x4 em torno de `base` sem os quatro cantos: 12 amostras.
    var offsets = array<vec2<i32>, 12>(
        vec2<i32>(0, -1), vec2<i32>(1, -1),
        vec2<i32>(-1, 0), vec2<i32>(0, 0), vec2<i32>(1, 0), vec2<i32>(2, 0),
        vec2<i32>(-1, 1), vec2<i32>(0, 1), vec2<i32>(1, 1), vec2<i32>(2, 1),
        vec2<i32>(0, 2), vec2<i32>(1, 2),
    );
    var samples: array<vec3<f32>, 12>;
    var luma: array<f32, 12>;
    for (var i = 0; i < 12; i = i + 1) {
        samples[i] = load_clamped(base + offsets[i], dims);
        luma[i] = dot(samples[i], LUMA);
    }

    // Gradiente local (diferenças centrais dos 4 texels internos, reforçadas
    // pelos vizinhos externos) e direção da aresta, perpendicular ao gradiente.
    let gx = (luma[4] - luma[3]) + (luma[8] - luma[7]) + 0.5 * ((luma[5] - luma[2]) + (luma[9] - luma[6]));
    let gy = (luma[7] - luma[3]) + (luma[8] - luma[4]) + 0.5 * ((luma[10] - luma[0]) + (luma[11] - luma[1]));
    let gradient = vec2<f32>(gx, gy);
    let magnitude = length(gradient);
    var dir = vec2<f32>(1.0, 0.0);
    var anisotropy = 0.0;
    if (magnitude > 1.0e-5) {
        dir = gradient / magnitude;
        anisotropy = clamp(magnitude / (magnitude + 0.25), 0.0, 0.9);
    }
    let edge = vec2<f32>(-dir.y, dir.x);
    // Ao longo da aresta o lobo fica até 2,5x mais largo; através dela, estreito.
    let inv_stretch = 1.0 / (1.0 + 1.5 * anisotropy);

    var accumulated = vec3<f32>(0.0, 0.0, 0.0);
    var weight_sum = 0.0;
    for (var i = 0; i < 12; i = i + 1) {
        let delta = vec2<f32>(offsets[i]) - frac;
        let across = dot(delta, dir);
        let along = dot(delta, edge) * inv_stretch;
        let radius = sqrt(across * across + along * along);
        let weight = lanczos2(radius);
        accumulated = accumulated + samples[i] * weight;
        weight_sum = weight_sum + weight;
    }
    let filtered = accumulated / max(weight_sum, 1.0e-5);

    // Anti-halo: prende o resultado à faixa dos 4 texels mais próximos
    // (ligeiramente expandida para preservar a micro-aresta do Lanczos).
    let near0 = min(min(samples[3], samples[4]), min(samples[7], samples[8]));
    let near1 = max(max(samples[3], samples[4]), max(samples[7], samples[8]));
    let margin = (near1 - near0) * 0.04;
    let color = clamp(filtered, near0 - margin, near1 + margin);
    return vec4<f32>(max(color, vec3<f32>(0.0)), 1.0);
}
