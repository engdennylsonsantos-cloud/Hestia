import { describe, expect, it } from 'vitest';
import {
  FILLED_REGION_TYPES_DEFAULT,
  FILLED_REGION_TYPE_DEFAULT,
  FILLED_REGION_TYPE_MASK,
  LINE_STYLE_FINA,
  ProjectStore,
  SCHEMA_VERSION,
  annotationMoveCommands,
  createEmptyProject,
  detailRegionArea,
  detailRegionLabelPoint,
  detailRegionLabelText,
  filledRegionTypeFor,
  filledRegionTypeId,
  filledRegionTypeIssues,
  filledRegionTypeUsage,
  filledRegionTypesDefault,
  filledRegionTypesOf,
  migrateProject,
  serializeProject,
  type DetailRegion,
} from './index.ts';
import type { Lang } from './i18n.ts';
import { pointInPolygon } from '@hestia/geom';

const LV0 = 'lv_0';
const rect = (x0: number, y0: number, x1: number, y1: number) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

describe('tipos de região preenchida: padrões e validação', () => {
  it('traz os 14 tipos embutidos nos sete idiomas sem mudar SCHEMA_VERSION', () => {
    // premissa atualizada (dono 10/12): o esquema atual é o 37, intencional; não mexer em SCHEMA_VERSION.
    expect(SCHEMA_VERSION).toBe(37);
    const p = createEmptyProject();
    expect(filledRegionTypesOf(p)).toHaveLength(14);
    expect(FILLED_REGION_TYPES_DEFAULT.map((t) => t.name)).toEqual([
      'Sólida', 'Máscara', 'Concreto', 'Terra', 'Aterro', 'Grama', 'Madeira',
      'Vidro', 'Areia', 'Brita', 'Diagonal', 'Cruzada', 'Horizontal', 'Vertical',
    ]);
    for (const lang of ['pt', 'en', 'es', 'de', 'fr', 'it', 'pl'] as Lang[]) {
      const defs = filledRegionTypesDefault(lang);
      expect(defs).toHaveLength(14);
      expect(defs.every((d) => filledRegionTypeIssues(d, lang).length === 0)).toBe(true);
    }
  });

  it('valida espaçamento, ângulo, espessura, opacidade, cor e altura do rótulo', () => {
    const base = FILLED_REGION_TYPES_DEFAULT[0]!;
    expect(filledRegionTypeIssues({ ...base, name: '   ' }).length).toBe(1);
    expect(filledRegionTypeIssues({ ...base, hatchColor: 'azul' }).length).toBe(1);
    expect(filledRegionTypeIssues({ ...base, hatchSpacingMm: 0.1 }).length).toBe(1);
    expect(filledRegionTypeIssues({ ...base, hatchSpacingMm: 60 }).length).toBe(1);
    expect(filledRegionTypeIssues({ ...base, hatchAngleDeg: 400 }).length).toBe(1);
    expect(filledRegionTypeIssues({ ...base, hatchLineMm: 0.01 }).length).toBe(1);
    expect(filledRegionTypeIssues({ ...base, background: 'red' }).length).toBe(1);
    expect(filledRegionTypeIssues({ ...base, backgroundOpacity: 1.5 }).length).toBe(1);
    expect(filledRegionTypeIssues({ ...base, labelHeightMm: 0.1 }).length).toBe(1);
    expect(
      filledRegionTypeIssues({
        ...base,
        background: 'paper',
        backgroundOpacity: 0.5,
        borderStyleId: null,
        labelMode: 'both',
        labelHeightMm: 3,
      }),
    ).toEqual([]);
  });

  it('calcula área descontando furos e garante ponto do rótulo fora de qualquer furo', () => {
    const outer = rect(0, 0, 10, 10);
    const hole = rect(2, 2, 8, 8);
    const r: DetailRegion = { id: 'dr1', boundary: outer, holes: [hole], typeId: FILLED_REGION_TYPE_DEFAULT };
    expect(detailRegionArea(r)).toBeCloseTo(64, 6);
    const pt = detailRegionLabelPoint(r);
    expect(pointInPolygon(pt, [outer, hole])).toBe(true);

    const p = createEmptyProject();
    const s = new ProjectStore(p);
    s.exec({
      type: 'upsertFilledRegionType',
      regionType: { ...FILLED_REGION_TYPES_DEFAULT[0]!, id: 'frt_u1', name: 'Grama Lote', labelMode: 'both' },
    });
    const txt = detailRegionLabelText(s.project, { ...r, typeId: 'frt_u1' }, 'pt');
    expect(txt).toBe('Grama Lote\n64,00 m²');
  });
});

describe('tipos de região preenchida: comandos, uso em múltiplas vistas e exclusão', () => {
  it('cria, edita, recusa nome duplicado e desfaz', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({
      type: 'upsertFilledRegionType',
      regionType: { ...FILLED_REGION_TYPES_DEFAULT[0]!, id: 'frt_u1', name: ' Personalizado ' },
    });
    expect(s.project.filledRegionTypes!.at(-1)!.name).toBe('Personalizado');
    expect(() =>
      s.exec({
        type: 'upsertFilledRegionType',
        regionType: { ...FILLED_REGION_TYPES_DEFAULT[0]!, id: 'frt_u2', name: 'personalizado' },
      }),
    ).toThrow();
    s.undo();
    expect(s.project.filledRegionTypes).toBeUndefined();
  });

  it('excluir tipo em uso exige substituto, migra em planta, disciplina, área e corte, e nunca exclui o último', () => {
    const base = createEmptyProject();
    const reg = (id: string, typeId: string): DetailRegion => ({ id, boundary: rect(0, 0, 2, 2), typeId });
    const anot = (r: DetailRegion) => ({ dimensions: [], texts: [], detailLines: [], detailRegions: [r], tags: [] });
    base.areaPlans = [{ id: 'ap1', levelId: LV0, name: 'Área', scale: 100, graphics: {} as never, tags: [], annotations: anot(reg('ra', 'frt_grama')) }] as never;
    base.planViews = [{ id: 'pv1', levelId: LV0, discipline: 'architecture', name: 'Arq', annotations: anot(reg('rp', 'frt_grama')) }] as never;
    base.views = [{ id: 'v1', name: 'Corte', annotations: anot(reg('rs', 'frt_grama')) }] as never;
    const s = new ProjectStore(base);
    s.exec({ type: 'addDetailRegion', levelId: LV0, item: reg('rl', 'frt_grama') });
    expect(filledRegionTypeUsage(s.project)).toEqual({ frt_grama: 4 });

    expect(() => s.exec({ type: 'removeFilledRegionType', id: 'frt_grama' })).toThrow();
    expect(() => s.exec({ type: 'removeFilledRegionType', id: 'frt_grama', reassignTo: 'frt_grama' })).toThrow();
    expect(() => s.exec({ type: 'removeFilledRegionType', id: 'frt_grama', reassignTo: 'inexistente' })).toThrow();

    s.exec({ type: 'removeFilledRegionType', id: 'frt_grama', reassignTo: 'frt_terra' });
    expect(filledRegionTypeUsage(s.project)).toEqual({ frt_terra: 4 });

    s.undo();
    expect(filledRegionTypeUsage(s.project)).toEqual({ frt_grama: 4 });

    s.exec({ type: 'removeFilledRegionType', id: 'frt_grama', reassignTo: 'frt_terra' });
    for (const def of FILLED_REGION_TYPES_DEFAULT.filter((x) => x.id !== 'frt_grama' && x.id !== 'frt_terra')) {
      s.exec({ type: 'removeFilledRegionType', id: def.id });
    }
    expect(filledRegionTypesOf(s.project).map((x) => x.id)).toEqual(['frt_terra']);
    expect(() => s.exec({ type: 'removeFilledRegionType', id: 'frt_terra', reassignTo: 'frt_solida' })).toThrow();
  });

  it('excluir estilo de linha reatribui borderStyleId em tipos de região preenchida', () => {
    const s = new ProjectStore(createEmptyProject());
    s.exec({
      type: 'upsertFilledRegionType',
      regionType: { ...FILLED_REGION_TYPES_DEFAULT[0]!, id: 'frt_u1', name: 'Borda Grossa', borderStyleId: 'ls_grossa' },
    });
    s.exec({ type: 'removeLineStyle', id: 'ls_grossa', reassignTo: 'ls_media' });
    expect(s.project.filledRegionTypes!.find((x) => x.id === 'frt_u1')!.borderStyleId).toBe('ls_media');
  });

  it('comandos de região validam furos e os deslocam/copiam juntos', () => {
    const s = new ProjectStore(createEmptyProject());
    expect(() =>
      s.exec({
        type: 'addDetailRegion',
        levelId: LV0,
        item: { id: 'bad', boundary: rect(0, 0, 5, 5), holes: [[{ x: 1, y: 1 }, { x: 2, y: 2 }]], typeId: FILLED_REGION_TYPE_DEFAULT },
      }),
    ).toThrow();
    s.exec({
      type: 'addDetailRegion',
      levelId: LV0,
      item: { id: 'ok', boundary: rect(0, 0, 5, 5), holes: [rect(1, 1, 2, 2)], typeId: FILLED_REGION_TYPE_DEFAULT, position: 'back' },
    });
    const cmds = annotationMoveCommands(s.project, LV0, ['ok'], { x: 10, y: 5 }, true);
    for (const c of cmds) s.exec(c);
    const regions = s.project.levels.find((l) => l.id === LV0)!.detailRegions!;
    expect(regions).toHaveLength(2);
    expect(regions[1]!.holes![0]![0]).toEqual({ x: 11, y: 6 });
    expect(regions[1]!.position).toBe('back');
  });
});

describe('migração automática e idempotente de regiões antigas', () => {
  it('converte regiões antigas agrupando cores iguais, máscara → Máscara, e mantém round-trip idempotente', () => {
    const raw = JSON.parse(serializeProject(createEmptyProject()));
    raw.levels[0].detailRegions = [
      { id: 'r1', boundary: rect(0, 0, 2, 2), color: '#f5d782', mask: false },
      { id: 'r2', boundary: rect(3, 0, 5, 2), color: '#F5D782' },
      { id: 'r3', boundary: rect(6, 0, 8, 2), color: '#336699' },
      { id: 'r4', boundary: rect(9, 0, 11, 2), color: '#f5d782', mask: true },
    ];
    raw.views = [
      {
        id: 'sec1',
        name: 'Corte 1',
        kind: 'section',
        a: { x: 0, y: 0 },
        b: { x: 5, y: 0 },
        depth: 5,
        annotations: {
          dimensions: [],
          texts: [],
          detailLines: [],
          detailRegions: [{ id: 'rs1', boundary: rect(0, 0, 1, 1), color: '#336699' }],
          tags: [],
        },
      },
    ];

    const p1 = migrateProject(raw);
    const regs = p1.levels[0]!.detailRegions!;
    expect(regs.map((r) => r.typeId)).toEqual([
      'frt_leg_f5d782',
      'frt_leg_f5d782',
      'frt_leg_336699',
      FILLED_REGION_TYPE_MASK,
    ]);
    expect(regs.every((r) => r.color === undefined && r.mask === undefined)).toBe(true);
    expect(p1.views[0]!.annotations!.detailRegions[0]!.typeId).toBe('frt_leg_336699');

    const tGold = filledRegionTypeFor(p1, regs[0]!);
    expect(tGold).toMatchObject({
      hatch: 'none',
      background: '#f5d782',
      backgroundOpacity: 0.48,
      borderStyleId: LINE_STYLE_FINA,
    });
    expect(p1.filledRegionTypes!.filter((t) => t.id === 'frt_leg_f5d782')).toHaveLength(1);
    expect(p1.filledRegionTypes!.filter((t) => t.id === 'frt_leg_336699')).toHaveLength(1);

    // Segunda passagem não altera nada (idempotência e estabilidade JSON).
    const txt1 = serializeProject(p1);
    const p2 = migrateProject(JSON.parse(txt1));
    const txt2 = serializeProject(p2);
    expect(txt2).toBe(txt1);

    // Projeto sem regiões antigas fica intacto (não semeia filledRegionTypes).
    const cleanTxt = serializeProject(createEmptyProject());
    expect(serializeProject(migrateProject(JSON.parse(cleanTxt)))).toBe(cleanTxt);
    expect(filledRegionTypeId({ color: '#abcdef' })).toBe('frt_leg_abcdef');
  });
});
