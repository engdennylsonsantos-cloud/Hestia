import { importInWorker, type FurnitureImportedModel } from '@hestia/io';
import { LIMITES_CORPO, type FormaCorpo } from '@hestia/model';

/*
 * Conversão de modelo importado (GLB/glTF/OBJ/SKP) em corpo paramétrico `'malha'` (ficha F6).
 * Aceita apenas modelos gerados proceduralmente ou de domínio livre (CC0), sem dados de fabricantes.
 */

export type FormaMalha = Extract<FormaCorpo, { tipo: 'malha' }>;

function mmTexto(metros: number): string {
  return String(Math.max(1, Math.round(metros * 1000 * 10) / 10));
}

function transformarPonto(m: readonly number[], x: number, y: number, z: number): [number, number, number] {
  if (m.length < 16) return [x, y, z];
  return [
    (m[0] ?? 1) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0),
    (m[1] ?? 0) * x + (m[5] ?? 1) * y + (m[9] ?? 0) * z + (m[13] ?? 0),
    (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 1) * z + (m[14] ?? 0),
  ];
}

function determinante3(m: readonly number[]): number {
  if (m.length < 16) return 1;
  const a = m[0] ?? 1, b = m[4] ?? 0, c = m[8] ?? 0;
  const d = m[1] ?? 0, e = m[5] ?? 1, f = m[9] ?? 0;
  const g = m[2] ?? 0, h = m[6] ?? 0, i = m[10] ?? 1;
  return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
}

/** Normaliza um `FurnitureImportedModel` (Z para cima, metros) em forma `'malha'` na caixa [0..dx]×[0..dy]×[0..dz]. */
export function normalizarModeloParaMalha(modelo: FurnitureImportedModel, nomeArquivo?: string): FormaMalha | string {
  const mapaMeshes = new Map(modelo.meshes.map((m) => [m.id, m]));
  const posicoes: number[] = [];
  const indices: number[] = [];

  for (const inst of modelo.instances) {
    const def = mapaMeshes.get(inst.defId);
    if (!def) continue;
    const base = posicoes.length / 3;
    const inv = determinante3(inst.transform) < 0;
    for (let i = 0; i + 2 < def.positions.length; i += 3) {
      const [x, y, z] = transformarPonto(inst.transform, def.positions[i]!, def.positions[i + 1]!, def.positions[i + 2]!);
      posicoes.push(x, y, z);
    }
    for (let i = 0; i + 2 < def.indices.length; i += 3) {
      const a = base + def.indices[i]!;
      const b = base + def.indices[i + 1]!;
      const c = base + def.indices[i + 2]!;
      if (inv) indices.push(a, c, b);
      else indices.push(a, b, c);
    }
  }

  if (posicoes.length < 9 || indices.length < 3) {
    return 'O arquivo não contém geometria triangular válida.';
  }
  const tri = indices.length / 3;
  if (tri > LIMITES_CORPO.triangulosPorCorpo) {
    return `A malha tem ${tri} triângulos e passa do limite de ${LIMITES_CORPO.triangulosPorCorpo}.`;
  }

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i + 2 < posicoes.length; i += 3) {
    const x = posicoes[i]!, y = posicoes[i + 1]!, z = posicoes[i + 2]!;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }

  const dx = Math.max(1e-3, maxX - minX);
  const dy = Math.max(1e-3, maxY - minY);
  const dz = Math.max(1e-3, maxZ - minZ);
  for (let i = 0; i + 2 < posicoes.length; i += 3) {
    posicoes[i] = Math.round((posicoes[i]! - minX) * 1e6) / 1e6;
    posicoes[i + 1] = Math.round((posicoes[i + 1]! - minY) * 1e6) / 1e6;
    posicoes[i + 2] = Math.round((posicoes[i + 2]! - minZ) * 1e6) / 1e6;
  }

  return {
    tipo: 'malha',
    largura: mmTexto(dx),
    profundidade: mmTexto(dy),
    altura: mmTexto(dz),
    posicoes,
    indices,
    dimensaoBase: [Math.round(dx * 1e6) / 1e6, Math.round(dy * 1e6) / 1e6, Math.round(dz * 1e6) / 1e6],
    ancoras: { xMin: 0.15, xMax: 0.85, yMin: 0.15, yMax: 0.85, zMin: 0.15, zMax: 0.85 },
    ...(nomeArquivo ? { origemArquivo: nomeArquivo } : {}),
  };
}

/** Lê um arquivo GLB, glTF, OBJ ou SKP pelo worker existente de importação de blocos. */
export async function importarArquivoParaMalha(arquivo: File): Promise<FormaMalha | string> {
  try {
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    const modelo = await importInWorker({ name: arquivo.name, bytes });
    return normalizarModeloParaMalha(modelo, arquivo.name);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
