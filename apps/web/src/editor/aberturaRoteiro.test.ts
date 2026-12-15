import { afterEach, describe, expect, it } from 'vitest';
import { buildTemplate } from '@hestia/model';
import { abrirProjetoPorFases } from './aberturaProjeto.ts';
import { editor } from './controller.ts';
import { useUi } from './state.ts';

const rAFOriginal = globalThis.requestAnimationFrame;

afterEach(() => {
  globalThis.requestAnimationFrame = rAFOriginal;
  useUi.setState({ tela: 'home' });
});

describe('abertura de projeto pelo gancho/roteiro', () => {
  it('editor.load com o app na tela inicial entra direto no editor', () => {
    useUi.setState({ tela: 'home' });
    editor.load(buildTemplate('house2', 'pt'), 'casa.hestia.json');
    expect(useUi.getState().tela).toBe('editor');
    expect(editor.project.levels.length).toBeGreaterThan(0);
  });

  it('abrirProjetoPorFases (gancho __hestia.abrirPorFases) tira o app da tela inicial', async () => {
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback): number => {
      cb(0);
      return 0;
    }) as typeof requestAnimationFrame;
    useUi.setState({ tela: 'home' });
    const texto = JSON.stringify(buildTemplate('house2', 'pt'));
    const r = await abrirProjetoPorFases(texto, 'casa.hestia.json');
    expect(r.ok).toBe(true);
    expect(useUi.getState().tela).toBe('editor');
    expect(editor.fileName).toBe('casa.hestia.json');
  });
});
