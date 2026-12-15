// Grade e colocação de esquadrias na parede cortina (ficha d10-cortina): linhas presas, fusão, porta no ajuste de grade
// (módulos inteiros + bandeira fixa na célula) e o ajuste de linhas do modo "grade". Extraído de curtainOpeningCommands.ts
// para os dois arquivos caberem no limite de tamanho.

import { t, type Key, type Lang } from './i18n.ts';
import { type Id, type OpeningType, type Project, type Wall } from './types.ts';
import { TOL_SOLDA, celulaEm, centroEntre, regiaoRetangular, type Eixo } from './curtainGrade.ts';
import { normalizarParede, refGerada, type ParedeResolvida } from './curtainRemap.ts';
import { instanciaDe, marcarSegmentoBruto, resolucaoDe } from './curtainCommands.ts';
import { folgaSobOTopo, folgasDaRegiao, retanguloDaRegiao, type FolgasRegiao, type Retangulo } from './curtainOpening.ts';
import {
  CURTAIN_LEAF_GAP,
  CURTAIN_LIMITS,
  CURTAIN_MIN_CELL,
  CURTAIN_MIN_REMAINDER,
  type AddedGridLine,
  type CellKey,
  type CurtainInstance,
  type LineRef,
  type OpeningCellOverride,
  type SegmentRef,
} from './wallCurtainTypes.ts';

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


export type Alinhamento = 'center' | 'start' | 'end';

/** O que a esquadria pede à célula (vindo do comando novo ou do patch de um comando de troca). */
export interface Pedido {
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
export interface Vizinho {
  eixo: Eixo;
  linha: number;
}

/** Célula (i, j) da grade que contém o ponto (x, z), em metros. Erro se o ponto está fora da parede. */
export function celulaNoPonto(res: ParedeResolvida, x: number, z: number, lang: Lang): { i: number; j: number } {
  const i = celulaEm(res.bu, x);
  const j = celulaEm(res.bv, z);
  if (i < 0 || j < 0) throw new Error(t(lang, 'md_ct_cell_missing'));
  return { i, j };
}

export const dentroDoVao = (pos: number, A: number): boolean => pos > TOL_SOLDA && pos < A - TOL_SOLDA;

export /** Todas as regiões da grade são retângulos (§5.2): é o que a fusão precisa garantir. */
function todasRetangulares(res: ParedeResolvida): boolean {
  for (const c of new Set(res.canon)) if (!regiaoRetangular(res.nu, res.nv, res.canon, c)) return false;
  return true;
}

/** Referência (gravável) da linha `linha` de um eixo da grade resolvida. */
export function refDaLinha(res: ParedeResolvida, eixo: Eixo, linha: number, lang: Lang): LineRef {
  const lg = (eixo === 'u' ? res.u : res.v)[linha];
  if (!lg) throw new Error(t(lang, 'md_ct_line_missing'));
  const A = eixo === 'u' ? res.L : res.H;
  return lg.added !== undefined ? { added: lg.added } : refGerada(eixo, lg.gerada as number, A, eixo === 'u' ? res.geradasU : res.geradasV);
}

/** Remove os segmentos que ligam a região ao vizinho (todas as fileiras ou colunas da região). Sem conferir a forma. */
export function fundirPara(p: Project, wallId: Id, res: ParedeResolvida, r: Retangulo, v: Vizinho, lang: Lang): void {
  const ref = refDaLinha(res, v.eixo, v.linha, lang);
  if (v.eixo === 'u') for (let j = r.j0; j <= r.j1; j++) marcarSegmentoBruto(p, wallId, ref, j, lang);
  else for (let i = r.i0; i <= r.i1; i++) marcarSegmentoBruto(p, wallId, ref, i, lang);
}

/**
 * Remove TODOS os segmentos internos da região fundida (verticais e horizontais). A fusão em duas direções só tira os
 * segmentos da linha cruzada: sobra o segmento interno da fileira (ou coluna) nova, que o kernel exige removido para
 * ver a região como um retângulo só (senão acusa "célula não retangular" e corta a esquadria na fileira de baixo).
 */
export function removerSegmentosInternos(p: Project, wallId: Id, res: ParedeResolvida, r: Retangulo, lang: Lang): void {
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
export function novoIdLinha(inst: CurtainInstance, base: string): Id {
  const usados = new Set((inst.addedLines ?? []).map((l) => l.id));
  let id = base;
  for (let k = 2; usados.has(id); k++) id = `${base}_${k}`;
  return id;
}

/** Chave canônica de uma célula da grade resolvida (índices, posição normalizada e topologia). */
export function chaveDaCelula(res: ParedeResolvida, i: number, j: number): CellKey {
  return { i, j, s: centroEntre(res.bu, i) / res.L, z: centroEntre(res.bv, j) / res.H, nu: res.nu, nv: res.nv };
}


/** Chave estável de um segmento removido (linha + k), para guardar o que uma colocação tirou da grade. */
function chaveSegmento(sg: SegmentRef): string {
  return `${JSON.stringify(sg.line)}#${sg.k}`;
}

/** Célula da grade que já tem outra esquadria (região ocupada por porta/janela). */
function celulaComEsquadria(res: ParedeResolvida, i: number, j: number): boolean {
  if (i < 0 || j < 0 || i >= res.nu || j >= res.nv) return false;
  const rc = res.canon[i * res.nv + j];
  return res.celulas.some((e) => e.override.kind === 'opening' && res.canon[e.key.i * res.nv + e.key.j] === rc);
}

/** Linhas do eixo `v`/`u` tocadas por uma retirada de segmentos num retângulo (para saber o que a esquadria removeu). */
function registrarLinhasInternas(res: ParedeResolvida, r: Retangulo, lang: Lang, tocadas: Set<string>): void {
  for (let li = r.i0; li < r.i1; li++) tocadas.add(JSON.stringify(refDaLinha(res, 'u', li, lang)));
  for (let lj = r.j0; lj < r.j1; lj++) tocadas.add(JSON.stringify(refDaLinha(res, 'v', lj, lang)));
}

/**
 * Define os trechos visíveis de uma linha EXTRA da grade: os `k` marcados em `visiveis` ficam (sem remoção) e os demais
 * entram na lista de segmentos removidos. Mantém as demais remoções da parede intactas.
 */
function definirSegmentosLinhaExtra(p: Project, wallId: Id, id: Id, visiveis: boolean[], lang: Lang): void {
  const { w, res } = resolucaoDe(p, wallId, lang);
  const inst = instanciaDe(w);
  const eixo: Eixo = res.v.some((l) => l.added === id) ? 'v' : 'u';
  if (!(eixo === 'v' ? res.v : res.u).some((l) => l.added === id)) return;
  const ref: LineRef = { added: id };
  const nk = eixo === 'v' ? res.nu : res.nv;
  const bp = eixo === 'v' ? res.bu : res.bv;
  const comp = eixo === 'v' ? res.L : res.H;
  const restantes = (inst.removedSegments ?? []).filter((sg) => !('added' in sg.line && sg.line.added === id));
  const novos: SegmentRef[] = [];
  for (let k = 0; k < nk; k++) {
    if (visiveis[k] !== false) continue;
    novos.push({ line: ref, k, nk, mid: centroEntre(bp, k) / comp });
  }
  inst.removedSegments = [...restantes, ...novos];
}

/**
 * Sincroniza uma linha presa compartilhada por várias esquadrias: a linha só aparece nas colunas das esquadrias que a
 * usam (união), e cada esquadria guarda em `linkedSegments` os trechos que a linha tem removidos. Ao apagar uma delas, a
 * linha continua certa para as outras.
 */
export function sincronizarLinhaExtraDaEsquadria(p: Project, wallId: Id, id: Id, lang: Lang): void {
  const { w, res } = resolucaoDe(p, wallId, lang);
  const inst = instanciaDe(w);
  const ehV = res.v.some((l) => l.added === id);
  const ehU = res.u.some((l) => l.added === id);
  if (!ehV && !ehU) return;
  const usam = (inst.cells ?? []).filter((e) => e.override.kind === 'opening' && (e.override.linkedLines ?? []).includes(id));
  if (usam.length === 0) return;
  const vis = new Array<boolean>(ehV ? res.nu : res.nv).fill(false);
  for (const e of usam) {
    if (e.key.i < 0 || e.key.j < 0 || e.key.i >= res.nu || e.key.j >= res.nv) continue;
    const r = retanguloDaRegiao(res, e.key.i, e.key.j);
    if (ehV) for (let k = r.i0; k <= r.i1; k++) vis[k] = true;
    else for (let k = r.j0; k <= r.j1; k++) vis[k] = true;
  }
  definirSegmentosLinhaExtra(p, wallId, id, vis, lang);
  const removidosLinha = (instanciaDe(w).removedSegments ?? []).filter((sg) => 'added' in sg.line && sg.line.added === id);
  instanciaDe(w).cells = (instanciaDe(w).cells ?? []).map((e) => {
    if (e.override.kind !== 'opening' || !(e.override.linkedLines ?? []).includes(id)) return e;
    const semLinha = (e.override.linkedSegments ?? []).filter((sg) => !('added' in sg.line && sg.line.added === id));
    const ligados = [...semLinha, ...removidosLinha];
    const { linkedSegments: _antigos, ...resto } = e.override;
    return { ...e, override: { ...resto, ...(ligados.length > 0 ? { linkedSegments: ligados } : {}) } };
  });
}

/** Intervalo de colunas [iA, iB] (índices das bordas em `res.bu`) que contém o rectângulo `r`, ou null. */
function colunasDe(res: ParedeResolvida, x0: number, x1: number): { iA: number; iB: number } | null {
  const iA = res.bu.findIndex((b) => Math.abs(b - x0) <= 1e-5);
  const iB = res.bu.findIndex((b) => Math.abs(b - x1) <= 1e-5);
  return iA >= 0 && iB > iA ? { iA, iB } : null;
}

/** Altura (m) do topo livre de um bloco de células (igual ao kernel: só o topo é descontado; a base derivada da porta sobe do piso). */
function alturaLivreDoBloco(f: FolgasRegiao): number {
  return f.alturaBruta - f.meioTopo;
}

/**
 * Porta no modo "ajustar grade" (ficha d10-cortina): ocupa 1 ou 2 MÓDULOS INTEIROS da grade existente, do piso até a
 * travessa. Se for mais baixa que o módulo, cria uma BANDEIRA FIXA de vidro acima só dentro da célula (linha horizontal
 * presa restrita às colunas da porta). Nenhuma linha vertical nova é criada: as colunas existentes são as bordas.
 */
export function colocarPortaNaGrade(p: Project, wallId: Id, x: number, z: number, ped: Pedido, tipo: OpeningType, lang: Lang): void {
  const W = tipo.width;
  const H = tipo.height;
  let { w, res } = resolucaoDe(p, wallId, lang);
  const inst0 = instanciaDe(w);
  const antes = new Set((inst0.removedSegments ?? []).map(chaveSegmento));
  const tocadas = new Set<string>();
  let { i: iClick, j: jClick } = celulaNoPonto(res, x, z, lang);
  const rClick = retanguloDaRegiao(res, iClick, jClick);
  const jLo = 0;
  const rowsDisponiveis = (cols: [number, number]): number | null => {
    for (let j = jLo; j < res.nv; j++) {
      let bloqueado = false;
      for (let c = cols[0]; c <= cols[1]; c++) {
        if (celulaComEsquadria(res, c, j)) bloqueado = true;
      }
      if (bloqueado) return null;
      const f = folgasDaRegiao(p, w, res, { i0: cols[0], i1: cols[1], j0: jLo, j1: j });
      if (alturaLivreDoBloco(f) + TOL_SOLDA >= H) return j;
    }
    return null;
  };
  const cabeLargura = (cols: [number, number]): boolean => {
    if (cols[0] < 0 || cols[1] >= res.nu) return false;
    const f = folgasDaRegiao(p, w, res, { i0: cols[0], i1: cols[1], j0: jLo, j1: jLo });
    return W <= f.larguraLivre + TOL_SOLDA;
  };
  let cols: [number, number] | null = null;
  const c1: [number, number] = [rClick.i0, rClick.i1];
  if (c1[0] >= 0 && c1[1] < res.nu && cabeLargura(c1)) cols = c1;
  if (!cols) {
    // 1 ou 2 módulos inteiros (e mais colunas só se um tipo maior que dois módulos não couber de outro modo).
    for (let k = 2; k <= res.nu && !cols; k++) {
      const inicios: number[] = [];
      for (let s = Math.max(0, iClick - k + 1); s <= Math.min(iClick, res.nu - k); s++) inicios.push(s);
      const candidatos = inicios
        .map((s): [number, number] => [s, s + k - 1])
        .sort((a, b) => {
          const largura = (c: [number, number]): number => res.bu[c[1] + 1]! - res.bu[c[0]]!;
          if (ped.align === 'end') return Math.abs(a[1] - iClick) - Math.abs(b[1] - iClick) || b[0] - a[0];
          if (ped.align === 'start') return Math.abs(a[0] - iClick) - Math.abs(b[0] - iClick) || a[0] - b[0];
          const ma = (a[0] + a[1]) / 2;
          const mb = (b[0] + b[1]) / 2;
          return Math.abs(largura(a) - W) - Math.abs(largura(b) - W) || Math.abs(ma - iClick) - Math.abs(mb - iClick);
        });
      for (const c of candidatos) {
        if (c[0] < 0 || c[1] >= res.nu) continue;
        if (!cabeLargura(c)) continue;
        if (rowsDisponiveis(c) === null) continue;
        cols = c;
        break;
      }
    }
  }
  if (!cols) throw new ErroEsquadriaCelula('md_ct_opening_no_fit', lang);
  const jHi = rowsDisponiveis(cols);
  if (jHi === null) throw new ErroEsquadriaCelula('md_ct_opening_no_fit', lang);
  iClick = celulaEm(res.bu, x);
  jClick = celulaEm(res.bv, z);
  const x0 = res.bu[cols[0]] as number;
  const x1 = res.bu[cols[1] + 1] as number;
  const zBase = res.bv[jLo] as number;
  const zTop = res.bv[jHi + 1] as number;
  const fBloco = folgasDaRegiao(p, w, res, { i0: cols[0], i1: cols[1], j0: jLo, j1: jHi });
  const meioH = fBloco.meioLinhaH;
  const topoLinha = zBase + H + meioH;
  const precisaBandeira = H < alturaLivreDoBloco(fBloco) - TOL_SOLDA && topoLinha < zTop - TOL_SOLDA;
  // ── Linha da bandeira: se já existe na grade, é usada; senão é criada (ex.: 1 só passo de desfazer) ──
  let idLinhaBandeira: Id | null = null;
  const linhaExistente = precisaBandeira ? res.v.find((l) => Math.abs(l.pos - topoLinha) <= TOL_SOLDA) : undefined;
  if (precisaBandeira && !linhaExistente) {
    const inst = instanciaDe(w);
    if ((inst.addedLines ?? []).length >= CURTAIN_LIMITS.addedLines) throw new Error(t(lang, 'md_ct_limit_lines'));
    const id = novoIdLinha(inst, `ct_op_${cols[0]}_${jLo}`);
    const linha: AddedGridLine = { id, axis: 'v', pos: topoLinha, boundTo: chaveDaCelula(res, cols[0], jLo) };
    inst.addedLines = [...(inst.addedLines ?? []), linha];
    idLinhaBandeira = id;
    tocadas.add(JSON.stringify({ added: id }));
    normalizarParede(p, wallId);
    ({ w, res } = resolucaoDe(p, wallId, lang));
  } else if (precisaBandeira && linhaExistente?.added !== undefined) {
    idLinhaBandeira = linhaExistente.added;
    tocadas.add(JSON.stringify({ added: idLinhaBandeira }));
  }
  // ── Retirar os segmentos internos do bloco da porta (e da bandeira), mantendo a linha da bandeira entre os dois ──
  // Linha presa que já é o topo do módulo (ex.: bandeira da porta vizinha): a porta também passa a usá-la.
  const idLinhaTopo = res.v.find((l) => Math.abs(l.pos - zTop) <= TOL_SOLDA)?.added ?? null;
  const iA = res.bu.findIndex((b) => Math.abs(b - x0) <= 1e-5);
  const iB = res.bu.findIndex((b) => Math.abs(b - x1) <= 1e-5) - 1;
  const jBaseIdx = res.bv.findIndex((b) => Math.abs(b - zBase) <= 1e-5);
  const jTopIdx = res.bv.findIndex((b) => Math.abs(b - zTop) <= 1e-5) - 1;
  const jLinha = precisaBandeira ? res.bv.findIndex((b) => Math.abs(b - topoLinha) <= 1e-5) : -1;
  if (iA < 0 || iB < iA || jBaseIdx < 0 || jTopIdx < jBaseIdx) throw new ErroEsquadriaCelula('md_ct_opening_no_fit', lang);
  const rBaixo: Retangulo = { i0: iA, i1: iB, j0: jBaseIdx, j1: jLinha >= 0 ? jLinha - 1 : jTopIdx };
  const rAlto: Retangulo | null = jLinha >= 0 ? { i0: iA, i1: iB, j0: jLinha, j1: jTopIdx } : null;
  registrarLinhasInternas(res, rBaixo, lang, tocadas);
  if (rAlto) registrarLinhasInternas(res, rAlto, lang, tocadas);
  if (rBaixo.j1 >= rBaixo.j0) removerSegmentosInternos(p, wallId, res, rBaixo, lang);
  if (rAlto && rAlto.j1 >= rAlto.j0) removerSegmentosInternos(p, wallId, res, rAlto, lang);
  normalizarParede(p, wallId);
  ({ w, res } = resolucaoDe(p, wallId, lang));
  // ── Linhas presas usadas pela porta (bandeira e topo do módulo): só nas colunas da porta; a união entre portas vizinhas é feita na sincronização ──
  const idsPresos = [...new Set([idLinhaBandeira, idLinhaTopo].filter((x): x is Id => x !== null))];
  if (idsPresos.length > 0) {
    const c = colunasDe(res, x0, x1);
    if (c) {
      const vis = new Array<boolean>(res.nu).fill(false);
      for (let k = c.iA; k < c.iB; k++) vis[k] = true;
      for (const id of idsPresos) definirSegmentosLinhaExtra(p, wallId, id, vis, lang);
      normalizarParede(p, wallId);
      ({ w, res } = resolucaoDe(p, wallId, lang));
    }
  }
  // Segmentos removidos por esta colocação (para voltarem ao apagar a esquadria: um único desfazer/remoção).
  const instDepois = instanciaDe(w);
  const novos: SegmentRef[] = (instDepois.removedSegments ?? []).filter((sg) => tocadas.has(JSON.stringify(sg.line)) && !antes.has(chaveSegmento(sg)));
  // Centro da região da porta (parte de baixo, que contém a esquadria) para achar a célula canônica final.
  const xc = (x0 + x1) / 2;
  const zc = zBase + Math.min(H, alturaLivreDoBloco(fBloco)) / 2;
  const ci = celulaEm(res.bu, xc);
  const cj = celulaEm(res.bv, zc);
  if (ci < 0 || cj < 0) throw new Error(t(lang, 'md_ct_cell_missing'));
  const rcFinal = res.canon[ci * res.nv + cj] as number;
  const canonI = Math.floor(rcFinal / res.nv);
  const canonJ = rcFinal - canonI * res.nv;
  // Topo real (telhado/laje/perfil): a porta tem de caber sob o topo da região, com o montante de cima.
  const rFinal = retanguloDaRegiao(res, ci, cj);
  const fFinal = folgasDaRegiao(p, w, res, rFinal);
  const sob = folgaSobOTopo(p, w, res, rFinal, fFinal.z0 + H);
  if (sob && sob.folga < -TOL_SOLDA) throw new ErroEsquadriaCelula('md_ct_opening_under_top', lang);
  const idsLinhas = idsPresos;
  const idsPresosSet = new Set(idsLinhas);
  const novosPresos = novos.filter((sg) => 'added' in sg.line && idsPresosSet.has(sg.line.added));
  const novosGerados = novos.filter((sg) => !('added' in sg.line));
  const override: OpeningCellOverride = {
    kind: 'opening',
    openingTypeId: ped.openingTypeId,
    flipHand: ped.flipHand,
    flipFacing: ped.flipFacing,
    fit: 'grid',
    wholeModule: true,
    mark: ped.mark,
    ...(ped.align ? { align: ped.align } : {}),
    ...(idsLinhas.length > 0 ? { linkedLines: idsLinhas } : {}),
    ...(novosPresos.length > 0 ? { linkedSegments: novosPresos } : {}),
    ...(novosGerados.length > 0 ? { restoreSegments: novosGerados } : {}),
  };
  const inst = instanciaDe(w);
  inst.cells = [
    ...(inst.cells ?? []).filter((e) => res.canon[e.key.i * res.nv + e.key.j] !== rcFinal),
    { key: chaveDaCelula(res, canonI, canonJ), override },
  ];
  normalizarParede(p, wallId);
  for (const id of idsLinhas) sincronizarLinhaExtraDaEsquadria(p, wallId, id, lang);
  normalizarParede(p, wallId);
}

/** Onde a esquadria começa na vertical, em relação à base da região (m), e a linha de base que a janela pede. */
export interface PlanoVertical {
  /** A esquadria começa no segmento de base da região derivado (porta sem peitoril): o vão sobe do piso. */
  derivada: boolean;
  /** Altura (m, sobre a base da região) da face de baixo do vão. */
  inicio: number;
  /** Posição absoluta (m) da linha nova na base do vão; ausente sem peitoril, ou com peitoril menor que uma célula. */
  base?: number;
}

/** Limiar de célula do tipo da parede: sobra menor que isto é absorvida e não vira célula nem linha. */
export function limiarDoTipo(p: Project, w: Wall): number {
  const spec = p.wallTypes[w.typeId]?.curtain;
  return Math.max(spec?.minRemainder ?? CURTAIN_MIN_REMAINDER, spec?.minCell ?? CURTAIN_MIN_CELL);
}

/**
 * Plano vertical da esquadria numa região: porta sem peitoril sobe do piso (soleira derivada); com peitoril (janela, ou
 * peitoril por instância) nasce uma linha horizontal meio montante abaixo do vão, e a região abaixo dela recebe painel. Sem
 * espaço para uma célula (peitoril menor que o limiar mais meio montante) não há linha: o vão sobe sobre o montante da base.
 */
export function planoVertical(f: FolgasRegiao, derivada: boolean, peitoril: number, limiar: number): PlanoVertical {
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
export function linhasDoAjuste(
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
export function refazerPecas(p: Project, wallId: Id, res: ParedeResolvida, f: FolgasRegiao, fr: Fronteiras, lang: Lang): { iA: number; iB: number; jB: number; jT: number } | null {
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
export function montantesSoNaAltura(p: Project, wallId: Id, ids: Id[], jB: number, jT: number, lang: Lang): void {
  const { res } = resolucaoDe(p, wallId, lang);
  for (const id of ids) for (let k = res.nv - 1; k >= 0; k--) if (k < jB || k >= jT) removerSeRetangular(p, wallId, id, k, lang);
}

/**
 * A travessa do topo da esquadria só existe sobre o vão dela (como no Revit: "remover segmentos" da linha presa). Os
 * segmentos da linha horizontal `id` fora das colunas `iA` a `iB - 1` saem, quando a região que sobra segue retangular.
 */
export function travessaSoNoVao(p: Project, wallId: Id, id: Id, iA: number, iB: number, lang: Lang): void {
  const { res } = resolucaoDe(p, wallId, lang);
  for (let k = 0; k < res.nu; k++) if (k < iA || k >= iB) removerSeRetangular(p, wallId, id, k, lang);
}
