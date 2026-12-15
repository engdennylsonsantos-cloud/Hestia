import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject, makeWall, ProjectStore, type Project } from '@hestia/model';
import { editor } from '../editor/controller.ts';
import { useUi } from '../editor/state.ts';
import { activateView } from '../editor/viewTabActions.ts';
import { capture } from './registry.ts';

const RETANGULO = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 3 },
  { x: 0, y: 3 },
];

function projetoMinimo(): Project {
  const s = new ProjectStore(createEmptyProject('pt'));
  for (const levelId of ['lv_0', 'lv_1']) {
    RETANGULO.forEach((a, i) => {
      s.exec({
        type: 'addWall',
        wall: makeWall({
          id: `w_${levelId}_${i}`,
          typeId: 'wt_alv14',
          levelId,
          a,
          b: RETANGULO[(i + 1) % RETANGULO.length]!,
        }),
      });
    });
  }
  s.exec({
    type: 'addView',
    view: { id: 'sv_novo', name: 'Corte nunca aberto', kind: 'section', a: { x: 2, y: -1 }, b: { x: 2, y: 4 }, depth: 6 },
  });
  return s.project;
}

interface Op {
  nome: string;
  args: unknown[];
}

interface CanvasFalso {
  canvas: {
    width: number;
    height: number;
    getContext(tipo: '2d', opcoes?: { willReadFrequently?: boolean }): CanvasRenderingContext2D | null;
    toDataURL(tipo?: string): string;
  };
  ops: Op[];
  opcoes2d: { willReadFrequently?: boolean } | undefined;
}

/** PNGs falsos: o canvas só devolve "TINTA" quando foi lido na CPU e recebeu preenchimento/traço. */
const PNG_COM_TINTA = 'data:image/png;base64,VElOVA==';
const PNG_EM_BRANCO = 'data:image/png;base64,QlJBTkNP';

function canvasFalso(): CanvasFalso {
  const ops: Op[] = [];
  let opcoes2d: { willReadFrequently?: boolean } | undefined;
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
    ops.push({ nome, args });
  };
  for (const nome of [
    'save', 'restore', 'beginPath', 'closePath', 'rect', 'clip', 'moveTo', 'lineTo',
    'fill', 'stroke', 'setLineDash', 'setTransform', 'translate', 'rotate', 'fillRect', 'fillText',
  ]) ctx[nome] = registrar(nome);
  const canvas: CanvasFalso['canvas'] = {
    width: 0,
    height: 0,
    getContext(tipo, opcoes) {
      if (tipo === '2d') opcoes2d = opcoes;
      return ctx as unknown as CanvasRenderingContext2D;
    },
    toDataURL() {
      const temTinta = ops.some((o) => (o.nome === 'fill' || o.nome === 'stroke' || o.nome === 'fillText') && Number(ctx.globalAlpha ?? 1) > 0);
      // Sem leitura na CPU, o canvas acelerado devolve a leitura imediata em branco (pixels transparentes).
      return opcoes2d?.willReadFrequently === true && temTinta ? PNG_COM_TINTA : PNG_EM_BRANCO;
    },
  };
  return {
    canvas,
    ops,
    get opcoes2d() {
      return opcoes2d;
    },
  };
}

let criados: CanvasFalso[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  criados = [];
  useUi.setState({ view: 'plan', planKind: 'floor', levelId: 'lv_0', sectionId: null, selection: [], openViews: [] });
});

describe('captura pela ação do app no fluxo do roteiro', () => {
  it('abrir projeto, ativar planta ainda não desenhada e capturar devolve pixels com tinta', async () => {
    vi.stubGlobal('document', {
      createElement: () => {
        const c = canvasFalso();
        criados.push(c);
        return c.canvas;
      },
    });
    const p = projetoMinimo();
    expect(editor.openFromText(JSON.stringify(p), 'fluxo.hestia.json').ok).toBe(true);
    expect(useUi.getState().view).toBe('plan');
    expect(useUi.getState().levelId).toBe('lv_0');

    activateView({ kind: 'plan', levelId: 'lv_1' });
    expect(useUi.getState().view).toBe('plan');
    expect(useUi.getState().levelId).toBe('lv_1');

    const r = await capture.capture({ kind: 'plan', levelId: 'lv_1', width: 800, height: 600 });
    expect(r).toMatchObject({ kind: 'plan', mime: 'image/png', width: 800, height: 600 });
    expect(r.base64).toBe('VElOVA==');
    const canvas = criados[0]!;
    expect(canvas.canvas.width).toBe(800);
    expect(canvas.canvas.height).toBe(600);
    expect(canvas.opcoes2d).toEqual({ willReadFrequently: true });
    expect(canvas.ops.some((o) => o.nome === 'stroke' || o.nome === 'fill')).toBe(true);
  });

  it('ativar vista de corte nunca aberta e capturar desenha a vista com pixels com tinta', async () => {
    vi.stubGlobal('document', {
      createElement: () => {
        const c = canvasFalso();
        criados.push(c);
        return c.canvas;
      },
    });
    const p = projetoMinimo();
    expect(editor.openFromText(JSON.stringify(p), 'fluxo.hestia.json').ok).toBe(true);
    expect(useUi.getState().sectionId).toBeNull();
    expect(useUi.getState().openViews.some((v) => v.kind === 'section')).toBe(false);

    activateView({ kind: 'section', viewId: 'sv_novo' });
    expect(useUi.getState().view).toBe('section');
    expect(useUi.getState().sectionId).toBe('sv_novo');

    const r = await capture.capture({ kind: 'section', sectionId: 'sv_novo', width: 800, height: 600 });
    expect(r).toMatchObject({ kind: 'section', mime: 'image/png', width: 800, height: 600 });
    expect(r.base64).toBe('VElOVA==');
    const canvas = criados[0]!;
    expect(canvas.canvas.width).toBe(800);
    expect(canvas.canvas.height).toBe(600);
    expect(canvas.opcoes2d).toEqual({ willReadFrequently: true });
    expect(canvas.ops.some((o) => o.nome === 'stroke' || o.nome === 'fill')).toBe(true);
  });
});
