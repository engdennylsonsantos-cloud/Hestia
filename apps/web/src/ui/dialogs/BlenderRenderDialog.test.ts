import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_PROJECT_RENDER_QUALITY,
  DEFAULT_RENDER_ATMOSPHERE,
  DEFAULT_RENDER_GROUND,
  DEFAULT_RENDER_OUTPUT,
  DEFAULT_RENDER_SHADOWS,
  ProjectStore,
  RENDER_DESKTOP_LIMITS,
  createEmptyProject,
  makeWall,
} from '@hestia/model';
import { definirRenderHabilitadoParaTeste, RENDER_HABILITADO } from '../../editor/recursos.ts';
import { useUi } from '../../editor/state.ts';
import {
  BLENDER_DOWNLOAD_URL,
  blenderRenderCancelHost,
  blenderRenderPollHost,
  blenderRenderStartHost,
  blenderStatusHost,
  bytesParaBase64,
  prepararRequisicaoBlender,
} from '../../render/blender/hostBlender.ts';
import { parsearGlb } from '../../render/blender/exportarGlb.ts';
import { CardRenderBlender } from '../FileMenu.tsx';
import { DEFAULT_PANEL_SESSION } from '../render/panel/QualitySection.tsx';
import { DEFAULT_PANEL_UI, RenderPanel } from '../render/panel/RenderPanel.tsx';
import { BlenderRenderDialog } from './BlenderRenderDialog.tsx';
import { abrirBlenderRender, fecharBlenderRender } from './blenderRenderAberto.ts';

const g = globalThis as Record<string, unknown>;

afterEach(() => {
  definirRenderHabilitadoParaTeste(null);
  fecharBlenderRender();
  useUi.setState({ fileMenu: false });
  delete g.__TAURI__;
  delete g.__TAURI_INTERNALS__;
});

describe('BlenderRenderDialog e pontos de entrada', () => {
  it('com o render desligado (como na 0.2.7) não expõe entradas; a 0.2.8 sai com ele ligado', () => {
    expect(RENDER_HABILITADO).toBe(true);
    definirRenderHabilitadoParaTeste(false);
    abrirBlenderRender();
    expect(renderToStaticMarkup(createElement(BlenderRenderDialog))).toBe('');

    const menuHtml = renderToStaticMarkup(createElement(CardRenderBlender, { go: (fn) => fn() }));
    expect(menuHtml).not.toContain('Renderizar com Blender');

    const panelHtml = renderToStaticMarkup(
      createElement(RenderPanel, {
        render: {
          output: { ...DEFAULT_RENDER_OUTPUT },
          quality: { ...DEFAULT_PROJECT_RENDER_QUALITY },
          shadows: { ...DEFAULT_RENDER_SHADOWS },
          ground: { ...DEFAULT_RENDER_GROUND },
          atmosphere: { ...DEFAULT_RENDER_ATMOSPHERE },
        },
        session: { ...DEFAULT_PANEL_SESSION },
        status: { state: 'preview', backend: 'ready', message: 'ok' },
        capabilities: { limits: RENDER_DESKTOP_LIMITS, outputDir: true },
        ui: { ...DEFAULT_PANEL_UI, activeTab: 'output' },
        onOpenBlenderRender: () => undefined,
        onProject: vi.fn(),
        onSession: vi.fn(),
        onUi: vi.fn(),
      }),
    );
    expect(panelHtml).not.toContain('rp-output-blender-render');
  });

  it('renderiza dialogo, controles e entradas no Menu Arquivo e Painel quando renderHabilitado=true', () => {
    definirRenderHabilitadoParaTeste(true);
    abrirBlenderRender();

    const dlgHtml = renderToStaticMarkup(createElement(BlenderRenderDialog));
    expect(dlgHtml).toContain('Renderizar com Blender (Cycles)');
    expect(dlgHtml).toContain('br-preset');
    expect(dlgHtml).toContain('br-width');
    expect(dlgHtml).toContain('br-height');
    expect(dlgHtml).toContain('br-samples');
    expect(dlgHtml).toContain('br-format');
    expect(dlgHtml).toContain('br-dir');

    const menuHtml = renderToStaticMarkup(createElement(CardRenderBlender, { go: (fn) => fn() }));
    expect(menuHtml).toContain('Renderizar com Blender');

    const panelHtml = renderToStaticMarkup(
      createElement(RenderPanel, {
        render: {
          output: { ...DEFAULT_RENDER_OUTPUT },
          quality: { ...DEFAULT_PROJECT_RENDER_QUALITY },
          shadows: { ...DEFAULT_RENDER_SHADOWS },
          ground: { ...DEFAULT_RENDER_GROUND },
          atmosphere: { ...DEFAULT_RENDER_ATMOSPHERE },
        },
        session: { ...DEFAULT_PANEL_SESSION },
        status: { state: 'preview', backend: 'ready', message: 'ok' },
        capabilities: { limits: RENDER_DESKTOP_LIMITS, outputDir: true },
        ui: { ...DEFAULT_PANEL_UI, activeTab: 'output' },
        onOpenBlenderRender: () => undefined,
        onProject: vi.fn(),
        onSession: vi.fn(),
        onUi: vi.fn(),
      }),
    );
    expect(panelHtml).toContain('id="rp-output-blender-render"');
    expect(panelHtml).toContain('Renderizar com Blender');
  });

  it('ponte Tauri consulta status, link oficial de download, inicio, progresso e cancelamento', async () => {
    const chamadas: Array<{ cmd: string; args?: Record<string, unknown> }> = [];
    g.__TAURI__ = {
      core: {
        invoke: async (cmd: string, args?: Record<string, unknown>) => {
          chamadas.push({ cmd, args });
          if (cmd === 'blender_status') {
            return { available: false, source: 'missing', path: null, version: null, downloadUrl: BLENDER_DOWNLOAD_URL };
          }
          if (cmd === 'blender_render_start') {
            return {
              jobId: 7,
              status: 'running',
              phase: 'importing',
              fraction: 0.05,
              sample: 0,
              totalSamples: 32,
              elapsedMs: 12,
              outputPath: '/tmp/out/blender_1.png',
              outputDir: '/tmp/out',
              fileName: 'blender_1.png',
              error: null,
              downloadUrl: null,
            };
          }
          if (cmd === 'blender_render_poll') {
            return {
              jobId: 7,
              status: 'running',
              phase: 'rendering',
              fraction: 0.55,
              sample: 16,
              totalSamples: 32,
              elapsedMs: 500,
              outputPath: '/tmp/out/blender_1.png',
              outputDir: '/tmp/out',
              fileName: 'blender_1.png',
              error: null,
              downloadUrl: null,
            };
          }
          if (cmd === 'blender_render_cancel') {
            return {
              jobId: 7,
              status: 'cancelled',
              phase: 'cancelled',
              fraction: 0.55,
              sample: 16,
              totalSamples: 32,
              elapsedMs: 520,
              outputPath: null,
              outputDir: '/tmp/out',
              fileName: null,
              error: null,
              downloadUrl: null,
            };
          }
          return null;
        },
      },
    };

    const st = await blenderStatusHost();
    expect(st.available).toBe(false);
    expect(st.downloadUrl).toBe('https://www.blender.org/download/');

    const store = new ProjectStore(createEmptyProject('Cena Blender'));
    store.exec({
      type: 'addWall',
      wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 3, y: 0 }, height: 2.8 }),
    });
    const req = await prepararRequisicaoBlender(store.project, {
      width: 1280,
      height: 720,
      samples: 32,
      format: 'PNG',
      outputDir: '/tmp/out',
    });

    expect(req.tonemapping).toBe('agx');
    expect(req.skyMode).toBe('physical');
    const rawGlb = Uint8Array.from(atob(req.glbBase64), (c) => c.charCodeAt(0));
    const parsed = parsearGlb(rawGlb);
    expect(parsed.json.asset).toMatchObject({ version: '2.0' });

    const started = await blenderRenderStartHost(req);
    expect(started.status).toBe('running');
    const polled = await blenderRenderPollHost();
    expect(polled.sample).toBe(16);
    const cancelled = await blenderRenderCancelHost();
    expect(cancelled.status).toBe('cancelled');
    expect(chamadas.filter((c) => c.cmd.startsWith('blender_')).map((c) => c.cmd)).toEqual([
      'blender_status',
      'blender_render_start',
      'blender_render_poll',
      'blender_render_cancel',
    ]);
    expect(bytesParaBase64(new Uint8Array([103, 108, 84, 70]))).toBe('Z2xURg==');
  });
});
