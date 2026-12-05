import { otComposicao } from './catalogoAberturasBase.ts';
import { openingName, type Lang } from './i18n.ts';
import type { OpeningFamilyId } from './opening.ts';
import {
  COMPOSITION_VERSION,
  type CompositionNode,
  type LeafOptions,
  type OpeningComposition,
} from './openingComposition.ts';
import type { OpeningLeaves, OpeningType, PlanSymbol } from './openingTypes.ts';
import type { Id } from './types.ts';

/*
 * Catálogo de portas e janelas próprias para parede cortina (ficha C1). O montante da cortina já faz o papel de batente
 * onde a folha encosta, então os tipos daqui dispensam guarnição e acabamentos de alvenaria (alizar, peitoril saliente,
 * verga e contraverga) e usam o perfil de alumínio mais fino dos presets (`prf_alu_l20`, largura visível de 25 mm).
 * A medida é do VÃO (como nas janelas do catálogo), não da folha: é o vão que a célula da cortina recebe.
 */

/** Perfil de alumínio mais fino de `OPENING_PROFILE_PRESETS` (linha 20: 25 mm de largura visível, 80 mm de profundidade). */
const PERFIL_ALUMINIO_FINO = 'prf_alu_l20';
const LARGURA_PERFIL = 0.025;
const PROFUNDIDADE_PERFIL = 0.08;

interface TipoDeCortina {
  id: Id;
  code: string;
  name: string;
  kind: OpeningType['kind'];
  width: number;
  height: number;
  sill: number;
  leaves: OpeningLeaves;
  plan: PlanSymbol;
  family: OpeningFamilyId;
  leaf: LeafOptions;
}

/** Composição de uma célula de folha, com o batente fino e sem alizar (o montante da cortina é o batente). */
function composicao(t: TipoDeCortina): OpeningComposition {
  const layout: CompositionNode = {
    kind: 'cell',
    id: 'c1',
    content: { kind: 'leaf', family: t.family, plan: t.plan, leaves: t.leaves, options: t.leaf },
  };
  return {
    version: COMPOSITION_VERSION,
    nominal: { ref: 'opening', width: t.width, height: t.height },
    frame: { style: 'simple', profile: { presetId: PERFIL_ALUMINIO_FINO }, depthMode: 'wall' },
    layout,
  };
}

function tipo(t: TipoDeCortina): OpeningType {
  const base: Omit<OpeningType, 'frameMaterialId' | 'glassMaterialId' | 'closure' | 'composition'> = {
    id: t.id,
    code: t.code,
    name: t.name,
    kind: t.kind,
    width: t.width,
    height: t.height,
    sill: t.sill,
    leaves: t.leaves,
    plan: t.plan,
    frameStyle: 'simple',
    frameWidth: LARGURA_PERFIL,
    frameDepth: PROFUNDIDADE_PERFIL,
  };
  return otComposicao(base, composicao(t), 'mat_aluminio');
}

/** Folha de vidro de porta (puxador de puxar, vidro de 10 mm). */
const PORTA_VIDRO: LeafOptions = {
  leafStyle: 'glass',
  leafMaterialId: 'mat_vidro',
  glassThickness: 0.01,
  handle: 'pull',
};

/**
 * Folha de vidro de janela (sem maçaneta). A espessura da folha (25 mm) não passa da largura do perfil fino: com a folha
 * aberta a 90° a dobradiça fica a `J + folga` (29 mm) da borda do vão, e os 30 mm padrão a levariam 1 mm para fora dele.
 */
const JANELA_VIDRO: LeafOptions = { leafStyle: 'glass', leafMaterialId: 'mat_vidro', glassThickness: 0.01, leafThickness: LARGURA_PERFIL };

/** Painel fixo de veneziana (lâminas), para ventilação. */
const PAINEL_VENEZIANA: LeafOptions = { leafStyle: 'louver' };

const CATALOGO_CORTINA_PT: OpeningType[] = [
  // Portas de vidro (giro, correr, pivotante e duas folhas de giro).
  tipo({
    id: 'ot_cortina_pgiro_vidro_90x210',
    code: 'PC-01',
    name: 'Cortina — Porta de giro 1 folha de vidro 90 x 210',
    kind: 'door',
    width: 0.9,
    height: 2.1,
    sill: 0,
    leaves: 1,
    plan: 'swing',
    family: 'door_swing',
    leaf: PORTA_VIDRO,
  }),
  tipo({
    id: 'ot_cortina_pgiro_vidro_100x240',
    code: 'PC-02',
    name: 'Cortina — Porta de giro 1 folha de vidro 100 x 240',
    kind: 'door',
    width: 1.0,
    height: 2.4,
    sill: 0,
    leaves: 1,
    plan: 'swing',
    family: 'door_swing',
    leaf: PORTA_VIDRO,
  }),
  tipo({
    id: 'ot_cortina_pcorrer_vidro_180x210',
    code: 'PC-03',
    name: 'Cortina — Porta de correr 2 folhas de vidro 180 x 210',
    kind: 'door',
    width: 1.8,
    height: 2.1,
    sill: 0,
    leaves: 2,
    plan: 'sliding',
    family: 'door_sliding',
    leaf: PORTA_VIDRO,
  }),
  tipo({
    id: 'ot_cortina_pcorrer_vidro_240x240',
    code: 'PC-04',
    name: 'Cortina — Porta de correr 2 folhas de vidro 240 x 240',
    kind: 'door',
    width: 2.4,
    height: 2.4,
    sill: 0,
    leaves: 2,
    plan: 'sliding',
    family: 'door_sliding',
    leaf: PORTA_VIDRO,
  }),
  tipo({
    id: 'ot_cortina_ppiv_vidro_120x270',
    code: 'PC-05',
    name: 'Cortina — Porta pivotante de vidro 120 x 270',
    kind: 'door',
    width: 1.2,
    height: 2.7,
    sill: 0,
    leaves: 1,
    plan: 'pivot',
    family: 'door_pivot',
    leaf: PORTA_VIDRO,
  }),
  /*
   * PC-06 fica sem puxador de catálogo: o motor agrupa as ferragens das duas folhas de uma mesma célula (`handle-c1`) e,
   * com forma de vão, recoloca o grupo inteiro numa folha só; o puxador não cabe e sai do modelo. Sem puxador as peças
   * do tipo continuam com a forma.
   */
  tipo({
    id: 'ot_cortina_pgiro2_vidro_160x240',
    code: 'PC-06',
    name: 'Cortina — Porta de giro 2 folhas de vidro 160 x 240',
    kind: 'door',
    width: 1.6,
    height: 2.4,
    sill: 0,
    leaves: 2,
    plan: 'double',
    family: 'door_double',
    leaf: PORTA_VIDRO,
  }),
  // Janelas e painel de ventilação: maxim-ar, oscilobatente e veneziana fixa.
  tipo({
    id: 'ot_cortina_jmax_100x80',
    code: 'JC-01',
    name: 'Cortina — Janela maxim-ar 100 x 80',
    kind: 'window',
    width: 1.0,
    height: 0.8,
    sill: 1.0,
    leaves: 1,
    plan: 'casement',
    family: 'window_casement',
    leaf: JANELA_VIDRO,
  }),
  tipo({
    id: 'ot_cortina_jmax_150x80',
    code: 'JC-02',
    name: 'Cortina — Janela maxim-ar 150 x 80',
    kind: 'window',
    width: 1.5,
    height: 0.8,
    sill: 1.0,
    leaves: 1,
    plan: 'casement',
    family: 'window_casement',
    leaf: JANELA_VIDRO,
  }),
  tipo({
    id: 'ot_cortina_joscilo_80x120',
    code: 'JC-03',
    name: 'Cortina — Janela oscilobatente 80 x 120',
    kind: 'window',
    width: 0.8,
    height: 1.2,
    sill: 1.0,
    leaves: 1,
    plan: 'hinged',
    family: 'window_hinged',
    leaf: JANELA_VIDRO,
  }),
  tipo({
    id: 'ot_cortina_jven_100x60',
    code: 'JC-04',
    name: 'Cortina — Painel de ventilação veneziana 100 x 60',
    kind: 'window',
    width: 1.0,
    height: 0.6,
    sill: 1.0,
    leaves: 1,
    plan: 'louver',
    family: 'window_louver',
    leaf: PAINEL_VENEZIANA,
  }),
];

/** Ids das esquadrias próprias de parede cortina (a marca do catálogo, já que `OpeningType` não tem categoria/tag/uso). */
export const IDS_ESQUADRIA_CORTINA: readonly Id[] = CATALOGO_CORTINA_PT.map((t) => t.id);

const CONJUNTO_CORTINA: ReadonlySet<Id> = new Set(IDS_ESQUADRIA_CORTINA);

/** Verdadeiro para os tipos de esquadria do catálogo de parede cortina. */
export function ehEsquadriaDeCortina(id: Id): boolean {
  return CONJUNTO_CORTINA.has(id);
}

/** Catálogo de esquadrias de parede cortina no idioma pedido (nomes são gerados na criação). */
export function catalogoCortina(lang: Lang = 'pt'): OpeningType[] {
  return CATALOGO_CORTINA_PT.map((x) => ({ ...x, name: openingName(x.name, lang) }));
}

/** Catálogo de esquadrias de parede cortina em PT (compatibilidade); use `catalogoCortina(lang)` para o idioma ativo. */
export const CATALOGO_CORTINA_BR: OpeningType[] = catalogoCortina('pt');
