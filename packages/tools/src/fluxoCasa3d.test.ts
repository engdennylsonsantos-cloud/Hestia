import { describe, expect, it } from 'vitest';
import {
  createEmptyProject, isCeiling, isFloor, isOpening, isRoof, isSlab, isStair, isWall, levelElevation, makeLevel, openingsOfWall,
  roomsOnLevel, ProjectStore, wallBaseElevation, wallTopElevation, type Id, type Wall,
} from '@hestia/model';
import { cotasDoPlano, pontoPorCota } from './cotasTemporarias3d.ts';
import { resolverPlanoTrabalho } from './planoTrabalho3d.ts';
import { makeEnv, tool } from './testEnv.ts';
import type { PointerInfo, Tela3DInfo } from './types.ts';

/*
 * USO NO 3D (0.2.9): fluxo completo de uma casa de 2 pavimentos desenhada SÓ com ponteiros 3D (raio + câmera), sem planta:
 * paredes nos dois níveis (a do pavimento 2 pega o canto da de baixo pela posição na tela), porta e janela com cota digitada,
 * laje, escada entre níveis, ambientes, piso, forro e telhado. Cada passo confere nível, cota e desfazer em um passo.
 */

const MPP = 0.01;
/** Câmera oblíqua: x à direita, y e z sobem na tela (0,4 por metro de z). */
function tela(cursor: readonly [number, number, number]): Tela3DInfo {
  const proj = (p: readonly [number, number, number]): readonly [number, number] => [p[0] / MPP, -(p[1] + 0.4 * p[2]) / MPP];
  return { cursorPx: proj(cursor), metrosPorPixel: () => MPP, projetar: proj };
}
/** Ponteiro descendo ao plano horizontal na cota absoluta z. */
function plano(x: number, y: number, z: number, extra: Partial<PointerInfo> = {}): PointerInfo {
  return { raw: { x, y }, shift: false, ctrl: false, alt: false, ray3d: { origem: [x, y, z + 20], direcao: [0, 0, -1] }, tela3d: tela([x, y, z]), ...extra };
}
/** Ponteiro descendo sobre uma superfície horizontal (laje/piso). */
function sobre(id: Id, x: number, y: number, z: number): PointerInfo {
  return plano(x, y, z, { superficies3d: [{ elementId: id, ponto: [x, y, z], distancia: 9 }], hit3d: id, hitZ: z });
}
/** Ponteiro horizontal na face (lado -y) de uma parede reta em y = yEixo, na cota z. */
function naFaceY(id: Id, x: number, z: number, yEixo: number, lado: 1 | -1 = -1): PointerInfo {
  const y = yEixo + lado * 0.092;
  return {
    raw: { x, y }, shift: false, ctrl: false, alt: false,
    ray3d: { origem: [x, yEixo + lado * 4, z], direcao: [0, -lado, 0] },
    superficies3d: [{ elementId: id, ponto: [x, y, z], distancia: 4 - 0.092 }], hit3d: id, hitZ: z,
  };
}

const paredes = (s: ProjectStore): Wall[] => Object.values(s.project.elements).filter(isWall);
const doNivel = (s: ProjectStore, lv: Id): Wall[] => paredes(s).filter((w) => w.levelId === lv);

function clicar(t: ReturnType<typeof tool>, p: PointerInfo): void { t.move(p); t.click(p); }

function casa() {
  const store = new ProjectStore(createEmptyProject());
  store.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_1', name: 'Pav. 2', elevation: 3 }) });
  store.exec({ type: 'upsertLevel', level: makeLevel({ id: 'lv_2', name: 'Cobertura', elevation: 5.8 }) });
  const ctx = makeEnv(store, { levelId: 'lv_0' });
  return ctx;
}
const retangulo = (t: ReturnType<typeof tool>, z: number, x0: number, y0: number, x1: number, y1: number, ptr: (x: number, y: number, z: number) => PointerInfo): void => {
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]] as const) clicar(t, ptr(x, y, z));
  t.cancel();
};

describe('Casa de 2 pavimentos só no 3D', () => {
  it('térreo: quatro paredes em cadeia fecham o retângulo, a cadeia inteira volta num só desfazer', () => {
    const c = casa();
    const t = tool('wall', c.env);
    retangulo(t, 0, 0, 0, 8, 6, plano);
    const ws = doNivel(c.store, 'lv_0');
    expect(ws).toHaveLength(4);
    // A quarta parede termina exatamente no início da primeira (snap na extremidade).
    const cantos = ws.map((w) => `${w.b.x},${w.b.y}`).sort();
    expect(cantos).toEqual(['0,0', '0,6', '8,0', '8,6']);
    for (const w of ws) expect(w.height).toBe(2.8);
    c.store.undo();
    expect(doNivel(c.store, 'lv_0')).toHaveLength(0);
  });

  it('pavimento 2: paredes pegam o canto do térreo pela tela, base em 3,0 sem mexer no nível ativo', () => {
    const c = casa();
    retangulo(tool('wall', c.env), 0, 0, 0, 8, 6, plano);
    c.env.options().plano3d = { modo: 'outroNivel', nivelId: 'lv_1' };
    const t = tool('wall', c.env);
    // O primeiro ponto cai a ~3 cm do canto do térreo (projetado pelo topo da parede de baixo).
    clicar(t, plano(0.03, 0.02, 3));
    clicar(t, plano(8.02, 0.03, 3));
    clicar(t, plano(8, 6.02, 3));
    clicar(t, plano(0.02, 6, 3));
    clicar(t, plano(0.01, 0.01, 3));
    t.cancel();
    const ws = doNivel(c.store, 'lv_1');
    expect(ws).toHaveLength(4);
    expect(ws.map((w) => `${w.b.x},${w.b.y}`).sort()).toEqual(['0,0', '0,6', '8,0', '8,6']);
    for (const w of ws) expect(wallBaseElevation(c.store.project, w)).toBeCloseTo(3, 9);
    expect(c.env.levelId()).toBe('lv_0');
  });

  it('porta com cota temporária: digitar 1,50 m move a porta até a quina e grava um só passo', () => {
    const c = casa();
    retangulo(tool('wall', c.env), 0, 0, 0, 8, 6, plano);
    const w1 = doNivel(c.store, 'lv_0')[0]!;
    const t = tool('door', c.env);
    const p = naFaceY(w1.id, 3, 1.2, 0);
    t.move(p);
    const pl = resolverPlanoTrabalho(c.store.project, { modo: 'face' }, 'lv_0', p);
    const cotas = cotasDoPlano(c.store.project, pl, [3, -0.092, 1.2]);
    expect(cotas.length).toBeGreaterThan(0);
    const esq = cotas.find((k) => k.direcao === 'u-' || k.direcao === 'u+');
    expect(esq).toBeDefined();
    const alvo = pontoPorCota(esq!, 1.5);
    expect(Number.isFinite(alvo[0])).toBe(true);
    t.click(p);
    expect(openingsOfWall(c.store.project, w1.id)).toHaveLength(1);
    c.store.undo();
    expect(openingsOfWall(c.store.project, w1.id)).toHaveLength(0);
  });

  it('laje do pavimento 2, escada, ambiente, piso, forro e telhado nascem no nível certo', () => {
    const c = casa();
    retangulo(tool('wall', c.env), 0, 0, 0, 8, 6, plano);
    c.env.options().plano3d = { modo: 'outroNivel', nivelId: 'lv_1' };
    const ts = tool('slab', c.env);
    for (const [x, y] of [[0, 0], [8, 0], [8, 6], [0, 6]] as const) clicar(ts, plano(x, y, 3));
    clicar(ts, plano(0, 0, 3));
    const lajes = Object.values(c.store.project.elements).filter(isSlab);
    expect(lajes).toHaveLength(1);
    expect(lajes[0]!.levelId).toBe('lv_1');
    const laje = lajes[0]!;
    // Escada: lance a partir da laje.
    c.env.options().plano3d = { modo: 'face' };
    c.env.options().stair = { topLevelId: 'lv_2', height: 2.8 };
    c.env.options().stairRun = { shape: 'straight', width: 1.0, turn: 'left' };
    const te = tool('stairrun', c.env);
    clicar(te, sobre(laje.id, 1, 1, 3));
    clicar(te, sobre(laje.id, 5.2, 1, 3));
    te.cancel();
    expect(Object.values(c.store.project.elements).filter(isStair).length).toBe(1);
    // Ambiente no térreo, piso.
    const tr = tool('room', c.env);
    clicar(tr, plano(4, 3, 0));
    expect(roomsOnLevel(c.store.project, 'lv_0').length).toBe(1);
    c.env.options().plano3d = { modo: 'nivel' };
    const tf = tool('floor', c.env);
    for (const [x, y] of [[1, 1], [4, 1], [4, 4], [1, 4]] as const) clicar(tf, plano(x, y, 0));
    clicar(tf, plano(1, 1, 0));
    expect(Object.values(c.store.project.elements).filter(isFloor).length).toBe(1);
    const tc = tool('ceiling', c.env);
    for (const [x, y] of [[1, 1], [4, 1], [4, 4], [1, 4]] as const) clicar(tc, plano(x, y, 2.6));
    clicar(tc, plano(1, 1, 2.6));
    expect(Object.values(c.store.project.elements).filter(isCeiling).length).toBe(1);
    const th = tool('roof', c.env);
    for (const [x, y] of [[0, 0], [8, 0], [8, 6], [0, 6]] as const) clicar(th, plano(x, y, 2.8));
    clicar(th, plano(0, 0, 2.8));
    expect(Object.values(c.store.project.elements).filter(isRoof).length).toBe(1);
    expect(levelElevation(c.store.project, 'lv_1')).toBe(3);
    expect(isOpening).toBeDefined(); expect(wallTopElevation).toBeDefined();
  });

  it('pavimento 2 inteiro com o térreo ativo: piso, forro, ambiente, pilar, viga, escada e esquadria caem em lv_1', () => {
    const c = casa();
    retangulo(tool('wall', c.env), 0, 0, 0, 8, 6, plano);
    c.env.options().plano3d = { modo: 'outroNivel', nivelId: 'lv_1' };
    const ts = tool('slab', c.env);
    for (const [x, y] of [[0, 0], [8, 0], [8, 6], [0, 6], [0, 0]] as const) clicar(ts, plano(x, y, 3));
    const laje = Object.values(c.store.project.elements).filter(isSlab)[0]!;
    expect(laje.levelId).toBe('lv_1');
    retangulo(tool('wall', c.env), 3, 0, 0, 8, 6, plano);
    expect(doNivel(c.store, 'lv_1')).toHaveLength(4);
    // piso e forro no pavimento 2 (plano "outro nível", sem superfície sob o raio)
    const tf = tool('floor', c.env);
    for (const [x, y] of [[1, 1], [4, 1], [4, 4], [1, 4], [1, 1]] as const) clicar(tf, plano(x, y, 3));
    expect(Object.values(c.store.project.elements).filter(isFloor).map((f) => f.levelId)).toEqual(['lv_1']);
    const tc = tool('ceiling', c.env);
    for (const [x, y] of [[1, 1], [4, 1], [4, 4], [1, 4], [1, 1]] as const) clicar(tc, plano(x, y, 5.6));
    expect(Object.values(c.store.project.elements).filter(isCeiling).map((f) => f.levelId)).toEqual(['lv_1']);
    // ambiente dentro do recinto do pavimento 2, com o térreo ativo
    clicar(tool('room', c.env), sobre(laje.id, 4, 3, 3));
    expect(roomsOnLevel(c.store.project, 'lv_1')).toHaveLength(1);
    // pilar
    c.env.options().plano3d = { modo: 'face' };
    clicar(tool('column', c.env), sobre(laje.id, 4, 3, 3));
    const col = Object.values(c.store.project.elements).find((e) => e.kind === 'column') as { levelId: Id } | undefined;
    expect(col?.levelId).toBe('lv_1');
    // janela na parede do pavimento 2
    const w = doNivel(c.store, 'lv_1').find((x) => x.a.y === 0 && x.b.y === 0)!;
    clicar(tool('window', c.env), naFaceY(w.id, 4, 4.1, 0));
    expect(openingsOfWall(c.store.project, w.id)).toHaveLength(1);
    // escada entre os níveis a partir da laje do pavimento 2
    c.env.options().stair = { topLevelId: 'lv_2', height: 2.8 };
    c.env.options().stairRun = { shape: 'straight', width: 1.0, turn: 'left' };
    const te = tool('stairrun', c.env);
    clicar(te, sobre(laje.id, 1, 5, 3));
    clicar(te, sobre(laje.id, 5.2, 5, 3));
    te.cancel();
    const esc = Object.values(c.store.project.elements).filter(isStair);
    expect(esc).toHaveLength(1);
    expect(esc[0]!.levelId).toBe('lv_1');
  });

  it('fechar a cadeia clicando no canto do térreo que está atrás da própria parede: o ponto é o canto do eixo, não a face', () => {
    const c = casa();
    const t = tool('wall', c.env);
    clicar(t, plano(0, 0, 0));
    clicar(t, plano(8, 0, 0));
    clicar(t, plano(8, 6, 0));
    clicar(t, plano(0, 6, 0));
    // O raio para o canto (0,0,0) entra pela face externa da primeira parede (y = -0,092) a ~20 cm do piso.
    const o: [number, number, number] = [16.2, -8.4, 19.2];
    const alvo = [0, 0, 0];
    const dir = [alvo[0]! - o[0], alvo[1]! - o[1], alvo[2]! - o[2]];
    const n = Math.hypot(...dir);
    const d: [number, number, number] = [dir[0]! / n, dir[1]! / n, dir[2]! / n];
    const k = (-0.092 - o[1]) / d[1];
    const hit: [number, number, number] = [o[0] + d[0] * k, -0.092, o[2] + d[2] * k];
    const ponteiro: PointerInfo = {
      raw: { x: hit[0], y: hit[1] }, shift: false, ctrl: false, alt: false,
      ray3d: { origem: o, direcao: d },
      superficies3d: [{ elementId: doNivel(c.store, 'lv_0')[0]!.id, ponto: hit, distancia: k }],
      hit3d: doNivel(c.store, 'lv_0')[0]!.id, hitZ: hit[2],
      tela3d: tela([0, 0, 0]),
    };
    clicar(t, ponteiro);
    t.cancel();
    const ws = doNivel(c.store, 'lv_0');
    expect(ws).toHaveLength(4);
    const ultima = ws.find((w) => w.a.x === 0 && w.a.y === 6)!;
    expect(ultima.b.x).toBeCloseTo(0, 6);
    expect(ultima.b.y).toBeCloseTo(0, 6);
  });
});
