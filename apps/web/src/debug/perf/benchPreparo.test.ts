import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { editor } from '../../editor/controller.ts';
import { useUi } from '../../editor/state.ts';
import { autoPrepararBenchOrbita, INTERVALO_PREPARO_MS, PRAZO_PREPARO_MS, passoPreparo, preparoPronto, TITULO_FALHA_PREPARO } from './benchPreparo.ts';

const g = globalThis as unknown as Record<string, unknown>;

beforeEach(() => {
  useUi.setState({ tela: 'home', view: 'plan', openViews: [] });
});

afterEach(() => {
  delete g.window;
});

describe('preparoPronto (lê o gancho de montagem do canvas)', () => {
  it('sem janela nada há esperar; com montagem completa, o canvas assume', () => {
    expect(preparoPronto()).toBe(true); // node: sem window
    g.window = { __hestia3dMontagem: { montados: 2, total: 5 } };
    expect(preparoPronto()).toBe(false);
    g.window = { __hestia3dMontagem: { montados: 5, total: 5 } };
    expect(preparoPronto()).toBe(true);
    g.window = {};
    expect(preparoPronto()).toBe(false); // vista 3D ainda nem montou
  });
});

describe('passoPreparo (o que os e2e fazem por fora, por dentro)', () => {
  it('sem projeto na tela: cria a casa (house2) e entra no editor', () => {
    expect(passoPreparo()).toBe('criou-projeto');
    expect(useUi.getState().tela).toBe('editor');
    expect(editor.project.levels.length).toBeGreaterThan(0);
  });

  it('com editor aberto: ativa a vista 3D e garante a aba (equivalente ao abreVista3d do e2e)', () => {
    useUi.setState({ tela: 'editor' });
    expect(passoPreparo()).toBe('abriu-3d');
    expect(useUi.getState().view).toBe('3d');
    expect(useUi.getState().openViews.some((v) => v.kind === '3d')).toBe(true);
    // idempotente: um novo tick não duplica a aba.
    passoPreparo();
    expect(useUi.getState().openViews.filter((v) => v.kind === '3d')).toHaveLength(1);
  });
});

describe('autoPrepararBenchOrbita (relógio e prazo injetados)', () => {
  const urlBench = new URL('http://hestia.test/?bench=orbit');

  it('sem `?bench=orbit` na URL nada é agendado (uso normal intacto)', () => {
    let agendados = 0;
    autoPrepararBenchOrbita(new URL('http://hestia.test/?debug=1'), {
      agendar: () => { agendados += 1; }, agora: () => 0, prazoMs: PRAZO_PREPARO_MS, intervaloMs: INTERVALO_PREPARO_MS, escreverTitulo: () => undefined,
    });
    expect(agendados).toBe(0);
  });

  it('para quando a montagem completa chega; se estourar o prazo, publica a falha no título', () => {
    const fila: (() => void)[] = [];
    let titulo = '';
    let agoraMs = 0;
    // O stub precisa de `matchMedia`: `useUi.setState` consulta a tela estreita quando `window` existe.
    g.window = { __hestia3dMontagem: { montados: 0, total: 3 }, matchMedia: () => ({ matches: false }) };
    const deps = {
      agendar: (cb: () => void) => void fila.push(cb),
      agora: () => agoraMs,
      prazoMs: 1000,
      intervaloMs: 100,
      escreverTitulo: (t: string) => { titulo = t; },
    };
    useUi.setState({ tela: 'editor' });
    autoPrepararBenchOrbita(urlBench, deps);
    fila.shift()!(); // tick 1: prepara a vista 3D e remarca
    expect(fila).toHaveLength(1);
    expect(titulo).toBe('');
    (g.window as { __hestia3dMontagem: { montados: number } }).__hestia3dMontagem.montados = 3;
    fila.shift()!(); // montagem pronta → o laço morre sozinho (quem orbita é o canvas)
    expect(fila).toHaveLength(0);
    agoraMs = 2000;
    autoPrepararBenchOrbita(urlBench, deps);
    (g.window as { __hestia3dMontagem: { montados: number } }).__hestia3dMontagem.montados = 1;
    agoraMs = 4000;
    fila.shift()!(); // fora do prazo → título de falha para o leitor externo
    expect(titulo).toBe(TITULO_FALHA_PREPARO);
    expect(fila).toHaveLength(0);
  });
});
