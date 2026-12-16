/**
 * Esquadrias das células da parede cortina como `Opening` VIRTUAL (decisão 0056, §7.1, §7.6 e §7.8): o 3D e a planta desenham a porta ou a janela da célula com
 * o MESMO código das esquadrias comuns (`buildOpeningModel`, `pecasDoModelo`, `openingViewOps`), de modo que folha, batente, ferragens, vidro, sentido de
 * giro e "abrir vãos" saem idênticos. Nada é gravado no projeto (a esquadria da cortina continua sendo a sobrescrita `OpeningCellOverride` da célula, e a
 * `Opening` hospedada em cortina continua sendo erro `opening-host-curtain`): aqui se monta, em memória, a abertura que o override descreve, no vão que o
 * kernel calculou (consulta 107, `ServicoCortina.portas`). Sem kernel pronto não há esquadria (nunca TypeScript no lugar do vão).
 *
 * O vão e a base vêm do kernel; o desenho sai do modelo de esquadrias do projeto, com a geometria do vão virtual em vez da do tipo (a largura e a altura do
 * vão da célula não são as nominais do tipo no modo "preencher"). O quadro da parede é o da cortina com uma camada de estrutura de uma profundidade só
 * (`curtain.depth`), de modo que o núcleo é o sistema inteiro e o plano central (`sMid`) é o mesmo do kernel.
 */
import {
  CURTAIN_LEAF_GAP,
  CURTAIN_MIN_CELL,
  CURTAIN_MIN_REMAINDER,
  curtainShadowLayer,
  folgasDaRegiao,
  isWall,
  mullionEfetivo,
  mullionTypesOf,
  openingTypeById,
  resolverParede,
  retanguloDaRegiao,
  type CellKey,
  type CurtainSpec,
  type Id,
  type MullionType,
  type Opening,
  type OpeningType,
  type ParedeResolvida,
  type Project,
  type Retangulo,
  type SubelementoCortina,
  type Wall,
  type WallType,
} from '@hestia/model';
import { buildFrame, normalAt, pointAt, tangentAt, type WallFrame } from './frame.ts';
import { temCortina, zDaCortina } from './cortinaProjeto.ts';
import { servicoCortina, type PortaCortinaProjeto } from './kernelCortinaServico.ts';
import { PAPEL_PLANTA_CORTINA } from './kernelCortinaTabelas.ts';
import { buildOpeningModel } from './openingModel.ts';
import type { OmitirLados } from './openingModelContext.ts';
import { SEM_CONTEXTO_PEDRA, contextoPedraDaAbertura, resolverSoleiraDaAbertura, type ContextoPedraAbertura } from './openingStoneContext.ts';
import type { OpeningModel, OpeningPart } from './openingModelTypes.ts';
import type { OpeningGeometry } from './types.ts';

/** Prefixo do id da esquadria virtual (nunca colide com o id de um elemento do projeto). */
const PREFIXO = 'cortina-esq|';

/** Id da esquadria virtual de uma célula (a canônica da região): estável entre as montagens, usado como id de elemento no 3D e na planta. */
export const idEsquadriaCortina = (wallId: Id, i: number, j: number): Id => `${PREFIXO}${wallId}|${i}|${j}`;

/** O id é de uma esquadria virtual de cortina? Devolve a parede e a célula canônica. */
export function lerIdEsquadriaCortina(id: Id): { wallId: Id; i: number; j: number } | null {
  if (!id.startsWith(PREFIXO)) return null;
  const m = /^(.*)\|(\d+)\|(\d+)$/.exec(id.slice(PREFIXO.length));
  return m ? { wallId: m[1]!, i: Number(m[2]), j: Number(m[3]) } : null;
}

/** Uma esquadria de célula pronta para desenhar. */
export interface EsquadriaCortina {
  /** `idEsquadriaCortina`. */
  id: Id;
  wallId: Id;
  /** Célula canônica da região, na grade atual do kernel. */
  i: number;
  j: number;
  /** Chave da sobrescrita no projeto (o que o estado do editor guarda como `subElemento`). */
  celula: CellKey;
  /** `Opening` em memória: mesmo tipo, marca e inversões do override; `hostId` = a parede cortina. */
  opening: Opening;
  /** Geometria do vão virtual (largura e altura do vão do kernel, `sill` = base do vão acima da base da cortina). */
  geometria: OpeningGeometry;
  /** Quadro da cortina (plano central e profundidade do sistema). */
  quadro: WallFrame;
  /** Cota absoluta da base da cortina (m). */
  baseZ: number;
  /** Altura da cortina (m): limite do vão. */
  altura: number;
  /** Linha do kernel (lados com montante, flags, vão). */
  porta: PortaCortinaProjeto;
  /** Lados em que o montante/travessa da grade já é o batente: omite o marco próprio (decisão 0056 §7.6). */
  omitirLados: OmitirLados;
  /** Arremates maciços das sobras pequenas do ajuste de grade (fora do vão virtual), com papel de marco. */
  arremates?: OpeningPart[];
}

/**
 * Lados do batente próprio a omitir: os que encostam em montante/travessa da grade (vêm do kernel). Numa porta com
 * soleira a base nunca é omitida — a soleira é peça da porta, não um batente duplicado. A soleira é resolvida com o
 * contexto da abertura: a regra automática (`external_or_floor_change`) só conta quando há face externa ou troca de piso.
 */
export function omitirLadosDaEsquadria(
  porta: Pick<PortaCortinaProjeto, 'lados'>,
  tipo: Pick<OpeningType, 'kind' | 'threshold' | 'leaves' | 'plan'>,
  o?: Pick<Opening, 'thresholdEnabled'>,
  ctx: ContextoPedraAbertura = SEM_CONTEXTO_PEDRA,
): OmitirLados {
  return {
    esquerda: porta.lados.esquerda,
    direita: porta.lados.direita,
    topo: porta.lados.topo,
    base: tipo.kind === 'door' && resolverSoleiraDaAbertura(tipo, o, ctx) !== null ? false : porta.lados.base,
  };
}

/** Quadro da cortina com o núcleo igual ao sistema inteiro (a camada única de `curtain.depth`). `null` para parede degenerada. */
function quadroDaCortina(w: Wall, tipo: WallType): WallFrame | null {
  if (!tipo.curtain) return null;
  const nucleo: WallType = { ...tipo, layers: [{ function: 'structure', materialId: '', thickness: tipo.curtain.depth, wraps: false }] };
  return buildFrame(w, nucleo);
}

/** Onde o sistema começa ao longo da parede (m, a partir de `a`): a ponta recuada por uma junção. Vem do contorno de planta do kernel; sem contorno, 0. */
function inicioDaCortina(p: Project, w: Wall, f: WallFrame): number {
  const linhas = servicoCortina().planta(p, w.levelId, 1.2, 0);
  const c = linhas?.find((l) => l.wallId === w.id && l.papel === PAPEL_PLANTA_CORTINA.contorno && l.pontos.length >= 4);
  if (!c) return 0;
  let t = Infinity;
  for (const q of c.pontos) t = Math.min(t, (q.x - f.a.x) * f.u.x + (q.y - f.a.y) * f.u.y);
  return Number.isFinite(t) && Math.abs(t) > 1e-6 ? Math.max(0, t) : 0;
}

/** Perfil do montante vizinho de uma fronteira da região (a do lado ou a de cima), com as sobrescritas da linha. */
function montanteDaFronteira(p: Project, w: Wall, res: ParedeResolvida, r: Retangulo, lado: 'esq' | 'dir' | 'topo'): MullionType | null {
  const spec = p.wallTypes[w.typeId]?.curtain;
  if (!spec) return null;
  const tipos = mullionTypesOf(p);
  if (lado === 'topo') {
    const idx = r.j1 + 1;
    const linha = idx > 0 && idx < res.nv ? res.v[idx - 1] : undefined;
    if (linha?.montante !== undefined) return linha.montante === null ? null : (tipos[linha.montante] ?? null);
    return mullionEfetivo(p, spec, idx === res.nv ? 'borderTop' : 'interiorHorizontal');
  }
  const idx = lado === 'esq' ? r.i0 : r.i1 + 1;
  const linha = idx > 0 && idx < res.nu ? res.u[idx - 1] : undefined;
  if (linha?.montante !== undefined) return linha.montante === null ? null : (tipos[linha.montante] ?? null);
  const papel = lado === 'esq' ? (idx === 0 ? 'borderStart' : 'interiorVertical') : (idx === res.nu ? 'borderEnd' : 'interiorVertical');
  return mullionEfetivo(p, spec, papel);
}

/** Peça de arremate maciça com a profundidade e o material do montante vizinho, no sistema local do vão. */
function pecaDeArremate(
  p: Project,
  f: WallFrame,
  spec: CurtainSpec,
  perfil: MullionType | null,
  id: string,
  role: 'jamb' | 'head',
  t0: number,
  t1: number,
  z0: number,
  z1: number,
): OpeningPart {
  const fallback =
    perfil ??
    mullionEfetivo(p, spec, 'interiorVertical') ??
    mullionEfetivo(p, spec, 'borderStart') ??
    mullionEfetivo(p, spec, 'interiorHorizontal') ??
    mullionEfetivo(p, spec, 'borderTop') ??
    null;
  const materialId = fallback?.materialId ?? curtainShadowLayer(p, spec).materialId;
  const prof = fallback ? (fallback.profile.shape === 'round' ? fallback.profile.width : fallback.profile.depth) : f.thickness;
  const desloc = fallback?.offset ?? 0;
  const sa = f.sign * (desloc - prof / 2);
  const sb = f.sign * (desloc + prof / 2);
  return {
    id,
    role,
    material: 'frame',
    materialId,
    box: {
      t0: Math.min(t0, t1),
      t1: Math.max(t0, t1),
      s0: Math.min(sa, sb),
      s1: Math.max(sa, sb),
      z0: Math.min(z0, z1),
      z1: Math.max(z0, z1),
    },
  };
}

/**
 * Arremates de sobra pequena do ajuste de grade (D27): quando a sobra não chega ao limiar do tipo, não nasce linha nem painel;
 * um perfil maciço do vão até a face do montante fecha o buraco, com o perfil do montante vizinho. Sobra menor que 1 mm não
 * cria peça; projeto antigo com `wholeModule` não tem sobra e fica idêntico.
 */
function arrematesDaEsquadria(
  p: Project,
  w: Wall,
  f: WallFrame,
  res: ParedeResolvida,
  q: PortaCortinaProjeto,
  inicio: number,
  spec: CurtainSpec | undefined,
  wholeModule: boolean,
): OpeningPart[] {
  if (!spec || !q.grade || wholeModule) return [];
  if (q.i < 0 || q.j < 0 || q.i >= res.nu || q.j >= res.nv) return [];
  const limiar = Math.max(spec.minRemainder ?? CURTAIN_MIN_REMAINDER, spec.minCell ?? CURTAIN_MIN_CELL);
  const MIN_SOBRA = 0.001;
  const r = retanguloDaRegiao(res, q.i, q.j);
  const fg = folgasDaRegiao(p, w, res, r);
  const fs0 = fg.s0 + fg.meioEsq;
  const fs1 = fg.s1 - fg.meioDir;
  const fzTopo = fg.z1 - fg.meioTopo;
  const qmid = (q.s0 + q.s1) / 2;
  const center = inicio + qmid;
  const half = (q.s1 - q.s0) / 2;
  const H = q.z1 - q.z0;
  const out: OpeningPart[] = [];
  const sobraEsq = inicio + q.s0 - fs0 - CURTAIN_LEAF_GAP;
  if (sobraEsq >= MIN_SOBRA - 1e-9 && sobraEsq < limiar - 1e-9) {
    const perfil = montanteDaFronteira(p, w, res, r, 'esq');
    out.push(pecaDeArremate(p, f, spec, perfil, 'arremate-left', 'jamb', fs0 - center, -half, 0, H));
  }
  const sobraDir = fs1 - (inicio + q.s1) - CURTAIN_LEAF_GAP;
  if (sobraDir >= MIN_SOBRA - 1e-9 && sobraDir < limiar - 1e-9) {
    const perfil = montanteDaFronteira(p, w, res, r, 'dir');
    out.push(pecaDeArremate(p, f, spec, perfil, 'arremate-right', 'jamb', half, fs1 - center, 0, H));
  }
  const sobraTopo = fzTopo - q.z1;
  if (sobraTopo >= MIN_SOBRA - 1e-9 && sobraTopo < limiar - 1e-9) {
    const perfil = montanteDaFronteira(p, w, res, r, 'topo');
    out.push(pecaDeArremate(p, f, spec, perfil, 'arremate-top', 'head', fs0 - center, fs1 - center, H, H + sobraTopo));
  }
  return out;
}

const memo = new WeakMap<Project, EsquadriaCortina[]>();

/**
 * As esquadrias virtuais de todas as cortinas do projeto (ou só as de um nível), na ordem das cortinas e das células. Vazio sem kernel pronto, sem cortina
 * ou sem esquadria. O resultado é memorizado por projeto (o serviço já memoriza a consulta).
 */
export function esquadriasDaCortina(p: Project, nivelId?: Id | null): EsquadriaCortina[] {
  if (!temCortina(p) || !servicoCortina().pronto()) return [];
  let todas = memo.get(p);
  if (!todas) {
    todas = montar(p);
    memo.set(p, todas);
  }
  return nivelId ? todas.filter((e) => (p.elements[e.wallId] as Wall | undefined)?.levelId === nivelId) : todas;
}

function montar(p: Project): EsquadriaCortina[] {
  const r = servicoCortina().portas(p);
  if (!r || r.portas.length === 0) return [];
  const out: EsquadriaCortina[] = [];
  const resolvidas = new Map<Id, ReturnType<typeof resolverParede>>();
  const inicios = new Map<Id, number>();
  for (const q of r.portas) {
    const w = p.elements[q.wallId];
    if (!w || !isWall(w) || !w.curtain || q.openingTypeId === null) continue;
    const tipoParede = p.wallTypes[w.typeId];
    const tipo = openingTypeById(p, q.openingTypeId);
    const f = tipoParede ? quadroDaCortina(w, tipoParede) : null;
    const z = zDaCortina(p, w);
    if (!f || !tipo || !z) continue;
    if (q.s1 - q.s0 < 1e-6 || q.z1 - q.z0 < 1e-6) continue;
    // A sobrescrita que deu origem à esquadria: a que está na região (a mesma célula canônica do kernel).
    if (!resolvidas.has(w.id)) resolvidas.set(w.id, resolverParede(p, w));
    const res = resolvidas.get(w.id);
    const canon = res ? res.canon[q.i * res.nv + q.j] : undefined;
    const dessaRegiao = (res?.celulas ?? []).filter((e) => e.override.kind === 'opening' && res!.canon[e.key.i * res!.nv + e.key.j] === canon);
    const entrada = dessaRegiao.find((e) => e.key.i === q.i && e.key.j === q.j) ?? dessaRegiao[0];
    if (!entrada || entrada.override.kind !== 'opening') continue;
    const ov = entrada.override;
    if (!inicios.has(w.id)) inicios.set(w.id, inicioDaCortina(p, w, f));
    const inicio = inicios.get(w.id)!;
    const offset = inicio + (q.s0 + q.s1) / 2;
    const id = idEsquadriaCortina(w.id, q.i, q.j);
    const opening: Opening = { id, kind: tipo.kind, typeId: tipo.id, hostId: w.id, offset, flipHand: q.flipMao, flipFacing: q.flipSentido, sillOverride: null, mark: ov.mark };
    const largura = q.s1 - q.s0;
    const altura = q.z1 - q.z0;
    const geometria: OpeningGeometry = {
      openingId: id,
      hostId: w.id,
      kind: tipo.kind,
      center: pointAt(f, offset, f.sMid),
      u: tangentAt(f, offset),
      n: normalAt(f, offset),
      width: largura,
      height: altura,
      roughWidth: largura,
      roughHeight: altura,
      sill: q.z0,
      thickness: f.thickness,
      sHi: f.sHi,
      sLo: f.sLo,
      leaves: tipo.leaves,
      plan: tipo.plan,
      flipHand: q.flipMao,
      flipFacing: q.flipSentido,
      offset,
    };
    const omitirLados = omitirLadosDaEsquadria(q, tipo, opening, contextoPedraDaAbertura(p, opening, f));
    const arremates = arrematesDaEsquadria(p, w, f, res!, q, inicio, tipoParede?.curtain, entrada.override.wholeModule === true);
    out.push({
      id,
      wallId: w.id,
      i: q.i,
      j: q.j,
      celula: entrada.key,
      opening,
      geometria,
      quadro: f,
      baseZ: z.z0,
      altura: z.height,
      porta: q,
      omitirLados,
      ...(arremates.length > 0 ? { arremates } : {}),
    });
  }
  return out;
}

const modelos = new WeakMap<EsquadriaCortina, OpeningModel>();

/** Modelo de peças da esquadria (o mesmo `buildOpeningModel` das esquadrias comuns), memorizado por esquadria. */
export function modeloDaEsquadriaCortina(p: Project, e: EsquadriaCortina): OpeningModel {
  let m = modelos.get(e);
  if (!m) {
    const base = buildOpeningModel(p, e.opening, e.geometria, e.quadro, { omitirLados: e.omitirLados });
    m = e.arremates && e.arremates.length > 0 ? { ...base, parts: [...base.parts, ...e.arremates] } : base;
    modelos.set(e, m);
  }
  return m;
}

/** Esquadria de uma célula (a canônica ou qualquer célula da mesma região), ou `undefined`. */
export function esquadriaDaCelula(p: Project, wallId: Id, celula: Pick<CellKey, 'i' | 'j'>): EsquadriaCortina | undefined {
  const w = p.elements[wallId];
  if (!w || !isWall(w)) return undefined;
  const lista = esquadriasDaCortina(p).filter((e) => e.wallId === wallId);
  const direta = lista.find((e) => e.i === celula.i && e.j === celula.j);
  if (direta) return direta;
  const res = resolverParede(p, w);
  if (!res) return undefined;
  const rc = res.canon[celula.i * res.nv + celula.j];
  return lista.find((e) => res.canon[e.i * res.nv + e.j] === rc);
}

/**
 * Subelemento `opening` de uma esquadria virtual (o que um clique no 3D ou na planta escolhe): a parede e a chave da célula da sobrescrita. `null` se o id não é
 * de esquadria virtual ou a esquadria não existe mais.
 */
export function subelementoDaEsquadriaCortina(p: Project, id: Id): SubelementoCortina | null {
  const ref = lerIdEsquadriaCortina(id);
  if (!ref) return null;
  const e = esquadriasDaCortina(p).find((x) => x.id === id);
  return e ? { wallId: e.wallId, kind: 'opening', cell: e.celula } : null;
}

/** O id de elemento do 3D é o de uma esquadria virtual? Devolve o id da parede (para quem só entende elementos do projeto); outros ids passam sem mudar. */
export const idDoProjetoDoPick = (id: Id): Id => lerIdEsquadriaCortina(id)?.wallId ?? id;
