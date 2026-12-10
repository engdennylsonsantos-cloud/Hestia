import { describe, expect, it } from 'vitest';
import { DEFAULT_AREA_GRAPHICS, DEFAULT_TAG_FIELDS, buildTemplate, type AreaPlan, type Project } from '@hestia/model';
import { planPartsOf, areaPlanPartsOf } from './viewports.ts';

/*
 * Traço mínimo na prancha (#70, "Para verificar em casa" de 10/12/2026): sapatas, separadores de ambiente e contornos
 * da planta de área não podem sair com 0,001 mm (o `widthPx: 1` fixo virava mm / 1000 no PDF/prancha). A regra é a de
 * `partsOf`: com peso de papel, vale no mínimo o mm de papel da categoria.
 */

const PISO = 'lv_0';
const VERTICAL: AreaPlan = {
  id: 'ap_verificacao',
  name: 'Planta de área',
  levelId: PISO,
  scale: 100,
  graphics: { ...DEFAULT_AREA_GRAPHICS, tagDefault: { ...DEFAULT_AREA_GRAPHICS.tagDefault, fields: [...DEFAULT_TAG_FIELDS] } },
  tags: [],
};

function projeto(): Project {
  const p = buildTemplate('casa-disciplinas');
  return {
    ...p,
    // Separador de ambiente desenhado pela categoria `annotation` (mesmo cuidado de peso da sapata).
    levels: p.levels.map((l) => (l.id === PISO ? { ...l, roomSeparators: [{ id: 'sep_1', a: { x: 0.2, y: 4 }, b: { x: 5.8, y: 4 } }] } : l)),
    areaPlans: [VERTICAL],
  };
}

const vp = (view: { kind: 'plan'; levelId: string } | { kind: 'areaPlan'; planId: string }) => ({
  id: 'vp',
  view,
  at: { x: 20, y: 20 },
  size: { w: 200, h: 150 },
  scale: 100,
}) as never;

describe('pesos de papel na prancha (sem fio de 0,001 mm)', () => {
  it('sapata, separador de ambiente e contorno da planta de área saem com traço de papel', () => {
    const p = projeto();
    const planta = planPartsOf(p, PISO, vp({ kind: 'plan', levelId: PISO }));
    const area = areaPlanPartsOf(p, VERTICAL.id, vp({ kind: 'areaPlan', planId: VERTICAL.id }));
    const larguras = (partes: typeof planta): number[] => partes.paths.map((x) => x.widthMm);

    // Sapata: contorno tracejado com 0,18 mm de papel (independentemente do `widthPx: 1` da geometria).
    expect(larguras(planta).some((w) => Math.abs(w - 0.18) < 1e-9)).toBe(true);
    // Contorno da silhueta da parede na planta de área: 0,25 mm de papel.
    expect(larguras(area).some((w) => Math.abs(w - 0.25) < 1e-9)).toBe(true);
    // Nenhum traço pode sobrar com o fio de 0,001 mm.
    expect(Math.min(...larguras(planta), ...larguras(area))).toBeGreaterThan(0.01);
  });
});
