/**
 * Buffers binários do exportador `.glb` (`glbCore.ts`, limite de linhas de `docs/01 §9`): construtor
 * de chunk BIN alinhado a 4 bytes, conversores tipados e UVs planares.
 */

/** Construtor de buffer binario alinhado a 4 bytes. */
export class BinBuilder {
  private chunks: Uint8Array[] = [];
  private offset = 0;

  appendAligned(bytes: Uint8Array): { byteOffset: number; byteLength: number } {
    const pad = (4 - (this.offset % 4)) % 4;
    if (pad > 0) {
      this.chunks.push(new Uint8Array(pad));
      this.offset += pad;
    }
    const byteOffset = this.offset;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    this.chunks.push(copy);
    this.offset += copy.byteLength;
    return { byteOffset, byteLength: copy.byteLength };
  }

  finish(): Uint8Array {
    const pad = (4 - (this.offset % 4)) % 4;
    const total = this.offset + pad;
    const out = new Uint8Array(total);
    let cursor = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, cursor);
      cursor += chunk.byteLength;
    }
    return out;
  }
}

export function u16Bytes(arr: readonly number[]): Uint8Array {
  const buf = new ArrayBuffer(arr.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < arr.length; i += 1) view.setUint16(i * 2, arr[i]!, true);
  return new Uint8Array(buf);
}

export function u32Bytes(arr: readonly number[]): Uint8Array {
  const buf = new ArrayBuffer(arr.length * 4);
  const view = new DataView(buf);
  for (let i = 0; i < arr.length; i += 1) view.setUint32(i * 4, arr[i]!, true);
  return new Uint8Array(buf);
}

export function f32Bytes(arr: readonly number[]): Uint8Array {
  const buf = new ArrayBuffer(arr.length * 4);
  const view = new DataView(buf);
  for (let i = 0; i < arr.length; i += 1) view.setFloat32(i * 4, arr[i]!, true);
  return new Uint8Array(buf);
}

/** Gera UVs planares simples em coordenadas Y-up quando o material tem textura e a malha nao trouxe `uvs`. */
export function gerarUvsPlanares(positionsYup: readonly number[], indices: readonly number[]): number[] {
  const count = Math.floor(positionsYup.length / 3);
  const uvs = new Array<number>(count * 2).fill(0);
  const atribuido = new Uint8Array(count);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const i0 = indices[i]!, i1 = indices[i + 1]!, i2 = indices[i + 2]!;
    if (i0 >= count || i1 >= count || i2 >= count) continue;
    const ax = positionsYup[i0 * 3]!, ay = positionsYup[i0 * 3 + 1]!, az = positionsYup[i0 * 3 + 2]!;
    const bx = positionsYup[i1 * 3]! - ax, by = positionsYup[i1 * 3 + 1]! - ay, bz = positionsYup[i1 * 3 + 2]! - az;
    const cx = positionsYup[i2 * 3]! - ax, cy = positionsYup[i2 * 3 + 1]! - ay, cz = positionsYup[i2 * 3 + 2]! - az;
    const nx = Math.abs(by * cz - bz * cy);
    const ny = Math.abs(bz * cx - bx * cz);
    const nz = Math.abs(bx * cy - by * cx);
    for (const vi of [i0, i1, i2]) {
      if (atribuido[vi]) continue;
      const vx = positionsYup[vi * 3]!, vy = positionsYup[vi * 3 + 1]!, vz = positionsYup[vi * 3 + 2]!;
      if (ny >= nx && ny >= nz) {
        // Face horizontal (piso/teto): usa plano X, -Z (= X, Y do Z-up)
        uvs[vi * 2] = vx;
        uvs[vi * 2 + 1] = -vz;
      } else if (nz >= nx) {
        // Parede voltada para norte/sul
        uvs[vi * 2] = vx;
        uvs[vi * 2 + 1] = vy;
      } else {
        // Parede voltada para leste/oeste
        uvs[vi * 2] = -vz;
        uvs[vi * 2 + 1] = vy;
      }
      atribuido[vi] = 1;
    }
  }
  return uvs;
}
