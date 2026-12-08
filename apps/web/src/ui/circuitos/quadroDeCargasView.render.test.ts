import { dimensionarCircuito, type DimensionamentoDoCircuito, type QuadroDeCargas } from '@hestia/engine';
import { createEmptyProject, tabelasDoProjeto, type TabelasDimensionamento } from '@hestia/model';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DimensionamentoDetalhe } from './DimensionamentoDetalhe.tsx';
import { QuadroDeCargasView } from './quadroDeCargasView.tsx';

/* Quadro de cargas com o dimensionamento (ficha M67), renderizado no servidor: colunas novas, "sug." em cinza, negrito na escolha manual, amarelo fora do ok. */

const T: TabelasDimensionamento = tabelasDoProjeto(createEmptyProject('t'));
const quadro: QuadroDeCargas = {
  quadroId: 'qd', nome: 'QD 1A', posicoes: 6, totalVA: 600, circuitos: 1, posicoesLivres: 5,
  linhas: [{ circuitoId: 'c1', nome: 'C1', tipo: 'Iluminação', notas: '', tensao: 127, pontos: { tomadas: 0, interruptores: 0, luminarias: 6, outros: 0 }, potenciaVA: 600, comprimentoM: 12, semCaminho: 0, cor: '#d9480f', alertas: [] }],
};
const sug = dimensionarCircuito({ tipo: 'iluminacao', tensaoV: 127, potenciaVA: 600, comprimentoM: 12, agrupados: 1 }, T);
const dim = (extra: Partial<DimensionamentoDoCircuito> = {}): Record<string, DimensionamentoDoCircuito> => ({ c1: { circuitoId: 'c1', sugestao: sug, escolha: null, final: sug, ...extra } });
const html = (d: Record<string, DimensionamentoDoCircuito>, sel: string | null = null): string => renderToStaticMarkup(createElement(QuadroDeCargasView, { quadro, dimensionamento: d, selecionado: sel, onSelecionar: () => undefined }));

describe('quadro de cargas: colunas do dimensionamento', () => {
  it('cabeçalho com Ib, Condutor, Disjuntor, Queda e Situação', () => {
    const h = html(dim());
    // units-ok: rótulo fixo da seção do condutor (mm²)
    for (const c of ['Ib (A)', 'Condutor (mm²)', 'Disjuntor (A)', 'Queda (%)', 'Situação']) expect(h).toContain(c);
  });

  it('caso A: 4,7 / 1,5 / 6 / 1,06 em cinza claro com "sug."', () => {
    const h = html(dim());
    expect(h).toContain('4,7');
    expect(h).toContain('1,06');
    expect(h).toContain('dim-sug');
    expect(h).toContain('sug.');
    expect(h).not.toContain('dim-manual');
  });

  it('escolha manual em negrito, sem "sug.", com "!" quando há aviso', () => {
    const comAviso = { ...sug, avisos: [...sug.avisos, 'Disjuntor acima da capacidade do condutor.'] };
    const h = html(dim({ escolha: comAviso, final: comAviso }));
    expect(h).toContain('dim-manual');
    expect(h).not.toContain('sug.');
    expect(h).toContain('dim-marca');
  });

  it('situação diferente de ok fica amarela e leva o primeiro aviso no tooltip', () => {
    const e = dimensionarCircuito({ tipo: 'iluminacao', tensaoV: 127, potenciaVA: 600, comprimentoM: null, agrupados: 1 }, T);
    const h = html(dim({ sugestao: e, final: e }));
    expect(h).toContain('dim-amarela');
    expect(h).toContain('Sem comprimento de traçado');
  });

  it('linha escolhida é marcada', () => {
    expect(html(dim(), 'c1')).toContain('dim-linha-sel');
  });
});

describe('detalhe do circuito', () => {
  it('mostra a conta e a escolha manual com "Voltar à sugestão"', () => {
    const h = renderToStaticMarkup(createElement(DimensionamentoDetalhe, {
      nome: 'C1', entrada: { tensaoV: 127, potenciaVA: 600, agrupados: 1 }, dimensionamento: dim().c1!, escolha: undefined, tabelas: T, onEscolher: () => undefined, onVoltar: () => undefined,
    }));
    expect(h).toContain('Conta do circuito C1');
    expect(h).toContain('Ib = 600 VA / 127 V = 4,72 A');
    expect(h).toContain('seção mínima do uso');
    expect(h).toContain('Voltar à sugestão');
    expect(h).toContain('data-escolha-circuito="c1"');
  });
});
