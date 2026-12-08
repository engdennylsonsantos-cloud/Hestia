import { AVISO_DIMENSIONAMENTO, dimensionarCircuito, type DimensionamentoDoCircuito, type QuadroDeCargas } from '@hestia/engine';
import { createEmptyProject, tabelasDoProjeto } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import {
  CABECALHO_QUADRO_DE_CARGAS,
  csvQuadroDeCargas,
  descricaoDoCircuito,
  resumoDoQuadroDeCargas,
  textoComprimentoDoCircuito,
  textoPosicoesLivres,
} from './quadroDeCargasTexto.ts';

/** Quadro montado à mão (o engine é testado à parte): dois circuitos, 6 posições e 4 livres. */
const quadro: QuadroDeCargas = {
  quadroId: 'qd',
  nome: 'QD 1A',
  posicoes: 6,
  linhas: [
    {
      circuitoId: 'cir_2',
      nome: 'C1',
      tipo: 'Iluminação',
      notas: '',
      tensao: 220,
      pontos: { tomadas: 0, interruptores: 0, luminarias: 1, outros: 0 },
      potenciaVA: 30,
      comprimentoM: 3.5,
      semCaminho: 0,
      cor: '#1c7ed6',
      alertas: [],
    },
    {
      circuitoId: 'cir_1',
      nome: 'C2',
      tipo: 'Tomadas de uso geral',
      notas: 'cozinha; bancada',
      tensao: 127,
      pontos: { tomadas: 1, interruptores: 1, luminarias: 0, outros: 0 },
      potenciaVA: 700,
      comprimentoM: 5,
      semCaminho: 0,
      cor: '#d9480f',
      alertas: ['1 ponto(s) com 0 VA', '2 ponto(s) órfão(s)'],
    },
  ],
  totalVA: 730,
  circuitos: 2,
  posicoesLivres: 4,
};

const linhas = (csv: string): string[] => csv.split('\n');

describe('CSV do quadro de cargas', () => {
  it('começa pelo cabeçalho de colunas, na ordem fixa', () => {
    // M67: a primeira linha é o aviso de conferência e o cabeçalho ganhou as cinco colunas do dimensionamento.
    expect(linhas(csvQuadroDeCargas(quadro))[1]).toBe('Circuito;Descrição;Tensão (V);Tomadas;Interruptores;Luminárias;Outros pontos;Potência (VA);Comprimento (m);Ib (A);Condutor (mm²);Disjuntor (A);Queda (%);Situação;Cor;Alertas'); // units-ok: rótulo fixo da seção do condutor
    expect(CABECALHO_QUADRO_DE_CARGAS).toHaveLength(16);
  });

  it('tem uma linha por circuito, com tipo, pontos, VA, comprimento e cor', () => {
    const [, , c1, c2] = linhas(csvQuadroDeCargas(quadro));
    expect(c1).toBe('C1;Iluminação;220;0;0;1;0;30;3,5;-;-;-;-;-;#1c7ed6;');
    expect(c2).toBe('C2;"Tomadas de uso geral: cozinha; bancada";127;1;1;0;0;700;5;-;-;-;-;-;#d9480f;"1 ponto(s) com 0 VA; 2 ponto(s) órfão(s)"');
  });

  it('usa vírgula decimal no comprimento (padrão dos CSV existentes)', () => {
    expect(linhas(csvQuadroDeCargas(quadro))[2]).toContain(';3,5;');
    expect(csvQuadroDeCargas(quadro)).not.toMatch(/\d\.\d/);
  });

  it('rodapé com total de VA, circuitos, posições e posições livres', () => {
    const rodape = linhas(csvQuadroDeCargas(quadro)).slice(-6, -1);
    expect(rodape).toEqual(['Quadro;QD 1A', 'Total (VA);730 VA', 'Circuitos;2', 'Posições do quadro;6', 'Posições livres;4']);
  });

  it('circuito sem caminho aparece como "sem caminho" e o quadro virtual sem posições como "não se aplica"', () => {
    const semQuadro: QuadroDeCargas = {
      quadroId: null,
      nome: 'Sem quadro',
      posicoes: null,
      linhas: [{ ...quadro.linhas[0]!, nome: 'SQ', comprimentoM: null, semCaminho: 1 }],
      totalVA: 30,
      circuitos: 1,
      posicoesLivres: null,
    };
    const csv = csvQuadroDeCargas(semQuadro);
    expect(linhas(csv)[2]).toContain(';sem caminho;');
    expect(csv).toContain('Quadro;Sem quadro');
    expect(csv).toContain('Posições do quadro;não se aplica');
    expect(csv).toContain('Posições livres;não se aplica');
  });

  it('campo com ";" vai entre aspas e aspas internas são duplicadas', () => {
    const q: QuadroDeCargas = { ...quadro, linhas: [{ ...quadro.linhas[1]!, notas: 'a "b"; c' }] };
    expect(linhas(csvQuadroDeCargas(q))[2]).toMatch(/^C2;"Tomadas de uso geral: a ""b""; c";/);
  });

  it('posições livres negativas aparecem com o sinal', () => {
    expect(csvQuadroDeCargas({ ...quadro, posicoesLivres: -2 })).toContain('Posições livres;-2');
    expect(textoPosicoesLivres({ posicoesLivres: -2 })).toBe('-2');
  });

  it('não tem coluna de demanda e o texto das colunas novas não cita norma', () => {
    // M67: corrente, condutor, disjuntor e queda de tensão passaram a existir (sugestão); a demanda continua fora.
    const proibidos = /demanda|fator de demanda|norma|NBR/i;
    const csv = csvQuadroDeCargas(quadro);
    expect(csv).not.toMatch(proibidos);
    expect(CABECALHO_QUADRO_DE_CARGAS.join(' ')).not.toMatch(proibidos);
    expect(resumoDoQuadroDeCargas(quadro).flat().join(' ')).not.toMatch(proibidos);
  });

  it('a primeira e a última linha são sempre o aviso de conferência técnica', () => {
    const l = linhas(csvQuadroDeCargas(quadro));
    expect(l[0]).toBe(AVISO_DIMENSIONAMENTO);
    expect(l[l.length - 1]).toBe(AVISO_DIMENSIONAMENTO);
    const vazio: QuadroDeCargas = { ...quadro, linhas: [], totalVA: 0, circuitos: 0, posicoesLivres: 6 };
    expect(linhas(csvQuadroDeCargas(vazio))[0]).toBe(AVISO_DIMENSIONAMENTO);
    expect(linhas(csvQuadroDeCargas(vazio)).slice(-1)[0]).toBe(AVISO_DIMENSIONAMENTO);
  });

  it('com dimensionamento: Ib, condutor, disjuntor, queda e situação (sugestão ou escolha manual)', () => {
    const t = tabelasDoProjeto(createEmptyProject('t'));
    const sugestao = dimensionarCircuito({ tipo: 'iluminacao', tensaoV: 127, potenciaVA: 600, comprimentoM: 12, agrupados: 1 }, t);
    const d: DimensionamentoDoCircuito = { circuitoId: 'cir_2', sugestao, escolha: null, final: sugestao };
    const c1 = linhas(csvQuadroDeCargas(quadro, { cir_2: d }))[2]!;
    expect(c1).toBe('C1;Iluminação;220;0;0;1;0;30;3,5;4,7;1,5;6;1,06;"ok; sugestão";#1c7ed6;');
    const manual: DimensionamentoDoCircuito = { ...d, escolha: sugestao, final: { ...sugestao, avisos: [...sugestao.avisos, 'Disjuntor acima da capacidade do condutor: 25 A contra 24 A.'] } };
    expect(linhas(csvQuadroDeCargas(quadro, { cir_2: manual }))[2]).toContain('"ok; escolha manual (!)"');
  });
});

describe('textos do quadro de cargas', () => {
  it('descrição combina o tipo com as notas do usuário, ou só o tipo quando não há notas', () => {
    expect(descricaoDoCircuito({ tipo: 'Iluminação', notas: '' })).toBe('Iluminação');
    expect(descricaoDoCircuito({ tipo: 'Iluminação', notas: '  sala  ' })).toBe('Iluminação: sala');
  });

  it('comprimento sem caminho mostra "sem caminho"; com traçado, metros com até 3 casas (zeros à direita somem, como nos CSV existentes) e vírgula', () => {
    expect(textoComprimentoDoCircuito({ comprimentoM: null })).toBe('sem caminho');
    expect(textoComprimentoDoCircuito({ comprimentoM: 5 })).toBe('5 m');
  });

  it('resumo do rodapé tem total, circuitos, posições e posições livres, nesta ordem', () => {
    expect(resumoDoQuadroDeCargas(quadro)).toEqual([
      ['Total (VA)', '730 VA'],
      ['Circuitos', '2'],
      ['Posições do quadro', '6'],
      ['Posições livres', '4'],
    ]);
  });

  it('quadro sem circuitos: o CSV traz só o aviso, o cabeçalho, o rodapé e o aviso final', () => {
    const vazio: QuadroDeCargas = { quadroId: 'qd', nome: 'QD 1A', posicoes: 6, linhas: [], totalVA: 0, circuitos: 0, posicoesLivres: 6 };
    const l = linhas(csvQuadroDeCargas(vazio));
    expect(l).toHaveLength(1 + 1 + 5 + 1);
    expect(l[1]).toBe(CABECALHO_QUADRO_DE_CARGAS.join(';'));
    expect(l).toContain('Posições livres;6');
  });
});
