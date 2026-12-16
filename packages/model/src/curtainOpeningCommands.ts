import type { Command } from './commands.ts';
import { t, type Lang } from './i18n.ts';
import { type Id, type Project } from './types.ts';
import { openingTypeById } from './openingNominal.ts';
import { TOL_SOLDA, celulaEm, centroEntre, type Eixo } from './curtainGrade.ts';
import { normalizarParede, type ParedeResolvida } from './curtainRemap.ts';
import { celulaDe, instanciaDe, resolucaoDe } from './curtainCommands.ts';
import { embutirNaCortina, folgaSobOTopo, folgasDaRegiao, retanguloDaRegiao, type Retangulo } from './curtainOpening.ts';
import {
  CURTAIN_LIMITS,
  type AddedGridLine,
  type CellOverrideEntry,
  type CurtainInstance,
  type OpeningCellOverride,
  type SegmentRef,
} from './wallCurtainTypes.ts';
import {
  ErroEsquadriaCelula,
  todasRetangulares,
  fundirPara,
  removerSegmentosInternos,
  novoIdLinha,
  chaveDaCelula,
  sincronizarLinhaExtraDaEsquadria,
  celulaNoPonto,
  dentroDoVao,
  limiarDoTipo,
  planoVertical,
  linhasDoAjuste,
  refazerPecas,
  montantesSoNaAltura,
  travessaSoNoVao,
  type Alinhamento,
  type Pedido,
  type Vizinho,
} from './curtainOpeningGrid.ts';

export { ErroEsquadriaCelula };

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

/** Chave estável de um segmento removido (linha + k), para comparar antes/depois da colocação. */
const chaveSegmento = (sg: SegmentRef): string => `${JSON.stringify(sg.line)}#${sg.k}`;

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
  const ligados = naRegiao.flatMap((e) => (e.override.kind === 'opening' ? [...(e.override.linkedSegments ?? []), ...(e.override.restoreSegments ?? [])] : []));
  inst.cells = (inst.cells ?? []).filter((e) => !naRegiao.includes(e));
  soltarLinhas(inst, ids, ligados);
  normalizarParede(p, wallId);
  for (const id of new Set(ids)) if ((instanciaDe(w).addedLines ?? []).some((l) => l.id === id)) sincronizarLinhaExtraDaEsquadria(p, wallId, id, lang);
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
  const antes = new Set((instanciaDe(w).removedSegments ?? []).map(chaveSegmento));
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
    if (!ped.fundir && fit !== 'grid') throw new ErroEsquadriaCelula('md_ct_opening_no_fit', lang);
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
  let colunas: { iA: number; iB: number; jB: number; jT: number } | null = null;
  let idsUsados: Id[] = [];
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
    const idsNovos: Id[] = [];
    let idTopo: Id | null = null;
    let idBase: Id | null = null;
    const idsVerticais: Id[] = [];
    for (const { axis, pos } of ajuste.posicoes) {
      if ((instGrade.addedLines ?? []).length >= CURTAIN_LIMITS.addedLines) throw new Error(t(lang, 'md_ct_limit_lines'));
      const id = novoIdLinha(instGrade, base);
      const linha: AddedGridLine = { id, axis, pos, boundTo: chaveDaCelula(res, i, j) };
      instGrade.addedLines = [...(instGrade.addedLines ?? []), linha];
      idsNovos.push(id);
      if (axis === 'u') idsVerticais.push(id);
      else if (plano.base !== undefined && Math.abs(pos - plano.base) <= TOL_SOLDA) idBase = id;
      else idTopo = id;
    }
    if (idsNovos.length > 0) {
      normalizarParede(p, wallId);
      ({ w, res } = resolucaoDe(p, wallId, lang));
      colunas = refazerPecas(p, wallId, res, f, ajuste.fronteiras, lang);
      normalizarParede(p, wallId);
      if (colunas && idTopo !== null) travessaSoNoVao(p, wallId, idTopo, colunas.iA, colunas.iB, lang);
      if (colunas && idBase !== null) travessaSoNoVao(p, wallId, idBase, colunas.iA, colunas.iB, lang);
      if (colunas) montantesSoNaAltura(p, wallId, idsVerticais, colunas.jB, colunas.jT, lang);
      ({ w, res } = resolucaoDe(p, wallId, lang));
    }
    // Linhas presas nos limites do ajuste: as novas e as que já existiam (compartilhadas por porta vizinha).
    const usados = new Set<Id>(idsNovos);
    const fronteiras: Array<{ axis: Eixo; pos: number }> = [];
    if (ajuste.fronteiras.esq !== undefined) fronteiras.push({ axis: 'u', pos: ajuste.fronteiras.esq });
    if (ajuste.fronteiras.dir !== undefined) fronteiras.push({ axis: 'u', pos: ajuste.fronteiras.dir });
    if (ajuste.fronteiras.topo !== undefined) fronteiras.push({ axis: 'v', pos: ajuste.fronteiras.topo });
    if (ajuste.fronteiras.base !== undefined) fronteiras.push({ axis: 'v', pos: ajuste.fronteiras.base });
    for (const { axis, pos } of fronteiras) {
      const linha = (axis === 'u' ? res.u : res.v).find((l) => Math.abs(l.pos - pos) <= TOL_SOLDA);
      if (linha?.added !== undefined) usados.add(linha.added);
    }
    idsUsados = [...usados];
    if (idsUsados.length > 0) {
      if (!colunas) {
        normalizarParede(p, wallId);
        ({ w, res } = resolucaoDe(p, wallId, lang));
        colunas = refazerPecas(p, wallId, res, f, ajuste.fronteiras, lang);
        normalizarParede(p, wallId);
        ({ w, res } = resolucaoDe(p, wallId, lang));
      }
      const rPeca: Retangulo | null = colunas && colunas.iB > colunas.iA && colunas.jT > colunas.jB ? { i0: colunas.iA, i1: colunas.iB - 1, j0: colunas.jB, j1: colunas.jT - 1 } : null;
      for (const id of idsUsados) sincronizarLinhaExtraDaEsquadria(p, wallId, id, lang, rPeca ?? undefined);
      normalizarParede(p, wallId);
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
  const removidosDepois = instanciaDe(w).removedSegments ?? [];
  const ligados: SegmentRef[] = removidosDepois.filter((sg) => 'added' in sg.line && idsUsados.includes(sg.line.added));
  const idsSet = new Set(idsUsados);
  const restauradores: SegmentRef[] =
    fit === 'grid' ? removidosDepois.filter((sg) => !('added' in sg.line && idsSet.has(sg.line.added)) && !antes.has(chaveSegmento(sg))) : [];
  const override: OpeningCellOverride = {
    kind: 'opening',
    openingTypeId: ped.openingTypeId,
    flipHand: ped.flipHand,
    flipFacing: ped.flipFacing,
    fit: fit,
    mark: ped.mark,
    ...(fit === 'grid' ? { align: alinhamento } : {}),
    ...(idsUsados.length > 0 ? { linkedLines: idsUsados } : {}),
    ...(ligados.length > 0 ? { linkedSegments: ligados } : {}),
    ...(restauradores.length > 0 ? { restoreSegments: restauradores } : {}),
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
  // Projeto antigo com porta de módulo inteiro: inverter ou marcar preserva a regra salva (só tipo/ajuste usam a regra nova).
  if (ov.wholeModule && pt.openingTypeId === undefined && pt.fit === undefined && pt.align === undefined && pt.fundir === undefined && pt.sillOverride === undefined) {
    const { w } = resolucaoDe(p, c.wallId, lang);
    const atualizada: OpeningCellOverride = {
      ...ov,
      ...(pt.flipHand !== undefined ? { flipHand: pt.flipHand } : {}),
      ...(pt.flipFacing !== undefined ? { flipFacing: pt.flipFacing } : {}),
      ...(pt.mark !== undefined ? { mark: pt.mark } : {}),
    };
    const lista = w.curtain?.cells ?? [];
    const idx = lista.indexOf(entrada);
    if (idx >= 0) instanciaDe(w).cells = lista.map((e, k) => (k === idx ? { ...e, override: atualizada } : e));
    normalizarParede(p, c.wallId);
    return;
  }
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
      fundir: pt.fundir ?? true,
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
