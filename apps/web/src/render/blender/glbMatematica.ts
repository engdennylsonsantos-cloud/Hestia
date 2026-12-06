/**
 * Matemática do exportador `.glb` (`glbCore.ts`, limite de linhas de `docs/01 §9`): sRGB ↔ linear,
 * conversão Z-up → Y-up e quaternions/matrizes de orientação. Tudo puro e determinístico.
 */

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));

function srgbByteToLinear(v8: number): number {
  const c = v8 / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function hexSrgbParaLinear(hex: string, fallback: [number, number, number] = [0.8, 0.8, 0.8]): [number, number, number] {
  const h = hex.trim().replace(/^#/, '');
  const full = h.length === 3 ? `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}` : h;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return fallback;
  return [
    srgbByteToLinear(parseInt(full.slice(0, 2), 16)),
    srgbByteToLinear(parseInt(full.slice(2, 4), 16)),
    srgbByteToLinear(parseInt(full.slice(4, 6), 16)),
  ];
}

const zero = (v: number): number => (Object.is(v, -0) ? 0 : v);

/** Z-up (Hestia) -> Y-up (glTF 2.0): (x, y, z) -> (x, z, -y). */
export function zupParaYup(x: number, y: number, z: number): [number, number, number] {
  return [zero(x), zero(z), zero(-y)];
}

function normalizarVec3(x: number, y: number, z: number, fallback: [number, number, number]): [number, number, number] {
  const len = Math.hypot(x, y, z);
  if (!Number.isFinite(len) || len < 1e-8) return fallback;
  return [x / len, y / len, z / len];
}

function cross(a: readonly [number, number, number], b: readonly [number, number, number]): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** Quaternion [x, y, z, w] para base ortonormal com eixos locais X=right, Y=up, Z=back. */
function quatDeBase(
  right: readonly [number, number, number],
  up: readonly [number, number, number],
  back: readonly [number, number, number],
): [number, number, number, number] {
  const m00 = right[0], m01 = up[0], m02 = back[0];
  const m10 = right[1], m11 = up[1], m12 = back[1];
  const m20 = right[2], m21 = up[2], m22 = back[2];
  const trace = m00 + m11 + m22;
  let qx: number, qy: number, qz: number, qw: number;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1.0) * 2;
    qw = 0.25 * s;
    qx = (m21 - m12) / s;
    qy = (m02 - m20) / s;
    qz = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    qw = (m21 - m12) / s;
    qx = 0.25 * s;
    qy = (m01 + m10) / s;
    qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    qw = (m02 - m20) / s;
    qx = (m01 + m10) / s;
    qy = 0.25 * s;
    qz = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    qw = (m10 - m01) / s;
    qx = (m02 + m20) / s;
    qy = (m12 + m21) / s;
    qz = 0.25 * s;
  }
  const n = Math.hypot(qx, qy, qz, qw) || 1;
  return [qx / n, qy / n, qz / n, qw / n];
}

/** Orientacao glTF (-Z = direcao, +Y = upRef). */
export function quatParaDirecao(
  dirYup: readonly [number, number, number],
  upPreferidoYup: readonly [number, number, number] = [0, 1, 0],
): [number, number, number, number] {
  const fwd = normalizarVec3(dirYup[0], dirYup[1], dirYup[2], [0, 0, -1]);
  let upRef = normalizarVec3(upPreferidoYup[0], upPreferidoYup[1], upPreferidoYup[2], [0, 1, 0]);
  const dot = Math.abs(fwd[0] * upRef[0] + fwd[1] * upRef[1] + fwd[2] * upRef[2]);
  if (dot > 0.998) {
    upRef = Math.abs(fwd[2]) < 0.9 ? [0, 0, -1] : [1, 0, 0];
  }
  const rightRaw = cross(fwd, upRef);
  const right = normalizarVec3(rightRaw[0], rightRaw[1], rightRaw[2], [1, 0, 0]);
  const realUpRaw = cross(right, fwd);
  const realUp = normalizarVec3(realUpRaw[0], realUpRaw[1], realUpRaw[2], [0, 1, 0]);
  const back: [number, number, number] = [-fwd[0], -fwd[1], -fwd[2]];
  return quatDeBase(right, realUp, back);
}

export function ehIdentidade(m: readonly number[]): boolean {
  if (m.length !== 16) return true;
  const id = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let i = 0; i < 16; i += 1) {
    if (Math.abs((m[i] ?? 0) - id[i]!) > 1e-6) return false;
  }
  return true;
}

/** Converte matriz 4x4 column-major de Z-up para Y-up: M' = R * M * R^T. */
export function matrizZupParaYup(m: readonly number[]): number[] {
  // R_3x3 em colunas: [1,0,0], [0,0,-1], [0,1,0]
  // R * A transforma cada coluna c -> [c0, c2, -c1]
  // A * R^T transforma cada linha r -> [r0, r2, -r1]
  const out = new Array<number>(16).fill(0);
  const colPerm = [0, 2, 1, 3];
  const colSign = [1, 1, -1, 1];
  const rowPerm = [0, 2, 1, 3];
  const rowSign = [1, 1, -1, 1];
  for (let c = 0; c < 4; c += 1) {
    const srcC = colPerm[c]!;
    const cs = colSign[c]!;
    for (let r = 0; r < 4; r += 1) {
      const srcR = rowPerm[r]!;
      const rs = rowSign[r]!;
      out[c * 4 + r] = zero((m[srcC * 4 + srcR] ?? 0) * rs * cs);
    }
  }
  return out;
}
