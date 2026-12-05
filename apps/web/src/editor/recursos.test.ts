/**
 * Testes do interruptor de render nativo (r05) — `apps/web/src/editor/recursos.ts`.
 *
 * Valores literais: a constante da versão, o padrão lido e a sobrescrita de teste (mesmo padrão de
 * `definirRenderHabilitadoParaTeste`). `RENDER_HABILITADO` não muda com a ficha: é conferido aqui
 * só para documentar que os dois interruptores são independentes.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RENDER_HABILITADO,
  RENDER_NATIVO_HABILITADO,
  assinarRenderNativo,
  definirHostNativo,
  definirRenderNativoParaTeste,
  renderNativo,
} from './recursos.ts';

describe('recursos — renderNativo (r05)', () => {
  afterEach(() => {
    definirRenderNativoParaTeste(null);
  });

  it('padrão da 0.2.8: render ligado (caminho ws), prévia nativa desligada, e RENDER_HABILITADO não é tocado pela ficha', () => {
    expect(RENDER_NATIVO_HABILITADO).toBe(false);
    expect(RENDER_HABILITADO).toBe(true);
    expect(renderNativo()).toBe(false);
  });

  it('sobrescrita de teste força true/false e null volta ao valor da constante', () => {
    definirRenderNativoParaTeste(true);
    expect(renderNativo()).toBe(true);
    definirRenderNativoParaTeste(false);
    expect(renderNativo()).toBe(false);
    definirRenderNativoParaTeste(null);
    expect(renderNativo()).toBe(false);
  });
});

describe('recursos — o host manda no modo nativo (0.2.8)', () => {
  afterEach(() => {
    definirRenderNativoParaTeste(null);
  });

  it('opção ligada + host que subiu o sidecar (nativo=false) = canvas; host nativo ou desconhecido mantém a opção', () => {
    definirRenderNativoParaTeste(true);
    expect(renderNativo()).toBe(true); // host ainda não disse nada
    definirHostNativo(false);
    expect(renderNativo()).toBe(false);
    definirHostNativo(true);
    expect(renderNativo()).toBe(true);
    definirHostNativo(null);
    expect(renderNativo()).toBe(true);
  });

  it('com a opção desligada o host nunca liga o nativo', () => {
    definirRenderNativoParaTeste(false);
    definirHostNativo(true);
    expect(renderNativo()).toBe(false);
  });

  it('assinatura avisa só quando o valor do host muda e cancela', () => {
    definirRenderNativoParaTeste(true);
    const ouvinte = vi.fn();
    const cancelar = assinarRenderNativo(ouvinte);
    definirHostNativo(false);
    definirHostNativo(false);
    expect(ouvinte).toHaveBeenCalledTimes(1);
    cancelar();
    definirHostNativo(true);
    expect(ouvinte).toHaveBeenCalledTimes(1);
  });
});
