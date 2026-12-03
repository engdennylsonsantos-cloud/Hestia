/**
 * Testes do interruptor de render nativo (r05) — `apps/web/src/editor/recursos.ts`.
 *
 * Valores literais: a constante da versão, o padrão lido e a sobrescrita de teste (mesmo padrão de
 * `definirRenderHabilitadoParaTeste`). `RENDER_HABILITADO` não muda com a ficha: é conferido aqui
 * só para documentar que os dois interruptores são independentes.
 */

import { afterEach, describe, expect, it } from 'vitest';
import {
  RENDER_HABILITADO,
  RENDER_NATIVO_HABILITADO,
  definirRenderNativoParaTeste,
  renderNativo,
} from './recursos.ts';

describe('recursos — renderNativo (r05)', () => {
  afterEach(() => {
    definirRenderNativoParaTeste(null);
  });

  it('padrão da versão: desligado, e RENDER_HABILITADO não é tocado pela ficha', () => {
    expect(RENDER_NATIVO_HABILITADO).toBe(false);
    expect(RENDER_HABILITADO).toBe(false);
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
