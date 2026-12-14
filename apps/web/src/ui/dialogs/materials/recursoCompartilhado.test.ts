import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarRecursoCompartilhado } from './recursoCompartilhado.ts';

/*
 * Auditoria de desempenho da interação (lag-ui): abrir o navegador de materiais criava o contexto WebGL, o ambiente e os
 * shaders a cada abertura (700 a 1 000 ms de tarefa longa) porque o renderizador compartilhado era destruído ao fechar. O recurso
 * agora é retido por um tempo depois da última referência.
 */
describe('recurso compartilhado com retenção', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const novo = (retencao = 1000) => {
    const criar = vi.fn(() => ({ id: Math.random() }));
    const descartar = vi.fn();
    return { criar, descartar, r: criarRecursoCompartilhado(criar, descartar, retencao) };
  };

  it('cria uma vez e reaproveita enquanto houver referências', () => {
    const { criar, r } = novo();
    const a = r.obter();
    const b = r.obter();
    expect(b).toBe(a);
    expect(criar).toHaveBeenCalledTimes(1);
  });

  it('soltar a última referência NÃO descarta na hora: reabrir reaproveita o recurso (sem recriar)', () => {
    const { criar, descartar, r } = novo(1000);
    const a = r.obter();
    r.liberar();
    expect(descartar).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    const b = r.obter();
    expect(b).toBe(a);
    expect(criar).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(5000);
    expect(descartar).not.toHaveBeenCalled(); // em uso de novo: o descarte agendado foi cancelado
  });

  it('descarta depois da retenção sem uso, e o próximo pedido cria de novo', () => {
    const { criar, descartar, r } = novo(1000);
    r.obter();
    r.liberar();
    expect(r.pronto()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(descartar).toHaveBeenCalledTimes(1);
    expect(r.pronto()).toBe(false);
    r.obter();
    expect(criar).toHaveBeenCalledTimes(2);
  });

  it('só agenda o descarte quando a ÚLTIMA referência é solta', () => {
    const { descartar, r } = novo(1000);
    r.obter();
    r.obter();
    r.liberar();
    vi.advanceTimersByTime(5000);
    expect(descartar).not.toHaveBeenCalled();
    r.liberar();
    vi.advanceTimersByTime(1000);
    expect(descartar).toHaveBeenCalledTimes(1);
  });

  it('liberar sem referência é inofensivo e descartarJa limpa tudo', () => {
    const { descartar, r } = novo(1000);
    r.liberar();
    expect(descartar).not.toHaveBeenCalled();
    r.obter();
    r.descartarJa();
    expect(descartar).toHaveBeenCalledTimes(1);
    expect(r.pronto()).toBe(false);
  });
});
