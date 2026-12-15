import { describe, expect, it } from 'vitest';
import { makeWall, ProjectStore, createEmptyProject, type Project, type SectionView, type Sheet, type TextNote } from '@hestia/model';
import { createCapturePort, type CaptureCanvas } from './capture.ts';

const RETANGULO = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 3 },
  { x: 0, y: 3 },
];

interface Op {
  nome: string;
  args: unknown[];
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  globalAlpha: number;
  font: string;
}

function canvasDeTeste(): { canvas: CaptureCanvas; ops: Op[] } {
  const ops: Op[] = [];
  const ctx: Record<string, unknown> = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineJoin: '',
    lineCap: '',
    globalAlpha: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
  };
  const registrar = (nome: string) => (...args: unknown[]): void => {
    ops.push({
      nome,
      args,
      fillStyle: String(ctx.fillStyle ?? ''),
      strokeStyle: String(ctx.strokeStyle ?? ''),
      lineWidth: Number(ctx.lineWidth ?? 0),
      globalAlpha: Number(ctx.globalAlpha ?? 1),
      font: String(ctx.font ?? ''),
    });
  };
  for (const nome of [
    'save', 'restore', 'beginPath', 'closePath', 'rect', 'clip', 'moveTo', 'lineTo',
    'fill', 'stroke', 'setLineDash', 'setTransform', 'translate', 'rotate', 'fillRect', 'fillText',
  ]) ctx[nome] = registrar(nome);
  const canvas: CaptureCanvas = {
    width: 0,
    height: 0,
    getContext: () => ctx as unknown as CanvasRenderingContext2D,
    toDataURL: () => 'data:image/png;base64,ZmFrZQ==',
  };
  return { canvas, ops };
}

function projetoComVistas(anotacoes?: SectionView['annotations'], oculto?: SectionView['hidden']): Project {
  const s = new ProjectStore(createEmptyProject('pt'));
  RETANGULO.forEach((a, i) => {
    s.exec({
      type: 'addWall',
      wall: makeWall({
        id: `w_${i}`,
        typeId: 'wt_alv14',
        levelId: 'lv_0',
        a,
        b: RETANGULO[(i + 1) % RETANGULO.length]!,
      }),
    });
  });
  s.exec({
    type: 'addView',
    view: {
      id: 'sv_corte',
      name: 'Corte',
      kind: 'section',
      a: { x: 2, y: -1 },
      b: { x: 2, y: 4 },
      depth: 6,
      ...(anotacoes ? { annotations: anotacoes } : {}),
      ...(oculto ? { hidden: oculto } : {}),
    },
  });
  s.exec({ type: 'addView', view: { id: 'sv_elev', name: 'Elevação', kind: 'elevation', a: { x: -1, y: -1 }, b: { x: 5, y: -1 }, depth: 6 } });
  const sheet: Sheet = {
    id: 'sh_1',
    number: 'A-101',
    name: 'Prancha teste',
    size: 'A3',
    orientation: 'landscape',
    margin: 10,
    titleBlock: { project: 'Casa', client: '', author: '', date: '2026-12-14', revision: '0' },
    viewports: [
      { id: 'vp_pl', view: { kind: 'plan', levelId: 'lv_0' }, at: { x: 20, y: 20 }, size: { w: 180, h: 120 }, scale: 100 },
      { id: 'vp_ct', view: { kind: 'section', sectionId: 'sv_corte' }, at: { x: 210, y: 20 }, size: { w: 180, h: 120 }, scale: 100 },
      { id: 'vp_el', view: { kind: 'section', sectionId: 'sv_elev' }, at: { x: 20, y: 155 }, size: { w: 180, h: 100 }, scale: 100 },
    ],
  };
  s.exec({ type: 'addSheet', sheet });
  return s.project;
}

async function capturar(p: Project, request: Parameters<ReturnType<typeof createCapturePort>['capture']>[0]) {
  const { canvas, ops } = canvasDeTeste();
  const r = await createCapturePort({ read: () => p, version: () => 1, createCanvas: () => canvas }).capture(request);
  return { r, ops, canvas };
}

const textosDe = (ops: readonly Op[]): string[] => ops.filter((o) => o.nome === 'fillText').map((o) => String(o.args[0]));
const pontosDe = (ops: readonly Op[]): Array<{ x: number; y: number }> =>
  ops
    .filter((o) => o.nome === 'moveTo' || o.nome === 'lineTo')
    .map((o) => ({ x: o.args[0] as number, y: o.args[1] as number }));

function conferirGeometriaDentro(ops: readonly Op[], width: number, height: number, minimoPontos: number): void {
  const pontos = pontosDe(ops);
  expect(pontos.length).toBeGreaterThan(minimoPontos);
  expect(pontos.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y))).toBe(true);
  expect(pontos.every((q) => q.x >= 0 && q.x <= width && q.y >= 0 && q.y <= height)).toBe(true);
}

function conferirTinta(ops: readonly Op[], larguraMinima = 1): void {
  // Fundo é `#fbfbfa` (tema claro); traço/superfície desenhados usam tinta escura do tema (`#16181c`) e cinzas.
  // Na prancha a espessura vem do papel (mm × escala da folha), então pode ficar abaixo de 1 px.
  const strokes = ops.filter((o) => o.nome === 'stroke');
  const fills = ops.filter((o) => o.nome === 'fill');
  expect(strokes.length).toBeGreaterThan(0);
  expect(fills.length).toBeGreaterThan(0);
  expect(strokes.some((o) => o.strokeStyle === '#16181c' && o.lineWidth >= larguraMinima)).toBe(true);
  expect(strokes.some((o) => o.globalAlpha > 0)).toBe(true);
}

describe('captura 2D: corte e elevação com o desenho real', () => {
  it('corte desenha paredes cortadas, níveis e textos dentro do quadro', async () => {
    const p = projetoComVistas();
    const { r, ops, canvas } = await capturar(p, { kind: 'section', sectionId: 'sv_corte', width: 800, height: 600 });

    expect(r).toMatchObject({ kind: 'section', mime: 'image/png', width: 800, height: 600, base64: 'ZmFrZQ==' });
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
    const fundo = ops.find((o) => o.nome === 'fillRect');
    expect(fundo).toMatchObject({ nome: 'fillRect', args: [0, 0, 800, 600], fillStyle: '#fbfbfa' });
    conferirTinta(ops);
    conferirGeometriaDentro(ops, 800, 600, 40);
    expect(ops.filter((o) => o.nome === 'fill').length).toBeGreaterThan(1);
    expect(ops.filter((o) => o.nome === 'stroke').length).toBeGreaterThan(4);

    const textos = textosDe(ops);
    expect(textos).toContain('Térreo +0,00');
    expect(textos).toContain('Pavimento 2 +3,00');
    expect(ops.filter((o) => o.nome === 'fillText').every((o) => o.font.length > 0)).toBe(true);
  });

  it('elevação desenha os panos de parede e os níveis, não só o fundo', async () => {
    const p = projetoComVistas();
    const { r, ops, canvas } = await capturar(p, { kind: 'section', sectionId: 'sv_elev', width: 800, height: 600 });

    expect(r).toMatchObject({ kind: 'section', mime: 'image/png', width: 800, height: 600, base64: 'ZmFrZQ==' });
    expect(canvas.width).toBe(800);
    expect(canvas.height).toBe(600);
    expect(ops.find((o) => o.nome === 'fillRect')).toMatchObject({ args: [0, 0, 800, 600], fillStyle: '#fbfbfa' });
    conferirTinta(ops);
    conferirGeometriaDentro(ops, 800, 600, 20);
    expect(ops.filter((o) => o.nome === 'fill').length).toBeGreaterThan(1);
    expect(ops.filter((o) => o.nome === 'stroke').length).toBeGreaterThan(4);

    const textos = textosDe(ops);
    expect(textos).toContain('Térreo +0,00');
    expect(textos).toContain('Pavimento 2 +3,00');
  });

  it('some com as anotações ocultas pela vista (Hide in View) e mantém as visíveis', async () => {
    const nota = (id: string, text: string, x: number): TextNote => ({ id, at: { x, y: 1.5 }, text, height: 2.5, rotation: 0 });
    const anotacoes = { dimensions: [], texts: [nota('tx_1', 'NOTA OCULTA', 1), nota('tx_2', 'NOTA VISIVEL', 3)], detailLines: [], detailRegions: [], tags: [] };

    const semOcultar = await capturar(projetoComVistas(anotacoes), { kind: 'section', sectionId: 'sv_corte', width: 800, height: 600 });
    expect(textosDe(semOcultar.ops)).toEqual(expect.arrayContaining(['NOTA OCULTA', 'NOTA VISIVEL']));

    const porElemento = await capturar(
      projetoComVistas(anotacoes, { elements: ['tx_1'] }),
      { kind: 'section', sectionId: 'sv_corte', width: 800, height: 600 },
    );
    const textosPorElemento = textosDe(porElemento.ops);
    expect(textosPorElemento).not.toContain('NOTA OCULTA');
    expect(textosPorElemento).toContain('NOTA VISIVEL');

    const porCategoria = await capturar(
      projetoComVistas(anotacoes, { categories: ['annotation'] }),
      { kind: 'section', sectionId: 'sv_corte', width: 800, height: 600 },
    );
    const textosPorCategoria = textosDe(porCategoria.ops);
    expect(textosPorCategoria).not.toContain('NOTA OCULTA');
    expect(textosPorCategoria).not.toContain('NOTA VISIVEL');
    conferirTinta(porCategoria.ops);
  });
});

describe('captura 2D: prancha com vistas reais', () => {
  it('rasteriza moldura, carimbo e as vistas de planta, corte e elevação com seus rótulos', async () => {
    const p = projetoComVistas();
    const { r, ops, canvas } = await capturar(p, { kind: 'sheet', sheetId: 'sh_1', width: 900, height: 600 });

    expect(r).toMatchObject({ kind: 'sheet', mime: 'image/png', width: 900, height: 600, base64: 'ZmFrZQ==' });
    expect(canvas.width).toBe(900);
    expect(canvas.height).toBe(600);

    const fundo = ops[0];
    expect(fundo).toMatchObject({ nome: 'save' });
    const primeiroFillRect = ops.find((o) => o.nome === 'fillRect');
    expect(primeiroFillRect).toMatchObject({ nome: 'fillRect', args: [0, 0, 900, 600], fillStyle: '#ffffff' });

    // Uma prancha com três vistas recorta cada uma na sua caixa (mm de papel → px).
    const clips = ops.filter((o) => o.nome === 'clip');
    expect(clips.length).toBeGreaterThanOrEqual(3);
    const recortes = ops.filter((o) => o.nome === 'rect');
    expect(recortes.length).toBeGreaterThanOrEqual(3);
    for (const rec of recortes) {
      const [x, y, w, h] = rec.args as [number, number, number, number];
      expect(w).toBeGreaterThan(0);
      expect(h).toBeGreaterThan(0);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(900);
      expect(y + h).toBeLessThanOrEqual(600);
    }

    conferirTinta(ops, 0.5);
    conferirGeometriaDentro(ops, 900, 600, 100);
    expect(ops.filter((o) => o.nome === 'stroke').length).toBeGreaterThan(30);
    expect(ops.filter((o) => o.nome === 'fill').length).toBeGreaterThan(4);

    const textos = textosDe(ops);
    expect(textos).toEqual(
      expect.arrayContaining([
        'A-101',
        'A-101  Prancha teste',
        'Projeto: Casa',
        'Escala: 1:100',
        'Corte',
        'Elevação',
        'Térreo',
        '1:100',
        'Térreo +0,00',
        'Pavimento 2 +3,00',
      ]),
    );
    expect(textos.every((t) => t.length > 0)).toBe(true);
  });
});
