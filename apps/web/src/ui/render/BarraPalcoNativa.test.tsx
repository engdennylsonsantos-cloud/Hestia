/**
 * Testes da barra do palco nativo (r12 — FP-08).
 *
 * Convenção do repositório (sem jsdom): markup via `react-dom/server` em ambiente `node`. O grosso
 * é a função pura `formatarDesempenho` — arredondamento de fps/ms, escala em %, `gpuMs` nulo — e a
 * linha de texto `textoBarra`, com valores LITERAIS calculados à mão. Interessa também: fora da
 * área (classe `bpn-barra`), sem CSS inline, botões com os rótulos canônicos do HUD.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BarraPalcoNativa,
  formatarDesempenho,
  textoBarra,
  type BarraPalcoNativaProps,
} from './BarraPalcoNativa.tsx';

const props = (over: Partial<BarraPalcoNativaProps> = {}): BarraPalcoNativaProps => ({
  estado: 'refining',
  amostras: 320,
  amostrasAlvo: 1024,
  desempenho: { fps: 59.4, frameMs: 16.8, gpuMs: 12.3, renderScale: 0.75 },
  nivel: 'balanced',
  pausado: false,
  ...over,
});

const markup = (over: Partial<BarraPalcoNativaProps> = {}): string =>
  renderToStaticMarkup(createElement(BarraPalcoNativa, props(over)));

describe('formatarDesempenho — segmentos da barra (pt, valores literais)', () => {
  it('fps inteiro arredondado, ms com uma casa, escala em % — na ordem fps, quadro, GPU, escala', () => {
    expect(formatarDesempenho('pt', { fps: 59.6, frameMs: 16.74, gpuMs: 12.3, renderScale: 0.75 })).toEqual([
      '60 fps',
      '16,7 ms',
      'GPU 12,3 ms',
      '75%',
    ]);
  });

  it('gpuMs nulo (backend sem cronômetro de GPU): o segmento some, os demais ficam', () => {
    expect(formatarDesempenho('pt', { fps: 24, frameMs: 41.6, gpuMs: null, renderScale: 1 })).toEqual([
      '24 fps',
      '41,6 ms',
      '100%',
    ]);
  });

  it('sem stats (frameMs/renderScale nulos): só o fps, e inválido vira 0 — a barra não inventa medida', () => {
    expect(formatarDesempenho('pt', { fps: Number.NaN, frameMs: null, gpuMs: null, renderScale: null })).toEqual(['0 fps']);
    expect(formatarDesempenho('pt', { fps: -3, frameMs: null, gpuMs: 5, renderScale: null })).toEqual(['0 fps', 'GPU 5,0 ms']);
  });

  it('escala arredonda para inteiro (0,756 → 76) e fps 0,4 → 0', () => {
    expect(formatarDesempenho('pt', { fps: 0.4, frameMs: null, gpuMs: null, renderScale: 0.756 })).toEqual(['0 fps', '76%']);
  });

  it('o separador decimal é o do idioma (de/fr vírgula, en ponto) e de/fr escrevem "75 %" com espaço', () => {
    expect(formatarDesempenho('en', { fps: 59, frameMs: 16.8, gpuMs: null, renderScale: 0.75 })).toEqual([
      '59 fps',
      '16.8 ms',
      '75%',
    ]);
    expect(formatarDesempenho('de', { fps: 59, frameMs: 16.8, gpuMs: null, renderScale: 0.75 })).toEqual([
      '59 fps',
      '16,8 ms',
      '75 %',
    ]);
    expect(formatarDesempenho('fr', { fps: 59, frameMs: 16.8, gpuMs: 12.3, renderScale: 0.75 })).toEqual([
      '59 fps',
      '16,8 ms',
      'GPU 12,3 ms',
      '75 %',
    ]);
  });
});

describe('textoBarra — estado, amostras, desempenho e nível (pt)', () => {
  it('linha completa: Refinando · 320/1024 amostras · 59 fps · 16,8 ms · GPU 12,3 ms · 75% · Nível Equilibrada', () => {
    expect(textoBarra('pt', props())).toBe(
      'Refinando · 320/1024 amostras · 59 fps · 16,8 ms · GPU 12,3 ms · 75% · Nível Equilibrada',
    );
  });

  it('0.2.8: durante a captura final as amostras saem da linha e ficam só no tooltip', () => {
    expect(textoBarra('pt', { ...props(), ocultarAmostras: true })).toBe(
      'Refinando · 59 fps · 16,8 ms · GPU 12,3 ms · 75% · Nível Equilibrada',
    );
    const html = markup({ ocultarAmostras: true });
    expect(html).toContain('title="320/1024 amostras"');
    expect(html).not.toMatch(/>[^<]*320\/1024[^<]*</);
  });

  it('sem alvo de amostras, só a contagem; converged e draft têm rótulos próprios', () => {
    expect(
      textoBarra('pt', props({ estado: 'converged', amostras: 1024, amostrasAlvo: 0, nivel: 'draft' })),
    ).toBe('Convergido · 1024 amostras · 59 fps · 16,8 ms · GPU 12,3 ms · 75% · Nível Rascunho');
  });

  it('estado nulo (host ainda não falou): texto de espera no lugar do estado/amostras', () => {
    expect(
      textoBarra('pt', props({ estado: null, desempenho: { fps: 0, frameMs: null, gpuMs: null, renderScale: null } })),
    ).toBe('Aguardando o renderizador… · 0 fps · Nível Equilibrada');
  });

  it('nível high', () => {
    expect(
      textoBarra('pt', props({ estado: 'interactive', amostras: 8, amostrasAlvo: 0, nivel: 'high' })),
    ).toBe('Interativo · 8 amostras · 59 fps · 16,8 ms · GPU 12,3 ms · 75% · Nível Alta');
  });
});

describe('BarraPalcoNativa — markup', () => {
  it('é uma única div bpn-barra com a linha de texto e os três botões, sem CSS inline', () => {
    const html = markup();
    expect(html.startsWith('<div class="bpn-barra"')).toBe(true);
    expect(html).toContain('aria-label="Barra do palco"');
    expect(html).toContain('Refinando · 320/1024 amostras · 59 fps · 16,8 ms · GPU 12,3 ms · 75% · Nível Equilibrada');
    expect(html).toContain('aria-label="Pausar prévia"');
    expect(html).toContain('aria-label="Abrir galeria de renderização"');
    expect(html).toContain('aria-label="Capturar imagem"');
    expect(html).not.toMatch(/\sstyle=/);
    expect(html).toContain('class="bpn-estado"');
    expect(html).toContain('class="bpn-acoes"');
  });

  it('pausado troca o rótulo do botão (Retomar) e marca o estado na barra', () => {
    const html = markup({ pausado: true });
    expect(html).toContain('aria-label="Retomar prévia"');
    expect(html).toContain('data-pausado="true"');
  });

  it('captura bloqueada desativa o botão e explica no title; sem handler, desativado', () => {
    const html = markup({ capturaBloqueada: 'Renderizador indisponível.', onCapturar: () => {} });
    expect(html).toContain('title="Renderizador indisponível."');
    const semHandler = markup({ onCapturar: undefined });
    expect(semHandler.split('aria-label="Capturar imagem"')[1]).toContain('disabled');
  });

  it('a barra não é oclusor: fica fora do retângulo reservado (FP-08), sem data-sobre-render', () => {
    expect(markup()).not.toContain('data-sobre-render');
  });
});
