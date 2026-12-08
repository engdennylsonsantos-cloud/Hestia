import { describe, expect, it } from 'vitest';
import { createEmptyProject } from './defaults.ts';
import { disciplinasDoProjeto } from './disciplineProfile.ts';
import { FILTRO_PLANTA_INCENDIO, acharPlantaIncendio, aplicarPresetIncendio, nomePlantaIncendio, planejarPresetIncendio } from './preventivoPreset.ts';
import { planViewsOf } from './planView.ts';

/* Ficha M61: o preset de incêndio é uma planta com filtro de sistemas, não uma disciplina nova. */

describe('preset de incêndio', () => {
  it('cria a planta "<Pavimento> - Incêndio" com disciplina hidrossanitário e o filtro da ficha', () => {
    const p = createEmptyProject('t');
    const nivel = p.levels[0]!;
    const r = aplicarPresetIncendio(p, nivel.id, 'pv_inc');
    expect(r).toEqual({ plantaId: 'pv_inc', criada: true });
    const planta = planViewsOf(p).find((v) => v.id === 'pv_inc')!;
    expect(planta.name).toBe(nomePlantaIncendio(nivel.name));
    expect(planta.discipline).toBe('hidrossanitario');
    expect(planta.sistemas).toEqual(FILTRO_PLANTA_INCENDIO);
    // Os hidráulicos que não são de incêndio somem; o de incêndio fica normal; a elétrica fica em meio-tom.
    for (const d of ['agua_fria', 'agua_quente', 'esgoto', 'ventilacao', 'pluvial', 'gas']) expect(planta.sistemas?.[`dominio:${d}`]?.oculto).toBe(true);
    expect(planta.sistemas?.['dominio:incendio']).toEqual({ tom: 'normal' });
    expect(planta.sistemas?.['dominio:eletroduto']?.tom).toBe('halftone');
    expect(planta.sistemas?.['dominio:eletrica_forca']?.tom).toBe('halftone');
  });

  it('é idempotente: repetir reabre a mesma planta e não duplica nada', () => {
    const p = createEmptyProject('t');
    const nivel = p.levels[0]!;
    aplicarPresetIncendio(p, nivel.id, 'pv_inc');
    const antes = JSON.stringify(p);
    const r2 = aplicarPresetIncendio(p, nivel.id, 'outro_id');
    expect(r2).toEqual({ plantaId: 'pv_inc', criada: false });
    expect(JSON.stringify(p)).toBe(antes);
    expect(planViewsOf(p)).toHaveLength(1);
    expect(acharPlantaIncendio(p, nivel.id)?.id).toBe('pv_inc');
  });

  it('o planejamento não altera o projeto, e nível inexistente devolve null sem lançar', () => {
    const p = createEmptyProject('t');
    const antes = JSON.stringify(p);
    const plano = planejarPresetIncendio(p, p.levels[0]!.id, 'pv_x');
    expect(plano?.comandos).toHaveLength(1);
    expect(JSON.stringify(p)).toBe(antes);
    expect(planejarPresetIncendio(p, 'nao-existe')).toBeNull();
    expect(aplicarPresetIncendio(p, 'nao-existe')).toBeNull();
  });

  it('não cria disciplina de projeto: as disciplinas continuam as embutidas', () => {
    const p = createEmptyProject('t');
    const antes = disciplinasDoProjeto(p).map((d) => d.id);
    aplicarPresetIncendio(p, p.levels[0]!.id, 'pv_inc');
    expect(disciplinasDoProjeto(p).map((d) => d.id)).toEqual(antes);
    expect(p.disciplines).toBeUndefined();
  });

  it('o filtro do preset é uma cópia: editar a planta não muda a constante', () => {
    const p = createEmptyProject('t');
    aplicarPresetIncendio(p, p.levels[0]!.id, 'pv_inc');
    const planta = planViewsOf(p)[0]!;
    planta.sistemas!['dominio:gas'] = { oculto: false };
    expect(FILTRO_PLANTA_INCENDIO['dominio:gas']).toEqual({ oculto: true });
  });
});
