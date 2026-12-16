import { describe, expect, it } from 'vitest';
import { PERFIL_ALTO_PADRAO, PERFIL_COMPACTO, PERFIL_PADRAO } from './perfis.ts';
import { amb, escada, ligacao, planta, porta } from './fabrica.ts';
import type { PlantaAnalisavel, Regra } from './tipos.ts';
import {
  AREA_MINIMA,
  BANHO_COZINHA_JANTAR,
  BANHO_NO_PAVIMENTO,
  CORREDOR_ESTREITO,
  ENTRADA_INTIMA,
  ESCADA_CONFORTO,
  ESCADA_ESPELHO,
  ESCADA_LARGURA,
  ESCADA_PISO,
  ILUMINACAO_INDIRETA,
  MENOR_DIMENSAO,
  PE_DIREITO,
  PORTA_ESTREITA,
  PRUMADA,
  PROPORCAO,
  QUARTO_PASSAGEM,
  RAZAO_CIRCULACAO,
  RAZAO_JANELA,
  SEM_ESCADA,
  SEM_JANELA,
  SERVICO_PELO_SOCIAL,
  USO_INDEFINIDO,
} from './regras/index.ts';

const roda = (r: Regra, p: PlantaAnalisavel, perfil = PERFIL_PADRAO) => (r.aplica({ planta: p, perfil }) ? r.verifica({ planta: p, perfil }) : []);
const ids = (r: Regra, p: PlantaAnalisavel, perfil = PERFIL_PADRAO) => roda(r, p, perfil).flatMap((x) => x.ambienteIds);

describe('dimensões', () => {
  it('área mínima: quarto de 6 m² falha, de 10 m² passa', () => {
    const ruim = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 2.5, 2.4], 'p0', { janela: 2 })] }]);
    const bom = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3.2, 3.2], 'p0', { janela: 2 })] }]);
    const r = roda(AREA_MINIMA, ruim);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('grave'); // 6 m² é 33 % abaixo de 9
    expect(r[0]!.medido).toBeCloseTo(6, 5);
    expect(r[0]!.recomendado).toBe(9);
    expect(roda(AREA_MINIMA, bom)).toHaveLength(0);
  });

  it('área mínima: déficit pequeno é observação, déficit médio é importante', () => {
    const quase = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3, 2.95])] }]); // 8,85 m²
    const medio = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3, 2.5])] }]); // 7,5 m²
    expect(roda(AREA_MINIMA, quase)[0]!.nivel).toBe('observacao');
    expect(roda(AREA_MINIMA, medio)[0]!.nivel).toBe('importante');
  });

  it('o perfil muda o resultado: 8 m² passa no compacto e falha no padrão', () => {
    const p = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3.2, 2.5])] }]);
    expect(roda(AREA_MINIMA, p, PERFIL_PADRAO)).toHaveLength(1);
    expect(roda(AREA_MINIMA, p, PERFIL_COMPACTO)).toHaveLength(0);
    expect(roda(AREA_MINIMA, p, PERFIL_ALTO_PADRAO)).toHaveLength(1);
  });

  it('quarto principal usa o mínimo maior', () => {
    const p = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3.6, 3.2], 'p0', { principal: true }), amb('r', 'quarto', [4, 0, 7.6, 3.2])] }]); // 11,5 m²
    expect(ids(AREA_MINIMA, p)).toEqual(['q']);
  });

  it('menor dimensão: banho de 1,2 m falha, de 1,6 m passa', () => {
    const ruim = planta([{ ambientes: [amb('b', 'banho', [0, 0, 1.2, 3.5])] }]);
    const bom = planta([{ ambientes: [amb('b', 'banho', [0, 0, 1.6, 3.5])] }]);
    expect(roda(MENOR_DIMENSAO, ruim)).toHaveLength(1);
    expect(roda(MENOR_DIMENSAO, bom)).toHaveLength(0);
  });

  it('proporção: sala 7 × 2,5 falha; 5 × 4 passa; corredor longo não conta', () => {
    const ruim = planta([{ ambientes: [amb('s', 'sala', [0, 0, 7, 2.5])] }]);
    const bom = planta([{ ambientes: [amb('s', 'sala', [0, 0, 5, 4]), amb('c', 'circulacao', [6, 0, 16, 1])] }]);
    const r = roda(PROPORCAO, ruim);
    expect(r).toHaveLength(1);
    expect(r[0]!.medido).toBeCloseTo(2.8, 5);
    expect(roda(PROPORCAO, bom)).toHaveLength(0);
  });

  it('proporção acima do limite de gravidade é grave', () => {
    const p = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 9, 2.6])] }]);
    expect(roda(PROPORCAO, p)[0]!.nivel).toBe('grave');
  });

  it('pé-direito: 2,2 m em quarto é importante; em banho 2,3 passa', () => {
    const ruim = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 4, 4], 'p0', { peDireito: 2.2 })] }]);
    const bom = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 4, 4]), amb('b', 'banho', [5, 0, 7, 3], 'p0', { peDireito: 2.3 })] }]);
    expect(roda(PE_DIREITO, ruim)[0]!.nivel).toBe('importante');
    expect(roda(PE_DIREITO, bom)).toHaveLength(0);
  });

  it('uso indefinido é observação', () => {
    const p = planta([{ ambientes: [amb('x', 'outro', [0, 0, 3, 3])] }]);
    expect(roda(USO_INDEFINIDO, p)[0]!.nivel).toBe('observacao');
    expect(roda(USO_INDEFINIDO, planta([{ ambientes: [amb('x', 'sala', [0, 0, 3, 3])] }]))).toHaveLength(0);
  });
});

describe('luz e ar', () => {
  it('ambiente de permanência sem janela é grave', () => {
    const p = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 4, 4])] }]);
    const r = roda(SEM_JANELA, p);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('grave');
  });

  it('com janela passa', () => {
    const p = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 4, 4], 'p0', { janela: 2 })] }]);
    expect(roda(SEM_JANELA, p)).toHaveLength(0);
  });

  it('sem janela mas aberto em passagem larga para ambiente com janela: importante, não grave', () => {
    const p = planta([
      { ambientes: [amb('j', 'jantar', [0, 0, 3, 3]), amb('s', 'sala', [3, 0, 8, 4], 'p0', { janela: 3 })], conexoes: [ligacao('j', 's', 'aberta', 3)] },
    ]);
    expect(roda(SEM_JANELA, p)).toHaveLength(0);
    const r = roda(ILUMINACAO_INDIRETA, p);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.mensagem).toContain('Iluminação indireta');
  });

  it('abertura por porta comum não empresta luz', () => {
    const p = planta([
      { ambientes: [amb('q', 'quarto', [0, 0, 3, 3]), amb('s', 'sala', [3, 0, 8, 4], 'p0', { janela: 3 })], conexoes: [ligacao('q', 's', 'porta', 0.8)] },
    ]);
    expect(roda(SEM_JANELA, p)[0]!.nivel).toBe('grave');
  });

  it('banho sem janela é só observação; serviço sem janela é importante', () => {
    const p = planta([{ ambientes: [amb('b', 'banho', [0, 0, 2, 2.5]), amb('s', 'servico', [3, 0, 6, 2])] }]);
    const r = roda(SEM_JANELA, p);
    expect(r.find((x) => x.ambienteIds[0] === 'b')!.nivel).toBe('observacao');
    expect(r.find((x) => x.ambienteIds[0] === 's')!.nivel).toBe('importante');
  });

  it('razão de janela: 1 m² num quarto de 16 m² falha (importante); 2,4 m² passa', () => {
    const ruim = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 4, 4], 'p0', { janela: 1 })] }]);
    const bom = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 4, 4], 'p0', { janela: 2.4 })] }]);
    const r = roda(RAZAO_JANELA, ruim);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.medido).toBeCloseTo(1 / 16, 5);
    expect(roda(RAZAO_JANELA, bom)).toHaveLength(0);
  });

  it('transitório exige menos: 1,2 m² em 12 m² falha na cozinha e passa na área de serviço', () => {
    const p = planta([{ ambientes: [amb('c', 'cozinha', [0, 0, 4, 3], 'p0', { janela: 1.2 }), amb('s', 'servico', [5, 0, 9, 3], 'p0', { janela: 1.2 })] }]);
    expect(ids(RAZAO_JANELA, p)).toEqual(['c']);
  });
});

describe('privacidade', () => {
  const base = () => [amb('b', 'banho', [0, 0, 2, 3], 'p0', { janela: 0.5 }), amb('c', 'cozinha', [2, 0, 6, 3], 'p0', { janela: 2 }), amb('h', 'circulacao', [0, 3, 6, 4.2])];

  it('banho abrindo para cozinha é grave', () => {
    const p = planta([{ ambientes: base(), conexoes: [ligacao('b', 'c')] }]);
    const r = roda(BANHO_COZINHA_JANTAR, p);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('grave');
    expect(r[0]!.ambienteIds).toEqual(['b', 'c']);
  });

  it('banho abrindo para jantar é importante; para o corredor passa', () => {
    const j = planta([{ ambientes: [amb('l', 'lavabo', [0, 0, 1.2, 1.6]), amb('j', 'jantar', [1.2, 0, 5, 3])], conexoes: [ligacao('l', 'j')] }]);
    expect(roda(BANHO_COZINHA_JANTAR, j)[0]!.nivel).toBe('importante');
    const ok = planta([{ ambientes: base(), conexoes: [ligacao('b', 'h'), ligacao('c', 'h')] }]);
    expect(roda(BANHO_COZINHA_JANTAR, ok)).toHaveLength(0);
  });

  it('quarto só acessado por outro quarto é grave; com acesso próprio passa', () => {
    const qs = () => [amb('q1', 'quarto', [0, 0, 3, 3], 'p0', { janela: 2 }), amb('q2', 'quarto', [3, 0, 6, 3], 'p0', { janela: 2 }), amb('h', 'circulacao', [0, 3, 6, 4.2])];
    const ruim = planta([{ ambientes: qs(), conexoes: [ligacao('q1', 'h'), ligacao('q1', 'q2')] }]);
    const r = roda(QUARTO_PASSAGEM, ruim);
    expect(r).toHaveLength(1);
    expect(r[0]!.ambienteIds[0]).toBe('q2');
    const ok = planta([{ ambientes: qs(), conexoes: [ligacao('q1', 'h'), ligacao('q2', 'h'), ligacao('q1', 'q2')] }]);
    expect(roda(QUARTO_PASSAGEM, ok)).toHaveLength(0);
  });

  it('quarto acessado só pela cozinha é grave; banho privativo não conta como acesso', () => {
    const p = planta([
      { ambientes: [amb('q', 'quarto', [0, 0, 3, 3]), amb('c', 'cozinha', [3, 0, 6, 3]), amb('b', 'banho', [0, 3, 2, 5])], conexoes: [ligacao('q', 'c'), ligacao('q', 'b')] },
    ]);
    expect(roda(QUARTO_PASSAGEM, p)).toHaveLength(1);
    const so = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3, 3]), amb('b', 'banho', [0, 3, 2, 5])], conexoes: [ligacao('q', 'b'), ligacao('q', 'exterior')] }]);
    expect(roda(QUARTO_PASSAGEM, so)).toHaveLength(0);
  });

  it('serviço que só se liga à sala (sem saída externa) é importante; com saída externa ou pela cozinha passa', () => {
    const ruim = planta([{ ambientes: [amb('s', 'servico', [0, 0, 3, 2]), amb('sl', 'sala', [3, 0, 8, 4])], conexoes: [ligacao('s', 'sl')] }]);
    expect(roda(SERVICO_PELO_SOCIAL, ruim)).toHaveLength(1);
    const ext = planta([{ ambientes: [amb('s', 'servico', [0, 0, 3, 2]), amb('sl', 'sala', [3, 0, 8, 4])], conexoes: [ligacao('s', 'sl'), ligacao('s', 'exterior')] }]);
    expect(roda(SERVICO_PELO_SOCIAL, ext)).toHaveLength(0);
    const coz = planta([{ ambientes: [amb('s', 'servico', [0, 0, 3, 2]), amb('c', 'cozinha', [3, 0, 7, 3]), amb('sl', 'sala', [7, 0, 12, 4])], conexoes: [ligacao('s', 'c'), ligacao('c', 'sl')] }]);
    expect(roda(SERVICO_PELO_SOCIAL, coz)).toHaveLength(0);
  });

  it('entrada principal abrindo em quarto é grave; em hall passa', () => {
    const entrada = { aberturaId: 'e', ambienteId: 'q', pavimentoId: 'p0' };
    const ruim = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3, 3])] }], { entradaPrincipal: entrada });
    expect(roda(ENTRADA_INTIMA, ruim)[0]!.nivel).toBe('grave');
    const ok = planta([{ ambientes: [amb('q', 'circulacao', [0, 0, 3, 3])] }], { entradaPrincipal: entrada });
    expect(roda(ENTRADA_INTIMA, ok)).toHaveLength(0);
    expect(ENTRADA_INTIMA.aplica({ planta: planta([{ ambientes: [] }]), perfil: PERFIL_PADRAO })).toBe(false);
  });
});

describe('circulação', () => {
  it('proporção de circulação: 30 % falha; 8 % passa', () => {
    const ruim = planta([{ ambientes: [amb('a', 'sala', [0, 0, 5, 4]), amb('b', 'quarto', [5, 0, 9, 4]), amb('c', 'circulacao', [0, 4, 9, 8.5])] }]);
    const ok = planta([{ ambientes: [amb('a', 'sala', [0, 0, 6, 5]), amb('b', 'quarto', [6, 0, 10, 4]), amb('c', 'circulacao', [0, 5, 6, 6])] }]);
    expect(roda(RAZAO_CIRCULACAO, ruim)).toHaveLength(1);
    expect(roda(RAZAO_CIRCULACAO, ruim)[0]!.nivel).toBe('importante');
    expect(roda(RAZAO_CIRCULACAO, ok)).toHaveLength(0);
  });

  it('corredor de 0,7 m é grave; de 1,0 m passa; hall quadrado não é corredor', () => {
    const ruim = planta([{ ambientes: [amb('c', 'circulacao', [0, 0, 8, 0.7])] }]);
    const ok = planta([{ ambientes: [amb('c', 'circulacao', [0, 0, 8, 1])] }]);
    const hall = planta([{ ambientes: [amb('h', 'circulacao', [0, 0, 2, 2])] }]);
    expect(roda(CORREDOR_ESTREITO, ruim)[0]!.nivel).toBe('grave');
    expect(roda(CORREDOR_ESTREITO, ok)).toHaveLength(0);
    expect(roda(CORREDOR_ESTREITO, hall)).toHaveLength(0);
  });

  it('porta: 0,6 em quarto falha (importante); 0,8 passa; banho aceita 0,7', () => {
    const base = [amb('q', 'quarto', [0, 0, 3, 3]), amb('h', 'circulacao', [0, 3, 6, 4.2]), amb('b', 'banho', [3, 0, 5, 3])];
    const ruim = planta([{ ambientes: base, aberturas: [porta('d1', 'q', 'h', 0.6)] }]);
    const ok = planta([{ ambientes: base, aberturas: [porta('d1', 'q', 'h', 0.8), porta('d2', 'b', 'h', 0.7)] }]);
    const r = roda(PORTA_ESTREITA, ruim);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.elementoIds).toEqual(['d1']);
    expect(roda(PORTA_ESTREITA, ok)).toHaveLength(0);
  });

  it('porta: banho com 0,6 falha; falta pequena é observação', () => {
    const base = [amb('b', 'banho', [0, 0, 2, 3]), amb('h', 'circulacao', [0, 3, 6, 4.2]), amb('q', 'quarto', [2, 0, 5, 3])];
    expect(roda(PORTA_ESTREITA, planta([{ ambientes: base, aberturas: [porta('d', 'b', 'h', 0.6)] }]))).toHaveLength(1);
    const leve = roda(PORTA_ESTREITA, planta([{ ambientes: base, aberturas: [porta('d', 'q', 'h', 0.75)] }]));
    expect(leve[0]!.nivel).toBe('observacao');
  });

  it('porta de entrada exige o vão da entrada', () => {
    const base = [amb('h', 'circulacao', [0, 0, 3, 3])];
    const p = planta([{ ambientes: base, aberturas: [porta('e', 'exterior', 'h', 0.8)] }], { entradaPrincipal: { aberturaId: 'e', ambienteId: 'h', pavimentoId: 'p0' } });
    expect(roda(PORTA_ESTREITA, p)).toHaveLength(1);
  });
});

describe('verticais', () => {
  const comEscada = (e: { espelho: number; piso: number; largura: number }) =>
    planta([{ ambientes: [amb('a', 'sala', [0, 0, 5, 4])], escadas: [escada('e1', 'p0', 'p1', e)] }, { ambientes: [amb('b', 'quarto', [0, 0, 4, 4])] }]);

  it('conforto: 2e+p = 0,63 passa; 0,50 é grave; 0,69 é importante', () => {
    expect(roda(ESCADA_CONFORTO, comEscada({ espelho: 0.17, piso: 0.29, largura: 1 }))).toHaveLength(0);
    const curta = roda(ESCADA_CONFORTO, comEscada({ espelho: 0.165, piso: 0.175, largura: 1 }));
    expect(curta[0]!.nivel).toBe('grave');
    const longa = roda(ESCADA_CONFORTO, comEscada({ espelho: 0.17, piso: 0.35, largura: 1 }));
    expect(longa[0]!.nivel).toBe('importante');
  });

  it('espelho: 0,21 grave, 0,19 importante, 0,17 passa, 0,12 observação', () => {
    const nivel = (e: number) => roda(ESCADA_ESPELHO, comEscada({ espelho: e, piso: 0.28, largura: 1 }))[0]?.nivel;
    expect(nivel(0.21)).toBe('grave');
    expect(nivel(0.19)).toBe('importante');
    expect(nivel(0.17)).toBeUndefined();
    expect(nivel(0.12)).toBe('observacao');
  });

  it('piso: 0,2 grave, 0,25 importante, 0,28 passa', () => {
    const nivel = (t: number) => roda(ESCADA_PISO, comEscada({ espelho: 0.17, piso: t, largura: 1 }))[0]?.nivel;
    expect(nivel(0.2)).toBe('grave');
    expect(nivel(0.25)).toBe('importante');
    expect(nivel(0.28)).toBeUndefined();
  });

  it('largura: 0,7 grave, 0,85 importante, 1,2 passa', () => {
    const nivel = (l: number) => roda(ESCADA_LARGURA, comEscada({ espelho: 0.17, piso: 0.29, largura: l }))[0]?.nivel;
    expect(nivel(0.7)).toBe('grave');
    expect(nivel(0.85)).toBe('importante');
    expect(nivel(1.2)).toBeUndefined();
  });

  it('o perfil alto padrão pede escada mais larga e mais amena', () => {
    const p = comEscada({ espelho: 0.18, piso: 0.27, largura: 0.95 });
    expect(roda(ESCADA_LARGURA, p, PERFIL_PADRAO)).toHaveLength(0);
    expect(roda(ESCADA_LARGURA, p, PERFIL_ALTO_PADRAO)).toHaveLength(1);
    expect(roda(ESCADA_ESPELHO, p, PERFIL_ALTO_PADRAO)).toHaveLength(1);
  });

  it('prumada: banho em cima de quarto é importante e fala do desvio; em cima de banho passa', () => {
    const desalinhado = planta([
      { ambientes: [amb('q0', 'quarto', [0, 0, 4, 4])] },
      { ambientes: [amb('b1', 'banho', [0, 0, 2, 3])] },
    ]);
    const r = roda(PRUMADA, desalinhado);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.mensagem).toContain('não fica sobre área molhada do pavimento de baixo (embaixo: q0)');
    expect(r[0]!.mensagem).toContain('desvio de tubulação');
    expect(r[0]!.pavimentoId).toBe('p1');
    const alinhado = planta([
      { ambientes: [amb('b0', 'banho', [0, 0, 2, 3])] },
      { ambientes: [amb('b1', 'banho', [0.1, 0, 2.1, 3])] },
    ]);
    expect(roda(PRUMADA, alinhado)).toHaveLength(0);
  });

  it('pavimento superior com quartos e sem banho é importante; com banho passa', () => {
    const ruim = planta([
      { ambientes: [amb('b0', 'banho', [0, 0, 2, 3]), amb('s', 'sala', [2, 0, 8, 5])] },
      { ambientes: [amb('q1', 'quarto', [0, 0, 3, 3]), amb('q2', 'quarto', [3, 0, 6, 3])] },
    ]);
    const r = roda(BANHO_NO_PAVIMENTO, ruim);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.pavimentoId).toBe('p1');
    const ok = planta([
      { ambientes: [amb('b0', 'banho', [0, 0, 2, 3])] },
      { ambientes: [amb('q1', 'quarto', [0, 0, 3, 3]), amb('b1', 'banho', [3, 0, 5, 3])] },
    ]);
    expect(roda(BANHO_NO_PAVIMENTO, ok)).toHaveLength(0);
  });

  it('casa de um pavimento com quartos e sem banho é grave', () => {
    const p = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3, 3])] }]);
    expect(roda(BANHO_NO_PAVIMENTO, p)[0]!.nivel).toBe('grave');
  });

  it('dois pavimentos sem escada é grave; com escada passa', () => {
    const sem = planta([{ ambientes: [amb('a', 'sala', [0, 0, 4, 4])] }, { ambientes: [amb('b', 'quarto', [0, 0, 4, 4])] }]);
    expect(roda(SEM_ESCADA, sem)[0]!.nivel).toBe('grave');
    const com = planta([{ ambientes: [amb('a', 'sala', [0, 0, 4, 4])] }, { ambientes: [amb('b', 'quarto', [0, 0, 4, 4])] }], {
      ligacoes: [{ escadaId: 'e', deId: 'p0', paraId: 'p1', ambienteDe: null, ambientePara: null }],
    });
    expect(roda(SEM_ESCADA, com)).toHaveLength(0);
    expect(SEM_ESCADA.aplica({ planta: planta([{ ambientes: [amb('a', 'sala', [0, 0, 4, 4])] }]), perfil: PERFIL_PADRAO })).toBe(false);
  });
});
