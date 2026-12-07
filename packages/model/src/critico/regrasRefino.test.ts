import { describe, expect, it } from 'vitest';
import { PERFIL_PADRAO } from './perfis.ts';
import { amb, janelaExt, ligacao, movel, planta, porta } from './fabrica.ts';
import type { PlantaAnalisavel, Regra } from './tipos.ts';
import {
  BANHO_VISIVEL,
  CAMA_CASAL_ACESSO,
  CIRCULACAO_AO_REDOR,
  COZINHA_DISTANTE,
  GARAGEM_ISOLADA,
  HIERARQUIA_AREAS,
  MOBILIABILIDADE_QUARTO,
  MOVEL_BLOQUEIA_PORTA,
  PRUMADA,
  PROFUNDIDADE_LUZ,
  UNIDADE_SEM_ACESSO_COMUM,
} from './regras/index.ts';

const roda = (r: Regra, p: PlantaAnalisavel, perfil = PERFIL_PADRAO) => (r.aplica({ planta: p, perfil }) ? r.verifica({ planta: p, perfil }) : []);

describe('unidade sem acesso pela circulação comum', () => {
  const hall = amb('h', 'circulacao', [0, 0, 3, 10], 'p0', { comum: true, nome: 'Hall comum' });
  const unidadeA = [amb('sa', 'sala', [3, 0, 8, 4]), amb('qa', 'quarto', [3, 4, 8, 8]), amb('ka', 'cozinha', [8, 0, 11, 4])];
  const unidadeB = [amb('sb', 'sala', [-5, 0, 0, 4]), amb('qb', 'quarto', [-5, 4, 0, 8]), amb('kb', 'cozinha', [-8, 0, -5, 4])];

  it('unidade sem porta para o hall comum é grave; com porta passa', () => {
    const ruim = planta([{ ambientes: [hall, ...unidadeA, ...unidadeB], conexoes: [ligacao('sa', 'qa'), ligacao('sa', 'ka'), ligacao('sa', 'h'), ligacao('sb', 'qb'), ligacao('sb', 'kb')] }]);
    const r = roda(UNIDADE_SEM_ACESSO_COMUM, ruim);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('grave');
    expect(r[0]!.ambienteIds).toEqual(expect.arrayContaining(['sb', 'qb']));
    expect(r[0]!.mensagem).toContain('circulação comum');
    const ok = planta([{ ambientes: [hall, ...unidadeA, ...unidadeB], conexoes: [ligacao('sa', 'qa'), ligacao('sa', 'ka'), ligacao('sa', 'h'), ligacao('sb', 'qb'), ligacao('sb', 'kb'), ligacao('sb', 'h')] }]);
    expect(roda(UNIDADE_SEM_ACESSO_COMUM, ok)).toHaveLength(0);
  });

  it('duas unidades sem nenhum hall e sem saída para fora: grave, e o pavimento não tem circulação coletiva', () => {
    const p = planta([{ ambientes: [...unidadeA, ...unidadeB], conexoes: [ligacao('sa', 'qa'), ligacao('sa', 'ka'), ligacao('sb', 'qb'), ligacao('sb', 'kb')] }]);
    const r = roda(UNIDADE_SEM_ACESSO_COMUM, p);
    expect(r).toHaveLength(2);
    expect(r[0]!.mensagem).toContain('não tem hall nem circulação coletiva');
  });

  it('um quarto solto, sem cozinha, não é uma unidade: casa com a entrada só num quarto não dispara esta regra', () => {
    const p = planta([{ ambientes: [amb('q1', 'quarto', [0, 0, 3, 3]), amb('s', 'sala', [3, 0, 8, 4]), amb('k', 'cozinha', [8, 0, 11, 4])], conexoes: [ligacao('q1', 'exterior'), ligacao('s', 'k')] }]);
    expect(UNIDADE_SEM_ACESSO_COMUM.aplica({ planta: p, perfil: PERFIL_PADRAO })).toBe(false);
  });

  it('casas geminadas, cada uma com sua porta para a rua, não são acusadas; casa única não aplica', () => {
    const geminadas = planta([{ ambientes: [...unidadeA, ...unidadeB], conexoes: [ligacao('sa', 'qa'), ligacao('sa', 'ka'), ligacao('sb', 'qb'), ligacao('sb', 'kb'), ligacao('sa', 'exterior'), ligacao('sb', 'exterior')] }]);
    expect(roda(UNIDADE_SEM_ACESSO_COMUM, geminadas)).toHaveLength(0);
    const unica = planta([{ ambientes: unidadeA, conexoes: [ligacao('sa', 'qa'), ligacao('sa', 'ka')] }]);
    expect(UNIDADE_SEM_ACESSO_COMUM.aplica({ planta: unica, perfil: PERFIL_PADRAO })).toBe(false);
  });
});

describe('prumada: mensagem e abrandamento', () => {
  const sobre = (embaixo: ReturnType<typeof amb>[]) =>
    planta([{ ambientes: embaixo }, { ambientes: [amb('b1', 'banho', [0, 0, 2, 3], 'p1', { nome: 'Banho da suíte 3' })] }]);

  it('sobre um hall: observação, nomeia o ambiente de baixo e diz que exige desvio de tubulação', () => {
    const r = roda(PRUMADA, sobre([amb('h', 'circulacao', [0, 0, 4, 4], 'p0', { nome: 'Hall de entrada' })]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(r[0]!.mensagem).toBe('Banho da suíte 3 não fica sobre área molhada do pavimento de baixo (embaixo: Hall de entrada); exige desvio de tubulação.');
  });

  it('sobre garagem ou sem ambiente: tubulação aparente, observação, sem falar em desvio', () => {
    const g = roda(PRUMADA, sobre([amb('g', 'garagem', [0, 0, 6, 6], 'p0', { nome: 'Garagem' })]));
    expect(g[0]!.nivel).toBe('observacao');
    expect(g[0]!.mensagem).toContain('aparente');
    const nada = roda(PRUMADA, sobre([amb('s', 'sala', [10, 10, 14, 14])]));
    expect(nada[0]!.mensagem).toContain('embaixo não há ambiente fechado');
    expect(nada[0]!.nivel).toBe('observacao');
  });

  it('o pavimento mais baixo nunca é acusado (não há o que ficar por baixo)', () => {
    const p = planta([{ ambientes: [amb('b0', 'banho', [0, 0, 2, 3])] }]);
    expect(roda(PRUMADA, p)).toHaveLength(0);
  });
});

describe('luz: profundidade', () => {
  const sala = (prof: number) =>
    planta([{ ambientes: [amb('s', 'sala', [0, 0, 4, prof], 'p0', { janela: 2 })], aberturas: [janelaExt('j', 's', { x: 2, y: 0 }, { x: 0, y: -1 }, { peitoril: 1, altura: 1.2 })] }]);

  it('4 m de profundidade com janela até 2,2 m passa; 6 m é observação; 8 m é importante', () => {
    expect(roda(PROFUNDIDADE_LUZ, sala(4))).toHaveLength(0);
    const r6 = roda(PROFUNDIDADE_LUZ, sala(6));
    expect(r6).toHaveLength(1);
    expect(r6[0]!.nivel).toBe('observacao');
    expect(r6[0]!.mensagem).toContain('2,7 vezes a altura do topo da janela');
    expect(roda(PROFUNDIDADE_LUZ, sala(8))[0]!.nivel).toBe('importante');
  });

  it('janela também na parede oposta resolve (ventilação e luz cruzadas)', () => {
    const p = planta([
      {
        ambientes: [amb('s', 'sala', [0, 0, 4, 8], 'p0', { janela: 4 })],
        aberturas: [janelaExt('j1', 's', { x: 2, y: 0 }, { x: 0, y: -1 }), janelaExt('j2', 's', { x: 2, y: 8 }, { x: 0, y: 1 })],
      },
    ]);
    expect(roda(PROFUNDIDADE_LUZ, p)).toHaveLength(0);
  });
});

describe('hierarquia de áreas', () => {
  it('escritório e suíte secundária maiores que a suíte principal: observação', () => {
    const p = planta([
      {
        ambientes: [
          amb('m', 'quarto', [0, 0, 4, 3], 'p0', { principal: true, nome: 'Suíte master' }),
          amb('s2', 'quarto', [4, 0, 8, 4], 'p0', { nome: 'Suíte 2' }),
          amb('o', 'escritorio', [8, 0, 13, 4], 'p0', { nome: 'Home office' }),
          amb('q3', 'quarto', [13, 0, 16, 3], 'p0', { nome: 'Quarto 3' }),
        ],
      },
    ]);
    const r = roda(HIERARQUIA_AREAS, p);
    expect(r.map((x) => x.ambienteIds[0]).sort()).toEqual(['o', 's2']);
    expect(r.every((x) => x.nivel === 'observacao')).toBe(true);
  });

  it('suíte principal maior que as demais passa; sem suíte principal nomeada não aplica', () => {
    const ok = planta([{ ambientes: [amb('m', 'quarto', [0, 0, 5, 4], 'p0', { principal: true }), amb('s2', 'quarto', [5, 0, 8, 4])] }]);
    expect(roda(HIERARQUIA_AREAS, ok)).toHaveLength(0);
    const sem = planta([{ ambientes: [amb('a', 'quarto', [0, 0, 3, 4]), amb('b', 'quarto', [3, 0, 8, 4])] }]);
    expect(HIERARQUIA_AREAS.aplica({ planta: sem, perfil: PERFIL_PADRAO })).toBe(false);
  });
});

describe('garagem e cozinha', () => {
  it('garagem sem ligação interna é observação; com porta para a cozinha passa', () => {
    const base = [amb('g', 'garagem', [0, 0, 3, 6]), amb('k', 'cozinha', [3, 0, 7, 4])];
    const r = roda(GARAGEM_ISOLADA, planta([{ ambientes: base, conexoes: [ligacao('g', 'exterior')] }]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(roda(GARAGEM_ISOLADA, planta([{ ambientes: base, conexoes: [ligacao('g', 'k')] }]))).toHaveLength(0);
  });

  it('cozinha a 15 m da garagem, atravessando a sala: observação; ao lado da garagem passa', () => {
    const longe = planta([
      { ambientes: [amb('g', 'garagem', [0, 0, 6, 6]), amb('s', 'sala', [6, 0, 16, 6]), amb('k', 'cozinha', [16, 0, 20, 6])], conexoes: [ligacao('g', 's'), ligacao('s', 'k')] },
    ]);
    const r = roda(COZINHA_DISTANTE, longe);
    expect(r).toHaveLength(1);
    expect(r[0]!.mensagem).toContain('passando por s');
    const perto = planta([{ ambientes: [amb('g', 'garagem', [0, 0, 6, 6]), amb('k', 'cozinha', [6, 0, 10, 6])], conexoes: [ligacao('g', 'k')] }]);
    expect(roda(COZINHA_DISTANTE, perto)).toHaveLength(0);
  });
});

describe('banheiro à vista', () => {
  it('lavabo abrindo para a sala ou para a entrada principal é observação; para corredor passa', () => {
    const naSala = planta([{ ambientes: [amb('l', 'lavabo', [0, 0, 1.5, 2]), amb('s', 'sala', [1.5, 0, 8, 4])], conexoes: [ligacao('l', 's')] }]);
    expect(roda(BANHO_VISIVEL, naSala)).toHaveLength(1);
    const noCorredor = planta([{ ambientes: [amb('l', 'lavabo', [0, 0, 1.5, 2]), amb('c', 'circulacao', [1.5, 0, 8, 1.2])], conexoes: [ligacao('l', 'c')] }]);
    expect(roda(BANHO_VISIVEL, noCorredor)).toHaveLength(0);
    const naEntrada = planta(
      [{ ambientes: [amb('l', 'lavabo', [0, 0, 1.5, 2]), amb('h', 'circulacao', [1.5, 0, 5, 3], 'p0', { nome: 'Hall de entrada' })], conexoes: [ligacao('l', 'h')] }],
      { entradaPrincipal: { aberturaId: 'x', ambienteId: 'h', pavimentoId: 'p0' } },
    );
    const r = roda(BANHO_VISIVEL, naEntrada);
    expect(r).toHaveLength(1);
    expect(r[0]!.mensagem).toContain('entrada principal');
  });
});

describe('mobiliário', () => {
  const quarto = amb('q', 'quarto', [0, 0, 4, 4]);
  const portaGiro = (): ReturnType<typeof porta> => ({
    ...porta('d', 'q', 'c', 0.9),
    centro: { x: 2, y: 4 },
    u: { x: 1, y: 0 },
    n: { x: 0, y: 1 },
    espessuraParede: 0.1,
    giraPara: 'direita',
    ambienteQueRecebeFolha: 'q',
    varredura: [[{ x: 1.55, y: 4 }, { x: 2.45, y: 4 }, { x: 2.19, y: 3.36 }, { x: 1.55, y: 3.1 }]],
  });

  it('móvel dentro do arco da porta é importante; na passagem é grave; fora ou aéreo passa', () => {
    const arco = planta([{ ambientes: [quarto], aberturas: [portaGiro()], moveis: [movel('m', 'guarda_roupa', [1.7, 2.8, 2.3, 3.3], 'q', { nome: 'Guarda-roupa', altura: 2 })] }]);
    const r = roda(MOVEL_BLOQUEIA_PORTA, arco);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.mensagem).toContain('arco de giro');
    const passagem = planta([{ ambientes: [quarto], aberturas: [portaGiro()], moveis: [movel('m', 'cama', [1.2, 3.0, 2.6, 4], 'q')] }]);
    expect(roda(MOVEL_BLOQUEIA_PORTA, passagem)[0]!.nivel).toBe('grave');
    const longe = planta([{ ambientes: [quarto], aberturas: [portaGiro()], moveis: [movel('m', 'guarda_roupa', [0, 0, 1, 1], 'q')] }]);
    expect(roda(MOVEL_BLOQUEIA_PORTA, longe)).toHaveLength(0);
    const aereo = planta([{ ambientes: [quarto], aberturas: [portaGiro()], moveis: [movel('m', 'armario', [1.7, 2.8, 2.3, 3.3], 'q', { z: 1.5 })] }]);
    expect(roda(MOVEL_BLOQUEIA_PORTA, aereo)).toHaveLength(0);
  });

  it('mesa com 0,30 m de passagem é importante; 0,50 m é observação; encostada ou com 1 m passa', () => {
    const sala = amb('s', 'jantar', [0, 0, 3, 3]);
    const com = (x0: number) => planta([{ ambientes: [sala], moveis: [movel('mesa', 'mesa_jantar', [x0, 0.9, x0 + 1.4, 2.1], 's', { nome: 'Mesa' })] }]);
    expect(roda(CIRCULACAO_AO_REDOR, com(0.3))[0]!.nivel).toBe('importante');
    expect(roda(CIRCULACAO_AO_REDOR, com(0.5))[0]!.nivel).toBe('observacao');
    expect(roda(CIRCULACAO_AO_REDOR, com(0.8))).toHaveLength(0); // 0,8 à esquerda e 0,8 à direita
    const sozinhaEncostada = planta([{ ambientes: [amb('s', 'jantar', [0, 0, 1.6, 3])], moveis: [movel('mesa', 'mesa_jantar', [0.1, 0.9, 1.5, 2.1], 's')] }]);
    expect(roda(CIRCULACAO_AO_REDOR, sozinhaEncostada).length).toBeGreaterThan(0); // 0,1 dos dois lados é encostado, mas as pontas...
  });

  it('cama de casal: encostada em um lado é observação; sem acesso em nenhum é importante; livre passa', () => {
    const cama = (r: [number, number, number, number], sala: ReturnType<typeof amb>) => planta([{ ambientes: [sala], moveis: [movel('c', 'cama', r, sala.id, { nome: 'Cama de casal' })] }]);
    const q = amb('q', 'quarto', [0, 0, 4, 4]);
    expect(roda(CAMA_CASAL_ACESSO, cama([1.3, 1, 2.7, 2.9], q))).toHaveLength(0);
    const um = roda(CAMA_CASAL_ACESSO, cama([0, 1, 1.4, 2.9], q));
    expect(um).toHaveLength(1);
    expect(um[0]!.nivel).toBe('observacao');
    const estreito = amb('q', 'quarto', [0, 0, 1.7, 4]);
    const dois = roda(CAMA_CASAL_ACESSO, cama([0.15, 0, 1.55, 1.9], estreito));
    expect(dois[0]!.nivel).toBe('importante');
  });

  it('quarto sem espaço para cama de casal 1,40 × 1,90 com 0,60: importante', () => {
    const p = (r: [number, number, number, number]) => planta([{ ambientes: [amb('q', 'quarto', r)] }]);
    expect(roda(MOBILIABILIDADE_QUARTO, p([0, 0, 2.2, 2.2]))).toHaveLength(1);
    expect(roda(MOBILIABILIDADE_QUARTO, p([0, 0, 1.8, 3.5]))[0]!.nivel).toBe('importante');
    expect(roda(MOBILIABILIDADE_QUARTO, p([0, 0, 2, 3]))).toHaveLength(0);
    expect(roda(MOBILIABILIDADE_QUARTO, p([0, 0, 3, 3.5]))).toHaveLength(0);
  });
});
