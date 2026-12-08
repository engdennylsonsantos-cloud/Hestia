import { pointInPolygon, boxOf, type Polygon, type Vec2 } from '@hestia/geom';
import type { Id, Project } from '@hestia/model';
import { resolveRooms } from '../rooms.ts';
import { portasDoNivel } from './portas.ts';

/*
 * CAMINHAMENTO do preventivo (fichas M94 e M98): distância A PÉ, em mm, de cada célula de uma grade do nível até o ponto de
 * partida mais próximo, andando só pelo piso dos ambientes e pelas portas, sem atravessar parede. Função pura que não lança.
 *
 * Método: grade regular (250 mm); célula é andável quando o centro está dentro de um ambiente resolvido ou dentro do vão de uma
 * porta. Duas células vizinhas só se ligam quando são do mesmo ambiente ou quando uma delas é de porta (a parede de 100 mm
 * cabe entre dois centros vizinhos, por isso a máscara por ambiente e não só "andável"). Dijkstra com custo octogonal
 * (1 ortogonal, raiz de 2 na diagonal) e a regra do canto: diagonal só passa se as duas ortogonais também passam.
 * Unidades: pontos e origem em metros (modelo); passo e distâncias em mm.
 */

export const PASSO_PADRAO_MM = 250;
export const LIMITE_CELULAS = 200_000;

export interface OpcoesCaminhamento {
  /** Passo da grade (mm). Aumenta sozinho acima de `LIMITE_CELULAS`. */
  passoMm?: number;
  /** Margem (m) ao redor dos ambientes ao medir a caixa. Padrão 0. */
  margem?: number;
}

/** Resultado: grade linha a linha (`i = iy * nx + ix`), origem no canto mínimo (m). */
export interface Grade {
  nivelId: Id;
  origemX: number;
  origemY: number;
  /** Passo efetivo (mm); maior que o pedido quando a grade passou do limite de células. */
  passoMm: number;
  nx: number;
  ny: number;
  /** 1 = célula andável. */
  andavel: Uint8Array;
  /** Ambiente da célula (índice em `ambientes`); -1 = fora de ambiente (célula só de porta ou parede). */
  sala: Int16Array;
  /** 1 = célula dentro do vão de uma porta (liga ambientes vizinhos). */
  porta: Uint8Array;
  /** Distância a pé (mm) até o ponto mais próximo; `Infinity` = não alcança (ou não é andável). */
  dist: Float64Array;
  /** Célula anterior no caminho mais curto (-1 = origem ou sem caminho). Serve para desenhar a rota (M98). */
  anterior: Int32Array;
  /** Ambientes usados, na ordem dos índices de `sala`. */
  ambientes: { id: Id; area: number }[];
  /** Verdadeiro quando o passo foi aumentado para caber no limite de células. */
  passoAumentado: boolean;
  /** Pontos de partida que não acharam célula andável por perto. */
  pontosSemCelula: number;
}

const RAIZ2 = Math.SQRT2;
const VIZINHOS: readonly [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, RAIZ2], [1, -1, RAIZ2], [-1, 1, RAIZ2], [-1, -1, RAIZ2],
];

/** Heap binário mínimo de (custo, célula) sem alocar objeto por item. */
class Fila {
  private custo: number[] = [];
  private cel: number[] = [];
  get tamanho(): number { return this.custo.length; }
  empurrar(c: number, i: number): void {
    let k = this.custo.length;
    this.custo.push(c);
    this.cel.push(i);
    while (k > 0) {
      const pai = (k - 1) >> 1;
      if (this.custo[pai]! <= c) break;
      this.custo[k] = this.custo[pai]!;
      this.cel[k] = this.cel[pai]!;
      k = pai;
    }
    this.custo[k] = c;
    this.cel[k] = i;
  }
  tirar(): [number, number] {
    const c0 = this.custo[0]!;
    const i0 = this.cel[0]!;
    const c = this.custo.pop()!;
    const i = this.cel.pop()!;
    const n = this.custo.length;
    if (n > 0) {
      let k = 0;
      for (;;) {
        let f = 2 * k + 1;
        if (f >= n) break;
        if (f + 1 < n && this.custo[f + 1]! < this.custo[f]!) f++;
        if (this.custo[f]! >= c) break;
        this.custo[k] = this.custo[f]!;
        this.cel[k] = this.cel[f]!;
        k = f;
      }
      this.custo[k] = c;
      this.cel[k] = i;
    }
    return [c0, i0];
  }
}

interface AmbienteGrade { id: Id; area: number; polygon: Polygon }

/** Ambientes fechados do nível, sem os duplicados (mesmo contorno). */
function ambientesDoNivel(p: Project, nivelId: Id): AmbienteGrade[] {
  const out: AmbienteGrade[] = [];
  for (const r of resolveRooms(p, nivelId)) {
    if (r.problem !== null || r.polygon === null || r.duplicateOf !== undefined) continue;
    out.push({ id: r.roomId, area: r.area, polygon: r.polygon });
  }
  return out;
}

/** Grade vazia (sem ambiente): `dist` todo `Infinity`. */
function gradeVazia(nivelId: Id, passoMm: number): Grade {
  return {
    nivelId, origemX: 0, origemY: 0, passoMm, nx: 0, ny: 0, andavel: new Uint8Array(0), sala: new Int16Array(0), porta: new Uint8Array(0),
    dist: new Float64Array(0), anterior: new Int32Array(0), ambientes: [], passoAumentado: false, pontosSemCelula: 0,
  };
}

export function distanciasAPartirDe(p: Project, nivelId: Id, pontos: readonly (readonly [number, number])[], opcoes: OpcoesCaminhamento = {}): Grade {
  const pedido = opcoes.passoMm !== undefined && opcoes.passoMm > 0 ? opcoes.passoMm : PASSO_PADRAO_MM;
  let ambientes: AmbienteGrade[] = [];
  let portas: ReturnType<typeof portasDoNivel> = [];
  try {
    ambientes = ambientesDoNivel(p, nivelId);
    portas = portasDoNivel(p, nivelId);
  } catch {
    return gradeVazia(nivelId, pedido);
  }
  if (ambientes.length === 0) return gradeVazia(nivelId, pedido);
  const caixa = boxOf(ambientes.flatMap((a) => a.polygon[0] ?? []));
  const margem = opcoes.margem ?? 0;
  const minX = caixa.minX - margem;
  const minY = caixa.minY - margem;
  const largura = caixa.maxX + margem - minX;
  const altura = caixa.maxY + margem - minY;
  let passo = pedido;
  let passoAumentado = false;
  while (Math.ceil((largura * 1000) / passo) * Math.ceil((altura * 1000) / passo) > LIMITE_CELULAS) {
    passo *= 1.25;
    passoAumentado = true;
  }
  const h = passo / 1000;
  const nx = Math.max(1, Math.ceil(largura / h));
  const ny = Math.max(1, Math.ceil(altura / h));
  const andavel = new Uint8Array(nx * ny);
  const sala = new Int16Array(nx * ny).fill(-1);
  const porta = new Uint8Array(nx * ny);
  ambientes.forEach((a, k) => {
    const b = boxOf(a.polygon[0] ?? []);
    const ix0 = Math.max(0, Math.floor((b.minX - minX) / h));
    const ix1 = Math.min(nx - 1, Math.ceil((b.maxX - minX) / h));
    const iy0 = Math.max(0, Math.floor((b.minY - minY) / h));
    const iy1 = Math.min(ny - 1, Math.ceil((b.maxY - minY) / h));
    for (let iy = iy0; iy <= iy1; iy++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const i = iy * nx + ix;
        if (andavel[i] === 1) continue;
        if (pointInPolygon({ x: minX + (ix + 0.5) * h, y: minY + (iy + 0.5) * h }, a.polygon)) {
          andavel[i] = 1;
          sala[i] = k;
        }
      }
    }
  });
  // Portas: células cujo centro cai no vão (largura útil × espessura da parede, com meio passo a mais para sempre pegar uma célula).
  for (const v of portas) {
    const hw = v.vao / 2;
    const ht = v.espessura / 2;
    const raio = hw + h + Math.max(ht, h / 2);
    const ix0 = Math.max(0, Math.floor((v.centro.x - raio - minX) / h));
    const ix1 = Math.min(nx - 1, Math.ceil((v.centro.x + raio - minX) / h));
    const iy0 = Math.max(0, Math.floor((v.centro.y - raio - minY) / h));
    const iy1 = Math.min(ny - 1, Math.ceil((v.centro.y + raio - minY) / h));
    for (let iy = iy0; iy <= iy1; iy++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const dx = minX + (ix + 0.5) * h - v.centro.x;
        const dy = minY + (iy + 0.5) * h - v.centro.y;
        const along = dx * v.u.x + dy * v.u.y;
        const across = dx * v.n.x + dy * v.n.y;
        if (Math.abs(along) <= hw && Math.abs(across) <= Math.max(ht, h / 2) + h / 2) {
          const i = iy * nx + ix;
          andavel[i] = 1;
          porta[i] = 1; // a célula de porta liga qualquer vizinha andável; `sala` guarda o ambiente, se havia
        }
      }
    }
  }
  const dist = new Float64Array(nx * ny).fill(Infinity);
  const anterior = new Int32Array(nx * ny).fill(-1);
  const fila = new Fila();
  let semCelula = 0;
  const celulaMaisPerto = (x: number, y: number): number => {
    const cx = Math.floor((x - minX) / h);
    const cy = Math.floor((y - minY) / h);
    for (let r = 0; r <= 3; r++) {
      let melhor = -1;
      let melhorD = Infinity;
      for (let iy = cy - r; iy <= cy + r; iy++) {
        for (let ix = cx - r; ix <= cx + r; ix++) {
          if (ix < 0 || iy < 0 || ix >= nx || iy >= ny || andavel[iy * nx + ix] === 0) continue;
          const d = (minX + (ix + 0.5) * h - x) ** 2 + (minY + (iy + 0.5) * h - y) ** 2;
          if (d < melhorD) { melhorD = d; melhor = iy * nx + ix; }
        }
      }
      if (melhor >= 0) return melhor;
    }
    return -1;
  };
  for (const [x, y] of pontos) {
    const i = Number.isFinite(x) && Number.isFinite(y) ? celulaMaisPerto(x, y) : -1;
    if (i < 0) { semCelula++; continue; }
    if (dist[i]! > 0) { dist[i] = 0; fila.empurrar(0, i); }
  }
  while (fila.tamanho > 0) {
    const [d, i] = fila.tirar();
    if (d > dist[i]!) continue;
    const ix = i % nx;
    const iy = (i - ix) / nx;
    for (const [dx, dy, w] of VIZINHOS) {
      const jx = ix + dx;
      const jy = iy + dy;
      if (jx < 0 || jy < 0 || jx >= nx || jy >= ny) continue;
      const j = jy * nx + jx;
      if (andavel[j] === 0 || !ligam(porta, sala, i, j)) continue;
      if (dx !== 0 && dy !== 0) {
        // Regra do canto: a diagonal só passa se as duas ortogonais também passam.
        const a = iy * nx + jx;
        const b = jy * nx + ix;
        if (andavel[a] === 0 || andavel[b] === 0 || !ligam(porta, sala, i, a) || !ligam(porta, sala, i, b)) continue;
      }
      const nd = d + w * passo;
      if (nd < dist[j]!) { dist[j] = nd; anterior[j] = i; fila.empurrar(nd, j); }
    }
  }
  return {
    nivelId, origemX: minX, origemY: minY, passoMm: passo, nx, ny, andavel, sala, porta, dist, anterior,
    ambientes: ambientes.map((a) => ({ id: a.id, area: a.area })), passoAumentado, pontosSemCelula: semCelula,
  };
}

/** Duas células vizinhas andáveis se ligam no mesmo ambiente ou quando uma delas é de porta. */
function ligam(porta: Uint8Array, sala: Int16Array, i: number, j: number): boolean {
  return porta[i] === 1 || porta[j] === 1 || sala[i] === sala[j];
}

/** Centro (m) da célula `i`. */
export function centroDaCelula(g: Grade, i: number): Vec2 {
  const ix = i % g.nx;
  const iy = (i - ix) / g.nx;
  const h = g.passoMm / 1000;
  return { x: g.origemX + (ix + 0.5) * h, y: g.origemY + (iy + 0.5) * h };
}

/** Célula que contém o ponto (m), ou -1 fora da grade. */
export function celulaDoPonto(g: Grade, x: number, y: number): number {
  if (g.nx === 0) return -1;
  const h = g.passoMm / 1000;
  const ix = Math.floor((x - g.origemX) / h);
  const iy = Math.floor((y - g.origemY) / h);
  return ix < 0 || iy < 0 || ix >= g.nx || iy >= g.ny ? -1 : iy * g.nx + ix;
}

/** Caminho (centros das células, m) da célula `i` de volta à origem; vazio se não alcança. */
export function caminhoAteOrigem(g: Grade, i: number): Vec2[] {
  const out: Vec2[] = [];
  if (i < 0 || i >= g.dist.length || !Number.isFinite(g.dist[i]!)) return out;
  for (let k = i, guarda = 0; k >= 0 && guarda <= g.dist.length; k = g.anterior[k]!, guarda++) out.push(centroDaCelula(g, k));
  return out;
}

/**
 * Distância a pé (mm) até o ponto (m), pela célula andável mais próxima num raio de 3 células (o ponto de um equipamento de parede
 * fica sobre a parede, fora do piso). `Infinity` quando a grade está vazia, nada andável por perto ou o ponto não é alcançado.
 */
export function distanciaAPe(g: Grade, x: number, y: number): number {
  if (g.nx === 0 || !Number.isFinite(x) || !Number.isFinite(y)) return Infinity;
  const h = g.passoMm / 1000;
  const cx = Math.floor((x - g.origemX) / h);
  const cy = Math.floor((y - g.origemY) / h);
  let melhor = Infinity;
  let melhorD = Infinity;
  for (let iy = cy - 3; iy <= cy + 3; iy++) {
    for (let ix = cx - 3; ix <= cx + 3; ix++) {
      if (ix < 0 || iy < 0 || ix >= g.nx || iy >= g.ny || g.andavel[iy * g.nx + ix] === 0) continue;
      const d = (g.origemX + (ix + 0.5) * h - x) ** 2 + (g.origemY + (iy + 0.5) * h - y) ** 2;
      if (d < melhorD) { melhorD = d; melhor = g.dist[iy * g.nx + ix]!; }
    }
  }
  return melhor;
}
