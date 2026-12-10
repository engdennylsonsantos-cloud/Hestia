// Medidas de teste da parede cortina com o topo anexado (telhado ou laje): o contorno sob o perfil de topo e a cobertura da elevação (painéis, montantes e
// vãos de esquadria) tirada da MALHA do kernel, rasterizada em (s, z). Só serve aos testes (CPU, com o kernel wasm); nada aqui entra no produto.
import type { ProfilePoint } from '@hestia/model';
import type { MalhaCortinaProjeto } from './kernelCortinaServico.ts';

/** Passo do raster (m): 1 cm. */
const PASSO = 0.01;

export type Tri = [number, number, number, number, number, number];

/** Triângulos (projetados em s = x, z) da malha de UMA cortina em y = 0 ao longo de +x, por papel (0 montante, 1 vidro, 2 sólido, 3 e 4 folha da esquadria do kernel). */
export function triangulosDaMalha(m: MalhaCortinaProjeto, wallId: string): Map<number, Tri[]> {
  const out = new Map<number, Tri[]>();
  const add = (papel: number, t: Tri): void => {
    const l = out.get(papel) ?? [];
    l.push(t);
    out.set(papel, l);
  };
  for (const ins of m.instancias) {
    if (ins.wallId !== wallId) continue;
    const proto = m.protos.get(ins.proto);
    if (!proto) continue;
    for (let k = 0; k < ins.n; k++) {
      const M = ins.matrizes.subarray(12 * k, 12 * k + 12);
      const P = (i: number): [number, number] => {
        const x = proto.vertices[3 * i]!;
        const y = proto.vertices[3 * i + 1]!;
        const z = proto.vertices[3 * i + 2]!;
        return [M[0]! * x + M[1]! * y + M[2]! * z + M[3]!, M[8]! * x + M[9]! * y + M[10]! * z + M[11]!];
      };
      for (let q = 0; q + 2 < proto.indices.length; q += 3) {
        const a = P(proto.indices[q]!);
        const b = P(proto.indices[q + 1]!);
        const c = P(proto.indices[q + 2]!);
        add(ins.papel, [a[0], a[1], b[0], b[1], c[0], c[1]]);
      }
    }
  }
  for (const g of m.grupos) {
    if (g.wallId !== wallId) continue;
    for (let q = 0; q + 2 < g.indices.length; q += 3) {
      const v = (i: number): [number, number] => [g.vertices[3 * i]!, g.vertices[3 * i + 2]!];
      const a = v(g.indices[q]!);
      const b = v(g.indices[q + 1]!);
      const c = v(g.indices[q + 2]!);
      add(g.papel, [a[0], a[1], b[0], b[1], c[0], c[1]]);
    }
  }
  return out;
}

/** Maior e menor altura do perfil no intervalo [a, b] (num degrau vale o lado de dentro do intervalo). `base` é a cota do topo reto quando não há perfil. */
export function topoNoIntervalo(perfil: readonly ProfilePoint[] | undefined, base: number, a: number, b: number): { min: number; max: number } {
  if (!perfil || perfil.length < 2) return { min: base, max: base };
  const em = (x: number, lado: -1 | 1): number => {
    for (let k = 0; k + 1 < perfil.length; k++) {
      const p = perfil[k]!;
      const q = perfil[k + 1]!;
      if (q.t - p.t < 1e-9) continue;
      const dentro = lado < 0 ? p.t < x - 1e-9 && x <= q.t + 1e-9 : p.t <= x + 1e-9 && x < q.t - 1e-9;
      if (dentro) return p.h + ((q.h - p.h) * (x - p.t)) / (q.t - p.t);
    }
    return lado < 0 ? perfil[0]!.h : perfil[perfil.length - 1]!.h;
  };
  const xs = [a, b, ...perfil.map((p) => p.t).filter((t) => t > a + 1e-9 && t < b - 1e-9)];
  let min = Infinity;
  let max = -Infinity;
  for (const x of xs) {
    for (const lado of [-1, 1] as const) {
      // Nas pontas do intervalo só vale o lado que entra nele.
      if ((x <= a + 1e-9 && lado < 0) || (x >= b - 1e-9 && lado > 0)) continue;
      const h = em(x, lado);
      min = Math.min(min, h);
      max = Math.max(max, h);
    }
  }
  return { min, max };
}

/** Cobertura da elevação: contagem por pixel de painéis, montantes e vãos, dentro do contorno sob o perfil. */
export interface Cobertura {
  /** Pixels do contorno (área = pixels × PASSO²). */
  contorno: number;
  /** Pixels do contorno sem painel, montante nem vão. */
  furos: number;
  /** Pixels cobertos por 2 painéis ou mais (fora dos montantes, onde o painel entra no encaixe), ou por painel e vão. */
  sobrepostos: number;
  /** Pixels fora do contorno (acima do perfil, ou fora da parede) cobertos por painel ou montante. */
  forasDoContorno: number;
  /** Amostras (s, z, m) dos furos, para a mensagem do teste. */
  exemplosFuros: Array<{ s: number; z: number }>;
  exemplosFora: Array<{ s: number; z: number }>;
}

/** Preenche `grade` (contagem) com os triângulos; `w` x `h` pixels, origem em (0, 0). */
function preencher(grade: Uint8Array, w: number, h: number, tris: readonly Tri[], folga = 0): void {
  for (const t of tris) {
    const [ax, az, bx, bz, cx, cz] = t;
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    // Cada sólido fechado tem uma face virada para cada lado: só as de um lado contam, senão todo painel contaria duas vezes.
    if (det < 1e-12) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - folga) / PASSO));
    const i1 = Math.min(w - 1, Math.ceil((Math.max(ax, bx, cx) + folga) / PASSO));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - folga) / PASSO));
    const j1 = Math.min(h - 1, Math.ceil((Math.max(az, bz, cz) + folga) / PASSO));
    const e = 1e-7;
    for (let j = j0; j <= j1; j++) {
      const z = (j + 0.5) * PASSO;
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * PASSO;
        const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
        const l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
        const l3 = 1 - l1 - l2;
        if (l1 >= -e && l2 >= -e && l3 >= -e) grade[j * w + i] = Math.min(255, grade[j * w + i]! + 1);
      }
    }
  }
}

/**
 * Cobertura da elevação de uma cortina de `L` por `H` m com o topo no perfil dado. `vaos` são os vãos das esquadrias (s0, s1, z0, z1); a folga de 4 mm
 * entre o vão e o montante é do projeto da folha e conta como coberta (`folgaVao`).
 */
export function cobertura(tris: Map<number, Tri[]>, L: number, H: number, topo: (s: number) => number, vaos: ReadonlyArray<[number, number, number, number]>, folgaVao = 0.006): Cobertura {
  const w = Math.ceil(L / PASSO);
  const h = Math.ceil(H / PASSO);
  const paineis = new Uint8Array(w * h);
  const outros = new Uint8Array(w * h);
  const vao = new Uint8Array(w * h);
  const vaoFolga = new Uint8Array(w * h);
  preencher(paineis, w, h, [...(tris.get(1) ?? []), ...(tris.get(2) ?? [])]);
  preencher(outros, w, h, tris.get(0) ?? []);
  const retangulo = (s0: number, s1: number, z0: number, z1: number): Tri[] => [
    [s0, z0, s1, z0, s1, z1],
    [s0, z0, s1, z1, s0, z1],
  ];
  for (const [s0, s1, z0, z1] of vaos) {
    preencher(vao, w, h, retangulo(s0, s1, z0, z1));
    preencher(vaoFolga, w, h, retangulo(s0 - folgaVao, s1 + folgaVao, z0 - folgaVao, z1 + folgaVao));
  }
  const r: Cobertura = { contorno: 0, furos: 0, sobrepostos: 0, forasDoContorno: 0, exemplosFuros: [], exemplosFora: [] };
  // Sobreposição de verdade: pixel coberto duas vezes (fora do montante, onde o painel entra no encaixe) ou por painel e vão. Faixa de 1 pixel é só o
  // encontro de duas bordas que se tocam na amostra: conta o bloco de 2 x 2 pixels.
  const dupla = (i: number, j: number): boolean => {
    if (i >= w || j >= h) return false;
    const k = j * w + i;
    return (paineis[k]! >= 2 && outros[k]! === 0) || (paineis[k]! >= 1 && vao[k]! >= 1);
  };
  /** Pixel do contorno sem painel, montante nem vão (fora do contorno não conta como vazio). */
  const vazio = (i: number, j: number): boolean => {
    if (i >= w || j >= h) return false;
    const k = j * w + i;
    return (j + 0.5) * PASSO < topo((i + 0.5) * PASSO) && paineis[k]! + outros[k]! + vaoFolga[k]! === 0;
  };
  for (let j = 0; j < h; j++) {
    const z = (j + 0.5) * PASSO;
    for (let i = 0; i < w; i++) {
      const s = (i + 0.5) * PASSO;
      const k = j * w + i;
      const dentro = z < topo(s);
      const p = paineis[k]!;
      if (dentro) {
        r.contorno++;
        // Furo de verdade tem ao menos 2 x 2 pixels: a faixa de 1 pixel que o raster deixa no encontro de montantes ou rente à linha inclinada do perfil
        // (a borda de um polígono inclinado cai entre duas amostras) é ruído da medida, não falta de peça.
        if (vazio(i, j) && vazio(i + 1, j) && vazio(i, j + 1) && vazio(i + 1, j + 1)) {
          r.furos++;
          if (r.exemplosFuros.length < 6) r.exemplosFuros.push({ s: +s.toFixed(3), z: +z.toFixed(3) }); // units-ok: amostras do diagnóstico (formato de máquina)
        }
        if (dupla(i, j) && dupla(i + 1, j) && dupla(i, j + 1) && dupla(i + 1, j + 1)) r.sobrepostos++;
      } else if (p + outros[k]! > 0 && z > topo(s) + 0.0025) {
        r.forasDoContorno++;
        if (r.exemplosFora.length < 6) r.exemplosFora.push({ s: +s.toFixed(3), z: +z.toFixed(3) }); // units-ok: amostras do diagnóstico (formato de máquina)
      }
    }
  }
  return r;
}

/** Mapa de texto da cobertura (uma letra por `escala` cm): '.' furo, 'P' painel, 'M' montante, 'V' vão, 'X' painel sobre painel ou vão, '^' coberto fora do contorno. De cima para baixo; para depurar. */
export function mapaDaCobertura(tris: Map<number, Tri[]>, L: number, H: number, topo: (s: number) => number, vaos: ReadonlyArray<[number, number, number, number]>, escala = 5): string {
  const w = Math.ceil(L / PASSO);
  const h = Math.ceil(H / PASSO);
  const p = new Uint8Array(w * h);
  const m = new Uint8Array(w * h);
  const v = new Uint8Array(w * h);
  preencher(p, w, h, [...(tris.get(1) ?? []), ...(tris.get(2) ?? [])]);
  preencher(m, w, h, tris.get(0) ?? []);
  for (const [s0, s1, z0, z1] of vaos) preencher(v, w, h, [[s0, z0, s1, z0, s1, z1], [s0, z0, s1, z1, s0, z1]]);
  const linhas: string[] = [];
  for (let j = h - 1; j >= 0; j -= escala) {
    let l = '';
    for (let i = 0; i < w; i += escala) {
      const k = j * w + i;
      const dentro = (j + 0.5) * PASSO < topo((i + 0.5) * PASSO);
      const c = p[k]! >= 2 || (p[k]! >= 1 && v[k]! >= 1) ? 'X' : p[k]! ? 'P' : m[k]! ? 'M' : v[k]! ? 'V' : dentro ? '.' : ' ';
      l += !dentro && c !== ' ' ? '^' : c;
    }
    linhas.push(l);
  }
  return linhas.join('\n');
}

/**
 * Topo (m) para a conferência de "fora do contorno" na amostra `s`: num degrau do perfil (dois pontos no mesmo `t`) o montante da linha do degrau tem
 * `meiaLargura` para cada lado e sobe até o lado mais alto; ali o lado mais alto vale. Longe de degraus é o topo do perfil.
 */
export function topoDaElevacao(perfil: readonly ProfilePoint[] | undefined, base: number, s: number, meiaLargura = 0.03): number {
  const reto = topoNoIntervalo(perfil, base, s, s + 1e-7).max;
  if (!perfil || perfil.length < 2) return reto;
  let topo = reto;
  for (let k = 0; k + 1 < perfil.length; k++) {
    const a = perfil[k]!;
    const b = perfil[k + 1]!;
    if (Math.abs(a.t - b.t) < 1e-9 && Math.abs(s - a.t) <= meiaLargura) topo = Math.max(topo, a.h, b.h);
  }
  return topo;
}
