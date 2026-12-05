// Esquadria na célula da parede cortina (decisão 0056, §7.2 a §7.5): colocar (modo "preencher célula" ou "ajustar grade à
// porta"), trocar tipo, inverter e remover. Cada comando é UM passo de desfazer: a fusão de células vizinhas (§7.5.2),
// as linhas presas criadas (§7.4) e a remoção das linhas que sobraram entram no mesmo comando.
// A confirmação da fusão é do app: o comando recebe `fundir` explícito e, sem ele, recusa se a esquadria não couber.

import type { Command } from './commands.ts';
import { t, type Key, type Lang } from './i18n.ts';
import { type Id, type Project, type Wall } from './types.ts';
import { openingTypeById } from './openingNominal.ts';
import { TOL_SOLDA, celulaEm, centroEntre, regiaoRetangular, type Eixo } from './curtainGrade.ts';
import { normalizarParede, refGerada, type ParedeResolvida } from './curtainRemap.ts';
import { celulaDe, instanciaDe, marcarSegmentoBruto, resolucaoDe } from './curtainCommands.ts';
import { embutirNaCortina, folgaSobOTopo, folgasDaRegiao, retanguloDaRegiao, type FolgasRegiao, type Retangulo } from './curtainOpening.ts';
import {
  CURTAIN_LEAF_GAP,
  CURTAIN_LIMITS,
  CURTAIN_MIN_CELL,
  CURTAIN_MIN_REMAINDER,
  type AddedGridLine,
  type CellKey,
  type CellOverrideEntry,
  type CurtainInstance,
  type LineRef,
  type OpeningCellOverride,
  type SegmentRef,
} from './wallCurtainTypes.ts';

type Alinhamento = 'center' | 'start' | 'end';

/**
 * Erro de esquadria na célula. `chave` é a chave `md_ct_*` do dicionário do modelo: a ferramenta reconhece o caso de
 * fusão (`md_ct_opening_no_fit`) pela chave, não pelo texto, e traduz a mensagem no idioma da interface.
 */
export class ErroEsquadriaCelula extends Error {
  readonly chave: Key;
  constructor(chave: Key, lang: Lang) {
    super(t(lang, chave));
    this.name = 'ErroEsquadriaCelula';
    this.chave = chave;
  }
}

/** O que a esquadria pede à célula (vindo do comando novo ou do patch de um comando de troca). */
interface Pedido {
  openingTypeId: Id;
  flipHand: boolean;
  flipFacing: boolean;
  mark: string;
  fit: 'cell' | 'grid';
  align?: Alinhamento;
  fundir: boolean;
  sillOverride?: number | null;
}

/** Vizinho da região para a fusão: a linha (índice em `res.u` ou `res.v`) que o segmento removido cruza. */
interface Vizinho {
  eixo: Eixo;
  linha: number;
}

const dentroDoVao = (pos: number, A: number): boolean => pos > TOL_SOLDA && pos < A - TOL_SOLDA;

/** Todas as regiões da grade são retângulos (§5.2): é o que a fusão precisa garantir. */
function todasRetangulares(res: ParedeResolvida): boolean {
  for (const c of new Set(res.canon)) if (!regiaoRetangular(res.nu, res.nv, res.canon, c)) return false;
  return true;
}

/** Linha presa ainda usada por outra esquadria. */
function linhaEmUso(inst: CurtainInstance, id: Id): boolean {
  return (inst.cells ?? []).some((e) => e.override.kind === 'opening' && (e.override.linkedLines ?? []).includes(id));
}

/**
 * Apaga as linhas presas dadas que nenhuma outra esquadria usa (§7.4: "apagar a esquadria apaga as linhas..."). Os
 * segmentos que o ajuste removeu dessas linhas saem junto: a grade volta a ser a de antes da esquadria.
 */
function soltarLinhas(inst: CurtainInstance, ids: Id[], ligados: SegmentRef[] = []): void {
  // Os segmentos presos voltam primeiro (também os de linhas que outra esquadria ainda usa e que, por isso, não somem).
  if (ligados.length > 0 && inst.removedSegments) {
    inst.removedSegments = inst.removedSegments.filter((sg) => !ligados.some((l) => JSON.stringify(l.line) === JSON.stringify(sg.line) && l.k === sg.k));
  }
  for (const id of ids) {
    if (!(inst.addedLines ?? []).some((l) => l.id === id) || linhaEmUso(inst, id)) continue;
    inst.addedLines = (inst.addedLines ?? []).filter((l) => l.id !== id);
    if (inst.lineOverrides) inst.lineOverrides = inst.lineOverrides.filter((ov) => !('added' in ov.line && ov.line.added === id));
    if (inst.removedSegments) inst.removedSegments = inst.removedSegments.filter((sg) => !('added' in sg.line && sg.line.added === id));
  }
}

/** Distância (m) acima da base da região para o ponto que a identifica ao reler a grade (1 mm). */
const PONTO_NA_REGIAO = 0.001;

/** Célula (i, j) da grade que contém o ponto (x, z), em metros. Erro se o ponto está fora da parede. */
function celulaNoPonto(res: ParedeResolvida, x: number, z: number, lang: Lang): { i: number; j: number } {
  const i = celulaEm(res.bu, x);
  const j = celulaEm(res.bv, z);
  if (i < 0 || j < 0) throw new Error(t(lang, 'md_ct_cell_missing'));
  return { i, j };
}

/** Entrada da célula (i, j) na grade atual (normalizada): a região inteira, com a sua chave canônica. */
function entradaDaCelula(p: Project, wallId: Id, i: number, j: number, lang: Lang): { rc: number; entrada?: CellOverrideEntry } {
  normalizarParede(p, wallId);
  const { w, res } = resolucaoDe(p, wallId, lang);
  celulaDe(res, i, j, lang);
  const rc = res.canon[i * res.nv + j] as number;
  const entrada = (w.curtain?.cells ?? []).find((e) => res.canon[e.key.i * res.nv + e.key.j] === rc);
  return { rc, entrada };
}

/** Apaga toda sobrescrita da região `rc` e as linhas presas das esquadrias apagadas que sobrarem sem uso. */
function apagarNaRegiao(p: Project, wallId: Id, rc: number, lang: Lang): void {
  normalizarParede(p, wallId);
  const { w, res } = resolucaoDe(p, wallId, lang);
  const inst = instanciaDe(w);
  const naRegiao = (inst.cells ?? []).filter((e) => res.canon[e.key.i * res.nv + e.key.j] === rc);
  if (naRegiao.length === 0) return;
  const ids = naRegiao.flatMap((e) => (e.override.kind === 'opening' ? (e.override.linkedLines ?? []) : []));
  const ligados = naRegiao.flatMap((e) => (e.override.kind === 'opening' ? (e.override.linkedSegments ?? []) : []));
  inst.cells = (inst.cells ?? []).filter((e) => !naRegiao.includes(e));
  soltarLinhas(inst, ids, ligados);
  normalizarParede(p, wallId);
}

/** Escolhe o vizinho para fundir: na largura, à direita (ou à esquerda); na altura, acima (ou abaixo). */
function escolherVizinho(res: ParedeResolvida, r: Retangulo, faltaLargura: boolean): Vizinho | null {
  if (faltaLargura) {
    if (r.i1 + 1 < res.nu) return { eixo: 'u', linha: r.i1 };
    if (r.i0 > 0) return { eixo: 'u', linha: r.i0 - 1 };
    return null;
  }
  if (r.j1 + 1 < res.nv) return { eixo: 'v', linha: r.j1 };
  if (r.j0 > 0) return { eixo: 'v', linha: r.j0 - 1 };
  return null;
}

/** Referência (gravável) da linha `linha` de um eixo da grade resolvida. */
function refDaLinha(res: ParedeResolvida, eixo: Eixo, linha: number, lang: Lang): LineRef {
  const lg = (eixo === 'u' ? res.u : res.v)[linha];
  if (!lg) throw new Error(t(lang, 'md_ct_line_missing'));
  const A = eixo === 'u' ? res.L : res.H;
  return lg.added !== undefined ? { added: lg.added } : refGerada(eixo, lg.gerada as number, A, eixo === 'u' ? res.geradasU : res.geradasV);
}

/** Remove os segmentos que ligam a região ao vizinho (todas as fileiras ou colunas da região). Sem conferir a forma. */
function fundirPara(p: Project, wallId: Id, res: ParedeResolvida, r: Retangulo, v: Vizinho, lang: Lang): void {
  const ref = refDaLinha(res, v.eixo, v.linha, lang);
  if (v.eixo === 'u') for (let j = r.j0; j <= r.j1; j++) marcarSegmentoBruto(p, wallId, ref, j, lang);
  else for (let i = r.i0; i <= r.i1; i++) marcarSegmentoBruto(p, wallId, ref, i, lang);
}

/**
 * Remove TODOS os segmentos internos da região fundida (verticais e horizontais). A fusão em duas direções só tira os
 * segmentos da linha cruzada: sobra o segmento interno da fileira (ou coluna) nova, que o kernel exige removido para
 * ver a região como um retângulo só (senão acusa "célula não retangular" e corta a esquadria na fileira de baixo).
 */
function removerSegmentosInternos(p: Project, wallId: Id, res: ParedeResolvida, r: Retangulo, lang: Lang): void {
  for (let li = r.i0; li < r.i1; li++) {
    const ref = refDaLinha(res, 'u', li, lang);
    for (let j = r.j0; j <= r.j1; j++) marcarSegmentoBruto(p, wallId, ref, j, lang);
  }
  for (let li = r.j0; li < r.j1; li++) {
    const ref = refDaLinha(res, 'v', li, lang);
    for (let i = r.i0; i <= r.i1; i++) marcarSegmentoBruto(p, wallId, ref, i, lang);
  }
}

/** Id novo para uma linha presa, único entre as linhas da parede (determinístico: a célula e a ordem). */
function novoIdLinha(inst: CurtainInstance, base: string): Id {
  const usados = new Set((inst.addedLines ?? []).map((l) => l.id));
  let id = base;
  for (let k = 2; usados.has(id); k++) id = `${base}_${k}`;
  return id;
}

/** Chave canônica de uma célula da grade resolvida (índices, posição normalizada e topologia). */
function chaveDaCelula(res: ParedeResolvida, i: number, j: number): CellKey {
  return { i, j, s: centroEntre(res.bu, i) / res.L, z: centroEntre(res.bv, j) / res.H, nu: res.nu, nv: res.nv };
}

/** Onde a esquadria começa na vertical, em relação à base da região (m), e a linha de base que a janela pede. */
interface PlanoVertical {
  /** A esquadria começa no segmento de base da região derivado (porta sem peitoril): o vão sobe do piso. */
  derivada: boolean;
  /** Altura (m, sobre a base da região) da face de baixo do vão. */
  inicio: number;
  /** Posição absoluta (m) da linha nova na base do vão; ausente sem peitoril, ou com peitoril menor que uma célula. */
  base?: number;
}

/** Limiar de célula do tipo da parede: sobra menor que isto é absorvida e não vira célula nem linha. */
function limiarDoTipo(p: Project, w: Wall): number {
  const spec = p.wallTypes[w.typeId]?.curtain;
  return Math.max(spec?.minRemainder ?? CURTAIN_MIN_REMAINDER, spec?.minCell ?? CURTAIN_MIN_CELL);
}

/**
 * Plano vertical da esquadria numa região: porta sem peitoril sobe do piso (soleira derivada); com peitoril (janela, ou
 * peitoril por instância) nasce uma linha horizontal meio montante abaixo do vão, e a região abaixo dela recebe painel. Sem
 * espaço para uma célula (peitoril menor que o limiar mais meio montante) não há linha: o vão sobe sobre o montante da base.
 */
function planoVertical(f: FolgasRegiao, derivada: boolean, peitoril: number, limiar: number): PlanoVertical {
  if (derivada) return { derivada, inicio: peitoril };
  if (peitoril - f.meioLinhaH >= limiar) return { derivada, inicio: peitoril, base: f.z0 + peitoril - f.meioLinhaH };
  return { derivada, inicio: Math.max(peitoril, f.meioBase) };
}

/** Fronteiras (m) que o ajuste de grade planejou em volta da esquadria: cada uma só existe se a esquadria não encosta na borda da região. */
interface Fronteiras {
  esq?: number;
  dir?: number;
  topo?: number;
  /** Linha de baixo da esquadria (janela com peitoril): abaixo dela a região recebe painel. */
  base?: number;
}

/**
 * Linhas presas do ajuste de grade (§7.4): a porta de largura W e altura H (vão) na região `r`, centrada ou alinhada à
 * borda. Sobra menor que o limiar é absorvida (o alinhamento centrado passa à borda; sem sobra, sem linha).
 * Devolve as linhas a criar, o alinhamento efetivo e as fronteiras planejadas (com ou sem linha nova: a linha já pode existir).
 */
function linhasDoAjuste(
  w: Wall,
  res: ParedeResolvida,
  p: Project,
  f: FolgasRegiao,
  W: number,
  H: number,
  plano: PlanoVertical,
  alinhamento: Alinhamento,
): { posicoes: Array<{ axis: Eixo; pos: number }>; efetivo: Alinhamento; fronteiras: Fronteiras } {
  const limiar = limiarDoTipo(p, w);
  const Cw = f.s1 - f.s0;
  // O vão do kernel é medido entre as FACES dos montantes: cada lado da esquadria gasta meio montante e a folga da folha
  // (CURTAIN_LEAF_GAP). A largura bruta entre as linhas é a do vão mais isso, senão a esquadria sai menor que o tipo.
  const gasto = (esq: number, dir: number): number => W + esq + dir + 2 * CURTAIN_LEAF_GAP;
  const bruta = gasto(f.meioLinhaV, f.meioLinhaV);
  const sobraCada = (Cw - bruta) / 2;
  const efetivo: Alinhamento = alinhamento === 'center' && sobraCada < limiar ? 'start' : alinhamento;
  const fronteiras: Fronteiras = {};
  if (efetivo === 'center') {
    if (sobraCada >= limiar) {
      fronteiras.esq = f.s0 + sobraCada;
      fronteiras.dir = f.s1 - sobraCada;
    }
  } else if (efetivo === 'start') {
    const largura = gasto(f.meioEsq, f.meioLinhaV);
    if (Cw - largura >= limiar) fronteiras.dir = f.s0 + largura;
  } else {
    const largura = gasto(f.meioLinhaV, f.meioDir);
    if (Cw - largura >= limiar) fronteiras.esq = f.s1 - largura;
  }
  // A linha de cima fica meio montante acima do topo do vão, para a face de baixo do montante coincidir com ele.
  const topo = f.z0 + plano.inicio + H + f.meioLinhaH;
  if (f.z1 - topo >= limiar) fronteiras.topo = topo;
  if (plano.base !== undefined) fronteiras.base = plano.base;
  const posicoes: Array<{ axis: Eixo; pos: number }> = [];
  if (fronteiras.esq !== undefined) posicoes.push({ axis: 'u', pos: fronteiras.esq });
  if (fronteiras.dir !== undefined) posicoes.push({ axis: 'u', pos: fronteiras.dir });
  if (fronteiras.topo !== undefined) posicoes.push({ axis: 'v', pos: fronteiras.topo });
  if (fronteiras.base !== undefined) posicoes.push({ axis: 'v', pos: fronteiras.base });
  // Linha que já existe na grade (mesma posição) não é criada: a esquadria usa a que está lá.
  const existentes = { u: res.u.map((l) => l.pos), v: res.v.map((l) => l.pos) };
  const livres = posicoes.filter(({ axis, pos }) => dentroDoVao(pos, axis === 'u' ? res.L : res.H) && !existentes[axis].some((q) => Math.abs(q - pos) <= TOL_SOLDA));
  return { posicoes: livres, efetivo, fronteiras };
}

/** Índice da borda de `bordas` na posição `pos` (m), ou -1. */
const bordaEm = (bordas: number[], pos: number): number => bordas.findIndex((b) => Math.abs(b - pos) <= 1e-5);

/**
 * Depois de criar as linhas presas, a grade da região foi subdividida e os segmentos removidos antes (fusão da região ou do
 * usuário) foram remapeados pelo centro: um deles pode cair no segmento errado. Aqui a região original `f` é refeita em
 * peças retangulares, cada uma sem segmento interno: a esquadria (as linhas presas a delimitam), as faixas ao lado (esq e
 * dir, na altura toda da região) e a faixa acima. Os segmentos entre as peças (as linhas novas) ficam.
 */
function refazerPecas(p: Project, wallId: Id, res: ParedeResolvida, f: FolgasRegiao, fr: Fronteiras, lang: Lang): { iA: number; iB: number; jB: number; jT: number } | null {
  const i0 = bordaEm(res.bu, f.s0);
  const i1 = bordaEm(res.bu, f.s1) - 1;
  const j0 = bordaEm(res.bv, f.z0);
  const j1 = bordaEm(res.bv, f.z1) - 1;
  if (i0 < 0 || i1 < i0 || j0 < 0 || j1 < j0) return null;
  const iA = fr.esq === undefined ? i0 : bordaEm(res.bu, fr.esq);
  const iB = fr.dir === undefined ? i1 + 1 : bordaEm(res.bu, fr.dir);
  const jT = fr.topo === undefined ? j1 + 1 : bordaEm(res.bv, fr.topo);
  const jB = fr.base === undefined ? j0 : bordaEm(res.bv, fr.base);
  if (iA < i0 || iB > i1 + 1 || iA >= iB || jB < j0 || jT <= jB) return null;
  const pecas: Retangulo[] = [
    { i0, i1: iA - 1, j0, j1 }, // faixa à esquerda
    { i0: iB, i1, j0, j1 }, // faixa à direita
    { i0: iA, i1: iB - 1, j0: jT, j1 }, // faixa acima da esquadria
    { i0: iA, i1: iB - 1, j0, j1: jB - 1 }, // faixa abaixo da esquadria (janela com peitoril)
    { i0: iA, i1: iB - 1, j0: jB, j1: jT - 1 }, // a esquadria
  ];
  for (const r of pecas) if (r.i1 >= r.i0 && r.j1 >= r.j0) removerSegmentosInternos(p, wallId, res, r, lang);
  return { iA, iB, jB, jT };
}

/**
 * Remove o segmento `k` da linha presa `id` se todas as regiões continuam retângulos; senão deixa como estava. Devolve se removeu.
 * (O kernel só aceita regiões retangulares: um segmento que juntaria células em L não pode sair.)
 */
function removerSeRetangular(p: Project, wallId: Id, id: Id, k: number, lang: Lang): boolean {
  if (!marcarSegmentoBruto(p, wallId, { added: id }, k, lang)) return false;
  normalizarParede(p, wallId);
  const { w, res } = resolucaoDe(p, wallId, lang);
  if (todasRetangulares(res)) return true;
  const inst = instanciaDe(w);
  inst.removedSegments = (inst.removedSegments ?? []).filter((sg) => !('added' in sg.line && sg.line.added === id && sg.k === k));
  normalizarParede(p, wallId);
  return false;
}

/**
 * Os montantes verticais criados nas bordas da esquadria só existem na altura dela (linhas `ids`, fileiras `jB` a `jT - 1`):
 * os segmentos acima e abaixo saem, quando a região que sobra segue retangular (junto à faixa ao lado da esquadria o segmento
 * tem de ficar: sem ele a região viraria um L).
 */
function montantesSoNaAltura(p: Project, wallId: Id, ids: Id[], jB: number, jT: number, lang: Lang): void {
  const { res } = resolucaoDe(p, wallId, lang);
  for (const id of ids) for (let k = res.nv - 1; k >= 0; k--) if (k < jB || k >= jT) removerSeRetangular(p, wallId, id, k, lang);
}

/**
 * A travessa do topo da esquadria só existe sobre o vão dela (como no Revit: "remover segmentos" da linha presa). Os
 * segmentos da linha horizontal `id` fora das colunas `iA` a `iB - 1` saem, quando a região que sobra segue retangular.
 */
function travessaSoNoVao(p: Project, wallId: Id, id: Id, iA: number, iB: number, lang: Lang): void {
  const { res } = resolucaoDe(p, wallId, lang);
  for (let k = 0; k < res.nu; k++) if (k < iA || k >= iB) removerSeRetangular(p, wallId, id, k, lang);
}

/**
 * Coloca a esquadria na célula (i, j): substitui a sobrescrita da região (painel ou esquadria antiga) e as linhas presas
 * antigas; funde as vizinhas se preciso (com `fundir`); no modo "ajustar grade", cria as linhas presas; e grava a
 * sobrescrita na célula canônica da região que contém o centro da esquadria.
 */
function colocar(p: Project, wallId: Id, x: number, z: number, ped: Pedido, lang: Lang): void {
  const tipo = openingTypeById(p, ped.openingTypeId);
  if (!tipo) throw new Error(t(lang, 'md_ct_opening_type_missing'));
  // A célula é a que contém o ponto (x, z), lida na grade atual. Apagar a esquadria antiga pode tirar linhas presas e
  // mudar os índices, então a célula é lida de novo depois da remoção.
  normalizarParede(p, wallId);
  {
    const antes = resolucaoDe(p, wallId, lang).res;
    const c0 = celulaNoPonto(antes, x, z, lang);
    apagarNaRegiao(p, wallId, antes.canon[c0.i * antes.nv + c0.j] as number, lang);
  }

  const W = tipo.width;
  const H = tipo.height;
  // Tipo com composição (bandeira, lateral): não estica nem encolhe, então só serve no ajuste de grade (onde o vão é a composição).
  // No modo "preencher célula" sobraria um buraco, sem painel, em volta da esquadria.
  const fit: 'cell' | 'grid' = tipo.composition ? 'grid' : ped.fit;
  // Peitoril (m sobre a base da região): o valor por instância; senão o do tipo, se for janela. Porta sem peitoril fica no piso
  // (o kernel só lê o peitoril do tipo em janela: porta com `sill` no tipo mas sem valor por instância segue sobre o piso).
  const peitoril = typeof ped.sillOverride === 'number' ? Math.max(0, ped.sillOverride) : tipo.kind === 'window' ? Math.max(0, tipo.sill) : 0;
  const derivada = tipo.kind !== 'window' && peitoril <= TOL_SOLDA;
  let { w, res } = resolucaoDe(p, wallId, lang);
  const limiar = limiarDoTipo(p, w);
  const { i, j } = celulaNoPonto(res, x, z, lang);
  let fundiu = false;
  for (let passo = 0; ; passo++) {
    const r = retanguloDaRegiao(res, i, j);
    const f = folgasDaRegiao(p, w, res, r);
    // Nos dois modos o espaço que conta é o livre (entre as faces dos montantes): no ajuste de grade as linhas se afastam o
    // quanto for preciso para a esquadria ter exatamente o tamanho do tipo, e o kernel recorta o que passar.
    const largura = f.larguraLivre;
    const altura = f.alturaLivre;
    if (W <= largura + TOL_SOLDA && planoVertical(f, derivada, peitoril, limiar).inicio + H <= altura + TOL_SOLDA) break;
    if (!ped.fundir) throw new ErroEsquadriaCelula('md_ct_opening_no_fit', lang);
    const vizinho = passo <= res.nu + res.nv ? escolherVizinho(res, r, W > largura + TOL_SOLDA) : null;
    if (!vizinho) throw new ErroEsquadriaCelula('md_ct_opening_no_fit', lang);
    fundirPara(p, wallId, res, r, vizinho, lang);
    fundiu = true;
    normalizarParede(p, wallId);
    ({ w, res } = resolucaoDe(p, wallId, lang));
    if (!todasRetangulares(res)) throw new ErroEsquadriaCelula('md_ct_opening_funde_nao_retangular', lang);
  }

  const r = retanguloDaRegiao(res, i, j);
  if (fundiu) {
    removerSegmentosInternos(p, wallId, res, r, lang);
    normalizarParede(p, wallId);
    ({ w, res } = resolucaoDe(p, wallId, lang));
  }
  const f = folgasDaRegiao(p, w, res, r);
  const alinhamento = ped.align ?? 'center';
  const plano = planoVertical(f, derivada, peitoril, limiar);
  const ids: Id[] = [];
  let idTopo: Id | null = null;
  let idBase: Id | null = null;
  const idsVerticais: Id[] = [];
  let efetivo: Alinhamento = alinhamento;
  {
    const instGrade = instanciaDe(w);
    // No ajuste de grade: linhas nas bordas e no topo do vão. Nos dois modos: a linha de base da janela com peitoril.
    const ajuste: ReturnType<typeof linhasDoAjuste> =
      fit === 'grid'
        ? linhasDoAjuste(w, res, p, f, W, H, plano, alinhamento)
        : { posicoes: [], efetivo: alinhamento, fronteiras: plano.base !== undefined ? { base: plano.base } : {} };
    if (fit !== 'grid' && plano.base !== undefined && dentroDoVao(plano.base, res.H) && !res.v.some((l) => Math.abs(l.pos - plano.base!) <= TOL_SOLDA)) {
      ajuste.posicoes.push({ axis: 'v', pos: plano.base });
    }
    efetivo = ajuste.efetivo;
    const base = `ct_op_${i}_${j}`;
    for (const { axis, pos } of ajuste.posicoes) {
      if ((instGrade.addedLines ?? []).length >= CURTAIN_LIMITS.addedLines) throw new Error(t(lang, 'md_ct_limit_lines'));
      const id = novoIdLinha(instGrade, base);
      const linha: AddedGridLine = { id, axis, pos, boundTo: chaveDaCelula(res, i, j) };
      instGrade.addedLines = [...(instGrade.addedLines ?? []), linha];
      ids.push(id);
      if (axis === 'u') idsVerticais.push(id);
      else if (plano.base !== undefined && Math.abs(pos - plano.base) <= TOL_SOLDA) idBase = id;
      else idTopo = id;
    }
    if (ids.length > 0) {
      normalizarParede(p, wallId);
      ({ w, res } = resolucaoDe(p, wallId, lang));
      const colunas = refazerPecas(p, wallId, res, f, ajuste.fronteiras, lang);
      normalizarParede(p, wallId);
      if (colunas && idTopo !== null) travessaSoNoVao(p, wallId, idTopo, colunas.iA, colunas.iB, lang);
      if (colunas && idBase !== null) travessaSoNoVao(p, wallId, idBase, colunas.iA, colunas.iB, lang);
      if (colunas) montantesSoNaAltura(p, wallId, idsVerticais, colunas.jB, colunas.jT, lang);
      ({ w, res } = resolucaoDe(p, wallId, lang));
    }
  }

  // Centro da esquadria: determina a célula (e a região) que a recebe, na grade final.
  const cx = fit !== 'grid' || efetivo === 'center' ? (f.s0 + f.s1) / 2 : efetivo === 'start' ? f.s0 + W / 2 : f.s1 - W / 2;
  const cz = fit !== 'grid' ? ((plano.base ?? f.z0) + f.z1) / 2 : f.z0 + plano.inicio + H / 2;
  const ci = celulaEm(res.bu, cx);
  const cj = celulaEm(res.bv, cz);
  if (ci < 0 || cj < 0) throw new Error(t(lang, 'md_ct_cell_missing'));
  // Topo real (telhado, laje, perfil): a esquadria tem de caber sob o menor topo da região, com o montante de cima. Recusa em vez de cortar o vão
  // em silêncio ou furar o telhado; o erro desfaz o comando inteiro (linhas, fusão), porque o projeto só é gravado se o comando termina.
  {
    const sob = folgaSobOTopo(p, w, res, retanguloDaRegiao(res, ci, cj), f.z0 + plano.inicio + H);
    if (sob && sob.folga < -TOL_SOLDA) throw new ErroEsquadriaCelula('md_ct_opening_under_top', lang);
  }
  const rcFinal = res.canon[ci * res.nv + cj] as number;
  const canonI = Math.floor(rcFinal / res.nv);
  const canonJ = rcFinal - canonI * res.nv;

  // Peitoril que o kernel mede (sobre a base da região que ficou): ver `OpeningCellOverride.sillInRegion`.
  let sillInRegion: number | undefined;
  if (!derivada) {
    if (plano.base !== undefined) sillInRegion = fit === 'grid' ? f.meioLinhaH : 0;
    else sillInRegion = fit === 'grid' ? plano.inicio : plano.inicio - f.meioBase;
  }

  // Segmentos que o ajuste tirou das linhas presas (já normalizados): guardados para voltarem ao apagar ou trocar a esquadria.
  const ligados: SegmentRef[] = (instanciaDe(w).removedSegments ?? []).filter((sg) => 'added' in sg.line && ids.includes(sg.line.added));
  const override: OpeningCellOverride = {
    kind: 'opening',
    openingTypeId: ped.openingTypeId,
    flipHand: ped.flipHand,
    flipFacing: ped.flipFacing,
    fit: fit,
    mark: ped.mark,
    ...(fit === 'grid' ? { align: alinhamento } : {}),
    ...(ids.length > 0 ? { linkedLines: ids } : {}),
    ...(ligados.length > 0 ? { linkedSegments: ligados } : {}),
    ...(ped.sillOverride !== undefined ? { sillOverride: ped.sillOverride } : {}),
    ...(sillInRegion !== undefined ? { sillInRegion } : {}),
  };
  const inst = instanciaDe(w);
  inst.cells = [
    ...(inst.cells ?? []).filter((e) => res.canon[e.key.i * res.nv + e.key.j] !== rcFinal),
    { key: chaveDaCelula(res, canonI, canonJ), override },
  ];
  normalizarParede(p, wallId);
}

/** Troca só os campos do patch; o que muda o tamanho ou as linhas (tipo, ajuste, fusão) refaz a colocação. */
function atualizar(p: Project, c: Extract<Command, { type: 'updateCellOpening' }>, lang: Lang): void {
  const { entrada } = entradaDaCelula(p, c.wallId, c.i, c.j, lang);
  if (!entrada || entrada.override.kind !== 'opening') throw new Error(t(lang, 'md_ct_opening_missing'));
  const ov = entrada.override;
  const pt = c.patch;
  // Ponto dentro da região da esquadria (perto da base, no meio da largura): a colocação relê a célula depois de apagar.
  const { w, res } = resolucaoDe(p, c.wallId, lang);
  const f = folgasDaRegiao(p, w, res, retanguloDaRegiao(res, c.i, c.j));
  colocar(
    p,
    c.wallId,
    (f.s0 + f.s1) / 2,
    f.z0 + PONTO_NA_REGIAO,
    {
      openingTypeId: pt.openingTypeId ?? ov.openingTypeId,
      flipHand: pt.flipHand ?? ov.flipHand,
      flipFacing: pt.flipFacing ?? ov.flipFacing,
      mark: pt.mark ?? ov.mark,
      fit: pt.fit ?? ov.fit ?? 'cell',
      align: pt.align ?? ov.align,
      fundir: pt.fundir ?? false,
      sillOverride: pt.sillOverride !== undefined ? pt.sillOverride : ov.sillOverride,
    },
    lang,
  );
}

/** Recusa a porta de embutir numa célula de cortina (ver `embutirNaCortina`), antes de qualquer mudança no projeto. */
function recusarEmbutir(p: Project, openingTypeId: Id | undefined, lang: Lang): void {
  if (openingTypeId === undefined) return;
  const tipo = openingTypeById(p, openingTypeId);
  if (tipo && embutirNaCortina(tipo)) throw new ErroEsquadriaCelula('md_ct_opening_pocket', lang);
}

/** Aplica um comando de esquadria na célula. Devolve false quando o comando não é desta família. */
export function applyCurtainOpeningCommand(p: Project, c: Command, lang: Lang = 'pt'): boolean {
  switch (c.type) {
    case 'setCellOpening': {
      recusarEmbutir(p, c.openingTypeId, lang);
      const { res } = resolucaoDe(p, c.wallId, lang);
      celulaDe(res, c.i, c.j, lang);
      colocar(
        p,
        c.wallId,
        centroEntre(res.bu, c.i),
        centroEntre(res.bv, c.j),
        { openingTypeId: c.openingTypeId, flipHand: c.flipHand, flipFacing: c.flipFacing, mark: c.mark, fit: c.fit, align: c.align, fundir: c.fundir },
        lang,
      );
      return true;
    }
    case 'updateCellOpening':
      recusarEmbutir(p, c.patch.openingTypeId, lang);
      atualizar(p, c, lang);
      return true;
    case 'removeCellOpening': {
      const { rc, entrada } = entradaDaCelula(p, c.wallId, c.i, c.j, lang);
      if (!entrada || entrada.override.kind !== 'opening') throw new Error(t(lang, 'md_ct_opening_missing'));
      apagarNaRegiao(p, c.wallId, rc, lang);
      return true;
    }
    case 'clearCellOverride': {
      const { rc } = entradaDaCelula(p, c.wallId, c.i, c.j, lang);
      apagarNaRegiao(p, c.wallId, rc, lang);
      return true;
    }
    default:
      return false;
  }
}
