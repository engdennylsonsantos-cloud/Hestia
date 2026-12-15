import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { VisualizadorFamilia } from '@hestia/render';
import { criarServicoVisualizadorCompartilhado, type VisualizadorObtido } from './visualizadorCompartilhado.ts';

/*
 * Criador de componentes: abrir e fechar reaproveita o visualizador WebGL (contexto e shaders compilados) em vez de
 * recriá-lo a cada abertura. O serviço é o mesmo de `visualizadorCompartilhado.ts`; aqui a fábrica é falsa para contar
 * as criações sem precisar de WebGL.
 */

describe('visualizador compartilhado do Criador de componentes', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const novo = (retencao = 120_000) => {
    const criar = vi.fn((): VisualizadorObtido => ({ canvas: {} as HTMLCanvasElement, visualizador: {} as VisualizadorFamilia }));
    const descartar = vi.fn();
    return { criar, descartar, servico: criarServicoVisualizadorCompartilhado(criar, descartar, retencao) };
  };

  it('abrir, fechar e reabrir cria o visualizador/renderer UMA vez só', () => {
    const { criar, descartar, servico } = novo();
    const primeira = servico.obter();
    servico.liberar();
    vi.advanceTimersByTime(5_000);
    const segunda = servico.obter();
    expect(segunda).toBe(primeira);
    expect(criar).toHaveBeenCalledTimes(1);
    expect(descartar).not.toHaveBeenCalled();
  });

  it('só descarta (destrói o contexto) depois da retenção sem uso, e então recria na abertura seguinte', () => {
    const { criar, descartar, servico } = novo(120_000);
    servico.obter();
    servico.liberar();
    vi.advanceTimersByTime(119_999);
    expect(descartar).not.toHaveBeenCalled();
    expect(servico.pronto()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(descartar).toHaveBeenCalledTimes(1);
    expect(servico.pronto()).toBe(false);
    servico.obter();
    expect(criar).toHaveBeenCalledTimes(2);
  });

  it('o Criador usa o visualizador compartilhado (não instancia VisualizadorFamilia a cada montagem)', () => {
    const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
    const fonte = readFileSync(path.join(raiz, 'Familia3D.tsx'), 'utf8');
    expect(fonte).toMatch(/from '\.\/visualizadorCompartilhado\.ts'/);
    expect(fonte).toContain('obterVisualizadorFamilia()');
    expect(fonte).toContain('liberarVisualizadorFamilia()');
    expect(fonte).not.toMatch(/new VisualizadorFamilia/);
  });
});
