import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FAMILIA_ARMARIO, createEmptyProject } from '@hestia/model';
import { MINIATURA_CARTAO, MINIATURA_LG, MINIATURA_SM } from './miniaturas.ts';
import { TAMANHO_MINIATURA, TypeThumb } from './TypePreview.tsx';
import { FamiliaNovoCartao } from './familia/FamiliaNovoCartao.tsx';
import { Miniatura } from './PaletaMoveis.tsx';

/**
 * Tamanho único das miniaturas (decisão do dono, 11/12): as CSS vars são a fonte das medidas, os geradores usam os mesmos
 * números e as cinco famílias de miniatura (seletor, paleta, galeria, detalhe e MEP) apontam para elas.
 */
const ler = (caminho: string): string => readFileSync(new URL(caminho, import.meta.url), 'utf8');
const css = ler('../styles.css');

describe('variáveis únicas de tamanho', () => {
  it('declara as medidas pequena e grande em :root, com os valores literais acordados', () => {
    expect(css).toContain('--thumb-sm-w: 64px;');
    expect(css).toContain('--thumb-sm-h: 44px;');
    expect(css).toContain('--thumb-lg-w: 96px;');
    expect(css).toContain('--thumb-lg-h: 64px;');
    expect(MINIATURA_SM).toEqual({ largura: 64, altura: 44 });
    expect(MINIATURA_LG).toEqual({ largura: 96, altura: 64 });
    expect(MINIATURA_CARTAO).toEqual({ largura: 340, altura: 210 });
    expect(TAMANHO_MINIATURA).toEqual({ sm: MINIATURA_SM, lg: MINIATURA_LG });
  });

  it('a miniatura grande mostra os textos e só a pequena os esconde', () => {
    expect(css).toContain('.rv-thumb-sm svg text { display: none; }');
    expect(css).not.toMatch(/\.rv-thumb\s+svg\s+text\s*\{/);
  });

  it('a lista do seletor ganhou altura para as informações', () => {
    expect(ler('./TypeSelector.tsx')).toContain('const LISTA_MAX = 560;');
    expect(css).toContain('max-height: 560px');
    expect(css).toContain('.rv-menu .opt .info');
  });

  it('TypeThumb gera a elevação no viewBox de cada tamanho', () => {
    const tipo = createEmptyProject().openingTypes.ot_p80!;
    const grande = renderToStaticMarkup(createElement(TypeThumb, { subject: { kind: 'door', type: tipo } }));
    const pequena = renderToStaticMarkup(createElement(TypeThumb, { subject: { kind: 'door', type: tipo }, size: 'sm' }));
    expect(grande).toContain('rv-thumb-lg');
    expect(pequena).toContain('rv-thumb-sm');
    expect(grande).toContain('viewBox="0 0 96 64"');
    expect(pequena).toContain('viewBox="0 0 64 44"');
  });

  it('a paleta, a galeria e o detalhe usam as mesmas variáveis', () => {
    expect(ler('./PaletaMoveis.tsx')).toContain('MINIATURA_LG');
    expect(ler('./familia/FamiliaNovoCartao.tsx')).toContain('MINIATURA_LG');
    expect(ler('./paletaMoveis.css')).toContain('width: var(--thumb-lg-w)');
    expect(ler('./paletaMoveis.css')).toContain('height: var(--thumb-lg-h)');
    expect(ler('./familia/familia.css')).toContain('width: var(--thumb-lg-w)');
    expect(ler('./familia/familia.css')).toContain('height: var(--thumb-lg-h)');
    expect(ler('./familia/familiaCorpo.css')).toContain('min-width: var(--thumb-lg-w)');
    expect(ler('./familia/familiaCorpo.css')).toContain('min-height: var(--thumb-lg-h)');
    expect(ler('./ribbon/aparelhoSanitario.css')).toContain('width: var(--thumb-lg-w)');
  });

  it('as miniaturas de família (móveis e MEP) saem no viewBox grande', () => {
    const paleta = renderToStaticMarkup(createElement(Miniatura, { familia: FAMILIA_ARMARIO }));
    expect(paleta).toContain('viewBox="0 0 96 64"');
    const galeria = renderToStaticMarkup(createElement(FamiliaNovoCartao, {
      familia: FAMILIA_ARMARIO,
      selecionada: false,
      onSelecionar: () => undefined,
      onCriar: () => undefined,
    }));
    expect(galeria).toContain('viewBox="0 0 96 64"');
  });
});
