/**
 * Casa vitrine 0.2.9: residência de alto padrão em 2 pavimentos, montada por comandos do modelo (ProjectStore), sem
 * passar pela interface. Reproduzível: o mesmo script gera sempre o mesmo projeto.
 *
 *   npx vite-node tools/vitrine/casa-vitrine.mts -- [saida.hestia.json]
 *
 * Coordenadas do LOTE (20 × 40 m): x cresce para LESTE, y cresce para o NORTE; a rua fica em y = 0 (lado sul).
 * Paredes por eixo; a face externa fica à esquerda de a→b (paredes externas no sentido horário).
 * Níveis: Térreo 0,00 | Pavimento superior +3,10 | Cobertura +6,20 (topo da laje de cobertura).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  BIBLIOTECA_BASE,
  ProjectStore,
  createEmptyProject,
  makeColumn,
  makeCeiling,
  makeFloor,
  makeGuardaCorpo,
  makePool,
  makeRoom,
  makeSlab,
  makeStair,
  makeTerrain,
  makeTerrainRegion,
  makeWall,
  serializeProject,
  type Command,
  type FloorType,
  type Layer,
  type OpeningType,
  type SlabType,
  type TipoGuardaCorpo,
  type WallType,
} from '@hestia/model';

const SAIDA = process.argv.slice(2).filter((a) => a !== '--')[0] ?? `${process.env.HOME}/Área de trabalho/casa-vitrine-029/casa-vitrine.hestia.json`;

type V = { x: number; y: number };
const P = (x: number, y: number): V => ({ x, y });
const rect = (x0: number, y0: number, x1: number, y1: number): V[] => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];

const store = new ProjectStore(createEmptyProject('Casa Vitrine — residência de alto padrão', 'pt'));
const falhas: string[] = [];
function exec(c: Command, rotulo = ''): boolean {
  try {
    store.exec(c);
    return true;
  } catch (e) {
    falhas.push(`${c.type} ${rotulo}: ${(e as Error).message}`);
    return false;
  }
}

// ------------------------------------------------------------------ níveis
const T = 'lv_0';
const S = 'lv_1';
const C = 'lv_2';
const VR = { top: 2.3, cut: 1.2, bottom: 0, depth: 0, direction: 'down' as const };
exec({ type: 'upsertLevel', level: { id: T, name: 'Térreo', elevation: 0, viewRange: VR } });
exec({ type: 'upsertLevel', level: { id: S, name: 'Pavimento superior', elevation: 3.1, viewRange: VR } });
exec({ type: 'upsertLevel', level: { id: C, name: 'Cobertura', elevation: 6.2, viewRange: VR } });

// ------------------------------------------------------------------ tipos de parede (espessuras de obra: 20 externas, 15 internas)
const camada = (fn: Layer['function'], materialId: string, thickness: number, wraps = false): Layer => ({ function: fn, materialId, thickness, wraps });
function tipoParede(id: string, name: string, externa: Layer[], nucleo: Layer, interna: Layer[], description: string): WallType {
  return {
    id, name, code: id.replace('wt_v_', 'PV-').toUpperCase(), description,
    layers: [...externa, nucleo, ...interna], wrapInserts: 'both', wrapEnds: 'none', strips: [], cost: 0,
    thermalU: null, acousticRw: null, fireRating: null, manufacturer: '',
  };
}
const internoPintado = [camada('substrate', 'mat_reboco', 0.028, true), camada('finish2', 'mat_branco_gelo', 0.002, true)];
const WALL_TYPES: WallType[] = [
  tipoParede('wt_v_ext_branca', 'Externa 20 — reboco pintado branco', [camada('finish1', 'mat_branco_gelo', 0.002, true), camada('substrate', 'mat_reboco', 0.028, true)], camada('structure', 'mat_bloco14', 0.14), internoPintado, 'Bloco cerâmico 14 com reboco e pintura nas duas faces; 20 cm acabada.'),
  tipoParede('wt_v_ext_concreto', 'Externa 20 — concreto aparente', [camada('finish1', 'mat_concreto_aparente', 0.03)], camada('structure', 'mat_concreto_armado', 0.14), internoPintado, 'Parede de concreto armado com face externa aparente (fôrma de tábua); 20 cm.'),
  tipoParede('wt_v_ext_pedra', 'Externa 20 — pedra natural', [camada('finish1', 'mat_pedra_fachada', 0.03), camada('substrate', 'mat_argamassa', 0.02)], camada('structure', 'mat_bloco14', 0.12), internoPintado, 'Bloco 14 revestido de pedra natural em filetes na face externa; 20 cm.'),
  tipoParede('wt_v_ext_madeira', 'Externa 20 — painel de madeira', [camada('finish1', 'mat_madeira_fachada', 0.025), camada('substrate', 'mat_argamassa', 0.015)], camada('structure', 'mat_bloco14', 0.13), internoPintado, 'Bloco 14 com painel ripado de madeira na face externa; 20 cm.'),
  tipoParede('wt_v_int15', 'Interna 15 — reboco pintado', [camada('finish2', 'mat_branco_gelo', 0.002, true), camada('substrate', 'mat_reboco', 0.023, true)], camada('structure', 'mat_bloco9', 0.1), [camada('substrate', 'mat_reboco', 0.023, true), camada('finish2', 'mat_branco_gelo', 0.002, true)], 'Bloco cerâmico com reboco e pintura; 15 cm acabada.'),
];
for (const w of WALL_TYPES) exec({ type: 'upsertWallType', wallType: w }, w.id);

// Parede cortina da fachada norte do estar (pé-direito duplo): montantes pretos, módulos de ~1,30 m, travessa na linha da laje.
exec({ type: 'upsertMullionType', mullionType: { id: 'mul_v_preto', name: 'Montante alumínio preto 50 × 120', code: 'M-P50', profile: { shape: 'rect', width: 0.05, depth: 0.12 }, materialId: 'mat_aluminio_preto' } } as Command);
const CORTINA: WallType = {
  id: 'wt_v_cortina', name: 'Fachada de vidro — alumínio preto', code: 'PV-CT', description: 'Pele de vidro do estar com pé-direito duplo; travessa na linha da laje.',
  layers: [{ function: 'structure', materialId: 'mat_aluminio_preto', thickness: 0.12, wraps: false }],
  family: 'curtain',
  curtain: {
    depth: 0.12,
    u: { mode: 'maxDistance', distance: 1.3 },
    v: { mode: 'manual', positions: [2.7, 3.1], anchor: 'start' },
    mullions: { interiorVertical: 'mul_v_preto', interiorHorizontal: 'mul_v_preto', borderStart: 'mul_v_preto', borderEnd: 'mul_v_preto', borderBottom: 'mul_v_preto', borderTop: 'mul_v_preto', corner: 'mul_v_preto', joinPriority: 'vertical' },
    defaultPanelTypeId: 'pnl_vidro_duplo_24',
  },
  wrapInserts: 'none', wrapEnds: 'none', strips: [], cost: 0, thermalU: null, acousticRw: null, fireRating: null, manufacturer: '',
} as WallType;
exec({ type: 'upsertWallType', wallType: CORTINA }, 'cortina');

// ------------------------------------------------------------------ lajes, pisos
const SLAB_TYPES: SlabType[] = [
  { id: 'ls_v_piso_sup', name: 'Laje 15 + piso de madeira', code: 'LV-1', description: 'Piso de madeira 2 cm, contrapiso 3 cm, laje maciça 15 cm (20 cm no total).', cost: 0,
    layers: [camada('finish1', 'mat_piso_madeira', 0.02), camada('substrate', 'mat_argamassa', 0.03), camada('structure', 'mat_concreto_armado', 0.145), camada('finish2', 'mat_branco_gelo', 0.005)] },
  { id: 'ls_v_balanco', name: 'Laje em balanço 15 + pedra', code: 'LV-2', description: 'Laje em balanço impermeabilizada com piso de pedra (sacada).', cost: 0,
    layers: [camada('finish1', 'mat_pedra', 0.02), camada('substrate', 'mat_argamassa', 0.03), camada('structure', 'mat_concreto_aparente', 0.15)] },
  { id: 'ls_v_cobertura', name: 'Laje de cobertura 25 impermeabilizada', code: 'LV-3', description: 'Proteção de brita, impermeabilização e laje de concreto aparente de 20 cm; beirais em balanço.', cost: 0,
    layers: [camada('finish1', 'mat_brita', 0.03), camada('substrate', 'mat_argamassa', 0.02), camada('structure', 'mat_concreto_aparente', 0.2)] },
  { id: 'ls_v_claraboia', name: 'Claraboia de vidro', code: 'LV-4', description: 'Vidro laminado sobre o rasgo da laje de cobertura.', cost: 0,
    layers: [camada('finish1', 'mat_vidro', 0.03)] },
];
for (const s of SLAB_TYPES) exec({ type: 'upsertSlabType', slabType: s }, s.id);
const FLOOR_TYPES: FloorType[] = [
  { id: 'ft_v_porcelanato', name: 'Piso de pedra clara (quartzo) sobre contrapiso', code: 'PV-1', description: '', cost: 0, layers: [camada('finish1', 'mat_quartzo_branco', 0.01), camada('substrate', 'mat_argamassa', 0.04), camada('structure', 'mat_concreto', 0.1)] },
  { id: 'ft_v_concreto', name: 'Concreto polido (garagem)', code: 'PV-2', description: '', cost: 0, layers: [camada('finish1', 'mat_concreto_aparente', 0.02), camada('structure', 'mat_concreto', 0.12)] },
  { id: 'ft_v_pedra', name: 'Pedra natural (varanda)', code: 'PV-3', description: '', cost: 0, layers: [camada('finish1', 'mat_pedra', 0.03), camada('substrate', 'mat_argamassa', 0.03), camada('structure', 'mat_concreto', 0.1)] },
  { id: 'ft_v_agua', name: 'Lâmina d’água (representação da piscina no 3D)', code: 'PV-5', description: 'A piscina do programa não aparece no 3D; esta lâmina a representa.', cost: 0, layers: [camada('finish1', 'mat_agua', 0.02)] },
  { id: 'ft_v_deck', name: 'Deck de madeira (cumaru)', code: 'PV-4', description: '', cost: 0, layers: [camada('finish1', 'mat_cumaru', 0.03), camada('substrate', 'mat_madeira', 0.05), camada('structure', 'mat_concreto', 0.1)] },
];
for (const f of FLOOR_TYPES) exec({ type: 'upsertFloorType', floorType: f }, f.id);

// ------------------------------------------------------------------ tipos de abertura (comerciais; caixilho preto)
const catalogo = store.project.openingTypes;
function clonaPreto(baseId: string, id: string, patch: Partial<OpeningType> = {}): string {
  const base = catalogo[baseId];
  if (!base) { falhas.push(`tipo de abertura base ${baseId} inexistente`); return baseId; }
  const t = { ...base, ...patch, id, frameMaterialId: patch.frameMaterialId ?? 'mat_aluminio_preto' } as OpeningType & { composition?: unknown; nominalRef?: unknown };
  // A composição do catálogo fixa a folha nominal (ex.: 1,70 × 2,10): ao mudar a medida ela venceria. Sem ela, o tipo segue
  // width/height/leaves (registrado em verificacao.md como problema do programa).
  if (patch.width !== undefined || patch.height !== undefined) { delete t.composition; delete t.nominalRef; }
  exec({ type: 'upsertOpeningType', openingType: t }, id);
  return id;
}
const OT = {
  portao: clonaPreto('ot_pcorrer4_320x210', 'ot_v_portao_840', { name: 'Portão de correr 4 folhas em ripas de freijó 840 × 240', width: 8.4, height: 2.4, leaves: 2, leafStyle: 'panel', leafMaterialId: 'mat_freijo' }),
  pivo: clonaPreto('ot_ppiv_150x270', 'ot_v_pivo_150x270', { name: 'Porta pivotante 150 × 270 em ripas de freijó', leafStyle: 'panel', leafMaterialId: 'mat_freijo' }),
  correr480: clonaPreto('ot_pcorrer4_320x210_min', 'ot_v_correr_480x260', { name: 'Porta de correr 4 folhas 480 × 260 (alumínio preto)', width: 4.8, height: 2.6, leaves: 2, leafStyle: 'glass' }),
  correr400: clonaPreto('ot_pcorrer4_320x210_min', 'ot_v_correr_400x260', { name: 'Porta de correr 4 folhas 400 × 260 (alumínio preto)', width: 4.0, height: 2.6, leaves: 2, leafStyle: 'glass' }),
  correr320: clonaPreto('ot_pcorrer4_320x210_min', 'ot_v_correr_320x260', { name: 'Porta de correr 4 folhas 320 × 260 (alumínio preto)', width: 3.2, height: 2.6, leaves: 2, leafStyle: 'glass' }),
  correr240: clonaPreto('ot_pcorrer3_240x210', 'ot_v_correr_240x260', { name: 'Porta de correr 240 × 260 (alumínio preto)', width: 2.4, height: 2.6, leafStyle: 'glass' }),
  j240: clonaPreto('ot_jc4_240x120', 'ot_v_j240x150', { name: 'Janela de correr 4 folhas 240 × 150 (alumínio preto)', width: 2.4, height: 1.5, sill: 0.9 }),
  j320: clonaPreto('ot_jc4_240x120', 'ot_v_j320x160', { name: 'Janela de correr 4 folhas 320 × 160 (alumínio preto)', width: 3.2, height: 1.6, sill: 0.8 }),
  j200: clonaPreto('ot_jc4_200x120', 'ot_v_j200x150', { name: 'Janela de correr 4 folhas 200 × 150 (alumínio preto)', width: 2.0, height: 1.5, sill: 0.9 }),
  j150: clonaPreto('ot_jc2_150x120', 'ot_v_j150x120', { name: 'Janela de correr 2 folhas 150 × 120 (alumínio preto)', sill: 1.1 }),
  j120: clonaPreto('ot_jc2_120x100', 'ot_v_j120x100', { name: 'Janela de correr 2 folhas 120 × 100 (alumínio preto)' }),
  maxim: clonaPreto('ot_jm_80x60', 'ot_v_jm80x60', { name: 'Janela maxim-ar 80 × 60 (alumínio preto)', sill: 1.6 }),
  fita: clonaPreto('ot_jfita3_180x60', 'ot_v_fita180x60', { name: 'Janela maxim-ar em fita 180 × 60 (alumínio preto)', sill: 1.8 }),
  rasgo: clonaPreto('ot_jpiso_200x260', 'ot_v_rasgo60x540', { name: 'Rasgo vertical fixo 60 × 540 (alumínio preto)', width: 0.6, height: 5.4, sill: 0.3 }),
  rasgoEsc: clonaPreto('ot_jpiso_200x260', 'ot_v_rasgo60x220', { name: 'Rasgo vertical fixo 60 × 220 (alumínio preto)', width: 0.6, height: 2.2, sill: 0.3 }),
  p80: 'ot_p80',
  p90: 'ot_p90',
  p70: 'ot_p80',
  embutir: 'ot_pembutir80',
  vao: 'ot_vao90',
  pmaster: 'ot_ppiv100',
  servico: 'ot_pvenez_80',
};

// ------------------------------------------------------------------ paredes
type OptsW = { topo?: string | null; altura?: number; noAttach?: boolean };
const paredes: Command[] = [];
function W(id: string, nivel: string, a: [number, number], b: [number, number], typeId: string, o: OptsW = {}): void {
  const topo = o.topo === undefined ? (nivel === T ? S : C) : o.topo;
  const base = topo ? { topLevelId: topo, topOffset: 0, attachTopToFloor: !o.noAttach } : { topLevelId: null, height: o.altura ?? 2.8 };
  paredes.push({ type: 'addWall', wall: makeWall({ id, typeId, levelId: nivel, a: P(...a), b: P(...b), ...base }) });
}
const BR = 'wt_v_ext_branca', CO = 'wt_v_ext_concreto', PE = 'wt_v_ext_pedra', MA = 'wt_v_ext_madeira', IN = 'wt_v_int15';

// Térreo — externas (sentido horário)
W('T-O1', T, [1.5, 6.0], [1.5, 12.2], PE);
W('T-O2', T, [1.5, 12.2], [1.5, 22.0], BR);
W('T-N1', T, [1.5, 22.0], [10.7, 22.0], BR);
W('T-N2', T, [10.7, 22.0], [18.5, 22.0], 'wt_v_cortina', { topo: C });
W('T-L3', T, [18.5, 22.0], [18.5, 15.6], CO, { topo: C });
W('T-L2', T, [18.5, 15.6], [18.5, 12.2], BR);
W('T-L1', T, [18.5, 12.2], [18.5, 6.0], PE);
W('T-S3', T, [18.5, 6.0], [14.3, 6.0], PE);
W('T-S2', T, [14.3, 6.0], [10.7, 6.0], MA);
W('T-S1', T, [10.7, 6.0], [1.5, 6.0], MA);
// Térreo — internas
W('T-I1', T, [10.7, 6.0], [10.7, 12.2], IN);
W('T-I2', T, [1.5, 12.2], [10.7, 12.2], IN);
W('T-I3', T, [4.7, 12.2], [4.7, 17.2], IN);
W('T-I4', T, [1.5, 17.2], [4.7, 17.2], IN);
W('T-I5', T, [14.3, 6.0], [14.3, 12.2], IN);
W('T-I6', T, [14.3, 10.0], [18.5, 10.0], IN);
W('T-I7', T, [16.4, 10.0], [16.4, 12.2], IN);
W('T-I8', T, [14.3, 12.2], [18.5, 12.2], IN);
// Varanda gourmet: empena de pedra a oeste (sol da tarde e vizinho), apoio da sacada
W('T-VO', T, [1.5, 22.0], [1.5, 25.0], PE);

// Superior — externas
W('S-O0', S, [1.5, 5.0], [1.5, 6.4], CO);
W('S-O1', S, [1.5, 6.4], [1.5, 22.0], CO);
W('S-N1', S, [1.5, 22.0], [10.7, 22.0], CO);
// Mureta de concreto da sacada no lado do vizinho (privacidade e sol da tarde), 1,10 m
W('S-VO', S, [1.5, 22.0], [1.5, 25.0], CO, { topo: null, altura: 1.1 });
W('S-L1', S, [18.5, 15.6], [18.5, 5.0], MA);
W('S-S4', S, [18.5, 5.0], [12.1, 5.0], MA);
W('S-X12', S, [12.1, 5.0], [12.1, 12.2], MA);
W('S-S1', S, [12.1, 6.4], [1.5, 6.4], BR);
// Superior — internas
W('S-I1', S, [6.1, 6.4], [6.1, 12.2], IN);
W('S-I2', S, [1.5, 9.8], [10.7, 9.8], IN);
W('S-I3', S, [4.1, 9.8], [4.1, 12.2], IN);
W('S-I4', S, [8.1, 9.8], [8.1, 12.2], IN);
W('S-I5', S, [10.7, 6.4], [10.7, 12.2], IN);
W('S-I6', S, [12.1, 8.8], [18.5, 8.8], IN);
W('S-I7', S, [15.8, 8.8], [15.8, 12.2], IN);
W('S-I8', S, [1.5, 12.2], [10.7, 12.2], IN);
W('S-I9', S, [12.1, 12.2], [18.5, 12.2], IN);
W('S-I10', S, [4.7, 13.6], [10.7, 13.6], IN);
W('S-I11', S, [4.7, 12.2], [4.7, 22.0], IN);
W('S-I12', S, [1.5, 16.6], [4.7, 16.6], IN);
W('S-I13', S, [10.7, 13.6], [10.7, 22.0], IN);

// ------------------------------------------------------------------ aberturas (offset = centro do vão a partir de a)
const aberturas: Command[] = [];
let nAb = 0;
function A(host: string, typeId: string, offset: number, mark = '', o: { flipFacing?: boolean; flipHand?: boolean; sill?: number } = {}): void {
  const kind = store.project.openingTypes[typeId]?.kind ?? 'door';
  aberturas.push({ type: 'addOpening', opening: { id: `AB-${++nAb}`, kind, typeId, hostId: host, offset, flipHand: o.flipHand ?? false, flipFacing: o.flipFacing ?? false, sillOverride: o.sill ?? null, mark } });
}
// Térreo
A('T-S1', OT.portao, 4.6, 'PG-01');
A('T-S2', OT.pivo, 1.4, 'PE-01');
A('T-S3', OT.j240, 2.1, 'J-01');
A('T-L1', OT.j150, 4.2, 'J-02', { sill: 1.0 });
A('T-L1', OT.maxim, 1.1, 'J-03');
A('T-L2', OT.j200, 1.7, 'J-04');
A('T-L3', OT.rasgo, 3.2, 'J-05');
A('T-N1', OT.correr240, 1.6, 'PC-01');
A('T-N1', OT.correr480, 6.2, 'PC-02');
A('T-O2', OT.servico, 0.8, 'P-01');
A('T-O2', OT.j120, 3.4, 'J-06', { sill: 1.1 });
A('T-O2', OT.j200, 7.4, 'J-07', { sill: 1.1 });
A('T-I2', OT.p80, 1.6, 'P-02');
A('T-I4', OT.p80, 2.6, 'P-03');
A('T-I5', OT.p90, 3.2, 'P-04');
A('T-I5', OT.p80, 4.6, 'P-05');
A('T-I6', OT.p70, 3.15, 'P-06');
// Superior
A('S-S1', OT.correr320, 8.3, 'PC-03');
A('S-S1', OT.correr320, 3.7, 'PC-04');
A('S-S1', OT.rasgoEsc, 0.7, 'J-08');
A('S-S4', OT.j320, 3.2, 'J-09');
A('S-L1', OT.j150, 8.7, 'J-10');
A('S-L1', OT.j120, 5.1, 'J-11', { sill: 1.1 });
A('S-L1', OT.j240, 1.7, 'J-12');
A('S-O1', OT.j120, 4.6, 'J-13', { sill: 1.1 });
A('S-O1', OT.fita, 8.0, 'J-14');
A('S-O1', OT.j150, 12.9, 'J-15');
A('S-N1', OT.j150, 1.6, 'J-16');
A('S-N1', OT.correr400, 6.2, 'PC-05');
A('S-I8', OT.embutir, 3.95, 'P-07');
A('S-I8', OT.embutir, 5.45, 'P-08');
A('S-I2', OT.vao, 3.95, 'P-09');
A('S-I2', OT.vao, 5.45, 'P-10');
A('S-I2', OT.p80, 1.3, 'P-11', { flipFacing: true });
A('S-I2', OT.p80, 7.9, 'P-12', { flipFacing: true, flipHand: true });
A('S-I9', OT.p80, 0.7, 'P-13');
A('S-I6', OT.p80, 0.9, 'P-14');
A('S-I7', OT.p80, 1.7, 'P-15');
A('S-I10', OT.pmaster, 5.1, 'P-16', { flipHand: true });
A('S-I11', OT.p80, 3.0, 'P-17', { flipHand: true });
A('S-I12', OT.p80, 1.6, 'P-18');

// ------------------------------------------------------------------ lajes
const lajes: Command[] = [];
// Laje do pavimento superior pela face externa das paredes; vazio do estar (pé-direito duplo) e furo da escada.
lajes.push({ type: 'addSlab', slab: makeSlab({
  id: 'L-SUP', typeId: 'ls_v_piso_sup', levelId: S,
  boundary: [P(1.4, 4.9), P(18.6, 4.9), P(18.6, 15.6), P(10.8, 15.6), P(10.8, 22.1), P(1.4, 22.1)],
  holes: [rect(10.775, 7.0, 12.0, 12.2)],
}) });
// Sacada da suíte máster: laje em balanço sobre a varanda gourmet, 5 cm abaixo do piso interno.
lajes.push({ type: 'addSlab', slab: makeSlab({ id: 'L-SACADA', typeId: 'ls_v_balanco', levelId: S, heightOffset: -0.05, boundary: rect(1.4, 22.1, 10.8, 25.0) }) });
// Cobertura: laje plana com beirais em balanço (0,6 a 1,3 m) e dois rasgos zenitais com vidro.
const rasgoEscada = rect(10.85, 7.2, 11.95, 11.9);
const rasgoBanho3 = rect(8.8, 10.3, 10.2, 11.7);
lajes.push({ type: 'addSlab', slab: makeSlab({ id: 'L-COB', typeId: 'ls_v_cobertura', levelId: C, boundary: rect(0.8, 4.2, 19.2, 23.3), holes: [rasgoEscada, rasgoBanho3] }) });
lajes.push({ type: 'addSlab', slab: makeSlab({ id: 'L-CLAR1', typeId: 'ls_v_claraboia', levelId: C, heightOffset: 0.03, boundary: rasgoEscada }) });
lajes.push({ type: 'addSlab', slab: makeSlab({ id: 'L-CLAR2', typeId: 'ls_v_claraboia', levelId: C, heightOffset: 0.03, boundary: rasgoBanho3 }) });

// Pisos do térreo
const pool = { cx: 12.0, cy: 29.5, w: 10.0, l: 3.8 };
const poolRect = rect(pool.cx - pool.w / 2, pool.cy - pool.l / 2, pool.cx + pool.w / 2, pool.cy + pool.l / 2);
lajes.push({ type: 'addFloor', floor: makeFloor({ id: 'F-SOCIAL', typeId: 'ft_v_porcelanato', levelId: T, boundary: [P(1.4, 12.2), P(10.7, 12.2), P(10.7, 5.9), P(18.6, 5.9), P(18.6, 22.1), P(1.4, 22.1)] }) });
lajes.push({ type: 'addFloor', floor: makeFloor({ id: 'F-GARAGEM', typeId: 'ft_v_concreto', levelId: T, boundary: rect(1.4, 5.9, 10.7, 12.2) }) });
lajes.push({ type: 'addFloor', floor: makeFloor({ id: 'F-VARANDA', typeId: 'ft_v_pedra', levelId: T, boundary: rect(1.4, 22.1, 10.8, 25.0) }) });
lajes.push({ type: 'addFloor', floor: makeFloor({ id: 'F-DECK', typeId: 'ft_v_deck', levelId: T, boundary: [P(10.8, 22.1), P(18.6, 22.1), P(18.6, 31.4), P(1.4, 31.4), P(1.4, 25.0), P(10.8, 25.0)], holes: [poolRect] }) });
lajes.push({ type: 'addFloor', floor: makeFloor({ id: 'F-AGUA', typeId: 'ft_v_agua', levelId: T, heightOffset: -0.06, boundary: poolRect }) });
// Calçada de acesso (rua → entrada e garagem)
lajes.push({ type: 'addFloor', floor: makeFloor({ id: 'F-ACESSO', typeId: 'ft_v_concreto', levelId: T, boundary: rect(1.4, 0.0, 14.2, 5.9) }) });

// ------------------------------------------------------------------ pilar da varanda gourmet
const estrutura: Command[] = [
  { type: 'addColumn', column: makeColumn({ id: 'PL-01', typeId: 'ct_round_30', levelId: T, at: P(10.55, 24.8), topLevelId: S, topOffset: -0.05, attachTopToFloor: true }) } as Command,
];

// ------------------------------------------------------------------ escada (reta, 18 espelhos de 17,2 cm, pisos de 29 cm, 1,15 m)
const ESC = { x0: 10.8, x1: 11.95, y0: 7.25, piso: 0.29, n: 18 };
const yR = (i: number): number => ESC.y0 + i * ESC.piso;
const escada: Command = {
  type: 'addStair',
  stair: makeStair({
    id: 'ESC-01', typeId: 'stt_monolitica', levelId: T, topLevelId: S, openingMode: 'none', openingMargin: 0, mark: 'ESC-01',
    components: [{
      id: 'ESC-01-l1', kind: 'run',
      boundaryLeft: [{ a: P(ESC.x0, yR(0)), b: P(ESC.x0, yR(ESC.n - 1)), sag: 0 }],
      boundaryRight: [{ a: P(ESC.x1, yR(0)), b: P(ESC.x1, yR(ESC.n - 1)), sag: 0 }],
      risers: Array.from({ length: ESC.n }, (_, i) => ({ a: P(ESC.x0, yR(i)), b: P(ESC.x1, yR(i)), sag: 0 })),
      path: [], generatedBy: 'straight',
    }],
  }),
};

// ------------------------------------------------------------------ guarda-corpos (vidro sem corrimão aparente) e brise de madeira
const tipos = store.project.tiposGuardaCorpo as Record<string, TipoGuardaCorpo>;
const vidroBase = tipos['gct_vidro']!;
const semPoste = { ...vidroBase.postes, inicio: { ...vidroBase.postes.inicio, ativo: false }, fim: { ...vidroBase.postes.fim, ativo: false }, canto: { ...vidroBase.postes.canto, ativo: false } };
const vidroPuro: TipoGuardaCorpo = {
  ...vidroBase, id: 'gct_v_vidro', name: 'Vidro laminado autoportante 1,10 m', code: 'GC-V1', description: 'Vidro laminado 10+10 engastado no piso, sem montantes.',
  corrimaos: [], postes: semPoste,
  preenchimentos: [{ ...(vidroBase.preenchimentos[0] as any), topo: { de: 'altura' }, deslocamentoTopo: 0 }],
};
const madeiraBase = tipos['gct_madeira']!;
const bal = madeiraBase.preenchimentos[0] as any;
const brise: TipoGuardaCorpo = {
  ...madeiraBase, id: 'gct_v_brise', name: 'Brise de madeira (ripas verticais)', code: 'GC-B1', description: 'Ripas de cumaru 4 × 10 cm a cada 12 cm, do piso à laje de cobertura.',
  altura: 2.85, corrimaos: [], trilhos: [], postes: semPoste, deslocamento: 0,
  preenchimentos: [{ ...bal, base: { de: 'hospedeiro' }, topo: { de: 'altura' }, periodo: 0.12, elementos: [{ ...bal.elementos[0], modelo: { perfil: { forma: 'retangular', largura: 0.04, altura: 0.1 }, materialId: 'mat_cumaru' } }], porDegrau: { ...bal.porDegrau, ativo: false } }],
  materialPadraoId: 'mat_cumaru',
};
exec({ type: 'upsertTipoGuardaCorpo', tipo: vidroPuro } as unknown as Command, 'gct_v_vidro');
exec({ type: 'upsertTipoGuardaCorpo', tipo: brise } as unknown as Command, 'gct_v_brise');
const gcs: Command[] = [];
function GC(id: string, nivel: string, typeId: string, pts: Array<[number, number]>, uso: 'varanda' | 'borda-laje' | 'mezanino' | 'livre', cotaBase = 0): void {
  gcs.push({ type: 'addGuardaCorpo', guardaCorpo: makeGuardaCorpo({ id, levelId: nivel, typeId, cotaBase, hospedeiro: { tipo: 'manual', uso, caminho: pts.map(([x, y]) => ({ x, y, dz: 0 })), fechado: false, ladoDeslocamento: 'centro' } }) } as unknown as Command);
}
GC('GC-SACADA', S, 'gct_v_vidro', [[1.6, 24.95], [10.75, 24.95], [10.75, 22.15]], 'varanda', -0.05);
GC('GC-VARANDA', S, 'gct_v_vidro', [[1.6, 4.95], [12.0, 4.95]], 'varanda');
GC('GC-VAZIO', S, 'gct_v_vidro', [[10.85, 15.65], [18.4, 15.65]], 'mezanino');
GC('BR-VARANDA', S, 'gct_v_brise', [[1.6, 5.12], [6.0, 5.12]], 'livre');
// Guarda-corpo da escada (lado aberto para o hall)
gcs.push({ type: 'addGuardaCorpo', guardaCorpo: makeGuardaCorpo({ id: 'GC-ESCADA', levelId: T, typeId: 'gct_v_vidro', hospedeiro: { tipo: 'escada', escadaId: 'ESC-01', lados: { esquerdo: { lance: false, patamar: false }, direito: { lance: true, patamar: false } }, posicaoBase: 'degrau' } }) } as unknown as Command);

// ------------------------------------------------------------------ piscina com borda para a vista (norte)
exec({ type: 'upsertPoolType', poolType: { ...(store.project.poolTypes as any).pool_alvenaria, id: 'pool_v_borda', name: 'Piscina de borda infinita (pastilha verde)', code: 'PIS-BI', edgeMaterialId: 'mat_pedra', edgeWidth: 0.25, floorMaterialId: 'mat_vidro_verde', wallMaterialId: 'mat_vidro_verde', depth: 1.4, waterDrop: 0.05 } } as unknown as Command, 'pool type');
const piscina: Command = { type: 'addPool', pool: makePool({ id: 'PIS-01', levelId: T, typeId: 'pool_v_borda', shape: 'rect', params: { width: pool.w, length: pool.l, center: P(pool.cx, pool.cy), rotation: 0 }, mark: 'PIS-01' }) } as unknown as Command;

// ------------------------------------------------------------------ terreno (declive de 1,8 m da rua para o fundo) e plataforma da casa
const terreno: Command[] = [
  { type: 'addTerrain', terrain: makeTerrain({ id: 'TER-01', levelId: T, name: 'Terreno natural', pontos: [-2, -2, 0.45, 22, -2, 0.45, 22, 42, -1.4, -2, 42, -1.4, 10, 20, -0.5], intervaloCurvas: 0.5, mestraCada: 2, espessuraBase: 0.6 }) } as unknown as Command,
  { type: 'addTerrainRegion', regiao: makeTerrainRegion({ id: 'TER-PLAT', levelId: T, terrenoId: 'TER-01', name: 'Plataforma da casa', papel: 'plataforma', contorno: rect(0.5, 4.5, 19.5, 31.6), cota: -0.15, taludeCorte: 1, taludeAterro: 2 }) } as unknown as Command,
];

// ------------------------------------------------------------------ ambientes e linhas de separação
const ambientes: Command[] = [];
let nR = 0;
function R(nivel: string, nome: string, x: number, y: number, pe: number): void {
  nR++;
  ambientes.push({ type: 'addRoom', room: makeRoom({ id: `AMB-${nR}`, levelId: nivel, name: nome, number: `${nivel === T ? 0 : 1}${String(nR).padStart(2, '0')}`, point: P(x, y), ceilingHeight: pe }) });
}
R(T, 'Garagem', 6.0, 9.0, 2.9);
R(T, 'Hall de entrada', 13.1, 8.0, 2.9);
R(T, 'Escritório', 16.4, 8.0, 2.9);
R(T, 'Lavabo', 15.35, 11.1, 2.9);
R(T, 'Depósito', 17.45, 11.1, 2.9);
R(T, 'Lavanderia', 3.1, 14.7, 2.9);
R(T, 'Jantar', 7.7, 14.7, 2.9);
R(T, 'Cozinha gourmet', 6.0, 19.6, 2.9);
R(T, 'Estar (pé-direito duplo)', 14.6, 18.0, 5.95);
R(S, 'Suíte 2', 3.8, 8.1, 2.85);
R(S, 'Banho suíte 2', 2.8, 11.0, 2.85);
R(S, 'Closet suíte 2', 5.1, 11.0, 2.85);
R(S, 'Suíte 3', 8.4, 8.1, 2.85);
R(S, 'Closet suíte 3', 7.1, 11.0, 2.85);
R(S, 'Banho suíte 3', 9.4, 11.0, 2.85);
R(S, 'Suíte 4', 15.3, 6.9, 2.85);
R(S, 'Closet suíte 4', 13.95, 10.5, 2.85);
R(S, 'Banho suíte 4', 17.15, 10.5, 2.85);
R(S, 'Sala íntima', 15.3, 13.9, 2.85);
R(S, 'Suíte máster', 7.7, 17.8, 2.85);
R(S, 'Closet máster', 3.1, 14.4, 2.85);
R(S, 'Banho máster', 3.1, 19.3, 2.85);
R(S, 'Circulação íntima', 8.0, 12.9, 2.85);
const separadores: Array<[string, [number, number], [number, number]]> = [
  [T, [4.7, 17.2], [10.7, 17.2]],
  [T, [10.7, 12.2], [10.7, 22.0]],
  [T, [10.7, 12.2], [14.3, 12.2]],
  [S, [10.7, 15.6], [18.5, 15.6]],
  [S, [12.1, 12.2], [12.1, 15.6]],
];
const seps: Command[] = separadores.map(([nivel, a, b], i) => ({ type: 'addRoomSeparator', levelId: nivel, separator: { id: `SEP-${i + 1}`, a: P(...a), b: P(...b) } }) as unknown as Command);

// ------------------------------------------------------------------ forros de gesso (onde há forro; o estar duplo mostra a laje)
const forros: Command[] = [];
let nF = 0;
function F(nivel: string, r: V[], h: number): void {
  forros.push({ type: 'addCeiling', ceiling: makeCeiling({ id: `FO-${++nF}`, typeId: 'ct_gesso', levelId: nivel, boundary: r, heightOffset: h }) } as Command);
}
F(T, rect(10.8, 6.1, 14.225, 12.2), 2.9); // hall
F(T, rect(14.375, 6.1, 18.4, 9.925), 2.9); // escritório
F(T, rect(4.775, 12.275, 10.7, 17.2), 2.9); // jantar
F(T, rect(1.6, 17.275, 10.7, 21.9), 2.9); // cozinha
F(T, rect(10.7, 12.275, 18.4, 15.6), 2.9); // estar íntimo (sob a sala íntima)
F(S, rect(4.775, 13.675, 10.625, 21.9), 2.85); // suíte máster
F(S, rect(1.6, 6.475, 6.025, 9.725), 2.85); // suíte 2
F(S, rect(6.175, 6.475, 10.625, 9.725), 2.85); // suíte 3
F(S, rect(12.175, 5.1, 18.4, 8.725), 2.85); // suíte 4
F(S, rect(12.175, 12.275, 18.4, 15.6), 2.85); // sala íntima

// ------------------------------------------------------------------ móveis da biblioteca
const familias = new Map(BIBLIOTECA_BASE.map((f) => [f.id, f]));
const usadas = new Set<string>();
const moveis: Command[] = [];
let nM = 0;
type Frente = 'N' | 'S' | 'L' | 'O';
const ROT: Record<Frente, number> = { S: 0, N: Math.PI, L: Math.PI / 2, O: -Math.PI / 2 };
/** Peça com centro (cx, cy), frente voltada para `frente`; L e P em metros (largura e profundidade da família). */
function M(nivel: string, familyId: string, cx: number, cy: number, frente: Frente, L: number, Pm: number, values: Record<string, number | string | boolean> = {}, z = 0): void {
  if (!familias.has(familyId)) { falhas.push(`família ${familyId} não existe na biblioteca`); return; }
  usadas.add(familyId);
  const th = ROT[frente];
  const c = Math.cos(th), s = Math.sin(th);
  // origem local (0,0) = centro − R·(L/2, P/2)
  const x = cx - (c * L / 2 - s * Pm / 2);
  const y = cy - (s * L / 2 + c * Pm / 2);
  moveis.push({ type: 'addComponent', component: { id: `MV-${++nM}`, kind: 'component', familyId, typeId: null, levelId: nivel, x, y, z, rotation: th, mirrored: false, values: { L: Math.round(L * 1000), P: Math.round(Pm * 1000), ...values }, mark: '' } } as unknown as Command);
}
// Estar: zona de TV sob a sala íntima e estar de pé-direito duplo voltado para a piscina
M(T, 'fam_painel_ripado_rack', 16.4, 12.45, 'N', 3.2, 0.38);
M(T, 'fam_sofa', 16.4, 15.0, 'S', 2.8, 0.95);
M(T, 'fam_mesa_centro', 16.4, 13.95, 'S', 1.2, 0.6);
M(T, 'fam_sofa_l', 13.4, 19.2, 'L', 2.8, 1.7);
M(T, 'fam_poltrona', 17.3, 18.4, 'O', 0.85, 0.85);
M(T, 'fam_poltrona', 17.3, 19.8, 'O', 0.85, 0.85);
M(T, 'fam_mesa_centro', 15.4, 19.1, 'S', 1.2, 0.7);
// Jantar (8 lugares) e pendentes
M(T, 'fam_mesa_jantar', 7.7, 14.9, 'S', 2.4, 1.0);
for (const dx of [-0.8, 0, 0.8]) {
  M(T, 'fam_cadeira', 7.7 + dx, 14.9 - 0.8, 'N', 0.48, 0.5);
  M(T, 'fam_cadeira', 7.7 + dx, 14.9 + 0.8, 'S', 0.48, 0.5);
  M(T, 'fam_luz_pendente', 7.7 + dx, 14.9, 'S', 0.3, 0.3, { A: 1250 }, 1.65);
}
M(T, 'fam_cadeira', 7.7 - 1.5, 14.9, 'L', 0.48, 0.5);
M(T, 'fam_cadeira', 7.7 + 1.5, 14.9, 'O', 0.48, 0.5);
// Cozinha gourmet: torres na parede da lavanderia, bancada da pia sob a janela oeste, ilha com cooktop
M(T, 'fam_geladeira', 2.0, 17.65, 'N', 0.8, 0.7);
M(T, 'fam_torre_forno', 2.7, 17.6, 'N', 0.6, 0.6);
M(T, 'fam_paneleiro', 3.3, 17.6, 'N', 0.6, 0.6);
M(T, 'fam_base_pia', 1.88, 19.4, 'L', 1.2, 0.6);
M(T, 'fam_base_gavetas', 1.88, 20.6, 'L', 1.2, 0.6);
M(T, 'fam_ilha_gourmet', 6.4, 19.3, 'S', 3.0, 1.1);
for (const dx of [-0.9, 0, 0.9]) {
  M(T, 'fam_banqueta', 6.4 + dx, 20.25, 'S', 0.4, 0.4);
  M(T, 'fam_luz_pendente', 6.4 + dx, 19.3, 'S', 0.3, 0.3, { A: 1150 }, 1.75);
}
// Varanda gourmet: bancada com churrasqueira junto à empena de pedra, mesa de 6 lugares
M(T, 'fam_balcao_cava', 1.9, 24.0, 'L', 1.8, 0.6);
M(T, 'fam_mesa_jantar', 6.8, 24.0, 'S', 2.2, 0.9, { tipoTampo: 'madeira' });
for (const dx of [-0.75, 0, 0.75]) M(T, 'fam_cadeira', 6.8 + dx, 24.0 + 0.75, 'S', 0.48, 0.5);
M(T, 'fam_banco_corrido', 6.8, 23.3, 'N', 2.0, 0.35);
// Escritório
M(T, 'fam_mesa_escritorio_l', 17.4, 7.3, 'O', 1.6, 1.4);
M(T, 'fam_cadeira_bracos', 16.3, 7.3, 'L', 0.58, 0.54);
M(T, 'fam_estante', 15.6, 9.75, 'S', 1.6, 0.3);
// Lavabo (louças fora do eixo da porta), lavanderia
M(T, 'fam_bancada_cuba', 16.08, 11.1, 'O', 1.0, 0.5);
M(T, 'fam_vaso_sanitario', 14.9, 11.78, 'S', 0.37, 0.68);
M(T, 'fam_maquina_lavar', 2.0, 16.75, 'N', 0.6, 0.6);
M(T, 'fam_armario_lavanderia', 2.9, 16.8, 'N', 1.0, 0.4);
// Suítes 2 e 3: cama com a cabeceira na parede lateral, closet de passagem, banho com acesso pelo quarto
M(S, 'fam_cama', 1.575 + 1.0, 8.1, 'L', 1.6, 2.0);
M(S, 'fam_criado_mudo', 1.575 + 0.2, 8.1 - 1.15, 'L', 0.5, 0.4);
M(S, 'fam_criado_mudo', 1.575 + 0.2, 8.1 + 1.15, 'L', 0.5, 0.4);
M(S, 'fam_cama', 10.625 - 1.0, 8.1, 'O', 1.6, 2.0);
M(S, 'fam_criado_mudo', 10.625 - 0.2, 8.1 - 1.15, 'O', 0.5, 0.4);
M(S, 'fam_criado_mudo', 10.625 - 0.2, 8.1 + 1.15, 'O', 0.5, 0.4);
M(S, 'fam_closet_aberto', 4.175 + 0.275, 11.0, 'L', 2.2, 0.55);
M(S, 'fam_closet_aberto', 8.025 - 0.275, 11.0, 'O', 2.2, 0.55);
M(S, 'fam_bancada_cuba', 2.6, 12.125 - 0.25, 'S', 1.6, 0.5);
M(S, 'fam_vaso_sanitario', 1.575 + 0.34, 10.5, 'L', 0.37, 0.68);
M(S, 'fam_bancada_cuba', 9.6, 12.125 - 0.25, 'S', 1.6, 0.5);
M(S, 'fam_vaso_sanitario', 10.625 - 0.34, 10.5, 'O', 0.37, 0.68);
// Suíte 4
M(S, 'fam_cama', 15.3, 8.725 - 1.0, 'S', 1.6, 2.0);
M(S, 'fam_criado_mudo', 14.15, 8.725 - 0.2, 'S', 0.5, 0.4);
M(S, 'fam_criado_mudo', 16.45, 8.725 - 0.2, 'S', 0.5, 0.4);
M(S, 'fam_roupeiro_correr', 14.55, 12.125 - 0.33, 'S', 2.2, 0.65);
M(S, 'fam_closet_aberto', 14.55, 8.875 + 0.28, 'N', 2.2, 0.55);
M(S, 'fam_bancada_cuba', 18.12, 9.8, 'O', 1.2, 0.5);
M(S, 'fam_vaso_sanitario', 18.08, 11.6, 'O', 0.37, 0.68);
// Sala íntima
M(S, 'fam_painel_ripado_rack', 15.3, 12.45, 'N', 2.6, 0.38);
M(S, 'fam_sofa', 15.3, 14.75, 'S', 2.4, 0.9);
// Suíte máster: cama voltada para a vista (norte), estar junto à porta da sacada
M(S, 'fam_cama', 7.7, 13.675 + 1.05, 'N', 1.93, 2.1);
M(S, 'fam_criado_mudo', 7.7 - 1.35, 13.675 + 0.22, 'N', 0.55, 0.45);
M(S, 'fam_criado_mudo', 7.7 + 1.35, 13.675 + 0.22, 'N', 0.55, 0.45);
M(S, 'fam_poltrona', 6.2, 20.2, 'L', 0.8, 0.85);
M(S, 'fam_poltrona', 9.2, 20.2, 'O', 0.8, 0.85);
M(S, 'fam_mesa_lateral', 7.7, 20.2, 'S', 0.45, 0.45);
M(S, 'fam_closet_aberto', 1.575 + 0.3, 14.4, 'L', 3.6, 0.6, { vaos: 4 });
M(S, 'fam_closet_aberto', 3.4, 12.275 + 0.3, 'S', 2.4, 0.6);
M(S, 'fam_bancada_cuba', 3.1, 21.65, 'S', 1.8, 0.55);
M(S, 'fam_box_reto', 2.2, 17.8, 'N', 1.2, 0.04);
M(S, 'fam_vaso_sanitario', 4.3, 18.6, 'O', 0.37, 0.68);
// Sacada
M(S, 'fam_poltrona', 3.0, 23.7, 'N', 0.8, 0.85);
M(S, 'fam_poltrona', 4.2, 23.7, 'N', 0.8, 0.85);
M(S, 'fam_mesa_lateral', 3.6, 24.4, 'S', 0.45, 0.45);

// ------------------------------------------------------------------ aplica (ordem: paredes, lajes, aberturas, resto)
for (const c of paredes) exec(c, (c as any).wall.id);
for (const c of lajes) exec(c, (c as any).slab?.id ?? (c as any).floor?.id);
for (const c of aberturas) exec(c, `${(c as any).opening.id} em ${(c as any).opening.hostId}`);
for (const c of estrutura) exec(c, 'pilar');
exec(escada, 'escada');
for (const c of gcs) exec(c, (c as any).guardaCorpo.id);
exec(piscina, 'piscina');
for (const c of terreno) exec(c, 'terreno');
for (const c of seps) exec(c, 'separador');
for (const c of ambientes) exec(c, (c as any).room.name);
for (const c of forros) exec(c, 'forro');
for (const id of usadas) exec({ type: 'upsertFamily', family: familias.get(id)! } as unknown as Command, id);
for (const c of moveis) exec(c, `${(c as any).component.id} ${(c as any).component.familyId}`);
// Porta de correr na pele de vidro do estar (células de baixo, no eixo da piscina)
for (const [i, flip] of [[2, false], [4, true]] as Array<[number, boolean]>) {
  exec({ type: 'setCellOpening', wallId: 'T-N2', i, j: 0, openingTypeId: 'ot_cortina_pgiro_vidro_100x240', flipHand: flip, flipFacing: false, mark: `PC-0${4 + i}`, fit: 'cell', fundir: false }, `porta na cortina ${i}`);
}
exec({ type: 'setView3D', patch: { showLevels: false } } as Command, 'vista 3D');
exec({ type: 'setProjectName', name: 'Casa Vitrine — residência de alto padrão' } as Command, 'nome');

const p = store.project;
mkdirSync(dirname(SAIDA), { recursive: true });
writeFileSync(SAIDA, serializeProject(p, 1));
const cont: Record<string, number> = {};
for (const e of Object.values(p.elements)) cont[e.kind] = (cont[e.kind] ?? 0) + 1;
console.log(`gravado ${SAIDA}`);
console.log(`elementos: ${JSON.stringify(cont)}`);
console.log(falhas.length ? `FALHAS (${falhas.length}):\n  ${falhas.join('\n  ')}` : 'sem falhas de comando');
