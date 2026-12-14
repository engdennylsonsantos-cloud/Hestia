import { describe, expect, it } from 'vitest';
import {
  DEFAULT_OPENING_TYPES,
  ProjectStore,
  compositionOfType,
  createEmptyProject,
  duplicateOpeningType,
  openingFamilyOf,
  openingHandle,
  openingLeafStyle,
  openingLeaves,
  openingSpanOf,
  openingTypeIssue,
  validateProject,
  type OpeningType,
} from './index.ts';

const tipo = (id: string): OpeningType => {
  const t = DEFAULT_OPENING_TYPES.find((x) => x.id === id);
  if (!t) throw new Error(`tipo ausente: ${id}`);
  return t;
};

describe('porta de correr: 2, 3, 4 e 6 folhas aceitas', () => {
  it('a família door_sliding oferece [2, 1, 3, 4, 6] e todas as contagens passam na regra do tipo', () => {
    expect(openingLeaves({ kind: 'door', plan: 'sliding', leaves: 4 })).toEqual([2, 1, 3, 4, 6]);
    const base = tipo('ot_pc160');
    for (const leaves of [2, 3, 4, 6] as const) {
      const t: OpeningType = { ...base, id: `ot_correr_${leaves}`, leaves };
      expect(openingFamilyOf(t)?.id, String(leaves)).toBe('door_sliding');
      expect(openingTypeIssue(t), String(leaves)).toBeNull();
      const p = createEmptyProject();
      p.openingTypes[t.id] = t;
      expect(validateProject(p).filter((x) => x.elementId === t.id), String(leaves)).toEqual([]);
    }
    expect(openingTypeIssue({ ...base, leaves: 5 as OpeningType['leaves'] })).not.toBeNull();
  });

  it('o catálogo tem 3 e 4 folhas coerentes com o nome (P-95 a P-97)', () => {
    expect(tipo('ot_pcorrer3_240x210').leaves).toBe(3);
    expect(tipo('ot_pcorrer4_320x210').leaves).toBe(4);
    expect(tipo('ot_pcorrer4_320x210_min').leaves).toBe(4);
    for (const id of ['ot_pcorrer3_240x210', 'ot_pcorrer4_320x210', 'ot_pcorrer4_320x210_min']) {
      expect(openingTypeIssue(tipo(id)), id).toBeNull();
      expect(openingFamilyOf(tipo(id))?.id, id).toBe('door_sliding');
    }
  });

  it('o comando grava um tipo de correr de 4 folhas copiado', () => {
    const s = new ProjectStore(createEmptyProject());
    const base = tipo('ot_pc160');
    const t: OpeningType = { ...base, id: 'ot_correr4_ok', code: 'P-T4', width: 3.2, leaves: 4 };
    s.exec({ type: 'upsertOpeningType', openingType: t });
    expect(s.project.openingTypes.ot_correr4_ok?.leaves).toBe(4);
  });
});

describe('estilos de folha boards e fullglass aceitos pela validação', () => {
  it('boards e fullglass passam em openingTypeIssue e são lidos pelo leitor de estilo', () => {
    const base = tipo('ot_p90');
    for (const leafStyle of ['boards', 'fullglass'] as const) {
      const t: OpeningType = { ...base, id: `ot_${leafStyle}`, leafStyle };
      expect(openingTypeIssue(t), leafStyle).toBeNull();
      expect(openingLeafStyle(t), leafStyle).toBe(leafStyle);
      expect(validateProject({ ...createEmptyProject(), openingTypes: { ...createEmptyProject().openingTypes, [t.id]: t } }).filter((x) => x.elementId === t.id)).toEqual([]);
    }
    expect(openingTypeIssue({ ...base, leafStyle: 'inventado' as never })).toBe('Estilo da folha desconhecido.');
  });

  it('fullglass tem puxador (pull) por padrão quando o tipo não informa maçaneta', () => {
    const base = tipo('ot_p90');
    expect(openingHandle({ ...base, leafStyle: 'fullglass' })).toBe('pull');
    expect(openingHandle({ ...base, leafStyle: 'boards' })).toBe('lever');
    expect(openingHandle({ ...base, leafStyle: 'fullglass', handle: 'none' })).toBe('none');
  });
});

describe('tipo copiado do catálogo usa as próprias medidas', () => {
  const copiaEditada = (id: string, patch: Partial<OpeningType>): { original: OpeningType; salvo: OpeningType } => {
    const s = new ProjectStore(createEmptyProject());
    const original = s.project.openingTypes[id]!;
    const copia = duplicateOpeningType(s.project, id, 'pt');
    s.exec({ type: 'upsertOpeningType', openingType: { ...copia, ...patch } });
    return { original, salvo: s.project.openingTypes[copia.id]! };
  };

  it('porta de correr 4 folhas (P-96): largura +0,40 e altura +0,20 movem o vão pelos mesmos valores', () => {
    const base = tipo('ot_pcorrer4_320x210');
    const { original, salvo } = copiaEditada(base.id, { width: 3.6, height: 2.3 });
    const a = openingSpanOf(original);
    const b = openingSpanOf(salvo);
    expect(b.width - a.width).toBeCloseTo(0.4, 9);
    expect(b.height - a.height).toBeCloseTo(0.2, 9);
    expect(salvo.composition?.nominal.width).toBeCloseTo(1.7 + 0.4, 9);
    expect(salvo.composition?.nominal.height).toBeCloseTo(2.1 + 0.2, 9);
  });

  it('porta com bandeira (P-47): altura +0,40 aumenta o vão em 0,40', () => {
    const base = tipo('ot_pband40_90');
    const { original, salvo } = copiaEditada(base.id, { height: 2.5 });
    expect(openingSpanOf(salvo).height - openingSpanOf(original).height).toBeCloseTo(0.4, 9);
    expect(openingSpanOf(salvo).width).toBeCloseTo(openingSpanOf(original).width, 9);
  });

  it('porta com lateral (P-49): largura +0,15 aumenta o vão em 0,15', () => {
    const base = tipo('ot_plat40e_80');
    const { original, salvo } = copiaEditada(base.id, { width: 0.95 });
    expect(openingSpanOf(salvo).width - openingSpanOf(original).width).toBeCloseTo(0.15, 9);
    expect(openingSpanOf(salvo).height).toBeCloseTo(openingSpanOf(original).height, 9);
  });

  it('cópia de tipo migrado de uma célula também usa a largura e a altura novas', () => {
    const base = tipo('ot_p90');
    const origem: OpeningType = { ...base, composition: compositionOfType(base) };
    const p = createEmptyProject();
    p.openingTypes[origem.id] = origem;
    const s = new ProjectStore(p);
    const copia = duplicateOpeningType(s.project, origem.id, 'pt');
    s.exec({ type: 'upsertOpeningType', openingType: { ...copia, width: 1.1, height: 2.3 } });
    const salvo = s.project.openingTypes[copia.id]!;
    expect(openingSpanOf(salvo).width).toBeCloseTo(1.1, 9);
    expect(openingSpanOf(salvo).height).toBeCloseTo(2.3, 9);
  });

  it('cópia sem mudar as medidas conserva a composição do catálogo', () => {
    const s = new ProjectStore(createEmptyProject());
    const original = s.project.openingTypes.ot_pcorrer4_320x210!;
    const copia = duplicateOpeningType(s.project, original.id, 'pt');
    s.exec({ type: 'upsertOpeningType', openingType: copia });
    expect(s.project.openingTypes[copia.id]!.composition).toEqual(original.composition);
  });
});
