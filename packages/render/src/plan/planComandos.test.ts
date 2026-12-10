import { efeitosDoFiltro } from '@hestia/engine';
import { applyCommand, createEmptyProject, familiaDaBiblioteca, type Command, type Component, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { componentsPlanOps } from './planComponents.ts';
import { linhasDeComandoNaPlanta } from './planComandos.ts';
import type { PlanTheme } from './types.ts';

/*
 * Ficha M56: linha interruptor → luminária como camada fixa da planta. A visibilidade recebida é a mesma da planta
 * (Hide in View + tom da disciplina + filtro de sistemas); a cor vem do circuito da luminária, com cinza de reserva.
 */

const aplicar = (p: Project, c: Command): Project => {
  const q = structuredClone(p);
  applyCommand(q, c);
  return q;
};
const tema = { bg: '#ffffff', ink: '#111111', inkSoft: '#555555' } as unknown as PlanTheme;
const comp = (id: string, familyId: string, x: number, y: number, levelId = 'lv_0'): Omit<Component, 'order'> => ({ id, kind: 'component', familyId, typeId: null, levelId, x, y, z: 0, rotation: 0, mirrored: false, mark: id });
const COR_CINZA = '#555555';

function projeto(): Project {
  let p = createEmptyProject('t');
  for (const id of ['fam_interruptor_simples', 'fam_luminaria_spot_embutido']) p = aplicar(p, { type: 'upsertFamily', family: structuredClone(familiaDaBiblioteca(id)!) });
  p = aplicar(p, { type: 'addComponent', component: comp('i1', 'fam_interruptor_simples', 0, 0) });
  p = aplicar(p, { type: 'addComponent', component: comp('l1', 'fam_luminaria_spot_embutido', 3, 0) });
  p = aplicar(p, { type: 'addComandoEletrico', comando: { id: 'cmd1', interruptorId: 'i1', luminariaIds: ['l1'], tipo: 'simples' } });
  return p;
}

describe('linhas de comando na planta (M56)', () => {
  it('comando simples vira uma linha tracejada do interruptor à luminária, no cinza de reserva sem circuito', () => {
    const linhas = linhasDeComandoNaPlanta(projeto(), 'lv_0', undefined, COR_CINZA);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ closed: false, color: COR_CINZA, alpha: 0.9, dash: [4, 2], role: 'comando' });
    expect(linhas[0]!.pts).toEqual([{ x: 0, y: 0 }, { x: 3, y: 0 }]);
  });

  it('a cor é a do circuito da luminária quando ela tem circuito', () => {
    let p = projeto();
    p = aplicar(p, { type: 'addCircuitoEletrico', circuito: { id: 'c1', nome: 'C1', tipo: 'iluminacao', tensao: 127, cor: '#2f9e44', pontos: [{ componenteId: 'l1', potenciaVA: 60 }] } });
    const linhas = linhasDeComandoNaPlanta(p, 'lv_0', undefined, COR_CINZA);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]!.color).toBe('#2f9e44');
  });

  it('comando paralelo liga cada interruptor a cada luminária', () => {
    let p = projeto();
    p = aplicar(p, { type: 'addComponent', component: comp('i2', 'fam_interruptor_simples', 0, 4) });
    p = aplicar(p, { type: 'updateComandoEletrico', id: 'cmd1', patch: { tipo: 'paralelo', interruptoresExtras: ['i2'] } });
    const linhas = linhasDeComandoNaPlanta(p, 'lv_0', undefined, COR_CINZA);
    expect(linhas).toHaveLength(2);
    expect(linhas.map((l) => l.pts[0])).toEqual([{ x: 0, y: 0 }, { x: 0, y: 4 }]);
    expect(linhas.every((l) => l.pts[1]!.x === 3 && l.pts[1]!.y === 0)).toBe(true);
  });

  it('interruptor ou luminária ocultos (Hide in View, tom da disciplina ou filtro de sistemas) não geram linha', () => {
    const p = projeto();
    expect(linhasDeComandoNaPlanta(p, 'lv_0', new Set(['i1']), COR_CINZA)).toEqual([]);
    expect(linhasDeComandoNaPlanta(p, 'lv_0', new Set(['l1']), COR_CINZA)).toEqual([]);
    // O filtro de sistemas que oculta o circuito da luminária chega à camada pelo mesmo conjunto da vista.
    const p2 = aplicar(p, { type: 'addCircuitoEletrico', circuito: { id: 'c1', nome: 'C1', tipo: 'iluminacao', tensao: 127, cor: '#2f9e44', pontos: [{ componenteId: 'l1', potenciaVA: 60 }] } });
    const semLuminaria = efeitosDoFiltro(p2, { 'circuito:c1': { oculto: true } });
    expect(semLuminaria.ocultos.has('l1')).toBe(true);
    expect(linhasDeComandoNaPlanta(p2, 'lv_0', semLuminaria.ocultos, COR_CINZA)).toEqual([]);
  });

  it('comando de outro pavimento não aparece', () => {
    expect(linhasDeComandoNaPlanta(projeto(), 'outro', undefined, COR_CINZA)).toEqual([]);
  });

  it('entra na geometria dos componentes da planta e some com a ponta oculta', () => {
    const p = projeto();
    const visivel = componentsPlanOps(p, 'lv_0', tema, undefined);
    expect(visivel.strokes.some((s) => s.role === 'comando')).toBe(true);
    const oculto = componentsPlanOps(p, 'lv_0', tema, new Set(['l1']));
    expect(oculto.strokes.some((s) => s.role === 'comando')).toBe(false);
  });

  it('comando vazio some junto com o comando (a linha também)', () => {
    let p = projeto();
    p = aplicar(p, { type: 'removeComandoEletrico', id: 'cmd1' });
    expect(linhasDeComandoNaPlanta(p, 'lv_0', undefined, COR_CINZA)).toEqual([]);
  });
});
