import { isComponent, type Component, type Familia, type Id, type Project } from '@hestia/model';
import { resolverComponente } from './instancia.ts';
import { ligacoesDoComponenteNoMundo, type LigacaoNoMundo } from './ligacoesEncaixe.ts';
import { dnDaInstancia } from './trocaBitolaGeometria.ts';
import { bitolasDoTubo } from './tiposTubulacao.ts';
import {
  aparelhoDaFamilia,
  dominioHidraulico,
  pesoDe,
  SERIE_DN_AGUA,
  SERIE_DN_ESGOTO,
  unidadeDescargaDe,
  type DominioHidraulico,
} from './dimensionamentoHidraulicoTipos.ts';

/*
 * Rede hidráulica do dimensionamento (frente c-dimens): grafo físico das instâncias ligadas, por domínio (esgoto, água fria e
 * água quente), com a raiz no ponto que não é aparelho (saída do esgoto; reservatório/prumada da água) e a carga acumulada de
 * cada tubo somada no lado que fica longe da raiz. Função pura: lê o projeto e nunca lança; instância sem família fica de fora.
 */

export interface NoHidraulico {
  id: Id;
  comp: Component;
  familia: Familia;
  ligacoes: LigacaoNoMundo[];
  aparelhoId: string | null;
}

export interface CargaDoTubo {
  dominio: DominioHidraulico;
  /** Aparelhos acumulados a montante (esgoto: UD; água: peso). */
  acumulado: number;
  comprimentoM: number;
  /** Declividade atual (%); null em trecho vertical ou sem duas pontas. */
  declividade: number | null;
  /** DIâmetro nominal atual (mm); null quando a família não declara DN. */
  dnAtual: number | null;
  /** Bitolas que a família do tubo aceita (mm), em ordem crescente. */
  bitolas: number[];
}

/** Famílias que representam a SAÍDA do esgoto (a raiz do esgoto quando existem). */
const RAIZ_ESGOTO = ['fam_prumada_esgoto', 'fam_fossa_septica', 'fam_filtro_anaerobio', 'fam_caixa_inspecao', 'fam_caixa_gordura'];

/** Famílias que representam a FONTE da água (a raiz da água quando existem). */
const RAIZ_AGUA = ['fam_caixa_dagua', 'fam_prumada_af', 'fam_prumada_aq', 'fam_hidrometro', 'fam_bomba_centrifuga', 'fam_aquecedor_gas_passagem'];

function ehRaizPreferida(familiaId: string, dominio: DominioHidraulico): boolean {
  const lista = dominio === 'esgoto' ? RAIZ_ESGOTO : RAIZ_AGUA;
  return lista.some((p) => familiaId === p || familiaId.startsWith(`${p}_`));
}

/** Componentes com ao menos uma ligação do domínio, com a família resolvida (instância sem família fica de fora). */
function nosDoDominio(p: Project, dominio: DominioHidraulico): Map<Id, NoHidraulico> {
  const out = new Map<Id, NoHidraulico>();
  for (const e of Object.values(p.elements)) {
    if (!isComponent(e)) continue;
    const familia = p.componentFamilies?.[e.familyId];
    if (!familia) continue;
    const ligacoes = ligacoesDoComponenteNoMundo(resolverComponente(p, e), e).filter((l) => dominioHidraulico(l.dominio) === dominio);
    if (ligacoes.length === 0) continue;
    const aparelho = aparelhoDaFamilia(e.familyId, familia.nome);
    out.set(e.id, { id: e.id, comp: e, familia, ligacoes, aparelhoId: aparelho?.id ?? null });
  }
  return out;
}

/** Adjacência recíproca entre os componentes, só pelas conexões das portas do domínio. */
function adjacencia(nos: Map<Id, NoHidraulico>): Map<Id, Id[]> {
  const adj = new Map<Id, Id[]>();
  for (const id of nos.keys()) adj.set(id, []);
  for (const no of nos.values()) {
    for (const [ligacaoId, cx] of Object.entries(no.comp.ligacoes ?? {})) {
      const outro = nos.get(cx.componenteId);
      if (!outro) continue;
      const volta = outro.comp.ligacoes?.[cx.ligacaoId];
      if (volta?.componenteId !== no.id || volta.ligacaoId !== ligacaoId) continue;
      if (!no.ligacoes.some((l) => l.id === ligacaoId)) continue;
      if (!outro.ligacoes.some((l) => l.id === cx.ligacaoId)) continue;
      adj.get(no.id)?.push(outro.id);
      adj.get(outro.id)?.push(no.id);
    }
  }
  for (const [id, lista] of adj) adj.set(id, [...new Set(lista)].sort());
  return adj;
}

/** Distância em número de ligações de cada nó até o conjunto de aparelhos. */
function distanciasDosAparelhos(nos: Map<Id, NoHidraulico>, adj: Map<Id, Id[]>): Map<Id, number> {
  const dist = new Map<Id, number>();
  const fila: Id[] = [];
  for (const no of nos.values()) {
    if (no.aparelhoId !== null) {
      dist.set(no.id, 0);
      fila.push(no.id);
    }
  }
  for (let i = 0; i < fila.length; i++) {
    const id = fila[i];
    if (id === undefined) continue;
    const d = dist.get(id) ?? 0;
    for (const viz of adj.get(id) ?? []) {
      if (dist.has(viz)) continue;
      dist.set(viz, d + 1);
      fila.push(viz);
    }
  }
  return dist;
}

/**
 * Raiz da rede: a saída do esgoto / a fonte da água quando a família é reconhecida; sem ela, o nó mais distante dos aparelhos
 * (numa árvore, é a ponta oposta aos aparelhos). Empate: menor id, para a saída ser determinística.
 */
function raizDaRede(nos: Map<Id, NoHidraulico>, dist: Map<Id, number>, dominio: DominioHidraulico): Id | null {
  const ordem = (a: Id, b: Id): number => {
    const da = dist.get(a) ?? -1;
    const db = dist.get(b) ?? -1;
    return db - da || a.localeCompare(b);
  };
  const preferidas = [...nos.values()].filter((n) => ehRaizPreferida(n.familia.id, dominio)).map((n) => n.id);
  if (preferidas.length > 0) return [...preferidas].sort(ordem)[0] ?? null;
  const candidatas = [...nos.keys()].filter((id) => nos.get(id)?.aparelhoId === null);
  const lista = candidatas.length > 0 ? candidatas : [...nos.keys()];
  return lista.sort(ordem)[0] ?? null;
}

/** Árvore de busca a partir da raiz: pai de cada nó e ordem de visita. */
function arvoreDaRede(adj: Map<Id, Id[]>, raiz: Id): { pai: Map<Id, Id | null>; ordem: Id[] } {
  const pai = new Map<Id, Id | null>([[raiz, null]]);
  const ordem: Id[] = [raiz];
  for (let i = 0; i < ordem.length; i++) {
    const id = ordem[i];
    if (id === undefined) continue;
    for (const viz of adj.get(id) ?? []) {
      if (pai.has(viz)) continue;
      pai.set(viz, id);
      ordem.push(viz);
    }
  }
  return { pai, ordem };
}

/** Demanda de um nó: UD no esgoto, peso na água; zero em peça, tubo ou reservatório. */
function demandaDoNo(p: Project, no: NoHidraulico, dominio: DominioHidraulico): number {
  if (no.aparelhoId === null) return 0;
  return dominio === 'esgoto' ? unidadeDescargaDe(p, no.aparelhoId) : pesoDe(p, no.aparelhoId);
}

/** Soma da demanda na subárvore de cada nó (a carga que passa pelo tubo é a da subárvore dele). */
function somasDaSubarvore(p: Project, nos: Map<Id, NoHidraulico>, arvore: { pai: Map<Id, Id | null>; ordem: Id[] }, dominio: DominioHidraulico): Map<Id, number> {
  const soma = new Map<Id, number>();
  const filhos = new Map<Id, Id[]>();
  for (const [id, pai] of arvore.pai) {
    if (pai === null) continue;
    const lista = filhos.get(pai) ?? [];
    lista.push(id);
    filhos.set(pai, lista);
  }
  for (let i = arvore.ordem.length - 1; i >= 0; i--) {
    const id = arvore.ordem[i];
    if (id === undefined) continue;
    const no = nos.get(id);
    let total = no ? demandaDoNo(p, no, dominio) : 0;
    for (const filho of filhos.get(id) ?? []) total += soma.get(filho) ?? 0;
    soma.set(id, total);
  }
  return soma;
}

/** Comprimento (m) do tubo: `L` resolvido em mm; sem ele, a distância entre as duas pontas no mundo. */
function comprimentoDoTubo(p: Project, no: NoHidraulico): number {
  const l = resolverComponente(p, no.comp).env.L;
  if (typeof l === 'number' && Number.isFinite(l) && l > 0) return l / 1000;
  const [a, b] = no.ligacoes;
  return a && b ? Math.hypot(b.posicaoMundo[0] - a.posicaoMundo[0], b.posicaoMundo[1] - a.posicaoMundo[1], b.posicaoMundo[2] - a.posicaoMundo[2]) : 0;
}

/** Declividade atual (%) entre as duas pontas do tubo; null em trecho vertical (sem distância horizontal). */
function declividadeDoTubo(no: NoHidraulico): number | null {
  const [a, b] = no.ligacoes;
  if (!a || !b) return null;
  const dh = Math.hypot(b.posicaoMundo[0] - a.posicaoMundo[0], b.posicaoMundo[1] - a.posicaoMundo[1]);
  if (dh < 1e-9) return null;
  return (Math.abs(b.posicaoMundo[2] - a.posicaoMundo[2]) / dh) * 100;
}

/** Bitolas da família do tubo: as do tipo de tubulação, depois as opções do parâmetro DN, por fim a série do domínio. */
function bitolasDoNo(no: NoHidraulico, dominio: DominioHidraulico): number[] {
  const doTipo = bitolasDoTubo(no.comp.familyId);
  const daFamilia = no.familia.parametros.find((q) => q.id === 'DN')?.opcoes?.map((o) => Number(o.valor)).filter((n) => Number.isFinite(n) && n > 0);
  const base = doTipo && doTipo.length > 0 ? doTipo : daFamilia && daFamilia.length > 0 ? daFamilia : dominio === 'esgoto' ? SERIE_DN_ESGOTO : SERIE_DN_AGUA;
  return [...new Set(base.filter((n) => Number.isFinite(n) && n > 0))].sort((a, b) => a - b);
}

/** Domínio de um tubo: o primeiro dos dois lados que é hidráulico; null se não for tubo ou os lados não forem do mesmo domínio. */
function dominioDoTubo(p: Project, no: NoHidraulico): DominioHidraulico | null {
  if (no.familia.categoria !== 'tubulacao' && no.familia.categoria !== 'eletroduto') return null;
  const todos = ligacoesDoComponenteNoMundo(resolverComponente(p, no.comp), no.comp);
  const dominios = todos.map((l) => dominioHidraulico(l.dominio)).filter((d): d is DominioHidraulico => d !== null);
  return dominios.length > 0 ? dominios[0] ?? null : null;
}

/** Componentes conexos da adjacência, em ordem determinística (menor id primeiro). */
function componentesConexos(adj: Map<Id, Id[]>): Id[][] {
  const vistos = new Set<Id>();
  const out: Id[][] = [];
  for (const inicio of [...adj.keys()].sort()) {
    if (vistos.has(inicio)) continue;
    const grupo: Id[] = [];
    const pilha: Id[] = [inicio];
    vistos.add(inicio);
    for (let atual = pilha.pop(); atual !== undefined; atual = pilha.pop()) {
      grupo.push(atual);
      for (const viz of adj.get(atual) ?? []) {
        if (vistos.has(viz)) continue;
        vistos.add(viz);
        pilha.push(viz);
      }
    }
    out.push(grupo.sort());
  }
  return out;
}

/**
 * Carga de cada tubo hidráulico do projeto, por id. Tubo sem duas pontas, de outro domínio ou sem família não aparece.
 * Cada componente conexo é tratado como uma rede (duas redes ainda não ligadas não se misturam); `acumulado` é a soma dos
 * aparelhos do lado que fica longe da raiz (o lado a montante no esgoto e o lado a jusante na água).
 */
export function cargasDosTubosHidraulicos(p: Project): Map<Id, CargaDoTubo> {
  const out = new Map<Id, CargaDoTubo>();
  for (const dominio of ['esgoto', 'agua_fria', 'agua_quente'] as const) {
    const nosDoProjeto = nosDoDominio(p, dominio);
    if (nosDoProjeto.size === 0) continue;
    const adjDoProjeto = adjacencia(nosDoProjeto);
    for (const grupo of componentesConexos(adjDoProjeto)) {
      const nos = new Map<Id, NoHidraulico>();
      for (const id of grupo) {
        const no = nosDoProjeto.get(id);
        if (no) nos.set(id, no);
      }
      const adj = new Map<Id, Id[]>(grupo.map((id) => [id, (adjDoProjeto.get(id) ?? []).filter((viz) => nos.has(viz))] as const));
      const dist = distanciasDosAparelhos(nos, adj);
      const raiz = raizDaRede(nos, dist, dominio);
      if (raiz === null) continue;
      const arvore = arvoreDaRede(adj, raiz);
      const soma = somasDaSubarvore(p, nos, arvore, dominio);
      for (const no of nos.values()) {
        if (dominioDoTubo(p, no) !== dominio || no.ligacoes.length < 2) continue;
        out.set(no.id, {
          dominio,
          acumulado: soma.get(no.id) ?? 0,
          comprimentoM: comprimentoDoTubo(p, no),
          declividade: declividadeDoTubo(no),
          dnAtual: dnDaInstancia(p, no.comp),
          bitolas: bitolasDoNo(no, dominio),
        });
      }
    }
  }
  return out;
}
