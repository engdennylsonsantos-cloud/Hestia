import { applyCommand, createEmptyProject, planTonesOf, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { FILTRO_POR_DISCIPLINA, nomeDaPlantaDaDisciplina, planejarPlantaDaDisciplina, plantaExistente, type DisciplinaDoBotao } from './plantaDaDisciplina.ts';

/* Ficha M61: planta da disciplina em 1 clique (planejamento puro; o clique em si é coberto pelo roteiro de navegador). */

function aplicar(p: Project, d: DisciplinaDoBotao, id: string): ReturnType<typeof planejarPlantaDaDisciplina> {
  const plano = planejarPlantaDaDisciplina(p, p.levels[0]!.id, d, id);
  for (const plan of plano?.novas ?? []) applyCommand(p, { type: 'addPlanView', plan });
  return plano;
}

describe('planta da disciplina', () => {
  it('cria "<Pavimento> - <Disciplina>" com a disciplina e o filtro de sistemas de cada botão', () => {
    const p = createEmptyProject('t');
    const nivel = p.levels[0]!.name;
    for (const [d, nome] of [['hidrossanitario', 'Hidrossanitário'], ['eletrico', 'Elétrico'], ['hvac', 'HVAC']] as const) {
      const plano = aplicar(p, d, `pv_${d}`);
      expect(plano).toMatchObject({ criada: true, nome: `${nivel} - ${nome}`, plantaId: `pv_${d}` });
      const planta = p.planViews!.find((v) => v.id === `pv_${d}`)!;
      expect(planta.discipline).toBe(d);
      expect(planta.sistemas).toEqual(FILTRO_POR_DISCIPLINA[d]);
    }
  });

  it('Hidrossanitário esconde a elétrica; Elétrico esconde a hidráulica e o incêndio', () => {
    expect(FILTRO_POR_DISCIPLINA.hidrossanitario['dominio:eletrica_forca']?.oculto).toBe(true);
    expect(FILTRO_POR_DISCIPLINA.hidrossanitario['dominio:eletroduto']?.oculto).toBe(true);
    expect(FILTRO_POR_DISCIPLINA.hidrossanitario['dominio:eletrocalha']?.oculto).toBe(true);
    expect(FILTRO_POR_DISCIPLINA.hidrossanitario['dominio:incendio']).toBeUndefined();
    for (const d of ['agua_fria', 'agua_quente', 'esgoto', 'ventilacao', 'pluvial', 'gas', 'incendio']) expect(FILTRO_POR_DISCIPLINA.eletrico[`dominio:${d}`]?.oculto).toBe(true);
    expect(FILTRO_POR_DISCIPLINA.eletrico['dominio:eletrica_forca']).toBeUndefined();
  });

  it('tons: a disciplina da planta normal, a arquitetura em meio-tom', () => {
    const p = createEmptyProject('t');
    aplicar(p, 'hidrossanitario', 'pv_h');
    aplicar(p, 'eletrico', 'pv_e');
    const h = planTonesOf(p.planViews!.find((v) => v.id === 'pv_h'));
    expect(h.hidrossanitario).toBe('normal');
    expect(h.arquitetura).toBe('halftone');
    expect(h.eletrico).toBe('hidden');
    const e = planTonesOf(p.planViews!.find((v) => v.id === 'pv_e'));
    expect(e.eletrico).toBe('normal');
    expect(e.arquitetura).toBe('halftone');
  });

  it('repetir o clique reabre a planta e não cria outra', () => {
    const p = createEmptyProject('t');
    aplicar(p, 'hidrossanitario', 'pv_h');
    const de_novo = aplicar(p, 'hidrossanitario', 'outro');
    expect(de_novo).toMatchObject({ criada: false, plantaId: 'pv_h', novas: [] });
    expect(p.planViews).toHaveLength(1);
    expect(plantaExistente(p, p.levels[0]!.id, 'hidrossanitario')?.id).toBe('pv_h');
  });

  it('Incêndio é a planta hidrossanitária com o filtro do preset, e não cria disciplina de projeto', () => {
    const p = createEmptyProject('t');
    const plano = aplicar(p, 'incendio', 'pv_i');
    expect(plano).toMatchObject({ criada: true, nome: nomeDaPlantaDaDisciplina(p.levels[0]!.name, 'incendio') });
    const planta = p.planViews!.find((v) => v.id === 'pv_i')!;
    expect(planta.discipline).toBe('hidrossanitario');
    expect(planta.sistemas?.['dominio:incendio']).toEqual({ tom: 'normal' });
    expect(p.disciplines).toBeUndefined();
    expect(aplicar(p, 'incendio', 'x')?.criada).toBe(false);
    expect(p.planViews).toHaveLength(1);
  });

  it('a planta de hidrossanitário e a de incêndio no mesmo pavimento convivem', () => {
    const p = createEmptyProject('t');
    aplicar(p, 'hidrossanitario', 'pv_h');
    aplicar(p, 'incendio', 'pv_i');
    expect(p.planViews!.map((v) => v.id).sort()).toEqual(['pv_h', 'pv_i']);
  });

  it('nível inexistente devolve null sem lançar', () => {
    expect(planejarPlantaDaDisciplina(createEmptyProject('t'), 'nao-existe', 'hvac')).toBeNull();
  });
});
