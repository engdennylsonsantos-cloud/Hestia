import {
  ligacaoNoMundo,
  malhaDoComponente,
  resolverComponente,
  type ResolucaoFamilia,
} from '@hestia/engine';
import {
  levelElevation,
  matrizDoComponente,
  normalizarAngulo,
  type Component,
  type Project,
} from '@hestia/model';
import { mundoParaVista, type QuadroVista } from './planoVista.ts';
import type { PreviewItem, SegmentoPrevia3D } from './types.ts';

export type EixoGiro = 'Z' | 'X' | 'Y';
export type V3 = [number, number, number];
export type M3 = [V3, V3, V3];

export interface EstadoGiro3D {
  matriz: M3;
  eixo: EixoGiro;
  passosNoEixo: 0 | 1 | 2 | 3;
}

const ORDEM_EIXOS: readonly EixoGiro[] = ['Z', 'X', 'Y'];
const ARESTAS_CAIXA: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 3], [3, 2], [2, 0],
  [4, 5], [5, 7], [7, 6], [6, 4],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const IDENTIDADE: M3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

const snapZero = (v: number): number => (Math.abs(v) < 1e-12 ? 0 : Math.abs(Math.abs(v) - 1) < 1e-12 ? Math.sign(v) : v);

function mulM(a: M3, b: M3): M3 {
  const m = [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) =>
      snapZero(a[i]![0]! * b[0]![j]! + a[i]![1]! * b[1]![j]! + a[i]![2]! * b[2]![j]!),
    ),
  ) as M3;
  return m;
}

function rotEixoRad(eixo: EixoGiro, rad: number): M3 {
  const c = snapZero(Math.cos(rad));
  const s = snapZero(Math.sin(rad));
  if (eixo === 'X') return [[1, 0, 0], [0, c, -s], [0, s, c]];
  if (eixo === 'Y') return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
  return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
}

export function estadoGiroInicial(): EstadoGiro3D {
  return {
    matriz: [[...IDENTIDADE[0]], [...IDENTIDADE[1]], [...IDENTIDADE[2]]],
    eixo: 'Z',
    passosNoEixo: 0,
  };
}

/**
 * T3: gira 90° em torno do eixo atual (`Z -> X -> Y -> Z` após completar 360°, ou seja, 4 pressões no eixo).
 */
export function girarEspaco3D(est: EstadoGiro3D): EstadoGiro3D {
  const novaMatriz = mulM(rotEixoRad(est.eixo, Math.PI / 2), est.matriz);
  const proxPassos = ((est.passosNoEixo + 1) % 4) as 0 | 1 | 2 | 3;
  const idx = ORDEM_EIXOS.indexOf(est.eixo);
  const proxEixo = proxPassos === 0 ? ORDEM_EIXOS[(idx + 1) % ORDEM_EIXOS.length]! : est.eixo;
  return { matriz: novaMatriz, eixo: proxEixo, passosNoEixo: proxPassos };
}

/** Alterna explicitamente o eixo de rotação (`Z -> X -> Y -> Z`, ou inverso) mantendo a orientação atual. */
export function alternarEixo3D(est: EstadoGiro3D, reverso = false): EstadoGiro3D {
  const idx = ORDEM_EIXOS.indexOf(est.eixo);
  const delta = reverso ? ORDEM_EIXOS.length - 1 : 1;
  return {
    matriz: est.matriz,
    eixo: ORDEM_EIXOS[(idx + delta) % ORDEM_EIXOS.length]!,
    passosNoEixo: 0,
  };
}

/** Gira no eixo Z mundial (`sentido` em passos de 90°), preservando os atalhos R / Shift+R. */
export function girarEmZ(est: EstadoGiro3D, passos: 1 | -1): EstadoGiro3D {
  return { ...est, matriz: mulM(rotEixoRad('Z', passos * (Math.PI / 2)), est.matriz) };
}

export function rotuloDoEixo(est: EstadoGiro3D): string {
  return `Eixo ${est.eixo} (${est.passosNoEixo * 90}°; Espaço gira 90° e troca eixo ao completar 360°, Tab troca eixo)`;
}

/**
 * Converte matriz ortogonal `M` em `{ rotation, inclinacao }` compatível com `matrizDoComponente`
 * (`Rz(rotation) · Ry(inc) · Rz(giro)`, com `inc ∈ [0, π]` garantindo `componentIssue === null`).
 */
export function decomporParaComponente(M: M3): { rotation: number; inclinacao?: [number, number] } {
  const m22 = Math.max(-1, Math.min(1, M[2][2]));
  const inc = Math.acos(m22);
  const si = Math.sin(inc);
  if (si > 1e-6) {
    const rotation = normalizarAngulo(Math.atan2(M[1][2], M[0][2]));
    const giro = normalizarAngulo(Math.atan2(M[2][1], -M[2][0]));
    return {
      rotation: Math.abs(rotation) < 1e-12 ? 0 : rotation,
      inclinacao: [inc, Math.abs(giro) < 1e-12 ? 0 : giro],
    };
  }
  if (m22 > 0) {
    const rotation = normalizarAngulo(Math.atan2(M[1][0], M[0][0]));
    return { rotation: Math.abs(rotation) < 1e-12 ? 0 : rotation };
  }
  const rotation = normalizarAngulo(Math.atan2(-M[1][0], -M[0][0]));
  return {
    rotation: Math.abs(rotation) < 1e-12 ? 0 : rotation,
    inclinacao: [Math.PI, 0],
  };
}

function caixaLocalDaResolucao(
  p: Project,
  c: Component,
  res: ResolucaoFamilia,
): { min: V3; max: V3 } {
  if (res.caixaCorpos) {
    return {
      min: [...res.caixaCorpos.min] as V3,
      max: [...res.caixaCorpos.max] as V3,
    };
  }
  if (res.pecas.length > 0) {
    const zeroComp: Component = {
      ...c,
      x: 0,
      y: 0,
      z: -levelElevation(p, c.levelId),
      rotation: 0,
      inclinacao: undefined,
      mirrored: false,
    };
    const { solidas } = malhaDoComponente(p, zeroComp, res);
    if (solidas.positions.length >= 3) {
      const min: V3 = [Infinity, Infinity, Infinity];
      const max: V3 = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < solidas.positions.length; i += 3) {
        const px = solidas.positions[i] ?? 0;
        const py = solidas.positions[i + 1] ?? 0;
        const pz = solidas.positions[i + 2] ?? 0;
        min[0] = Math.min(min[0], px);
        min[1] = Math.min(min[1], py);
        min[2] = Math.min(min[2], pz);
        max[0] = Math.max(max[0], px);
        max[1] = Math.max(max[1], py);
        max[2] = Math.max(max[2], pz);
      }
      if (Number.isFinite(min[0])) return { min, max };
    }
  }
  return { min: [-0.08, -0.08, -0.08], max: [0.08, 0.08, 0.08] };
}

function transformarPonto(m: readonly number[], x: number, y: number, z: number): V3 {
  return [
    (m[0] ?? 0) * x + (m[4] ?? 0) * y + (m[8] ?? 0) * z + (m[12] ?? 0),
    (m[1] ?? 0) * x + (m[5] ?? 0) * y + (m[9] ?? 0) * z + (m[13] ?? 0),
    (m[2] ?? 0) * x + (m[6] ?? 0) * y + (m[10] ?? 0) * z + (m[14] ?? 0),
  ];
}

function arestasOrientadas(p: Project, c: Component): { edges: Array<[V3, V3]>; portas: Array<{ a: V3; b: V3 }>; anchor: V3 } {
  const res = resolverComponente(p, c);
  const absZ = levelElevation(p, c.levelId) + c.z;
  const worldComp: Component = { ...c, z: absZ };
  const mat = matrizDoComponente(worldComp);
  const { min, max } = caixaLocalDaResolucao(p, c, res);
  const corners: V3[] = [];
  for (const x of [min[0], max[0]]) {
    for (const y of [min[1], max[1]]) {
      for (const z of [min[2], max[2]]) {
        corners.push(transformarPonto(mat, x, y, z));
      }
    }
  }
  const edges = ARESTAS_CAIXA.map(([i, j]): [V3, V3] => [corners[i]!, corners[j]!]);
  const portas = (res.ligacoes ?? []).map((lig) => {
    const lm = ligacaoNoMundo(lig, worldComp);
    const a: V3 = [lm.posicaoMundo[0], lm.posicaoMundo[1], lm.posicaoMundo[2]];
    const compSeta = 0.12;
    const b: V3 = [
      a[0] + lm.direcaoMundo[0] * compSeta,
      a[1] + lm.direcaoMundo[1] * compSeta,
      a[2] + lm.direcaoMundo[2] * compSeta,
    ];
    return { a, b };
  });
  return { edges, portas, anchor: [c.x, c.y, absZ] };
}

/** Prévia 3D ao vivo: caixa envolvente orientada + setas das bocas + ponto âncora. */
export function previa3dDoComponente(p: Project, c: Component): SegmentoPrevia3D[] {
  const { edges, portas, anchor } = arestasOrientadas(p, c);
  return [
    { a: anchor, b: anchor, point: anchor },
    ...edges.map(([a, b]): SegmentoPrevia3D => ({ a, b, dashed: true })),
    ...portas.map(({ a, b }): SegmentoPrevia3D => ({ a, b })),
  ];
}

/** Prévia ao vivo em corte/elevação: silhueta da caixa orientada + arestas projetadas + bocas no plano da vista. */
export function previaCorteDoComponente(p: Project, c: Component, q: QuadroVista): PreviewItem[] {
  const { edges, portas, anchor } = arestasOrientadas(p, c);
  const out: PreviewItem[] = [];
  const proj = (pt: V3) => {
    const v = mundoParaVista(q, pt);
    return { x: v.t, y: v.z };
  };
  if (edges.length > 0) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [a, b] of edges) {
      for (const pt of [a, b]) {
        const v = proj(pt);
        minX = Math.min(minX, v.x);
        minY = Math.min(minY, v.y);
        maxX = Math.max(maxX, v.x);
        maxY = Math.max(maxY, v.y);
      }
    }
    if (Number.isFinite(minX) && (maxX - minX > 1e-4 || maxY - minY > 1e-4)) {
      out.push({
        kind: 'polygon',
        ring: [{ x: minX, y: minY }, { x: maxX, y: minY }, { x: maxX, y: maxY }, { x: minX, y: maxY }],
        dashed: true,
      });
    }
  }
  for (const [a, b] of edges) {
    const pa = proj(a);
    const pb = proj(b);
    if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 1e-4) {
      out.push({ kind: 'line', a: pa, b: pb, dashed: true });
    }
  }
  for (const { a, b } of portas) {
    const pa = proj(a);
    const pb = proj(b);
    if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 1e-4) {
      out.push({ kind: 'line', a: pa, b: pb });
      out.push({ kind: 'point', at: pb });
    }
  }
  out.push({ kind: 'point', at: proj(anchor) });
  return out;
}

/** Complemento ao vivo em planta (arestas inclinadas + setas das bocas), tornando visível o giro 3D em qualquer vista. */
export function previaPlantaComplemento(p: Project, c: Component): PreviewItem[] {
  const { edges, portas } = arestasOrientadas(p, c);
  const out: PreviewItem[] = [];
  if (c.inclinacao !== undefined) {
    for (const [a, b] of edges) {
      const pa = { x: a[0], y: a[1] };
      const pb = { x: b[0], y: b[1] };
      if (Math.hypot(pb.x - pa.x, pb.y - pa.y) > 1e-4) {
        out.push({ kind: 'line', a: pa, b: pb, dashed: true });
      }
    }
  }
  for (const { a, b } of portas) {
    const pa = { x: a[0], y: a[1] };
    const pb = { x: b[0], y: b[1] };
    const dx = pb.x - pa.x;
    const dy = pb.y - pa.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) {
      out.push({ kind: 'line', a: pa, b: pb });
      const ux = dx / len;
      const uy = dy / len;
      const hw = Math.min(0.03, len * 0.3);
      out.push({ kind: 'line', a: pb, b: { x: pb.x - ux * hw - uy * hw * 0.6, y: pb.y - uy * hw + ux * hw * 0.6 } });
      out.push({ kind: 'line', a: pb, b: { x: pb.x - ux * hw + uy * hw * 0.6, y: pb.y - uy * hw - ux * hw * 0.6 } });
    } else {
      out.push({ kind: 'point', at: pa });
    }
  }
  return out;
}
