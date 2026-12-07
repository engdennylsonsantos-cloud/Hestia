import { describe, expect, it } from 'vitest';
import { amb, paredeReta, planta } from './fabrica.ts';
import { PERFIL_PADRAO, type PerfilCritico } from './perfis.ts';
import type { Ambiente, ParedeResumo, PlantaAnalisavel, Regra } from './tipos.ts';
import { RAC_APOIO, RAC_CONTINUIDADE, RAC_DENTES, RAC_EIXOS, RAC_MODULO } from './regras/index.ts';

const roda = (r: Regra, p: PlantaAnalisavel, perfil: PerfilCritico = PERFIL_PADRAO) => (r.aplica({ planta: p, perfil }) ? r.verifica({ planta: p, perfil }) : []);
const um = (paredes: ParedeResumo[], ambientes: Ambiente[] = [amb('r', 'sala', [0, 0, 8, 5])]) => planta([{ ambientes, paredes }]);
const w = paredeReta;

describe('rac.dentes', () => {
  const lateral = w('l', [0, 0], [0, 3]);
  it('duas paredes quase alinhadas (8 cm): importante, com o deslocamento e a referência', () => {
    const r = roda(RAC_DENTES, um([w('A', [0, 0], [4, 0]), w('B', [4, 0.08], [8, 0.08]), lateral]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.medido).toBeCloseTo(0.08, 3);
    expect(r[0]!.sugestaoEstruturada).toMatchObject({ acao: 'alinhar_parede', parametros: { deslocamento: 0.08 } });
    expect(r[0]!.sugestao).toContain('Alinhar a parede');
  });
  it('mesma linha (1 cm), recuo de 25 cm ou paredes distantes entre si: nada', () => {
    expect(roda(RAC_DENTES, um([w('A', [0, 0], [4, 0]), w('B', [4, 0.005], [8, 0.005]), lateral]))).toHaveLength(0);
    expect(roda(RAC_DENTES, um([w('A', [0, 0], [4, 0]), w('B', [4, 0.25], [8, 0.25]), lateral]))).toHaveLength(0);
    expect(roda(RAC_DENTES, um([w('A', [0, 0], [3, 0]), w('B', [6, 0.08], [9, 0.08]), lateral]))).toHaveLength(0);
  });
});

describe('rac.continuidade', () => {
  const lat = w('l', [0, 0], [0, 3]);
  it('mesma linha interrompida por 0,40 m: observação com prolongamento; 0,80 m (passagem) ou parede cruzando: nada', () => {
    const r = roda(RAC_CONTINUIDADE, um([w('A', [0, 0], [3, 0]), w('B', [3.4, 0], [6, 0]), lat]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('observacao');
    expect(r[0]!.sugestaoEstruturada).toMatchObject({ acao: 'prolongar_parede', elementoId: 'A', parametros: { comprimento: 0.4 } });
    expect(roda(RAC_CONTINUIDADE, um([w('A', [0, 0], [3, 0]), w('B', [3.8, 0], [6, 0]), lat]))).toHaveLength(0);
    expect(roda(RAC_CONTINUIDADE, um([w('A', [0, 0], [3, 0]), w('B', [3.4, 0], [6, 0]), w('X', [3.2, 0], [3.2, 3])]))).toHaveLength(0);
  });
  const degraus = (n: number): ParedeResumo[] => {
    const ps: ParedeResumo[] = [w('v0', [0, 0], [0, 5]), w('v1', [8, 0.2], [8, 5]), w('t', [0, 5], [8, 5])];
    let x = 0;
    for (let k = 0; k < n; k++) {
      const y0 = k % 2 === 0 ? 0 : 0.2;
      const y1 = k % 2 === 0 ? 0.2 : 0;
      ps.push(w(`h${k}`, [x, y0], [x + 2, y0]), w(`j${k}`, [x + 2, y0], [x + 2, y1]));
      x += 2;
    }
    return ps;
  };
  it('fachada com 3 recuos de 20 cm: observação; com 1 recuo: nada', () => {
    // contorno em degraus: o vão entre os recuos é de fora para dentro, as salas ocupam o que está acima da fachada
    const sala = { ...amb('r', 'sala', [0, 0, 8, 5]), poligono: [[{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 0.2 }, { x: 4, y: 0.2 }, { x: 4, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 0.2 }, { x: 8, y: 0.2 }, { x: 8, y: 5 }, { x: 0, y: 5 }]] };
    const r = roda(RAC_CONTINUIDADE, um(degraus(4), [sala]));
    const recuos = r.filter((x) => x.medido === 3);
    expect(recuos).toHaveLength(1);
    expect(recuos[0]!.recomendado).toBe(2);
    expect(roda(RAC_CONTINUIDADE, um(degraus(2), [sala])).filter((x) => x.elementoIds.some((i) => i.startsWith('j')))).toHaveLength(0);
  });
});

describe('rac.apoio_pavimentos', () => {
  const base = [w('s', [0, 0], [6, 0]), w('o', [0, 0], [0, 4]), w('l', [6, 0], [6, 4])];
  const duas = (cima: ParedeResumo[]) => planta([{ ambientes: [amb('a', 'sala', [0, 0, 6, 4])], paredes: base }, { ambientes: [amb('b', 'quarto', [0, 0, 6, 4])], paredes: cima }]);
  it('paredes de cima sobre as de baixo: nada', () => {
    expect(roda(RAC_APOIO, duas([w('s2', [0, 0], [6, 0]), w('o2', [0, 0], [0, 4]), w('l2', [6, 0], [6, 4])]))).toHaveLength(0);
  });
  it('parede solta a 0,5 m de uma de baixo: importante, move 0,5 m; sem nenhuma por perto, pede viga', () => {
    const r = roda(RAC_APOIO, duas([w('s2', [0, 0], [6, 0]), w('o2', [0, 0], [0, 4]), w('x', [0, 0.5], [6, 0.5])]));
    expect(r).toHaveLength(1);
    expect(r[0]!.nivel).toBe('importante');
    expect(r[0]!.sugestaoEstruturada).toMatchObject({ acao: 'apoiar_parede', elementoId: 'x', parametros: { referenciaId: 's', deslocamento: 0.5 } });
    const viga = roda(RAC_APOIO, duas([w('s2', [0, 0], [6, 0]), w('o2', [0, 0], [0, 4]), w('x', [1, 2.2], [5, 2.2])]));
    expect(viga[0]!.sugestaoEstruturada!.parametros).toMatchObject({ viga: true });
  });
  it('parede de cima na mesma linha da de baixo, mas mais comprida: pede viga para o trecho sem apoio, sem "mover 0 m"', () => {
    const baixo = [w('s', [0, 0], [3, 0]), w('o', [0, 0], [0, 4]), w('l', [3, 0], [3, 4])];
    const p = planta([{ ambientes: [amb('a', 'sala', [0, 0, 3, 4])], paredes: baixo }, { ambientes: [amb('b', 'quarto', [0, 0, 6, 4])], paredes: [w('s2', [0, 0], [6, 0]), w('o2', [0, 0], [0, 4]), w('l2', [3, 0], [3, 4])] }]);
    const r = roda(RAC_APOIO, p);
    expect(r).toHaveLength(1);
    expect(r[0]!.sugestaoEstruturada!.parametros).toMatchObject({ viga: true });
    expect(r[0]!.medido!).toBeGreaterThan(2.8);
    expect(r[0]!.sugestao).toContain('viga de transição para os');
  });
  it('desvio de 8 cm ainda conta como apoiada', () => {
    expect(roda(RAC_APOIO, duas([w('s2', [0, 0.08], [6, 0.08]), w('o2', [0.06, 0], [0.06, 4]), w('l2', [6, 0], [6, 4])]))).toHaveLength(0);
  });
});

describe('rac.eixos_excesso e rac.modulo', () => {
  const quatro = [amb('a', 'sala', [0, 0, 4, 3]), amb('b', 'quarto', [4, 0, 8, 3]), amb('c', 'quarto', [0, 3, 4, 6]), amb('d', 'banho', [4, 3, 8, 6])];
  it('muitas linhas distintas para poucos ambientes: observação; poucas linhas: nada', () => {
    const solto = Array.from({ length: 10 }, (_, i) => [w(`h${i}`, [0, i * 0.37], [3, i * 0.37]), w(`v${i}`, [i * 0.41, 0], [i * 0.41, 3])]).flat();
    const r = roda(RAC_EIXOS, um(solto, quatro));
    expect(r).toHaveLength(1);
    expect(r[0]!.medido!).toBeGreaterThan(1.6);
    expect(r[0]!.sugestaoEstruturada!.acao).toBe('agrupar_eixos');
    const grade = [w('h0', [0, 0], [8, 0]), w('h1', [0, 3], [8, 3]), w('h2', [0, 6], [8, 6]), w('v0', [0, 0], [0, 6]), w('v1', [4, 0], [4, 6]), w('v2', [8, 0], [8, 6])];
    expect(roda(RAC_EIXOS, um(grade, quatro))).toHaveLength(0);
  });
  it('módulo desligado por padrão; ligado, aponta o eixo fora do módulo e quanto deslocar', () => {
    const paredes = [w('a', [0, 0], [4, 0]), w('b', [0, 3.07], [4, 3.07]), w('c', [0, 0], [0, 3])];
    expect(RAC_MODULO.aplica({ planta: um(paredes), perfil: PERFIL_PADRAO })).toBe(false);
    const perfil = { ...PERFIL_PADRAO, racionalidade: { ...PERFIL_PADRAO.racionalidade, modulo: 0.15 } };
    const r = roda(RAC_MODULO, um(paredes), perfil);
    expect(r).toHaveLength(1);
    expect(r[0]!.elementoIds).toEqual(['b']);
    expect(r[0]!.sugestaoEstruturada!.parametros).toMatchObject({ deslocamento: -0.07 });
  });
});
