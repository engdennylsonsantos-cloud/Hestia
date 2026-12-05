import { describe, expect, it } from 'vitest';
import { DEFAULT_OPENING_TYPES, ProjectStore, conflitosDaEsquadria, createEmptyProject, makeWall, type Opening, type Project } from './index.ts';

/** Projeto novo com o nível padrão (lv_0) e uma parede reta de `comprimento` metros no eixo +x. */
function parede(comprimento = 6, id = 'w1'): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  s.exec({ type: 'addWall', wall: makeWall({ id, typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: comprimento, y: 0 } }) });
  return s;
}

function abre(s: ProjectStore, id: string, typeId: string, hostId: string, offset: number, flips: { hand?: boolean; facing?: boolean } = {}): void {
  const o: Opening = {
    id,
    kind: typeId.includes('_j') || typeId.startsWith('ot_j') ? 'window' : 'door',
    typeId,
    hostId,
    offset,
    flipHand: flips.hand ?? false,
    flipFacing: flips.facing ?? false,
    sillOverride: null,
    mark: '',
  };
  s.exec({ type: 'addOpening', opening: o });
}

/** Sala 6 × 6 m com as quatro paredes no nível lv_0 (a parede sul é a hospedeira do teste de varredura). */
function salaSeis(): ProjectStore {
  const s = new ProjectStore(createEmptyProject());
  const p = (id: string, a: { x: number; y: number }, b: { x: number; y: number }): void => {
    s.exec({ type: 'addWall', wall: makeWall({ id, typeId: 'wt_alv14', levelId: 'lv_0', a, b }) });
  };
  p('w_sul', { x: 0, y: 0 }, { x: 6, y: 0 });
  p('w_leste', { x: 6, y: 0 }, { x: 6, y: 6 });
  p('w_norte', { x: 6, y: 6 }, { x: 0, y: 6 });
  p('w_oeste', { x: 0, y: 6 }, { x: 0, y: 0 });
  return s;
}

/** Parede reta paralela à hospedeira, a `y` metros (é a parede que a folha aberta encontra pela frente). */
function paredeEmFrente(s: ProjectStore, y: number, comprimento = 6, id = 'w_frente'): void {
  s.exec({ type: 'addWall', wall: makeWall({ id, typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y }, b: { x: comprimento, y } }) });
}

const tipos = (p: Project, id = 'o1'): string[] => conflitosDaEsquadria(p, id).map((c) => c.tipo);

describe('conflitosDaEsquadria: fechada', () => {
  it('porta de giro no meio de uma parede livre: sem conflito', () => {
    const s = parede(6);
    abre(s, 'o1', 'ot_p90', 'w1', 3);
    expect(conflitosDaEsquadria(s.project, 'o1')).toEqual([]);
  });

  it('porta encostada no fim da parede, passando do fim: vao-fora-da-parede', () => {
    const s = parede(2);
    abre(s, 'o1', 'ot_p80', 'w1', 1.6);
    // Alarga o tipo depois de inserir (o comando de inserção não deixa o vão passar do fim).
    s.exec({ type: 'upsertOpeningType', openingType: { ...s.project.openingTypes.ot_p80!, width: 1 } });
    expect(tipos(s.project)).toContain('vao-fora-da-parede');
  });

  it('porta no canto entrando na espessura da parede perpendicular: vao-invade-parede', () => {
    const s = parede(2);
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 2, y: 0 }, b: { x: 2, y: 3 } }) });
    abre(s, 'o1', 'ot_p90', 'w1', 1.5);
    expect(tipos(s.project)).toContain('vao-invade-parede');
  });
});

describe('conflitosDaEsquadria: giro', () => {
  it('porta de giro a 20 cm de uma parede à frente, abrindo para ela: giro-bate-parede', () => {
    const s = parede(6);
    paredeEmFrente(s, 0.2);
    abre(s, 'o1', 'ot_p90', 'w1', 3);
    const c = conflitosDaEsquadria(s.project, 'o1');
    expect(c.map((x) => x.tipo)).toContain('giro-bate-parede');
    expect(c.find((x) => x.tipo === 'giro-bate-parede')!.elementoId).toBe('w_frente');
  });

  it('a mesma porta abrindo para o outro lado: sem conflito', () => {
    const s = parede(6);
    paredeEmFrente(s, 0.2);
    abre(s, 'o1', 'ot_p90', 'w1', 3, { facing: true });
    expect(conflitosDaEsquadria(s.project, 'o1')).toEqual([]);
  });

  it('duas portas de giro frente a frente com as folhas se cruzando: giro-bate-esquadria', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w1', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 6, y: 0 } }) });
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w2', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 6, y: 1.2 }, b: { x: 0, y: 1.2 } }) });
    abre(s, 'o1', 'ot_p90', 'w1', 3);
    abre(s, 'o2', 'ot_p90', 'w2', 3);
    const c = conflitosDaEsquadria(s.project, 'o1');
    expect(c.map((x) => x.tipo)).toContain('giro-bate-esquadria');
    expect(c.find((x) => x.tipo === 'giro-bate-esquadria')!.elementoId).toBe('o2');
  });

  it('janela de abrir para dentro com parede à frente perto: giro-bate-parede', () => {
    const s = parede(6);
    paredeEmFrente(s, 0.2);
    abre(s, 'o1', 'ot_ja120', 'w1', 3);
    expect(tipos(s.project)).toContain('giro-bate-parede');
  });
});

describe('conflitosDaEsquadria: correr e embutir', () => {
  it('porta de embutir em parede curta demais: correr-sem-espaco', () => {
    const s = parede(1.2);
    abre(s, 'o1', 'ot_pe80', 'w1', 0.6);
    expect(tipos(s.project)).toContain('correr-sem-espaco');
  });

  it('porta de correr com parede perpendicular no percurso: correr-sem-espaco', () => {
    const s = parede(6);
    s.exec({ type: 'addWall', wall: makeWall({ id: 'w_perp', typeId: 'wt_alv14', levelId: 'lv_0', a: { x: 4.5, y: 0 }, b: { x: 4.5, y: 3 } }) });
    abre(s, 'o1', 'ot_pc160', 'w1', 3, { hand: true });
    const c = conflitosDaEsquadria(s.project, 'o1');
    expect(c.map((x) => x.tipo)).toContain('correr-sem-espaco');
    expect(c.find((x) => x.tipo === 'correr-sem-espaco')!.elementoId).toBe('w_perp');
  });
});

describe('conflitosDaEsquadria: catálogo', () => {
  it('nenhum tipo de porta/janela do catálogo conflita sozinho no meio de uma parede de 6 m', () => {
    const falhas: string[] = [];
    for (const tipo of DEFAULT_OPENING_TYPES) {
      const s = salaSeis();
      s.exec({
        type: 'addOpening',
        opening: { id: 'o1', kind: tipo.kind, typeId: tipo.id, hostId: 'w_sul', offset: 3, flipHand: false, flipFacing: false, sillOverride: null, mark: '' },
      });
      const c = conflitosDaEsquadria(s.project, 'o1');
      if (c.length > 0) falhas.push(`${tipo.id}: ${c.map((x) => `${x.tipo}${x.elementoId ? ` (${x.elementoId})` : ''}`).join(', ')}`);
    }
    expect(falhas).toEqual([]);
  });
});
