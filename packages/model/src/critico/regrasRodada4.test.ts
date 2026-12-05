import { describe, expect, it } from 'vitest';
import { cardinal, descreveAbertura, descreveParede, deNome } from './descritor.ts';
import { amb, ligacao, paredeReta, planta, portaNaParede } from './fabrica.ts';
import { PERFIL_ALTO_PADRAO, PERFIL_PADRAO } from './perfis.ts';
import type { PlantaAnalisavel, Regra } from './tipos.ts';
import { AREA_EXCESSIVA, PORTA_ALINHAMENTO, PORTA_ARCOS, PORTA_CANTO, PORTA_DOBRADICA, RAC_APOIO, RAC_DENTES } from './regras/index.ts';

const roda = (r: Regra, p: PlantaAnalisavel) => (r.aplica({ planta: p, perfil: PERFIL_PADRAO }) ? r.verifica({ planta: p, perfil: PERFIL_PADRAO }) : []);
const w = paredeReta;

describe('descritor de elementos', () => {
  const pav = planta([{
    ambientes: [amb('c', 'cozinha', [0, 0, 4, 3], 'p0', { nome: 'Cozinha' }), amb('q', 'quarto', [4, 0, 8, 3], 'p0', { nome: 'Quarto' })],
    paredes: [w('n', [0, 3], [4, 3]), w('m', [4, 0], [4, 3]), w('s', [0, 0], [4, 0])],
    aberturas: [portaNaParede('d', w('m', [4, 0], [4, 3]), 1.5, 'q', 'c')],
  }]).pavimentos[0]!;
  it('descreve pela vizinhança e pela orientação, sem ids', () => {
    expect(descreveParede(pav, pav.paredes[0])).toBe('parede norte da Cozinha');
    expect(descreveParede(pav, pav.paredes[2])).toBe('parede sul da Cozinha');
    expect(descreveParede(pav, pav.paredes[1])).toBe('parede entre Cozinha e Quarto');
    expect(descreveAbertura(pav, pav.aberturas[0]!)).toBe('porta entre Cozinha e Quarto');
    expect(cardinal({ x: 0, y: 1 })).toBe('norte');
    expect(cardinal({ x: -1, y: 0 })).toBe('oeste');
    expect(deNome({ nome: 'Sala de estar', numero: '' })).toBe('da Sala de estar');
    expect(deNome({ nome: 'Quarto 1', numero: '' })).toBe('do Quarto 1');
  });
});

describe('textos sem ids internos', () => {
  const ps = [w('PAREDE-S1', [0, 0], [4, 0]), w('PAREDE-S2', [4, 0.08], [8, 0.08]), w('PAREDE-L', [0, 0], [0, 3])];
  it('dentes: descreve as paredes pelo ambiente e a orientação; o id só vai no campo estruturado', () => {
    const p = planta([{ ambientes: [amb('sala', 'sala', [0, 0.2, 8, 3], 'p0', { nome: 'Sala' })], paredes: ps }]);
    const r = roda(RAC_DENTES, p);
    expect(r).toHaveLength(1);
    expect(r[0]!.mensagem).not.toMatch(/PAREDE-/);
    expect(r[0]!.sugestao).not.toMatch(/PAREDE-/);
    expect(r[0]!.mensagem).toContain('parede sul da Sala');
    expect(JSON.stringify(r[0]!.sugestaoEstruturada)).toContain('PAREDE-S');
  });
  it('portas: nenhuma mensagem ou sugestão traz o id da porta', () => {
    const sala = amb('q', 'sala', [0, 0, 3, 3], 'p0', { nome: 'Sala' });
    const s = w('S', [0, 0], [3, 0]);
    const o = w('O', [0, 3], [0, 0]);
    const A = portaNaParede('PORTA-A', s, 0.6, 'q', 'exterior');
    const B = portaNaParede('PORTA-B', o, 2.4, 'q', 'exterior');
    const p = planta([{ ambientes: [sala], paredes: [s, o], aberturas: [A, B] }]);
    const achados = [PORTA_ARCOS, PORTA_CANTO, PORTA_DOBRADICA].flatMap((r) => roda(r, p));
    expect(achados.length).toBeGreaterThan(0);
    for (const a of achados) expect(`${a.mensagem} ${a.sugestao}`, a.regraId).not.toMatch(/PORTA-[AB]/);
    expect(roda(PORTA_ARCOS, p)[0]!.mensagem).toContain('porta de Sala para o exterior');
    expect(roda(PORTA_ARCOS, p)[0]!.mensagem).toMatch(/ao (sul|oeste|sudoeste)/);
  });
  it('alinhamento: portas descritas pelos ambientes que ligam', () => {
    const cor = { ...amb('c', 'circulacao', [0, 1, 6, 2.2], 'p0', { nome: 'Corredor' }), aberturaIds: ['A', 'B'] };
    const sul = w('s', [0, 1], [6, 1]);
    const norte = w('n', [6, 2.2], [0, 2.2]);
    const A = portaNaParede('A', sul, 2, 'c', 'q1');
    const B = portaNaParede('B', norte, 3.85, 'c', 'q2');
    const p = planta([{ ambientes: [cor, amb('q1', 'quarto', [0, 0, 6, 1], 'p0', { nome: 'Quarto 1' }), amb('q2', 'quarto', [0, 2.2, 6, 3.2], 'p0', { nome: 'Quarto 2' })], paredes: [sul, norte], aberturas: [A, B] }]);
    const r = roda(PORTA_ALINHAMENTO, p);
    expect(r).toHaveLength(1);
    expect(r[0]!.mensagem).toContain('Corredor');
    expect(r[0]!.mensagem).not.toMatch(/\b[AB]\b e a/);
  });
});

describe('rac.apoio_pavimentos: observação por padrão', () => {
  const base = [w('s', [0, 0], [8, 0]), w('o', [0, 0], [0, 4]), w('l', [8, 0], [8, 4])];
  const duas = (cima: ReturnType<typeof w>[]) => planta([
    { ambientes: [amb('a', 'sala', [0, 0, 8, 4], 'p0', { nome: 'Sala' })], paredes: base },
    { ambientes: [amb('b', 'quarto', [0, 0, 4, 4], 'p0', { nome: 'Quarto 1' }), amb('c', 'quarto', [4, 0, 8, 4], 'p0', { nome: 'Quarto 2' })], paredes: cima },
  ]);
  const fixas = [w('s2', [0, 0], [8, 0]), w('o2', [0, 0], [0, 4]), w('l2', [8, 0], [8, 4])];
  it('trecho interno de 1,5 m sem apoio: observação, "verifique viga de transição", sem id no texto', () => {
    const r = roda(RAC_APOIO, duas([...fixas, w('ID-X', [4, 1], [4, 2.5])]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(r[0]!.mensagem).toContain('verifique viga de transição');
    expect(r[0]!.mensagem).not.toContain('ID-X');
    expect(r[0]!.sugestaoEstruturada!.elementoId).toBe('ID-X');
  });
  it('trecho interno de 4 m: importante; parede externa com trecho curto: importante', () => {
    expect(roda(RAC_APOIO, duas([...fixas, w('x', [4, 0.5], [4, 4])]))[0]!.nivel).toBe('importante');
    // parede de fachada do pavimento de cima fora do alinhamento de baixo, 1 m de trecho solto
    const ext = [w('s2', [0, 0], [8, 0]), w('o2', [0, 0], [0, 4]), w('l2', [8, 0], [8, 4]), w('n2', [2, 4.5], [3.2, 4.5])];
    const comAmb = planta([
      { ambientes: [amb('a', 'sala', [0, 0, 8, 4], 'p0', { nome: 'Sala' })], paredes: base },
      { ambientes: [amb('b', 'quarto', [0, 0, 8, 4.5], 'p0', { nome: 'Quarto 1' })], paredes: ext },
    ]);
    const r = roda(RAC_APOIO, comAmb);
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.mensagem).toContain('parede externa');
  });
});

describe('dim.area_excessiva', () => {
  // o pavimento precisa ter 3 ambientes de permanência ligados entre si (senão é casa de um cômodo só e nada é desproporcional)
  const resto = [amb('cz', 'cozinha', [20, 0, 24, 3], 'p0', { nome: 'Cozinha' }), amb('sl', 'sala', [20, 3, 26, 8], 'p0', { nome: 'Sala' }), amb('q2', 'quarto', [26, 3, 30, 7], 'p0', { nome: 'Quarto 2' })];
  const pav = (ambs: ReturnType<typeof amb>[], con: ReturnType<typeof ligacao>[] = []) =>
    planta([{ ambientes: [...ambs, ...resto], conexoes: [...con, ligacao(ambs[0]!.id, 'sl'), ligacao('sl', 'cz'), ligacao('sl', 'q2')] }]);
  it('banho de 11 m² (3 vezes o recomendado): observação com redistribuição estruturada', () => {
    const r = roda(AREA_EXCESSIVA, pav([amb('b', 'banho', [0, 0, 4, 2.75], 'p0', { nome: 'Banho' })]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(r[0]!.medido).toBeCloseTo(11, 2);
    expect(r[0]!.recomendado).toBeCloseTo(9, 2);
    expect(r[0]!.sugestaoEstruturada).toMatchObject({ acao: 'redistribuir_area', elementoId: 'b', parametros: { excesso: 2, alvo: 9 } });
    expect(r[0]!.mensagem).toContain('banheiro');
  });
  it('banho de 8 m² ligado a um quarto de 5,5 m²: maior que o quarto que atende', () => {
    const r = roda(AREA_EXCESSIVA, pav([amb('b', 'banho', [0, 0, 2, 4], 'p0', { nome: 'Banho' }), amb('q', 'quarto', [2, 0, 4.2, 2.5], 'p0', { nome: 'Quarto' })], [ligacao('q', 'b')]));
    expect(r).toHaveLength(1);
    expect(r[0]!.mensagem).toContain('o quarto que ele atende');
  });
  it('margem mínima: 9,07 m² contra 9,00 m², ou banho 8 m² contra quarto de 7,5 m², não são apontados', () => {
    expect(roda(AREA_EXCESSIVA, pav([amb('b', 'banho', [0, 0, 3.02, 3.005], 'p0', { nome: 'Banho' })]))).toHaveLength(0);
    expect(roda(AREA_EXCESSIVA, pav([amb('b', 'banho', [0, 0, 2, 4], 'p0', { nome: 'Banho' }), amb('q', 'quarto', [2, 0, 5, 2.5], 'p0', { nome: 'Quarto' })], [ligacao('q', 'b')]))).toHaveLength(0);
  });
  it('perfil alto padrão: banho de suíte de 9 m² e escritório de 34 m² são normais', () => {
    const p = pav([amb('b', 'banho', [0, 0, 3, 3], 'p0', { nome: 'Banho da suíte' }), amb('e', 'escritorio', [0, 3, 8, 7.25], 'p0', { nome: 'Escritório' })], [ligacao('e', 'b')]);
    expect(PERFIL_ALTO_PADRAO.id).toBe('residencial-alto-padrao');
    expect(AREA_EXCESSIVA.verifica({ planta: p, perfil: PERFIL_ALTO_PADRAO })).toHaveLength(0);
  });
  it('casa de um cômodo só ou com até 2 ambientes de permanência: ignora', () => {
    const sala = amb('s', 'sala', [0, 0, 10, 8], 'p0', { nome: 'Sala' });
    expect(roda(AREA_EXCESSIVA, planta([{ ambientes: [sala], conexoes: [] }]))).toHaveLength(0);
    expect(roda(AREA_EXCESSIVA, planta([{ ambientes: [sala, amb('q', 'quarto', [10, 0, 13, 3], 'p0', { nome: 'Quarto' })], conexoes: [ligacao('s', 'q')] }]))).toHaveLength(0);
  });
  it('uso com acento nos textos: serviço e escritório', () => {
    const r = roda(AREA_EXCESSIVA, pav([amb('l', 'servico', [0, 0, 5, 4], 'p0', { nome: 'Área' })]));
    expect(r[0]!.mensagem).toContain('serviço');
    const r2 = roda(AREA_EXCESSIVA, pav([amb('e', 'escritorio', [0, 0, 8, 7], 'p0', { nome: 'Sala de trabalho' })]));
    expect(r2[0]!.mensagem).toContain('escritório');
  });
  it('banho de 4 m² e quarto de 12 m²: nada; hall de 20 m² numa casa de 78 m²: observação', () => {
    expect(roda(AREA_EXCESSIVA, pav([amb('b', 'banho', [0, 0, 2, 2], 'p0', { nome: 'Banho' }), amb('q', 'quarto', [2, 0, 6, 3], 'p0', { nome: 'Quarto' })], [ligacao('q', 'b')]))).toHaveLength(0);
    const r = roda(AREA_EXCESSIVA, pav([amb('h', 'circulacao', [0, 0, 10, 2], 'p0', { nome: 'Hall' })]));
    expect(r.filter((x) => x.mensagem.includes('circulação'))).toHaveLength(1);
  });
});
