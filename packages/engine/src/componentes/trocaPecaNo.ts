import {
  BIBLIOTECA_MEP,
  isComponent,
  type Component,
  type DominioLigacao,
  type EdicaoTipoTubulacao,
  type Familia,
  type Id,
  type Project,
} from '@hestia/model';
import { categoriaDaFamilia } from './categoriaPeca.ts';
import { resolverComponente } from './instancia.ts';
import { ligacoesDoComponenteNoMundo, type LigacaoNoMundo } from './ligacoesEncaixe.ts';
import { centroDaPeca, vizinhoDe } from './movimentoLigadoRede.ts';
import { posicionarConexao, TOLERANCIA_ANGULO, type PosicaoConexao, type TipoConexao } from './posicaoConexao.ts';
import { resolverFamilia, resolverFamiliaEmCache } from './resolver.ts';
import { TIPOS_TUBULACAO, type TipoTubulacao } from './tiposTubulacao.ts';
import { dnDaInstancia, dot, lerTubo, norma, subtrai, tipoComDn, unitario } from './trocaBitolaGeometria.ts';
import type { Tubo, V3 } from './trocaBitolaTipos.ts';

/** Motivo estruturado de recusa na troca de peça (M10). */
export type RecusaTrocaPeca =
  | 'inexistente'
  | 'nao_eh_peca'
  | 'familia_inexistente'
  | 'incompativel'
  | 'refazer_ramal'
  | 'tubo_curto'
  | 'dn_incompativel';

export interface PecaCompativel {
  familyId: Id;
  nome: string;
  tipoId?: Id;
  compativel: boolean;
  comReducao?: boolean;
  recusa?: RecusaTrocaPeca;
  motivo?: string;
  sugestao?: string;
}

export interface PernaPeca {
  idx: number;
  lig: LigacaoNoMundo;
  viz: Component | null;
  vizLig: string;
  vizTubo: Tubo | null;
  dir: V3;
  dn: number;
  sistemaId?: Id;
}

const TOLERANCIA_ANG_RAMAL = 10;
const angulo = (u: V3, v: V3): number => (Math.acos(Math.max(-1, Math.min(1, dot(u, v)))) * 180) / Math.PI;
export const iguaisDn = (a: number, b: number): boolean => Math.abs(a - b) <= 0.5;
export const ehTuboOuEletroduto = (f: Familia): boolean => f.categoria === 'tubulacao' || f.categoria === 'eletroduto';
export const ehComposta = (f: Familia): boolean => !f.parametros.some((p) => p.id === 'DN') && f.parametros.some((p) => p.id === 'COD');

export function todasFamiliasCandidatas(p: Project, excetoId: Id): Familia[] {
  const vistas = new Set<Id>([excetoId]);
  const out: Familia[] = [];
  for (const f of [...Object.values(p.componentFamilies ?? {}), ...BIBLIOTECA_MEP]) {
    if (vistas.has(f.id) || ehTuboOuEletroduto(f)) continue;
    vistas.add(f.id);
    out.push(f);
  }
  return out;
}

export function pernasDaPeca(p: Project, comp: Component): PernaPeca[] {
  const res = resolverComponente(p, comp);
  const portas = ligacoesDoComponenteNoMundo(res, comp);
  const centro = centroDaPeca(p, comp);
  return portas.map((lig, idx) => {
    const cx = comp.ligacoes?.[lig.id];
    const vizInfo = vizinhoDe(p, comp, lig.id);
    const vizTubo = vizInfo ? lerTubo(p, vizInfo.comp) : null;
    let dir = unitario(lig.direcaoMundo);
    if (norma(dir) < 0.5) dir = [1, 0, 0];
    if (vizTubo) {
      const outroExt = vizInfo!.ligacaoId === vizTubo.idA ? vizTubo.b : vizTubo.a;
      const u = unitario(subtrai(outroExt, centro));
      if (norma(u) > 0.5) dir = u;
    }
    const dn = vizTubo
      ? vizTubo.dn
      : vizInfo
        ? dnDaInstancia(p, vizInfo.comp) ?? Math.round(lig.diametro * 1000)
        : dnDaInstancia(p, comp) ?? Math.round(lig.diametro * 1000);
    return {
      idx,
      lig,
      viz: vizInfo?.comp ?? null,
      vizLig: vizInfo?.ligacaoId ?? '',
      vizTubo,
      dir,
      dn,
      ...(cx?.sistemaId ? { sistemaId: cx.sistemaId } : {}),
    };
  });
}

function inferirTipoConexao(f: Familia, pernas: readonly PernaPeca[]): TipoConexao | null {
  const cat = categoriaDaFamilia(f.id)?.categoria;
  if (cat === 'curva90' || cat === 'curva45' || cat === 'te' || cat === 'juncao45' || cat === 'luva' || cat === 'reducao') return cat;
  const dnAmostra = typeof f.tipos[0]?.valores.DN === 'number' ? f.tipos[0].valores.DN : (pernas[0]?.dn ?? 50);
  const tipoAmostra = f.tipos[0]?.id;
  const ligs = resolverFamiliaEmCache(f, { ...(tipoAmostra ? { tipoId: tipoAmostra } : {}), valores: { DN: dnAmostra, L: 1000 } }).ligacoes ?? [];
  if (ligs.length !== pernas.length) return null;
  if (ligs.length === 1) return 'luva';
  if (ligs.length === 2) {
    const d0 = unitario(ligs[0]!.direcao as V3);
    const d1 = unitario(ligs[1]!.direcao as V3);
    const ang = angulo(d0, d1);
    if (ang >= 180 - TOLERANCIA_ANGULO) return 'luva';
    return ang < 112.5 ? 'curva90' : 'curva45';
  }
  if (ligs.length === 3) {
    const d0 = unitario(ligs[0]!.direcao as V3);
    const d1 = unitario(ligs[1]!.direcao as V3);
    const d2 = unitario(ligs[2]!.direcao as V3);
    const minAng = Math.min(angulo(d0, d2), angulo(d1, d2));
    return Math.abs(minAng - 45) < TOLERANCIA_ANG_RAMAL ? 'juncao45' : 'te';
  }
  return null;
}

function dominiosCompat(ligsCand: readonly { dominio: DominioLigacao; aceita: readonly DominioLigacao[]; secao: string }[], pernas: readonly PernaPeca[]): boolean {
  if (ligsCand.length !== pernas.length) return false;
  return pernas.every((perna) =>
    ligsCand.some((c) => c.secao === perna.lig.secao && c.aceita.includes(perna.lig.dominio) && perna.lig.aceita.includes(c.dominio)),
  );
}

export function posicionarParaTroca(
  p: Project,
  comp: Component,
  pernas: readonly PernaPeca[],
  fam: Familia,
  tipoIdSolicitado?: Id,
): { ok: true; pos: PosicaoConexao; comReducao: boolean } | { ok: false; recusa: RecusaTrocaPeca; motivo: string; sugestao?: string } {
  const tipo = inferirTipoConexao(fam, pernas);
  if (!tipo || (fam.ligacoes?.length ?? 0) !== pernas.length) {
    return { ok: false, recusa: 'incompativel', motivo: 'A peça escolhida tem quantidade diferente de ligações.' };
  }
  const centro = centroDaPeca(p, comp);
  const direcoes = pernas.map((q) => q.dir);
  const diametros = pernas.map((q) => q.dn);

  // Confere se a família suporta o(s) DN(s) exigidos antes de resolver posições e ângulos
  if (!ehComposta(fam) && fam.parametros.some((par) => par.id === 'DN')) {
    const opcoes = fam.parametros.find((par) => par.id === 'DN')?.opcoes;
    const dnsTipos = fam.tipos.map((t) => t.valores.DN).filter((d): d is number => typeof d === 'number');
    const dnReq = diametros[0] ?? 0;
    if (opcoes && opcoes.length > 0 && !opcoes.some((o) => iguaisDn(Number(o.valor), dnReq))) {
      return { ok: false, recusa: 'dn_incompativel', motivo: `A peça não possui DN ${dnReq} mm.` };
    }
    if (dnsTipos.length > 0 && !dnsTipos.some((d) => iguaisDn(d, dnReq))) {
      return { ok: false, recusa: 'dn_incompativel', motivo: `A peça não possui DN ${dnReq} mm.` };
    }
    if (diametros.some((d) => !iguaisDn(d, dnReq))) {
      return { ok: false, recusa: 'dn_incompativel', motivo: 'A peça não possui redução para diâmetros diferentes.' };
    }
  }

  const ligsBase = resolverFamiliaEmCache(fam, { ...(tipoIdSolicitado ? { tipoId: tipoIdSolicitado } : {}), valores: { DN: diametros[0] ?? 50, L: 1000 } }).ligacoes ?? [];
  if (ligsBase.length !== pernas.length) {
    return { ok: false, recusa: 'incompativel', motivo: 'A peça escolhida tem quantidade diferente de ligações.' };
  }
  if (!dominiosCompat(ligsBase, pernas)) {
    return { ok: false, recusa: 'incompativel', motivo: 'Domínio ou seção incompatível com as ligações da peça.' };
  }

  const pos = posicionarConexao(fam, centro, { tipo, familiaId: fam.id, direcoes, diametros });

  if (!pos) {
    if (pernas.length === 3 && (tipo === 'te' || tipo === 'juncao45')) {
      return {
        ok: false,
        recusa: 'refazer_ramal',
        motivo: 'O ramal está em outro ângulo e precisa ser refeito para trocar entre tê e junção.',
        sugestao: 'Refaça a derivação do ramal com Ligar após a troca ou escolha uma peça do mesmo ângulo.',
      };
    }
    return { ok: false, recusa: 'incompativel', motivo: 'Os ângulos ou diâmetros da peça não casam com os trechos ligados.' };
  }

  const tipoFinal = tipoIdSolicitado ?? pos.typeId ?? tipoComDn(fam, diametros[0] ?? 50);
  const resCand = resolverFamilia(fam, { ...(tipoFinal ? { tipoId: tipoFinal } : {}), valores: { ...pos.values, L: 1000 } });
  if (resCand.erros.length > 0) {
    return { ok: false, recusa: 'dn_incompativel', motivo: `A peça não oferece a bitola DN ${diametros[0]} mm neste catálogo.` };
  }

  const ligsCand = resCand.ligacoes ?? [];
  const porId = new Map(ligsCand.map((l) => [l.id, l]));
  // Compara em mm contra o diâmetro real da ligação vizinha (em esgoto De/Db = 101.6 mm para DN 100).
  const comReducao = pernas.some((perna, k) => {
    const candLig = porId.get(pos.ligacoes[k] ?? '');
    if (!candLig) return true;
    const diaEsperado = perna.lig.diametro * 1000;
    return !iguaisDn(candLig.diametro * 1000, diaEsperado);
  });

  if (comReducao && tipo !== 'reducao') {
    const temDif = diametros.some((d) => !iguaisDn(d, diametros[0] ?? d));
    if (!temDif || !ehComposta(fam)) {
      return { ok: false, recusa: 'dn_incompativel', motivo: 'A bitola da peça não coincide com a dos tubos ligados.' };
    }
  }

  const posFinal: PosicaoConexao = tipoFinal ? { ...pos, typeId: tipoFinal } : pos;
  return { ok: true, pos: posFinal, comReducao };
}

export function tipoEfetivoDoTubo(p: Project, famId: string): { tipo: TipoTubulacao; regras: Record<string, string> } | null {
  const tipo = TIPOS_TUBULACAO.find((t) => t.regras.tubo === famId || Object.values(t.regras).includes(famId));
  if (!tipo) return null;
  const ed: EdicaoTipoTubulacao | undefined = p.tiposTubulacaoEdicoes?.[tipo.id];
  return { tipo, regras: { ...tipo.regras, ...(ed?.regras ?? {}) } };
}

export function coletarRede(p: Project, sementes: readonly Id[]): Id[] {
  const vistos = new Set<Id>();
  const fila: Id[] = [];
  for (const id of sementes) {
    if (isComponent(p.elements[id]) && !vistos.has(id)) {
      vistos.add(id);
      fila.push(id);
    }
  }
  for (let i = 0; i < fila.length; i++) {
    const c = p.elements[fila[i]!];
    if (!isComponent(c)) continue;
    for (const cx of Object.values(c.ligacoes ?? {})) {
      if (!vistos.has(cx.componenteId) && isComponent(p.elements[cx.componenteId])) {
        vistos.add(cx.componenteId);
        fila.push(cx.componenteId);
      }
    }
  }
  return fila;
}
