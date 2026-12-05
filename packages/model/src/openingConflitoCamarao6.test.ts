import { describe, expect, it } from 'vitest';
import { conflitosDaEsquadria, createEmptyProject, makeWall, movimentoDaEsquadria, ProjectStore, type Opening, type OpeningType } from './index.ts';

const base = createEmptyProject().openingTypes.ot_pd120!;
const camarao6: OpeningType = {
  ...base,
  id: 'ot_camarao6_teste',
  name: 'Porta camarão 6 folhas 240 x 210',
  width: 2.4,
  leaves: 6,
};

function cena(comParedeEmFrente = false): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'upsertOpeningType', openingType: camarao6 });
  s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 8, y: 0 } }) });
  if (comParedeEmFrente) {
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0.2 }, b: { x: 8, y: 0.2 } }) });
  }
  const o: Opening = {
    id: 'v',
    kind: 'door',
    typeId: camarao6.id,
    hostId: 'w1',
    offset: 4,
    flipHand: false,
    flipFacing: false,
    sillOverride: null,
    mark: '',
  };
  s.exec({ type: 'addOpening', opening: o });
  return s;
}

describe('conflito da camarão de 6 folhas', () => {
  it('considera os 3 pares dobrados no giro: um setor por par, raio = uma folha (0,40 m)', () => {
    const s = cena();
    const p = s.project;
    const mov = movimentoDaEsquadria(p, p.elements.v as Opening, p.openingTypes[camarao6.id]!);
    expect(mov.tipo).toBe('giro');
    expect(mov.setores).toHaveLength(3);
    for (const setor of mov.setores) {
      expect(setor.raio).toBeCloseTo(0.4, 9);
      expect(Math.abs(setor.varredura)).toBeGreaterThan(0);
    }
  });

  it('o giro de um par bate numa parede a 20 cm à frente', () => {
    const s = cena(true);
    const c = conflitosDaEsquadria(s.project, 'v');
    expect(c.map((x) => x.tipo)).toContain('giro-bate-parede');
    expect(c.find((x) => x.tipo === 'giro-bate-parede')!.elementoId).toBe('w2');
  });

  it('sem a parede à frente, a camarão de 6 folhas no meio do vão não tem conflito', () => {
    expect(conflitosDaEsquadria(cena().project, 'v')).toEqual([]);
  });
});
