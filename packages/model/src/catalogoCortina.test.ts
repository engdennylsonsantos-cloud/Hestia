import { describe, expect, it } from 'vitest';
import {
  compositionIssue,
  createEmptyProject,
  DEFAULT_OPENING_TYPES,
  makeWall,
  openingCasing,
  openingCompositionOf,
  openingFamilyOf,
  openingLeaves,
  openingLintel,
  openingSillBeam,
  openingSillBoard,
  openingTypeIssue,
  ProjectStore,
  resolveProfile,
  type Command,
  type CurtainSpec,
  type OpeningType,
  type Project,
  type Wall,
  type WallType,
} from './index.ts';
import { catalogoCortina, ehEsquadriaDeCortina, IDS_ESQUADRIA_CORTINA } from './catalogoCortina.ts';

/** Tipos novos da ficha C1: valores de referência literais (id, código, nome, medida, folhas, família). */
const ESPERADOS: ReadonlyArray<{
  id: string;
  code: string;
  name: string;
  kind: OpeningType['kind'];
  width: number;
  height: number;
  sill: number;
  leaves: number;
  plan: OpeningType['plan'];
  family: string;
}> = [
  { id: 'ot_cortina_pgiro_vidro_90x210', code: 'PC-01', name: 'Cortina — Porta de giro 1 folha de vidro 90 x 210', kind: 'door', width: 0.9, height: 2.1, sill: 0, leaves: 1, plan: 'swing', family: 'door_swing' },
  { id: 'ot_cortina_pgiro_vidro_100x240', code: 'PC-02', name: 'Cortina — Porta de giro 1 folha de vidro 100 x 240', kind: 'door', width: 1.0, height: 2.4, sill: 0, leaves: 1, plan: 'swing', family: 'door_swing' },
  { id: 'ot_cortina_pcorrer_vidro_180x210', code: 'PC-03', name: 'Cortina — Porta de correr 2 folhas de vidro 180 x 210', kind: 'door', width: 1.8, height: 2.1, sill: 0, leaves: 2, plan: 'sliding', family: 'door_sliding' },
  { id: 'ot_cortina_pcorrer_vidro_240x240', code: 'PC-04', name: 'Cortina — Porta de correr 2 folhas de vidro 240 x 240', kind: 'door', width: 2.4, height: 2.4, sill: 0, leaves: 2, plan: 'sliding', family: 'door_sliding' },
  { id: 'ot_cortina_ppiv_vidro_120x270', code: 'PC-05', name: 'Cortina — Porta pivotante de vidro 120 x 270', kind: 'door', width: 1.2, height: 2.7, sill: 0, leaves: 1, plan: 'pivot', family: 'door_pivot' },
  { id: 'ot_cortina_pgiro2_vidro_160x240', code: 'PC-06', name: 'Cortina — Porta de giro 2 folhas de vidro 160 x 240', kind: 'door', width: 1.6, height: 2.4, sill: 0, leaves: 2, plan: 'double', family: 'door_double' },
  { id: 'ot_cortina_jmax_100x80', code: 'JC-01', name: 'Cortina — Janela maxim-ar 100 x 80', kind: 'window', width: 1.0, height: 0.8, sill: 1.0, leaves: 1, plan: 'casement', family: 'window_casement' },
  { id: 'ot_cortina_jmax_150x80', code: 'JC-02', name: 'Cortina — Janela maxim-ar 150 x 80', kind: 'window', width: 1.5, height: 0.8, sill: 1.0, leaves: 1, plan: 'casement', family: 'window_casement' },
  { id: 'ot_cortina_joscilo_80x120', code: 'JC-03', name: 'Cortina — Janela oscilobatente 80 x 120', kind: 'window', width: 0.8, height: 1.2, sill: 1.0, leaves: 1, plan: 'hinged', family: 'window_hinged' },
  { id: 'ot_cortina_jven_100x60', code: 'JC-04', name: 'Cortina — Painel de ventilação veneziana 100 x 60', kind: 'window', width: 1.0, height: 0.6, sill: 1.0, leaves: 1, plan: 'louver', family: 'window_louver' },
];

const porId = (id: string): OpeningType | undefined => DEFAULT_OPENING_TYPES.find((t) => t.id === id);

describe('catálogo de esquadrias de parede cortina', () => {
  it('a marca lista os 10 ids, todos com código PC- ou JC- e nome começando por "Cortina —"', () => {
    expect(IDS_ESQUADRIA_CORTINA).toEqual(ESPERADOS.map((t) => t.id));
    expect(new Set(IDS_ESQUADRIA_CORTINA).size).toBe(10);
    for (const e of ESPERADOS) {
      expect(e.id.startsWith('ot_'), e.id).toBe(true);
      expect(/^(PC|JC)-\d{2}$/.test(e.code), e.id).toBe(true);
      expect(e.name.startsWith('Cortina — '), e.id).toBe(true);
      expect(ehEsquadriaDeCortina(e.id), e.id).toBe(true);
    }
    expect(ehEsquadriaDeCortina('ot_p80')).toBe(false);
    expect(ehEsquadriaDeCortina('ot_j120')).toBe(false);
  });

  it('cada id existe em defaults com os valores pedidos e passa em openingTypeIssue', () => {
    for (const e of ESPERADOS) {
      const t = porId(e.id);
      expect(t, e.id).toBeDefined();
      expect(t!.code, e.id).toBe(e.code);
      expect(t!.name, e.id).toBe(e.name);
      expect(t!.kind, e.id).toBe(e.kind);
      expect(t!.width, e.id).toBeCloseTo(e.width, 9);
      expect(t!.height, e.id).toBeCloseTo(e.height, 9);
      expect(t!.sill, e.id).toBeCloseTo(e.sill, 9);
      expect(t!.leaves, e.id).toBe(e.leaves);
      expect(t!.plan, e.id).toBe(e.plan);
      expect(t!.nominalRef, e.id).toBeUndefined();
      expect(openingTypeIssue(t!), e.id).toBeNull();
      expect(compositionIssue(openingCompositionOf(t!)), e.id).toBeNull();
      expect(openingFamilyOf(t!)?.id, e.id).toBe(e.family);
      expect(openingLeaves(t!), e.id).toContain(e.leaves);
    }
  });

  it('perfil de alumínio mais fino (linha 20: 25 mm visto, 80 mm de profundidade)', () => {
    for (const e of ESPERADOS) {
      const t = porId(e.id)!;
      expect(t.frameMaterialId, e.id).toBe('mat_aluminio');
      expect(t.frameWidth, e.id).toBe(0.025);
      expect(t.frameDepth, e.id).toBe(0.08);
      const perfil = resolveProfile(openingCompositionOf(t).frame.profile);
      expect(perfil.material, e.id).toBe('aluminum');
      expect(perfil.visibleWidth, e.id).toBe(0.025);
      expect(perfil.depth, e.id).toBe(0.08);
    }
  });

  it('sem guarnição, sem alizar e sem acabamentos de alvenaria', () => {
    for (const e of ESPERADOS) {
      const t = porId(e.id)!;
      const c = openingCompositionOf(t);
      expect(t.casing, e.id).toBeUndefined();
      expect(t.sillBoard, e.id).toBeUndefined();
      expect(t.lintel, e.id).toBeUndefined();
      expect(t.sillBeam, e.id).toBeUndefined();
      expect(c.casing, e.id).toBeUndefined();
      expect(openingCasing(t), e.id).toBeNull();
      expect(openingSillBoard(t), e.id).toBeNull();
      expect(openingLintel(t), e.id).toBeNull();
      expect(openingSillBeam(t), e.id).toBeNull();
    }
  });

  it('nomes traduzidos nos 7 idiomas (sem sobra de português)', () => {
    expect(catalogoCortina('pt').map((t) => t.name)).toEqual(ESPERADOS.map((t) => t.name));
    const prefixos = {
      en: 'Curtain Wall — ',
      es: 'Muro cortina — ',
      de: 'Vorhangfassade — ',
      fr: 'Mur-rideau — ',
      it: 'Facciata continua — ',
      pl: 'Ściana kurtynowa — ',
    } as const;
    for (const [lang, prefixo] of Object.entries(prefixos)) {
      for (const t of catalogoCortina(lang as keyof typeof prefixos)) {
        expect(t.name, `${lang} ${t.id}`).toMatch(new RegExp(`^${prefixo}`));
        expect(t.name, `${lang} ${t.id}`).not.toMatch(/\b(Janela|folha|vidro|Painel|oscilobatente)\b/i);
      }
    }
  });
});

// Inserção na célula: parede de 4 m com grade U de 4 células e V de 2 (H = 2,8 m), como nos testes de cortina.
const base = (): WallType => createEmptyProject().wallTypes.wt_alv14!;

const grade = (): CurtainSpec => ({
  depth: 0.1,
  u: { mode: 'fixedNumber', count: 4 },
  v: { mode: 'fixedNumber', count: 2 },
  mullions: {
    interiorVertical: 'mul_ret_50x100',
    interiorHorizontal: 'mul_ret_50x100',
    borderStart: 'mul_ret_50x100',
    borderEnd: 'mul_ret_50x100',
    borderBottom: 'mul_ret_50x100',
    borderTop: 'mul_ret_50x100',
    corner: null,
    joinPriority: 'vertical',
  },
  defaultPanelTypeId: 'pnl_vidro_10',
});

function novoProjeto(): Project {
  const p = createEmptyProject();
  for (const id of Object.keys(p.wallTypes)) if (p.wallTypes[id]!.family === 'curtain') delete p.wallTypes[id];
  return p;
}

function cenario(): ProjectStore {
  const s = new ProjectStore(novoProjeto());
  const tipo: WallType = { ...base(), id: 'wt_ct', name: 'Cortina teste', family: 'curtain', curtain: grade(), layers: [], strips: [], wrapInserts: 'none', wrapEnds: 'none' };
  s.exec({ type: 'upsertWallType', wallType: tipo });
  s.exec({ type: 'addWall', wall: { ...makeWall({ id: 'w_ct', typeId: 'wt_ct', levelId: 'lv_0', a: { x: 0, y: 0 }, b: { x: 4, y: 0 } }), curtain: {} } });
  return s;
}

describe('catálogo de cortina: inserir cada tipo numa parede cortina padrão', () => {
  for (const e of ESPERADOS) {
    it(`${e.code}: ${e.name}`, () => {
      const s = cenario();
      const cmd: Command = {
        type: 'setCellOpening',
        wallId: 'w_ct',
        i: 0,
        j: 0,
        openingTypeId: e.id,
        flipHand: false,
        flipFacing: false,
        mark: e.code,
        fit: 'grid',
        align: 'center',
        fundir: true,
      };
      expect(() => s.exec(cmd)).not.toThrow();
      const w = s.project.elements.w_ct as Wall;
      const aberturas = (w.curtain?.cells ?? []).filter((c) => c.override.kind === 'opening');
      expect(aberturas).toHaveLength(1);
      expect(aberturas[0]!.override).toMatchObject({ kind: 'opening', openingTypeId: e.id, mark: e.code });
    });
  }
});
