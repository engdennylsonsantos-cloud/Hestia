import type { MalhaTerreno } from '@hestia/engine';
import { isLot, type Id, type Lot, type Project } from '@hestia/model';

/**
 * Linha de divisa do lote na vista 3D de trabalho: uma linha fina, de cor de anotação, que acompanha a superfície do
 * terreno ao longo do contorno do lote. Não é sólido nem parede: um `LineSegments` fora do export de cena do render.
 * A cota de cada amostra vem da malha de superfície do terreno (`MalhaTerreno`); sem terreno ou sem kernel, a linha fica
 * na cota do nível do lote.
 */

/** Passo máximo de amostragem ao longo do contorno (m): acompanha rampas, degraus e plataformas do terreno. */
export const PASSO_AMOSTRAGEM_LOTE = 0.5;
/** Levantamento mínimo acima da superfície (m), para a linha não concorrer com as faces do terreno (z-fighting). */
export const LEVANTAMENTO_LINHA_LOTE = 0.01;

/** Cores da linha na cena 3D: tom de anotação claro e escuro (o mesmo `inkSoft` do tema do desenho). */
export const COR_LINHA_LOTE_3D = { light: '#7a828c', dark: '#7d8691' } as const;

interface Triangulo {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  cx: number;
  cy: number;
  cz: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  denom: number;
}

/** Triângulos das superfícies (não saia nem base) dos terrenos dados. */
function triangulosDeSuperficie(malhas: readonly MalhaTerreno[] | null | undefined): Triangulo[] {
  const out: Triangulo[] = [];
  for (const m of malhas ?? []) {
    for (const parte of m.partes) {
      if (parte.papel !== 'superficie') continue;
      const pos = parte.positions;
      const idx = parte.indices;
      for (let k = 0; k + 2 < idx.length; k += 3) {
        const i0 = idx[k]! * 3;
        const i1 = idx[k + 1]! * 3;
        const i2 = idx[k + 2]! * 3;
        const ax = pos[i0]!, ay = pos[i0 + 1]!, az = pos[i0 + 2]!;
        const bx = pos[i1]!, by = pos[i1 + 1]!, bz = pos[i1 + 2]!;
        const cx = pos[i2]!, cy = pos[i2 + 1]!, cz = pos[i2 + 2]!;
        const denom = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (!Number.isFinite(denom) || Math.abs(denom) < 1e-12) continue;
        out.push({
          ax, ay, az, bx, by, bz, cx, cy, cz,
          minX: Math.min(ax, bx, cx), maxX: Math.max(ax, bx, cx),
          minY: Math.min(ay, by, cy), maxY: Math.max(ay, by, cy),
          denom,
        });
      }
    }
  }
  return out;
}

/**
 * Amostrador de cota da superfície do terreno proposta: interpola linearmente no triângulo que contém (x, y). Em
 * sobreposição, o último triângulo lido vence (como as partes de superfície são desenhadas). `undefined` fora da malha.
 */
export function amostradorDeTerreno(malhas: readonly MalhaTerreno[] | null | undefined): (x: number, y: number) => number | undefined {
  const tris = triangulosDeSuperficie(malhas);
  if (tris.length === 0) return () => undefined;
  const EPS = 1e-8;
  return (x, y) => {
    for (let i = tris.length - 1; i >= 0; i--) {
      const t = tris[i]!;
      if (x < t.minX - EPS || x > t.maxX + EPS || y < t.minY - EPS || y > t.maxY + EPS) continue;
      const wa = ((t.by - t.cy) * (x - t.cx) + (t.cx - t.bx) * (y - t.cy)) / t.denom;
      if (wa < -EPS || wa > 1 + EPS) continue;
      const wb = ((t.cy - t.ay) * (x - t.cx) + (t.ax - t.cx) * (y - t.cy)) / t.denom;
      if (wb < -EPS || wb > 1 + EPS) continue;
      const wc = 1 - wa - wb;
      if (wc < -EPS || wc > 1 + EPS) continue;
      return wa * t.az + wb * t.bz + wc * t.cz;
    }
    return undefined;
  };
}

/**
 * Segmentos (pares x, y, z) do contorno de um lote acompanhando a superfície dada. Cada lado é subdividido em trechos
 * de até `PASSO_AMOSTRAGEM_LOTE`; onde não há superfície, usa a cota de reserva `zReserva` (sem levantamento).
 */
export function segmentosDoLote3d(
  lote: Pick<Lot, 'contorno'>,
  amostra: (x: number, y: number) => number | undefined,
  zReserva: number,
  passo = PASSO_AMOSTRAGEM_LOTE,
): number[] {
  const out: number[] = [];
  const c = lote.contorno;
  const n = c.length;
  if (n < 2) return out;
  const ponto = (x: number, y: number): [number, number, number] => {
    const z = amostra(x, y);
    return [x, y, z === undefined ? zReserva : z + LEVANTAMENTO_LINHA_LOTE];
  };
  const maxPasso = passo > 0 ? passo : PASSO_AMOSTRAGEM_LOTE;
  for (let i = 0; i < n; i++) {
    const a = c[i]!;
    const b = c[(i + 1) % n]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(len > 1e-9)) continue;
    const passos = Math.max(1, Math.ceil(len / maxPasso));
    let anterior = ponto(a.x, a.y);
    for (let k = 1; k <= passos; k++) {
      const t = k / passos;
      const atual = ponto(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      out.push(anterior[0], anterior[1], anterior[2], atual[0], atual[1], atual[2]);
      anterior = atual;
    }
  }
  return out;
}

export interface Lotes3dOpcoes {
  /** Níveis que a cena 3D mostra. */
  levelIds: ReadonlySet<Id>;
  /** Elementos ocultos na vista (Hide in View + temporário). */
  ocultos?: ReadonlySet<Id>;
  /** Malhas do terreno já obtidas pela cena (null = kernel indisponível/recusado). */
  malhas?: readonly MalhaTerreno[] | null;
}

/** Um lote visível em 3D, com as posições dos seus segmentos (pares x, y, z). */
export interface LinhaLote3d {
  lotId: Id;
  positions: number[];
}

/**
 * Segmentos das linhas de todos os lotes visíveis do projeto, na ordem de criação. Lote de nível fora da cena ou oculto
 * não entra. A categoria `lot` é decidida por quem chama (a visibilidade é da vista 3D).
 */
export function linhasDosLotes3d(p: Pick<Project, 'elements' | 'levels'>, opts: Lotes3dOpcoes): LinhaLote3d[] {
  const amostra = amostradorDeTerreno(opts.malhas);
  const lotes = Object.values(p.elements)
    .filter(isLot)
    .filter((l) => opts.levelIds.has(l.levelId) && !opts.ocultos?.has(l.id) && l.contorno.length >= 2)
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const elevacaoDoNivel = new Map(p.levels.map((l) => [l.id, l.elevation] as const));
  const out: LinhaLote3d[] = [];
  for (const l of lotes) {
    const positions = segmentosDoLote3d(l, amostra, elevacaoDoNivel.get(l.levelId) ?? 0);
    if (positions.length > 0) out.push({ lotId: l.id, positions });
  }
  return out;
}
