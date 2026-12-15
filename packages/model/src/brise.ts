import { dist, type Vec2 } from '@hestia/geom';
import { t, type Lang } from './i18n.ts';
import type { Brise, EstruturaBrise, ModulosBrise, SecaoRipaBrise, SentidoRipasBrise, TipoBrise, TipoModuloBrise } from './briseTypes.ts';
import type { Id, Project } from './types.ts';

/** Tipo padrão de brise quando o projeto não escolhe outro. */
export const DEFAULT_TIPO_BRISE_ID: Id = 'brise_ripado_vertical';

type BriseInput = Pick<Brise, 'id' | 'levelId' | 'typeId' | 'a' | 'b'> & Partial<Omit<Brise, 'order' | 'kind'>>;

/** Constrói um brise com os campos padrão; `order` é atribuído pelo comando addBrise. */
export function makeBrise(b: BriseInput): Omit<Brise, 'order'> {
  return {
    kind: 'brise',
    cotaBase: 0,
    altura: null,
    afastamento: null,
    mark: '',
    comments: '',
    ...b,
  };
}

/** Tipos de brise iniciais no idioma pedido. Valores típicos de mercado (conferir). */
export function tiposBrise(lang: Lang = 'pt'): TipoBrise[] {
  const base = (
    id: string,
    code: string,
    nome: Parameters<typeof t>[1],
    desc: Parameters<typeof t>[1],
    direcaoRipas: SentidoRipasBrise,
    secaoRipas: SecaoRipaBrise,
    espacamento: number,
    modulos: ModulosBrise | null = null,
    materialRipasId = 'mat_madeira',
  ): TipoBrise => ({
    id,
    name: t(lang, nome),
    code,
    description: t(lang, desc),
    direcaoRipas,
    secaoRipas,
    espacamento,
    afastamento: 0.15,
    altura: 2.8,
    materialRipasId,
    materialEstruturaId: 'mat_aco',
    estrutura: {
      secaoLargura: 0.05,
      secaoEspessura: 0.05,
      // CONFERIR: valor típico de mercado (conferir)
      espacamentoMaximo: 1.5,
      materialId: 'mat_aco',
    },
    modulos,
    cost: 0,
  });
  const madeira = 'mat_madeira';
  const aco = 'mat_aco';
  return [
    base('brise_ripado_vertical', 'BR-V', 'md_brise_type_vertical', 'md_brise_type_vertical_desc', 'vertical', { largura: 0.05, espessura: 0.03 }, 0.05, null, madeira),
    base('brise_ripado_horizontal', 'BR-H', 'md_brise_type_horizontal', 'md_brise_type_horizontal_desc', 'horizontal', { largura: 0.05, espessura: 0.03 }, 0.05, null, madeira),
    base('brise_modulos_fixos', 'BR-MF', 'md_brise_type_fixos', 'md_brise_type_fixos_desc', 'vertical', { largura: 0.04, espessura: 0.02 }, 0.04, { tipo: 'fixo', larguraModulo: 1.2 }, madeira),
    base('brise_modulos_correr', 'BR-MC', 'md_brise_type_correr', 'md_brise_type_correr_desc', 'horizontal', { largura: 0.04, espessura: 0.02 }, 0.04, { tipo: 'correr', larguraModulo: 1.0 }, madeira),
    base('brise_modulos_camarao', 'BR-CM', 'md_brise_type_camarao', 'md_brise_type_camarao_desc', 'vertical', { largura: 0.03, espessura: 0.02 }, 0.04, { tipo: 'camarao', larguraModulo: 0.8 }, aco),
  ];
}

export const DEFAULT_TIPOS_BRISE: TipoBrise[] = tiposBrise('pt');

/** Mapa de tipos do projeto; sem mapa gravado (arquivo antigo), valem os tipos prontos. */
export function tiposBriseOf(p: Pick<Project, 'tiposBrise'>, lang: Lang = 'pt'): Record<Id, TipoBrise> {
  if (p.tiposBrise) return p.tiposBrise;
  return Object.fromEntries(tiposBrise(lang).map((x) => [x.id, x]));
}

/** Tipo do brise pelo id; sem tipo gravado cai no padrão, no primeiro do projeto ou no primeiro pronto. */
export function tipoBriseOf(p: Pick<Project, 'tiposBrise'>, typeId: Id, lang: Lang = 'pt'): TipoBrise {
  const mapa = tiposBriseOf(p, lang);
  const found = mapa[typeId];
  if (found) return found;
  return mapa[DEFAULT_TIPO_BRISE_ID] ?? Object.values(mapa)[0] ?? tiposBrise(lang)[0]!;
}

/** Parâmetros efetivos da instância: cota absoluta, altura, afastamento e eixo local. */
export interface BriseResolvido {
  brise: Brise;
  type: TipoBrise;
  comprimento: number;
  altura: number;
  afastamento: number;
  cotaBase: number;
  baseZ: number;
  topoZ: number;
  /** Direção unitária a→b e normal à esquerda. */
  u: Vec2;
  n: Vec2;
  direcaoRipas: SentidoRipasBrise;
  secao: SecaoRipaBrise;
  espacamento: number;
  materialRipasId: Id;
  materialEstruturaId: Id;
  estrutura: EstruturaBrise | null;
  modulos: ModulosBrise | null;
}

const UNIT_X: Vec2 = { x: 1, y: 0 };

/** Resolve a instância com o tipo e o nível (sem lançar; dados inválidos dão comprimento/altura zero). */
export function briseResolvido(p: Pick<Project, 'tiposBrise' | 'levels'>, b: Brise, lang: Lang = 'pt'): BriseResolvido {
  const type = tipoBriseOf(p, b.typeId, lang);
  const dx = b.b.x - b.a.x;
  const dy = b.b.y - b.a.y;
  const comprimento = Math.hypot(dx, dy);
  const u = comprimento > 1e-9 ? { x: dx / comprimento, y: dy / comprimento } : UNIT_X;
  const n = { x: -u.y, y: u.x };
  const altura = b.altura ?? type.altura;
  const afastamento = b.afastamento ?? type.afastamento;
  const elevacao = p.levels.find((l) => l.id === b.levelId)?.elevation ?? 0;
  const baseZ = elevacao + b.cotaBase;
  return {
    brise: b,
    type,
    comprimento,
    altura,
    afastamento,
    cotaBase: b.cotaBase,
    baseZ,
    topoZ: baseZ + altura,
    u,
    n,
    direcaoRipas: type.direcaoRipas,
    secao: { ...type.secaoRipas },
    espacamento: type.espacamento,
    materialRipasId: type.materialRipasId,
    materialEstruturaId: type.materialEstruturaId,
    estrutura: type.estrutura ? { ...type.estrutura, materialId: type.estrutura.materialId ?? type.materialEstruturaId } : null,
    modulos: type.modulos ? { ...type.modulos } : null,
  };
}

/** Comprimento do traçado em planta (m). */
export const briseLength = (b: Pick<Brise, 'a' | 'b'>): number => dist(b.a, b.b);

/** Direção unitária e normal à esquerda do traçado a→b. */
export function briseEixo(b: Pick<Brise, 'a' | 'b'>): { u: Vec2; n: Vec2 } {
  const dx = b.b.x - b.a.x;
  const dy = b.b.y - b.a.y;
  const len = Math.hypot(dx, dy);
  const u = len > 1e-9 ? { x: dx / len, y: dy / len } : UNIT_X;
  return { u, n: { x: -u.y, y: u.x } };
}

/** Ponto no referencial local do brise: `s` ao longo de a→b e `t` na normal (afastamento positivo à esquerda). */
export function brisePontoLocal(b: Pick<Brise, 'a' | 'b'>, s: number, t: number): Vec2 {
  const { u, n } = briseEixo(b);
  return { x: b.a.x + u.x * s + n.x * t, y: b.a.y + u.y * s + n.y * t };
}

/** Uma linha de ripas ao longo de `dimensao`: ripas de `largura` e folga livre `espacamento`, centradas. */
export interface LayoutRipas {
  quantidade: number;
  passo: number;
  /** Início (s ou z relativo) de cada ripa. */
  inicios: number[];
}

export function layoutRipas(dimensao: number, largura: number, espacamento: number): LayoutRipas {
  if (!(dimensao > 0) || !(largura > 0)) return { quantidade: 0, passo: 0, inicios: [] };
  const folga = Math.max(0, espacamento);
  const passo = largura + folga;
  const quantidade = Math.max(1, Math.floor((dimensao + folga) / passo + 1e-9));
  const total = quantidade * largura + (quantidade - 1) * folga;
  const inicio = Math.max(0, (dimensao - total) / 2);
  return { quantidade, passo, inicios: Array.from({ length: quantidade }, (_, i) => inicio + i * passo) };
}

/** Peça prismática do brise no referencial local (s ao longo de a→b, t na normal, z absoluto). */
export interface PecaBrise {
  tipo: 'ripa' | 'montante';
  materialId: Id;
  s0: number;
  s1: number;
  t0: number;
  t1: number;
  z0: number;
  z1: number;
}

/** Peças do brise (ripas e montantes opcionais), com os materiais por parte. */
export function brisePecas(p: Pick<Project, 'tiposBrise' | 'levels'>, b: Brise, lang: Lang = 'pt'): PecaBrise[] {
  const r = briseResolvido(p, b, lang);
  if (!(r.comprimento > 0) || !(r.altura > 0) || !(r.secao.largura > 0) || !(r.secao.espessura > 0)) return [];
  const out: PecaBrise[] = [];
  const meio = r.secao.espessura / 2;
  const t0 = r.afastamento - meio;
  const t1 = r.afastamento + meio;
  if (r.direcaoRipas === 'vertical') {
    for (const s of layoutRipas(r.comprimento, r.secao.largura, r.espacamento).inicios) {
      out.push({ tipo: 'ripa', materialId: r.materialRipasId, s0: s, s1: s + r.secao.largura, t0, t1, z0: r.baseZ, z1: r.topoZ });
    }
  } else {
    for (const z of layoutRipas(r.altura, r.secao.largura, r.espacamento).inicios) {
      const za = r.baseZ + z;
      out.push({ tipo: 'ripa', materialId: r.materialRipasId, s0: 0, s1: r.comprimento, t0, t1, z0: za, z1: za + r.secao.largura });
    }
  }
  const est = r.estrutura;
  if (est && est.secaoLargura > 0 && est.secaoEspessura > 0 && est.espacamentoMaximo > 0) {
    const w = Math.min(est.secaoLargura, r.comprimento);
    const n = r.comprimento <= w + 1e-9 ? 1 : Math.max(2, Math.ceil((r.comprimento - w) / est.espacamentoMaximo - 1e-9) + 1);
    const centroT = r.afastamento - meio - est.secaoEspessura / 2;
    for (let i = 0; i < n; i++) {
      const cs = n === 1 ? r.comprimento / 2 : w / 2 + (i * (r.comprimento - w)) / (n - 1);
      out.push({
        tipo: 'montante',
        materialId: est.materialId,
        s0: Math.max(0, cs - w / 2),
        s1: Math.min(r.comprimento, cs + w / 2),
        t0: centroT - est.secaoEspessura / 2,
        t1: centroT + est.secaoEspessura / 2,
        z0: r.baseZ,
        z1: r.topoZ,
      });
    }
  }
  return out;
}

/** Retângulo local `{s0,s1,t0,t1,z0,z1}` de uma peça intersectando o plano horizontal `z`. */
export function briseInterseccaoPlano(p: Pick<Project, 'tiposBrise' | 'levels'>, b: Brise, z: number, lang: Lang = 'pt'): PecaBrise[] {
  return brisePecas(p, b, lang).filter((q) => z >= q.z0 - 1e-9 && z <= q.z1 + 1e-9);
}

/** Polígono em planta (mundo) de uma peça local. */
export function brisePecaPoligono(b: Pick<Brise, 'a' | 'b'>, q: Pick<PecaBrise, 's0' | 's1' | 't0' | 't1'>): Vec2[] {
  return [
    brisePontoLocal(b, q.s0, q.t0),
    brisePontoLocal(b, q.s1, q.t0),
    brisePontoLocal(b, q.s1, q.t1),
    brisePontoLocal(b, q.s0, q.t1),
  ];
}

/** Peça com polígono em planta e cotas absolutas (para 3D, corte e plano). */
export interface PecaBriseMundo extends PecaBrise {
  poligono: Vec2[];
}

export function brisePecasMundo(p: Pick<Project, 'tiposBrise' | 'levels'>, b: Brise, lang: Lang = 'pt'): PecaBriseMundo[] {
  return brisePecas(p, b, lang).map((q) => ({ ...q, poligono: brisePecaPoligono(b, q) }));
}

/** Contorno em planta do brise (caixa das peças ou o próprio eixo). */
export function briseOutlines(p: Pick<Project, 'tiposBrise' | 'levels'>, b: Brise): Vec2[][] {
  const pecas = brisePecasMundo(p, b);
  if (pecas.length > 0) return pecas.map((q) => q.poligono);
  return [[b.a, b.b]];
}

/** Pontos da caixa em planta (extensão do modelo). */
export function brisePontosExtensao(p: Pick<Project, 'tiposBrise' | 'levels'>, b: Brise): Vec2[] {
  const r = briseResolvido(p, b);
  const cantos: Vec2[] = [
    brisePontoLocal(b, 0, r.afastamento),
    brisePontoLocal(b, r.comprimento, r.afastamento),
    brisePontoLocal(b, 0, r.afastamento - r.secao.espessura),
    brisePontoLocal(b, r.comprimento, r.afastamento - r.secao.espessura),
  ];
  return [b.a, b.b, ...cantos];
}

/** Módulo/folha do brise. */
export interface ModuloBrise {
  indice: number;
  tipo: TipoModuloBrise;
  s0: number;
  s1: number;
  folhas: number;
  movel: boolean;
}

/** Módulos/folhas do painel: sem `modulos` no tipo, um módulo contínuo fixo. */
export function briseModulos(p: Pick<Project, 'tiposBrise' | 'levels'>, b: Brise, lang: Lang = 'pt'): ModuloBrise[] {
  const r = briseResolvido(p, b, lang);
  const L = r.comprimento;
  if (!(L > 0)) return [];
  const cfg = r.modulos;
  if (!cfg || !(cfg.larguraModulo > 0)) return [{ indice: 0, tipo: 'fixo', s0: 0, s1: L, folhas: 1, movel: false }];
  const n = Math.max(1, Math.ceil(L / cfg.larguraModulo - 1e-9));
  const folhas = cfg.tipo === 'fixo' ? 1 : 2;
  return Array.from({ length: n }, (_, i) => ({
    indice: i,
    tipo: cfg.tipo,
    s0: (i * L) / n,
    s1: ((i + 1) * L) / n,
    folhas,
    movel: cfg.tipo !== 'fixo',
  }));
}

/** Quantitativos de um brise. */
export interface BriseQuantities {
  briseId: Id;
  mark: string;
  typeId: Id;
  levelId: Id;
  comprimento: number;
  altura: number;
  areaPainel: number;
  ripas: number;
  comprimentoRipas: number;
  volumeRipas: number;
  montantes: number;
  comprimentoMontantes: number;
  volumeMontantes: number;
  modulos: number;
  folhasFixas: number;
  folhasMoveis: number;
  areaFixa: number;
  areaMovel: number;
  volumeTotal: number;
  materialRipasId: Id;
  materialEstruturaId: Id;
  custo: number;
}

/** Quantitativos de um brise, com volumes por material e áreas fixa/móvel. */
export function briseQuantities(p: Pick<Project, 'tiposBrise' | 'levels'>, b: Brise, lang: Lang = 'pt'): BriseQuantities {
  const r = briseResolvido(p, b, lang);
  const pecas = brisePecas(p, b, lang);
  const ripas = pecas.filter((q) => q.tipo === 'ripa');
  const montantes = pecas.filter((q) => q.tipo === 'montante');
  const compRipa = r.direcaoRipas === 'vertical' ? r.altura : r.comprimento;
  const compriMontante = r.altura;
  const comprimentoRipas = ripas.length * compRipa;
  const volumeDe = (q: PecaBrise): number => (q.s1 - q.s0) * (q.t1 - q.t0) * (q.z1 - q.z0);
  const volumeRipas = ripas.reduce((s, q) => s + volumeDe(q), 0);
  const est = r.estrutura;
  const comprimentoMontantes = montantes.length * compriMontante;
  const volumeMontantes = montantes.reduce((s, q) => s + volumeDe(q), 0);
  const modulos = briseModulos(p, b, lang);
  const folhasFixas = modulos.filter((m) => !m.movel).reduce((s, m) => s + m.folhas, 0);
  const folhasMoveis = modulos.filter((m) => m.movel).reduce((s, m) => s + m.folhas, 0);
  const areaMovel = modulos.filter((m) => m.movel).reduce((s, m) => s + (m.s1 - m.s0) * r.altura, 0);
  const areaPainel = r.comprimento * r.altura;
  return {
    briseId: b.id,
    mark: b.mark,
    typeId: b.typeId,
    levelId: b.levelId,
    comprimento: r.comprimento,
    altura: r.altura,
    areaPainel,
    ripas: ripas.length,
    comprimentoRipas,
    volumeRipas,
    montantes: montantes.length,
    comprimentoMontantes,
    volumeMontantes,
    modulos: modulos.length,
    folhasFixas,
    folhasMoveis,
    areaFixa: Math.max(0, areaPainel - areaMovel),
    areaMovel,
    volumeTotal: volumeRipas + volumeMontantes,
    materialRipasId: r.materialRipasId,
    materialEstruturaId: est?.materialId ?? r.materialEstruturaId,
    custo: r.type.cost * areaPainel,
  };
}

/** Quantitativos de todos os brises do projeto, na ordem de criação. */
export function briseQuantitiesOfProject(p: Pick<Project, 'elements' | 'tiposBrise' | 'levels'>, lang: Lang = 'pt'): BriseQuantities[] {
  return Object.values(p.elements)
    .filter((e): e is Brise => e.kind === 'brise')
    .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((b) => briseQuantities(p, b, lang));
}
