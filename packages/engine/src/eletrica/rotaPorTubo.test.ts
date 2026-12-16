import { arcFromSagitta, arcPointAt, arcTangentAt } from '@hestia/geom';
import { createEmptyProject, makeWall, ProjectStore, wallThicknessOf, wallType, type Project, type Wall } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { calcularCaminhoPelaLaje, type PortaDeEletroduto } from './rotaLaje.ts';
import { nivelTemParedeObliqua, planejarRotasDoTubo, type RotaDoTubo } from './rotaPorTubo.ts';

/*
 * Rota por tipo de tubo (rígido × flexível), igual para qualquer par de pontas. Aqui só entram pontos e direções: o planejador não sabe
 * se a ponta é luminária, caixa, tomada ou quadro. Parede de alvenaria de 0,184 m (meia espessura 0,092 m, literal do tipo `wt_alv14`).
 * Os números abaixo são o resultado esperado calculado à mão (coordenadas das paredes), não uma conta do código testado.
 */

const MEIA = 0.092;

function projeto(paredes: Array<{ a: [number, number]; b: [number, number]; sag?: number }>): Project {
  const store = new ProjectStore(createEmptyProject('t'));
  paredes.forEach((w, i) =>
    store.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a: { x: w.a[0], y: w.a[1] }, b: { x: w.b[0], y: w.b[1] }, height: 2.8, ...(w.sag ? { sag: w.sag } : {}) }) }),
  );
  return store.project;
}

const paredesDe = (p: Project): Wall[] => Object.values(p.elements).filter((e): e is Wall => e.kind === 'wall');

/** Distância (m) de um ponto do plano ao corpo (retângulo da espessura) da parede RETA mais próxima; 0 = dentro. */
function distanciaAoCorpo(p: Project, x: number, y: number): number {
  let melhor = Infinity;
  for (const w of paredesDe(p)) {
    if (w.sag !== 0) continue;
    const meia = wallThicknessOf(wallType(p, w)) / 2;
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const l = Math.hypot(dx, dy);
    const t = ((x - w.a.x) * dx + (y - w.a.y) * dy) / l;
    const s = (-(x - w.a.x) * dy + (y - w.a.y) * dx) / l;
    const fora = Math.max(0, -t, t - l);
    melhor = Math.min(melhor, Math.hypot(fora, Math.max(0, Math.abs(s) - meia)));
  }
  return melhor;
}

/** Todo trecho da rota está dentro de uma parede ou colado a uma face (a até `tol` m do corpo): nada de diagonal livre pelo ar. */
function tudoColado(p: Project, pontos: ReadonlyArray<readonly number[]>, tol: number): boolean {
  for (let i = 1; i < pontos.length; i++) {
    const a = pontos[i - 1]!;
    const b = pontos[i]!;
    for (let k = 0; k <= 10; k++) {
      const f = k / 10;
      if (distanciaAoCorpo(p, a[0]! + (b[0]! - a[0]!) * f, a[1]! + (b[1]! - a[1]!) * f) > tol) return false;
    }
  }
  return true;
}

const graus = (a: readonly number[], b: readonly number[], c: readonly number[]): number => {
  const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
  const v = [c[0]! - b[0]!, c[1]! - b[1]!, c[2]! - b[2]!];
  const d = (u[0]! * v[0]! + u[1]! * v[1]! + u[2]! * v[2]!) / (Math.hypot(...(u as [number, number, number])) * Math.hypot(...(v as [number, number, number])));
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
};

const desvios = (r: RotaDoTubo): number[] => r.pontos.slice(1, -1).map((q, i) => graus(r.pontos[i]!, q, r.pontos[i + 2]!));

describe('rota por tipo de tubo: flexível', () => {
  it('flexível entre duas paredes que se encontram em quina corre embutido por dentro delas', () => {
    const p = projeto([{ a: [0, 0], b: [4, 0] }, { a: [4, 0], b: [4, 4] }]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [3.04, 0.067, 0.3], direcao: [1, 0, 0] }, { xyz: [3.933, 1.96, 0.3], direcao: [0, -1, 0] }, { flexivel: true });
    expect(r).toHaveLength(1);
    expect(r[0]!.modo).toBe('embutido');
    expect(r[0]!.pontos.map((q) => q.map((v) => Math.round(v * 1000) / 1000))).toEqual([[3.04, 0.067, 0.3], [3.933, 0.067, 0.3], [3.933, 1.96, 0.3]]);
    expect(tudoColado(p, r[0]!.pontos, 1e-6)).toBe(true);
  });

  it('flexível sem parede para embutir (pontas soltas a 0,45 m da parede) margeia as faces, sem diagonal pelo ar', () => {
    const p = projeto([{ a: [0, 0], b: [6, 0] }, { a: [6, 0], b: [6, 4] }]);
    // Ponta A no ambiente, a 0,45 m da parede de baixo, saindo para a direita; ponta B a 0,4 m da parede da direita, saindo para baixo.
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [1, 0.45, 1], direcao: [1, 0, 0] }, { xyz: [5.6, 3, 1], direcao: [0, -1, 0] }, { flexivel: true });
    expect(r.length).toBeGreaterThan(0);
    const rota = r[0]!;
    expect(rota.modo).not.toBe('embutido');
    // Cada trecho horizontal é paralelo ou perpendicular a uma das duas paredes (eixos X e Y): nunca diagonal livre.
    for (let i = 1; i < rota.pontos.length; i++) {
      const dx = Math.abs(rota.pontos[i]![0] - rota.pontos[i - 1]![0]);
      const dy = Math.abs(rota.pontos[i]![1] - rota.pontos[i - 1]![1]);
      expect(Math.min(dx, dy)).toBeLessThan(1e-6);
    }
    // Todo ponto fica a até 0,4 m do corpo de uma parede (colado às faces, não cortando o ambiente).
    expect(tudoColado(p, rota.pontos, 0.4)).toBe(true);
    // O trecho longo corre encostado na face da parede de baixo (y entre a face em 0,092 e a face mais a folga do raio).
    const longo = rota.pontos.slice(1).map((q, i) => ({ a: rota.pontos[i]!, b: q })).sort((u, v) => Math.hypot(v.b[0] - v.a[0], v.b[1] - v.a[1]) - Math.hypot(u.b[0] - u.a[0], u.b[1] - u.a[1]))[0]!;
    expect(Math.min(longo.a[1], longo.b[1])).toBeGreaterThan(MEIA);
    expect(Math.min(longo.a[1], longo.b[1])).toBeLessThan(MEIA + 0.1);
  });

  it('flexível atravessa a parede em linha reta (furo) quando as pontas estão de lados opostos', () => {
    const p = projeto([{ a: [0, 0], b: [6, 0] }]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [3, 0.4, 1], direcao: [0, -1, 0] }, { xyz: [3, -0.4, 1], direcao: [0, 1, 0] }, { flexivel: true });
    expect(r).toHaveLength(1);
    expect(r[0]!.modo).toBe('atravessando');
    expect(r[0]!.furos).toBeGreaterThanOrEqual(1);
    expect(r[0]!.pontos).toHaveLength(2);
    expect(r[0]!.pontos[0]![1]).toBeGreaterThan(MEIA);
    expect(r[0]!.pontos[1]![1]).toBeLessThan(-MEIA);
  });

  it('flexível respeita o raio mínimo: cada trecho comporta as tangentes dos seus dois cantos', () => {
    const p = projeto([{ a: [0, 0], b: [4, 0] }, { a: [4, 0], b: [4, 4] }]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [3.04, 0.067, 0.3], direcao: [1, 0, 0] }, { xyz: [3.933, 1.96, 0.3], direcao: [0, -1, 0] }, { flexivel: true, raioMinimoM: 0.12 });
    const pts = r[0]!.pontos;
    for (let i = 1; i < pts.length; i++) {
      const c = Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1], pts[i]![2] - pts[i - 1]![2]);
      expect(c).toBeGreaterThanOrEqual(0.12 - 1e-9);
    }
  });

  it('flexível segue a parede chanfrada a 45° por dentro, com cantos suaves de 45°', () => {
    const p = projeto([{ a: [0, 0], b: [3, 0] }, { a: [3, 0], b: [5, 2] }, { a: [5, 2], b: [5, 5] }]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [2.04, 0.067, 0.3], direcao: [1, 0, 0] }, { xyz: [4.933, 2.96, 0.3], direcao: [0, -1, 0] }, { flexivel: true });
    expect(r).toHaveLength(1);
    expect(r[0]!.modo).toBe('embutido');
    expect(r[0]!.pontos).toHaveLength(4);
    // O trecho do meio corre paralelo à parede do chanfro (direção 45°) e os dois cantos são de 45°.
    const meio = r[0]!.pontos;
    expect(Math.atan2(meio[2]![1] - meio[1]![1], meio[2]![0] - meio[1]![0])).toBeCloseTo(Math.PI / 4, 6);
    desvios(r[0]!).forEach((d) => expect(d).toBeCloseTo(45, 4));
    expect(tudoColado(p, r[0]!.pontos, 1e-6)).toBe(true);
  });

  it('flexível segue parede curva por segmentos (segmentação) dentro da espessura', () => {
    const p = projeto([{ a: [0, 0], b: [6, 0], sag: 1.2 }]);
    const w = paredesDe(p)[0]!;
    const arc = arcFromSagitta(w.a, w.b, w.sag)!;
    const pt = (t: number, s: number): [number, number, number] => {
      const q = arcPointAt(arc, t, s);
      return [q.x, q.y, 0.3];
    };
    const t0 = arc.length * 0.2;
    const t1 = arc.length * 0.8;
    const tg0 = arcTangentAt(arc, t0);
    const tg1 = arcTangentAt(arc, t1);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: pt(t0, 0.067), direcao: [tg0.x, tg0.y, 0] }, { xyz: pt(t1, 0.067), direcao: [-tg1.x, -tg1.y, 0] }, { flexivel: true });
    expect(r).toHaveLength(1);
    expect(r[0]!.modo).toBe('embutido');
    // Vários segmentos retos acompanhando o arco; cada ponto fica dentro da espessura da parede curva (raio ± meia espessura).
    expect(r[0]!.pontos.length).toBeGreaterThanOrEqual(4);
    for (const q of r[0]!.pontos) {
      const d = Math.hypot(q[0] - arc.center.x, q[1] - arc.center.y);
      expect(Math.abs(d - arc.radius)).toBeLessThanOrEqual(MEIA + 1e-3);
    }
  });
});

describe('rota por tipo de tubo: rígido', () => {
  it('rígido segue a quina de 90° entre paredes por dentro com um joelho de 90°', () => {
    const p = projeto([{ a: [0, 0], b: [4, 0] }, { a: [4, 0], b: [4, 4] }]);
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: [3.04, 0.067, 0.3], direcao: [1, 0, 0] }, { xyz: [3.933, 1.96, 0.3], direcao: [0, -1, 0] }, { flexivel: false });
    expect(r).toHaveLength(1);
    expect(r[0]!.pontos).toHaveLength(3);
    expect(desvios(r[0]!)[0]).toBeCloseTo(90, 6);
  });

  it('rígido segue a parede chanfrada a 45° quando o tipo tem curva de 45° (joelhos de 45° e trecho paralelo à parede)', () => {
    const p = projeto([{ a: [0, 0], b: [3, 0] }, { a: [3, 0], b: [5, 2] }, { a: [5, 2], b: [5, 5] }]);
    const de = { xyz: [2.04, 0.067, 0.3] as [number, number, number], direcao: [1, 0, 0] as [number, number, number] };
    const para = { xyz: [4.933, 2.96, 0.3] as [number, number, number], direcao: [0, -1, 0] as [number, number, number] };
    const r = planejarRotasDoTubo(p, 'lv_0', de, para, { flexivel: false, curva45: true });
    expect(r).toHaveLength(1);
    const m = r[0]!.pontos;
    expect(m).toHaveLength(4);
    expect(Math.atan2(m[2]![1] - m[1]![1], m[2]![0] - m[1]![0])).toBeCloseTo(Math.PI / 4, 6);
    desvios(r[0]!).forEach((d) => expect(d).toBeCloseTo(45, 4));
    expect(tudoColado(p, m, 1e-6)).toBe(true);
    // Sem curva de 45° no tipo não existe peça para esse canto: o planejador não inventa a rota.
    expect(planejarRotasDoTubo(p, 'lv_0', de, para, { flexivel: false, curva45: false })).toEqual([]);
  });

  it('rígido segue duas paredes em ângulo qualquer (30° e 120°) com joelho de 90° no encontro', () => {
    // Parede 1 a 30° (4 m) e parede 2 a 120° (3 m), em quina de 90°.
    const c30 = Math.cos(Math.PI / 6);
    const s30 = Math.sin(Math.PI / 6);
    const b: [number, number] = [4 * c30, 4 * s30];
    const c: [number, number] = [b[0] + 3 * Math.cos((2 * Math.PI) / 3), b[1] + 3 * Math.sin((2 * Math.PI) / 3)];
    const p = projeto([{ a: [0, 0], b }, { a: b, b: c }]);
    // Ponto A na parede 1 (t = 2) e ponto B na parede 2 (t = 1,5), ambos a 0,067 m do eixo, do lado de dentro da quina.
    const n1 = [-s30, c30];
    const u2 = [Math.cos((2 * Math.PI) / 3), Math.sin((2 * Math.PI) / 3)];
    const n2 = [-u2[1]!, u2[0]!];
    const A: [number, number, number] = [2 * c30 + 0.067 * n1[0]!, 2 * s30 + 0.067 * n1[1]!, 0.3];
    const B: [number, number, number] = [b[0] + 1.5 * u2[0]! + 0.067 * n2[0]!, b[1] + 1.5 * u2[1]! + 0.067 * n2[1]!, 0.3];
    const r = planejarRotasDoTubo(p, 'lv_0', { xyz: A, direcao: [c30, s30, 0] }, { xyz: B, direcao: [-u2[0]!, -u2[1]!, 0] }, { flexivel: false });
    expect(r).toHaveLength(1);
    expect(r[0]!.modo).toBe('embutido');
    const ds = desvios(r[0]!);
    expect(ds).toHaveLength(1);
    expect(ds[0]!).toBeCloseTo(90, 4);
    // O primeiro trecho segue a direção da parede 1 (30°) e o último a da parede 2 (120°).
    const pts = r[0]!.pontos;
    expect(Math.atan2(pts[1]![1] - pts[0]![1], pts[1]![0] - pts[0]![0])).toBeCloseTo(Math.PI / 6, 6);
    expect(Math.atan2(pts[2]![1] - pts[1]![1], pts[2]![0] - pts[1]![0])).toBeCloseTo((2 * Math.PI) / 3, 6);
  });

  it('o planejador só vê pontos e direções: o mesmo par de pontas dá a mesma rota qualquer que seja o elemento', () => {
    const p = projeto([{ a: [0, 0], b: [4, 0] }, { a: [4, 0], b: [4, 4] }]);
    const a = { xyz: [3.04, 0.067, 0.3] as [number, number, number], direcao: [1, 0, 0] as [number, number, number] };
    const b = { xyz: [3.933, 1.96, 0.3] as [number, number, number], direcao: [0, -1, 0] as [number, number, number] };
    for (const flexivel of [false, true]) {
      const um = planejarRotasDoTubo(p, 'lv_0', a, b, { flexivel });
      const dois = planejarRotasDoTubo(structuredClone(p), 'lv_0', { ...a }, { ...b }, { flexivel });
      expect(dois).toEqual(um);
    }
  });
});

describe('nivelTemParedeObliqua', () => {
  it('só marca pavimento com parede inclinada em planta ou curva', () => {
    expect(nivelTemParedeObliqua(projeto([{ a: [0, 0], b: [4, 0] }, { a: [4, 0], b: [4, 4] }]), 'lv_0')).toBe(false);
    expect(nivelTemParedeObliqua(projeto([{ a: [0, 0], b: [3, 3] }]), 'lv_0')).toBe(true);
    expect(nivelTemParedeObliqua(projeto([{ a: [0, 0], b: [4, 0], sag: 0.5 }]), 'lv_0')).toBe(true);
  });
});

describe('Ligar circuito ao quadro (rota pela laje) usa o mesmo planejador por tipo de tubo', () => {
  const porta = (xyz: [number, number, number], direcao: [number, number, number]): PortaDeEletroduto => ({ componentId: 'c', ligacaoId: 'a', xyz, direcao });

  it('com tubo flexível e paredes em quina, a rota fica embutida nas paredes em vez de subir à laje', () => {
    const p = projeto([{ a: [0, 0], b: [4, 0] }, { a: [4, 0], b: [4, 4] }]);
    const pontos = calcularCaminhoPelaLaje(p, 'lv_0', porta([3.04, 0.067, 0.3], [1, 0, 0]), porta([3.933, 1.96, 0.3], [0, -1, 0]), 2.9, { flexivel: true });
    expect(pontos.map((q) => q.map((v) => Math.round(v * 1000) / 1000))).toEqual([[3.04, 0.067, 0.3], [3.933, 0.067, 0.3], [3.933, 1.96, 0.3]]);
  });

  it('em pavimento com parede chanfrada a rota rígida passa pelo planejador (acompanha a parede), e em pavimento ortogonal segue como antes', () => {
    const chanfro = projeto([{ a: [0, 0], b: [3, 0] }, { a: [3, 0], b: [5, 2] }, { a: [5, 2], b: [5, 5] }]);
    const de = porta([2.04, 0.067, 0.3], [1, 0, 0]);
    const para = porta([4.933, 2.96, 0.3], [0, -1, 0]);
    // Sem curva de 45° o tipo rígido não tem peça para o canto: o planejador não encontra rota e vale o caminho de sempre pela laje.
    const semPeca = calcularCaminhoPelaLaje(chanfro, 'lv_0', de, para, 2.9);
    expect(Math.max(...semPeca.map((q) => q[2]))).toBeCloseTo(2.9, 9);
    const comPeca = calcularCaminhoPelaLaje(chanfro, 'lv_0', de, para, 2.9, { curva45: true });
    expect(comPeca).toHaveLength(4);
    expect(Math.max(...comPeca.map((q) => q[2]))).toBeCloseTo(0.3, 9);
    const ortogonal = projeto([{ a: [0, 0], b: [4, 0] }, { a: [4, 0], b: [4, 4] }]);
    const laje = calcularCaminhoPelaLaje(ortogonal, 'lv_0', porta([3.04, 0.067, 0.3], [1, 0, 0]), porta([3.933, 1.96, 0.3], [0, -1, 0]), 2.9);
    expect(Math.max(...laje.map((q) => q[2]))).toBeCloseTo(2.9, 9);
  });
});
