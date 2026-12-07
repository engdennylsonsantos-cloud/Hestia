import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { ActionError, type CaptureKind } from '@hestia/action-api';
import { createEmptyProject, makeWall, type Project, type Sheet, type SheetViewport } from '@hestia/model';
import { fitBox } from '@hestia/render';
import { cameraDaCaptura, createCapturePort, sheetPlacement, viewportDaPlanta, type CaptureCanvas } from './capture.ts';

function porta(scene3d?: () => null) {
  return createCapturePort({
    read: () => createEmptyProject('pt'),
    ...(scene3d ? { scene3d } : {}),
  });
}

function portaDe(p: Project, createCanvas?: () => CaptureCanvas) {
  return createCapturePort({ read: () => p, ...(createCanvas ? { createCanvas } : {}) });
}

async function erroDe(promessa: Promise<unknown>): Promise<ActionError> {
  try {
    await promessa;
  } catch (e) {
    if (e instanceof ActionError) return e;
    throw e;
  }
  throw new Error('esperava ActionError');
}

const viewport = (
  id: string,
  view: SheetViewport['view'],
  at: { x: number; y: number },
  size: { w: number; h: number },
): SheetViewport => ({ id, view, at, size, scale: 100 });

function projetoCom(prancha: Partial<Sheet> = {}): Project {
  const base = createEmptyProject('pt');
  const sheet: Sheet = {
    id: 'sh_1',
    number: 'A-101',
    name: 'Planta baixa',
    size: 'A3',
    orientation: 'landscape',
    margin: 10,
    titleBlock: { project: 'Casa', client: '', author: '', date: '2026-11-22', revision: '0' },
    viewports: [],
    ...prancha,
  };
  return { ...base, sheets: [sheet] };
}

interface Op {
  nome: string;
  args: unknown[];
}

/** Canvas/contexto 2D de teste: só registra as chamadas, sem rasterizar de verdade (o PNG real fica no E2E). */
function canvasDeTeste(): { canvas: CaptureCanvas; ops: Op[] } {
  const ops: Op[] = [];
  const registrar = (nome: string) => (...args: unknown[]): void => {
    ops.push({ nome, args });
  };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineJoin: '',
    lineCap: '',
    globalAlpha: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    save: registrar('save'),
    restore: registrar('restore'),
    beginPath: registrar('beginPath'),
    closePath: registrar('closePath'),
    rect: registrar('rect'),
    clip: registrar('clip'),
    moveTo: registrar('moveTo'),
    lineTo: registrar('lineTo'),
    fill: registrar('fill'),
    stroke: registrar('stroke'),
    setLineDash: registrar('setLineDash'),
    setTransform: registrar('setTransform'),
    translate: registrar('translate'),
    rotate: registrar('rotate'),
    fillRect: registrar('fillRect'),
    fillText: registrar('fillText'),
  };
  const canvas: CaptureCanvas = {
    width: 0,
    height: 0,
    getContext: () => ctx as unknown as CanvasRenderingContext2D,
    toDataURL: () => 'data:image/png;base64,ZmFrZQ==',
  };
  return { canvas, ops };
}

describe('captura determinística (porta do host)', () => {
  it('valida o pedido com normalizeCapture antes de desenhar', async () => {
    const e = await erroDe(porta().capture({ kind: 'plan' }));
    expect(e.code).toBe('invalid_params');
    expect(e.message).toContain('levelId');

    const largo = await erroDe(porta().capture({ kind: 'plan', levelId: 'lv_0', width: 10 }));
    expect(largo.code).toBe('invalid_params');
    expect(largo.message).toContain('width');
  });

  it('planta com nível inexistente falha com not_found', async () => {
    const e = await erroDe(porta().capture({ kind: 'plan', levelId: 'lv_999' }));
    expect(e.code).toBe('not_found');
    expect(e.details).toMatchObject({ levelId: 'lv_999' });
  });

  it('corte com vista inexistente falha com not_found', async () => {
    const e = await erroDe(porta().capture({ kind: 'section', sectionId: 'sv_999' }));
    expect(e.code).toBe('not_found');
    expect(e.details).toMatchObject({ sectionId: 'sv_999' });
  });

  it('3D sem cena viva devolve erro explícito, sem tocar no canvas', async () => {
    const e = await erroDe(porta(() => null).capture({ kind: '3d' }));
    expect(e.code).toBe('internal');
    expect(e.message).toContain('vista 3D');
  });

  it('kind desconhecido em runtime é invalid_params', async () => {
    const e = await erroDe(porta().capture({ kind: 'planta' as CaptureKind }));
    expect(e.code).toBe('invalid_params');
  });
});

describe('captura: câmera explícita e região (bbox)', () => {
  it('aplica eye/target/up/fov e o aspecto pedido, sem tocar na câmera viva', () => {
    const viva = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    viva.position.set(10, 10, 10);
    const camera = cameraDaCaptura(
      viva,
      { eye: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 }, fov: 60 },
      800,
      600,
    );

    expect(camera).not.toBe(viva);
    expect(camera.position.toArray()).toEqual([1, 2, 3]);
    expect(camera.up.toArray()).toEqual([0, 1, 0]);
    expect(camera).toBeInstanceOf(THREE.PerspectiveCamera);
    expect((camera as THREE.PerspectiveCamera).fov).toBe(60);
    expect((camera as THREE.PerspectiveCamera).aspect).toBeCloseTo(800 / 600);

    const direcao = new THREE.Vector3();
    camera.getWorldDirection(direcao);
    const esperada = new THREE.Vector3(0, 0, 1).sub(new THREE.Vector3(1, 2, 3)).normalize();
    expect(direcao.dot(esperada)).toBeCloseTo(1);
    // A câmera viva continua onde estava.
    expect(viva.position.toArray()).toEqual([10, 10, 10]);
    expect(viva.fov).toBe(38);
  });

  it('sem câmera explícita mantém a viva (só ajusta o aspecto)', () => {
    const viva = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
    viva.position.set(4, 5, 6);
    const camera = cameraDaCaptura(viva, undefined, 640, 480);
    expect(camera.position.toArray()).toEqual([4, 5, 6]);
    expect((camera as THREE.PerspectiveCamera).fov).toBe(38);
    expect((camera as THREE.PerspectiveCamera).aspect).toBeCloseTo(640 / 480);
  });

  it('bbox enquadra a região pedida e mantém tudo dentro do quadro', async () => {
    const muro = { ...makeWall({ id: 'w_1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }), order: 1 };
    const p: Project = { ...createEmptyProject('pt'), elements: { w_1: muro } };
    const bbox = { min: { x: -0.5, y: -0.5 }, max: { x: 4.5, y: 0.5 } };

    const esperado = fitBox({ cx: 5, cy: 3.5, zoom: 60, width: 800, height: 600 }, { minX: -0.5, minY: -0.5, maxX: 4.5, maxY: 0.5 }, 40);
    expect(viewportDaPlanta(p, 'lv_0', bbox, 800, 600)).toEqual(esperado);

    const { canvas, ops } = canvasDeTeste();
    const r = await portaDe(p, () => canvas).capture({ kind: 'plan', levelId: 'lv_0', width: 800, height: 600, bbox });
    expect(r).toMatchObject({ kind: 'plan', width: 800, height: 600, base64: 'ZmFrZQ==' });

    const pontos = ops
      .filter((o) => o.nome === 'moveTo' || o.nome === 'lineTo')
      .map((o) => ({ x: o.args[0] as number, y: o.args[1] as number }));
    expect(pontos.length).toBeGreaterThan(0);
    expect(pontos.every((q) => q.x >= 0 && q.x <= 800 && q.y >= 0 && q.y <= 600)).toBe(true);
  });
});

describe('captura de prancha (PNG)', () => {
  it('mapeia o papel (mm, y para cima) para px (y para baixo) com margem simétrica', () => {
    const p = sheetPlacement(100, 50, 1000, 600);
    // 2% de 600 = 12 px de margem; a largura é o lado limitante (976 / 100).
    expect(p.scale).toBeCloseTo(9.76);
    expect(p.left).toBeCloseTo(12);
    expect(p.bottom).toBeCloseTo(544);
    // Cantos inferiores e superiores da folha caem dentro do canvas, simétricos.
    expect(p.left + 0 * p.scale).toBeCloseTo(12);
    expect(p.left + 100 * p.scale).toBeCloseTo(988);
    expect(p.bottom - 0 * p.scale).toBeCloseTo(544);
    expect(p.bottom - 50 * p.scale).toBeCloseTo(56);
  });

  it('valida o sheetId: ausente é invalid_params, inexistente é not_found', async () => {
    const semId = await erroDe(portaDe(projetoCom()).capture({ kind: 'sheet' }));
    expect(semId.code).toBe('invalid_params');
    expect(semId.message).toContain('sheetId');

    const naoExiste = await erroDe(portaDe(projetoCom()).capture({ kind: 'sheet', sheetId: 'sh_999' }));
    expect(naoExiste.code).toBe('not_found');
    expect(naoExiste.details).toMatchObject({ sheetId: 'sh_999' });
  });

  it('vista de área órfã desenha moldura e aviso, sem quebrar a prancha', async () => {
    const p = projetoCom({ viewports: [viewport('vp_1', { kind: 'areaPlan', planId: 'ap_sumiu' }, { x: 20, y: 20 }, { w: 120, h: 80 })] });
    const { canvas, ops } = canvasDeTeste();
    const r = await portaDe(p, () => canvas).capture({ kind: 'sheet', sheetId: 'sh_1', width: 900, height: 600 });

    expect(r).toMatchObject({ kind: 'sheet', mime: 'image/png', width: 900, height: 600, base64: 'ZmFrZQ==' });
    expect(canvas.width).toBe(900);
    expect(canvas.height).toBe(600);
    // Fundo branco cobre o canvas pedido antes de qualquer desenho.
    expect(ops.find((o) => o.nome === 'fillRect')).toMatchObject({ nome: 'fillRect', args: [0, 0, 900, 600] });
    expect(ops.some((o) => o.nome === 'clip')).toBe(true);
    expect(ops.filter((o) => o.nome === 'fillText').map((o) => o.args[0])).toContain('Vista removida');
    expect(ops.filter((o) => o.nome === 'stroke').length).toBeGreaterThan(3);

    // O recorte da vista é a caixa `at/size` da prancha mapeada de mm para px (A3 deitada = 420 × 297 mm).
    const pos = sheetPlacement(420, 297, 900, 600);
    const recorte = ops.find((o) => o.nome === 'rect');
    expect(recorte).toBeDefined();
    expect(recorte!.args[0]).toBeCloseTo(pos.left + 20 * pos.scale);
    expect(recorte!.args[1]).toBeCloseTo(pos.bottom - (20 + 80) * pos.scale);
    expect(recorte!.args[2]).toBeCloseTo(120 * pos.scale);
    expect(recorte!.args[3]).toBeCloseTo(80 * pos.scale);
  });

  it('compõe as vistas antes do mobiliário: o carimbo sai por último', async () => {
    const p = projetoCom({ viewports: [viewport('vp_1', { kind: 'areaPlan', planId: 'ap_sumiu' }, { x: 20, y: 20 }, { w: 120, h: 80 })] });
    const { canvas, ops } = canvasDeTeste();
    await portaDe(p, () => canvas).capture({ kind: 'sheet', sheetId: 'sh_1', width: 900, height: 600 });

    const textos = ops.filter((o) => o.nome === 'fillText').map((o) => String(o.args[0]));
    const aviso = textos.indexOf('Vista removida');
    const carimbo = textos.findIndex((t) => t.includes('Casa'));
    expect(aviso).toBeGreaterThan(-1);
    expect(carimbo).toBeGreaterThan(aviso);
    // O recorte da vista vem antes de qualquer preenchimento/traço.
    const recorte = ops.findIndex((o) => o.nome === 'clip');
    const primeiraTinta = ops.findIndex((o) => o.nome === 'fill' || o.nome === 'stroke');
    expect(recorte).toBeGreaterThan(-1);
    expect(recorte).toBeLessThan(primeiraTinta);
  });

  it('planta na prancha desenha a geometria do nível, não só a moldura', async () => {
    const vps = [viewport('vp_pl', { kind: 'plan', levelId: 'lv_0' }, { x: 20, y: 20 }, { w: 180, h: 120 })];
    const semMuro = projetoCom({ viewports: vps });
    const muro = { ...makeWall({ id: 'w_1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }), order: 1 };
    const comMuro: Project = { ...semMuro, elements: { w_1: muro } };

    const tracos = async (p: Project): Promise<number> => {
      const { canvas, ops } = canvasDeTeste();
      await portaDe(p, () => canvas).capture({ kind: 'sheet', sheetId: 'sh_1', width: 900, height: 600 });
      return ops.filter((o) => o.nome === 'stroke').length;
    };

    expect(await tracos(comMuro)).toBeGreaterThan(await tracos(semMuro));
  });

  it('vista 3D sem geometria mostra o aviso no quadro, sem derrubar o PNG', async () => {
    const p = projetoCom({ viewports: [viewport('vp_3d', { kind: '3d' }, { x: 20, y: 20 }, { w: 160, h: 100 })] });
    const { canvas, ops } = canvasDeTeste();
    const r = await portaDe(p, () => canvas).capture({ kind: 'sheet', sheetId: 'sh_1', width: 800, height: 600 });

    expect(r.kind).toBe('sheet');
    const textos = ops.filter((o) => o.nome === 'fillText').map((o) => String(o.args[0]));
    expect(textos).toContain('3D indisponível');
    expect(textos.some((t) => t.includes('Sem escala'))).toBe(true);
  });
});
