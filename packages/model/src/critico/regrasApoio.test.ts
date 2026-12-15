import { describe, expect, it } from 'vitest';
import { PERFIL_PADRAO, type PerfilCritico } from './perfis.ts';
import { amb, laje, paredeReta, planta } from './fabrica.ts';
import type { PlantaAnalisavel } from './tipos.ts';
import { RAC_APOIO } from './regras/index.ts';

const roda = (p: PlantaAnalisavel, perfil: PerfilCritico = PERFIL_PADRAO) => (RAC_APOIO.aplica({ planta: p, perfil }) ? RAC_APOIO.verifica({ planta: p, perfil }) : []);
const w = paredeReta;

describe('rac.apoio_pavimentos com laje, viga e balanço', () => {
  const baixo = {
    ambientes: [amb('a', 'sala', [0, 0, 4, 4])],
    paredes: [w('s', [0, 0], [4, 0]), w('o', [0, 0], [0, 4]), w('l', [4, 0], [4, 4])],
  };
  const cima = (extra: ReturnType<typeof w>[], lajes: PlantaAnalisavel['pavimentos'][number]['lajes'] = [], vigas: PlantaAnalisavel['pavimentos'][number]['vigas'] = []) =>
    planta([
      baixo,
      {
        ambientes: [amb('b', 'quarto', [0, 0, 8, 4])],
        paredes: [w('s2', [0, 0], [4, 0]), w('o2', [0, 0], [0, 4]), w('l2', [4, 0], [4, 4]), ...extra],
        lajes,
        vigas,
      },
    ]);

  it('parede solta sem laje nem viga continua sendo apontada', () => {
    const r = roda(cima([w('x', [2, 1], [2, 3])]));
    expect(r).toHaveLength(1);
    expect(r[0]!.elementoIds[0]).toBe('x');
  });

  it('parede de cima sobre laje do pavimento é apoiada e não gera aviso', () => {
    expect(roda(cima([w('x', [2, 1], [2, 3])], [laje('L', [0, 0, 8, 4])]))).toHaveLength(0);
  });

  it('viga de apoio alinha a parede de cima e tira o aviso, mesmo sem laje', () => {
    const noNivelDeBaixo = planta([
      { ...baixo, vigas: [w('vg', [2, 0], [2, 4], 0.15)] },
      { ambientes: [amb('b', 'quarto', [0, 0, 8, 4])], paredes: [w('s2', [0, 0], [4, 0]), w('o2', [0, 0], [0, 4]), w('l2', [4, 0], [4, 4]), w('x', [2, 1], [2, 3])] },
    ]);
    expect(roda(noNivelDeBaixo)).toHaveLength(0);
    expect(roda(cima([w('x', [2, 1], [2, 3])], [], [w('vg', [0, 2], [8, 2], 0.15)]))).toHaveLength(1);
  });

  it('laje em balanço além do limite configurável ainda gera aviso; dentro do limite passa', () => {
    const p = cima([w('x', [6, 1], [6, 3])], [laje('L', [0, 0, 8, 4])]);
    const fora = roda(p);
    expect(fora).toHaveLength(1);
    expect(fora[0]!.elementoIds[0]).toBe('x');
    const perfil = { ...PERFIL_PADRAO, racionalidade: { ...PERFIL_PADRAO.racionalidade, apoioBalancoMax: 2.5 } };
    expect(roda(p, perfil)).toHaveLength(0);
  });
});
