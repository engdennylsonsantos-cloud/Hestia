import type { Malha } from './malha.ts';
import type { CaminhoResolvido, PerfilResolvido } from './corposTipos.ts';
import { adicionarTriangulo, aneisDoPerfil, malhaVazia, tampa, type Pt2 } from './corposMalhaApoio.ts';
import { reamostrarContorno } from './corposMalhaTransicao.ts';
import { alargamentoDaJunta, cruzV, direcoesDoCaminho, dotV, mulV, normV, quadrosDoCaminho, somaV, subV, unitV, type V3 } from './corposQuadro.ts';

/*
 * Malha da varredura mesclada (F1): interpola progressivamente do perfil A (início do caminho) ao perfil B (fim do caminho)
 * ao longo de um caminho 3D com transporte paralelo. Os dois contornos externos (sem furos) são reamostrados em M pontos
 * por comprimento de arco (como `malhaTransicao.ts`) e transformados no quadro móvel de cada estação (como `malhaVarredura.ts`),
 * mantendo juntas em esquadro e alargamento nos vértices interiores e normais suaves quando a virada entre arestas <= 60°.
 */

const COS_SUAVE = 0.5;

/** Frações acumuladas de comprimento ao longo das estações do caminho (`0` no início, `1` no fim). */
function fracoesDoCaminho(pontos: number[], n: number): number[] | null {
  const acum: number[] = [0];
  for (let k = 1; k < n; k++) {
    const dx = pontos[k * 3]! - pontos[k * 3 - 3]!;
    const dy = pontos[k * 3 + 1]! - pontos[k * 3 - 2]!;
    const dz = pontos[k * 3 + 2]! - pontos[k * 3 - 1]!;
    acum.push(acum[k - 1]! + Math.hypot(dx, dy, dz));
  }
  const total = acum[n - 1]!;
  if (!(total > 0)) return null;
  return acum.map((d) => d / total);
}

/** Constrói anéis 3D por estação interpolando os anéis reamostrados `ra` e `rb`. */
export function malhaVarreduraMesclada(perfilA: PerfilResolvido, perfilB: PerfilResolvido, caminho: CaminhoResolvido): Malha {
  const m = malhaVazia();
  if (perfilA.furos.length > 0 || perfilB.furos.length > 0) return m;
  const pontos = caminho.pontos;
  const n = Math.floor(pontos.length / 3);
  if (n < 2 || !pontos.every(Number.isFinite)) return m;
  const quadros = quadrosDoCaminho(pontos);
  if (quadros.length !== n) return m;
  const fracoes = fracoesDoCaminho(pontos, n);
  if (fracoes === null) return m;

  const anelA = aneisDoPerfil(perfilA)[0];
  const anelB = aneisDoPerfil(perfilB)[0];
  if (!anelA || !anelB) return m;
  const ra = reamostrarContorno(anelA);
  const rb = reamostrarContorno(anelB);
  if (!ra || !rb || ra.length !== rb.length) return m;

  const dirs = direcoesDoCaminho(pontos);
  const M = ra.length;
  const centro = (k: number): V3 => [pontos[k * 3]!, pontos[k * 3 + 1]!, pontos[k * 3 + 2]!];
  const levarEm = (k: number) => (u: number, v: number): V3 => {
    const q = quadros[k]!;
    let w = somaV(mulV(q.N, u), mulV(q.B, v));
    if (k > 0 && k < n - 1) {
      const { fator, e } = alargamentoDaJunta(dirs, k);
      w = somaV(w, mulV(e, (fator - 1) * dotV(w, e)));
    }
    return somaV(centro(k), w);
  };

  const aneis2d: Pt2[][] = fracoes.map((t) =>
    ra.map((a, i): Pt2 => [a[0] + t * (rb[i]![0] - a[0]), a[1] + t * (rb[i]![1] - a[1])]),
  );
  const aneis3d: V3[][] = aneis2d.map((anel, k) => anel.map(([u, v]) => levarEm(k)(u, v)));

  for (let k = 0; k + 1 < n; k++) {
    const base = aneis3d[k]!;
    const topo = aneis3d[k + 1]!;
    const normais: V3[] = [];
    for (let i = 0; i < M; i++) {
      const j = (i + 1) % M;
      const aresta = somaV(subV(base[j]!, base[i]!), subV(topo[j]!, topo[i]!));
      const geratriz = somaV(subV(topo[i]!, base[i]!), subV(topo[j]!, base[j]!));
      const c = cruzV(aresta, geratriz);
      normais.push(normV(c) > 1e-12 ? unitV(c) : quadros[k]!.N);
    }
    const vertices = new Map<string, number>();
    const vertice = (nivel: 0 | 1, i: number, lado: 0 | 1): number => {
      const anterior = normais[(i - 1 + M) % M]!;
      const atual = normais[i]!;
      const suave = dotV(anterior, atual) >= COS_SUAVE;
      const chave = suave ? `${nivel}:${i}` : `${nivel}:${i}:${lado}`;
      const existente = vertices.get(chave);
      if (existente !== undefined) return existente;
      const nr = suave ? unitV(somaV(anterior, atual)) : lado === 0 ? anterior : atual;
      const p = nivel === 0 ? base[i]! : topo[i]!;
      m.positions.push(p[0], p[1], p[2]);
      m.normals.push(nr[0], nr[1], nr[2]);
      const idx = m.positions.length / 3 - 1;
      vertices.set(chave, idx);
      return idx;
    };
    for (let i = 0; i < M; i++) {
      const j = (i + 1) % M;
      const p0 = vertice(0, i, 1);
      const p1 = vertice(0, j, 0);
      const p2 = vertice(1, j, 0);
      const p3 = vertice(1, i, 1);
      adicionarTriangulo(m, p0, p1, p2);
      adicionarTriangulo(m, p0, p2, p3);
    }
  }

  const primeiro = quadros[0]!;
  const ultimo = quadros[n - 1]!;
  tampa(m, [ra], levarEm(0), [-primeiro.T[0], -primeiro.T[1], -primeiro.T[2]]);
  tampa(m, [rb], levarEm(n - 1), ultimo.T);
  return m;
}
