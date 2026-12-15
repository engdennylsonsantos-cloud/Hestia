import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rotuloQuebravel } from './ribbon/parts.tsx';

const lerCss = (nome: string): string => readFileSync(new URL(`../${nome}`, import.meta.url), 'utf8');
const regra = (css: string, seletor: string): string => {
  const i = css.indexOf(`${seletor} {`);
  if (i < 0) throw new Error(`regra não encontrada: ${seletor}`);
  return css.slice(i, css.indexOf('}', i));
};

describe('Vista > Gráficos sem sobreposição (rótulos longos, fonte larga, escala de interface)', () => {
  const ribbon = lerCss('ribbon.css');
  const estilos = lerCss('styles.css');

  it('rótulo de botão grande quebra dentro da palavra, limita a 2 linhas e não vaza do botão', () => {
    const r = regra(ribbon, '.rb-large .rb-lbl, .rb-split.large .rb-bottom .rb-lbl');
    expect(r).toContain('overflow-wrap: anywhere');
    expect(r).toContain('-webkit-line-clamp: 2');
    expect(r).toContain('overflow: hidden');
    expect(r).toContain('max-width: 100%');
    expect(regra(ribbon, '.rb-large')).toContain('overflow: hidden');
  });

  it('"Visibilidade/Gráficos" ganha ponto de quebra após a barra; o texto original não muda', () => {
    const q = rotuloQuebravel('Visibilidade/Gráficos');
    expect(q).toBe('Visibilidade/\u200bGráficos');
    expect(q.replace(/\u200b/g, '')).toBe('Visibilidade/Gráficos');
    expect(rotuloQuebravel('Filtros')).toBe('Filtros');
  });

  it('rótulo da linha de propriedades quebra em vez de cortar sem aviso (flex não tem reticências)', () => {
    const r = regra(estilos, '.prow > label, .prow > .lbl');
    expect(r).not.toContain('nowrap');
    expect(r).toContain('white-space: normal');
    expect(r).toContain('overflow-wrap: anywhere');
  });

  it('botão de linha inteira quebra o texto; par seleção + número encolhe sem passar da célula', () => {
    expect(regra(estilos, '.prow > .btn, .prow > .chiplink')).toContain('white-space: normal');
    expect(regra(estilos, '.prow > div > .prow-par')).toContain('min-width: 0');
    expect(regra(estilos, '.prow-par > .select')).toContain('min-width: 0');
  });

  it('o painel de Gráficos da vista não usa estilo inline', () => {
    const fonte = readFileSync(new URL('./GraphicsProps.tsx', import.meta.url), 'utf8');
    expect(fonte).not.toMatch(/style=\{\{/);
    expect(fonte).toContain('prow-par');
  });
});
