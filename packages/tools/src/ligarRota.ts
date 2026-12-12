import type { Vec2 } from '@hestia/geom';
import {
  CONEXOES_POR_DOMINIO,
  declividadePadraoDoTubo,
  planejarCaminhoEmbutido,
  podeEncaixarDnDiferente,
  regrasDoTubo,
  tipoDaFamiliaDeTubo,
  TIPOS_TUBULACAO,
  type LigacaoNoMundo,
  type RegrasConexao,
} from '@hestia/engine';
import { familiaDaBiblioteca, isComponent, notaDe, type Familia, type Id, type Project } from '@hestia/model';
import { t as traduzir, type Lang } from './i18n.ts';
import { caimentoDaRota } from './ligarRotaCaimento.ts';
import { ambienteEnsaioRota, passoDaVerificacao } from './ligarRotaGravar.ts';
import { pickRoomAt } from './roomPick.ts';
import { dnNominalDaPonta, ehFamiliaDeTrechoDeTubo, ehFamiliaDeTubo, ligacoesAbertas, pontasDoTubo, temConexoes, type ContextoTraco, type LigacaoAberta } from './tuboApoio.ts';
import { eixoDaDirecao, eixoOposto, EIXOS, listarCaminhosOrtogonais, type Eixo } from './tuboCaminho.ts';
import { extremosDoTubo, type PontoTubo } from './tuboGeometria.ts';
import { type MeioDeTubo, semDerivacao } from './tuboMeio.ts';
import { bloqueio, ensaiarPlano, planoVazio, type PlanoTrecho, type V3 } from './tuboPegadoresPlano.ts';
import { planejarPrumada, recuosDoJoelho, type ModoCota } from './tuboPrumada.ts';
import { comPes, conferirCadeia, familiasDasRegras, rotasEmEixos, verificarTraco, type EntradaRota, type PlanoCadeia, type Verificacao } from './tuboRota.ts';

/**
 * Rota automática para a ferramenta Ligar (ficha M12). Pureza total: planeja até 4 alternativas ordenadas
 * (menos trechos primeiro, depois menor comprimento) sem tocar o projeto; cada alternativa grava a sua
 * cadeia exata numa única transação através de `aplicarPlanoTrecho`.
 */

const RAIO_BUSCA_PADRAO = 30;
const MARGEM_JOELHOS = 0.02;
const DESVIO_PADRAO = 0.1;
const TOL_DN_MM = 0.5;
const SENO_45 = Math.SQRT1_2;

export type PontaAberta = LigacaoAberta;

export type DestinoLigacao =
  | { tipo: 'porta'; alvo: LigacaoAberta }
  | { tipo: 'meio'; meio: MeioDeTubo }
  | { tipo: 'ambiente'; at: Vec2; levelId: Id; raioMax?: number };

export interface OpcoesLigacao {
  maxAlternativas?: number;
  raioMax?: number;
  declividade?: number;
  /** Idioma dos rótulos das alternativas (padrão pt). */
  lang?: Lang;
  /**
   * Ensaiar cada alternativa num projeto descartável (padrão `true`). O lote `ligarTodasAsPortas` desliga: aplica a
   * alternativa escolhida num rascunho e confere a rede uma única vez, em vez de ensaiar as quatro rotas por porta.
   */
  ensaiar?: boolean;
}

/**
 * Rótulo de uma alternativa: peça de derivação ('Ramal', 'Tê 90°', 'Junção 45°') ou, na ligação porta a porta, o caminho
 * ('Direto', 'Pelo forro', 'Pela parede', 'Pelo piso'). Texto (não união) porque repetições ganham sufixo ' 2', ' 3'...
 */
export type RotuloPecaLigacao = string;

export interface AlternativaLigacao extends PlanoTrecho {
  rotuloPeca: RotuloPecaLigacao;
  trechos: number;
  comprimento: number;
}

const dist3 = (u: readonly number[], v: readonly number[]): number =>
  Math.hypot((u[0] ?? 0) - (v[0] ?? 0), (u[1] ?? 0) - (v[1] ?? 0), (u[2] ?? 0) - (v[2] ?? 0));

const comprimentoDaCadeia = (pts: readonly PontoTubo[]): number =>
  pts.slice(1).reduce((s, q, k) => s + dist3((pts[k] as PontoTubo).xyz, q.xyz), 0);

function dnNominal(p: Project, compId: Id, lig: LigacaoNoMundo): number {
  return dnNominalDaPonta(p, { componentId: compId, lig });
}

const ehTuboDeProjeto = (p: Project, c: { familyId: string } & Parameters<typeof extremosDoTubo>[1]): boolean => {
  const cat = p.componentFamilies?.[c.familyId]?.categoria;
  return (cat === 'tubulacao' || cat === 'eletroduto') && extremosDoTubo(p, c) !== null;
};

function familiaDeTuboPara(p: Project, origId: Id, destId: Id | null, dominio: string, diamOrig: number): string | null {
  const cO = p.elements[origId];
  if (isComponent(cO) && ehTuboDeProjeto(p, cO)) return cO.familyId;
  if (destId) {
    const cD = p.elements[destId];
    if (isComponent(cD) && ehTuboDeProjeto(p, cD)) return cD.familyId;
  }
  const dn = Math.round(diamOrig * 1000);
  const compativel = (id: string): boolean => {
    const fam = familiaExiste(p, id);
    const pt = fam ? pontasDoTubo(fam, dn) : null;
    return pt !== null && Math.abs(pt.inicio.diametro - diamOrig) <= 0.0005;
  };
  const projIds = Object.keys(p.componentFamilies ?? {}).filter((id) => tipoDaFamiliaDeTubo(id)?.dominio === dominio);
  const doProjeto = projIds.find(compativel) ?? projIds[0];
  if (doProjeto) return doProjeto;
  const cands = [CONEXOES_POR_DOMINIO[dominio]?.tubo, ...TIPOS_TUBULACAO.filter((t) => t.dominio === dominio).map((t) => t.regras.tubo)].filter((x): x is string => Boolean(x));
  return cands.find(compativel) ?? cands[0] ?? null;
}

function familiaExiste(p: Project, id: string): Familia | null {
  return p.componentFamilies?.[id] ?? familiaDaBiblioteca(id) ?? null;
}

/** Hidrata cópia rasa das famílias das regras (joelho, tê, redução) ausentes em projetos mínimos de amostra. */
function projetoComFamilias(p: Project, regras: RegrasConexao | null): Project {
  if (!regras) return p;
  let extra: Record<string, Familia> | null = null;
  for (const id of Object.values(regras)) {
    if (!id || p.componentFamilies?.[id] !== undefined) continue;
    const f = familiaDaBiblioteca(id);
    if (f) (extra ??= {})[id] = f;
  }
  return extra ? { ...p, componentFamilies: { ...p.componentFamilies, ...extra } } : p;
}

function pontoDaLigacao(p: Project, l: LigacaoAberta, famTuboId: string): PontoTubo {
  const dono = p.elements[l.componentId];
  const cat = isComponent(dono) ? p.componentFamilies?.[dono.familyId]?.categoria : undefined;
  const ehTubo = isComponent(dono) && dono.familyId === famTuboId && ehTuboDeProjeto(p, dono);
  // Marcador de prumada tem corpo de tubo mas é PORTA de encaixe (categoria `conexao_tubo`): a rota chega no eixo dele, como numa
  // entrada de aparelho, senão a redução inserida na emenda ficaria atravessada e a rede acusaria "ligações precisam apontar...".
  const famDono: Familia | null = isComponent(dono) ? (p.componentFamilies?.[dono.familyId] ?? familiaDaBiblioteca(dono.familyId) ?? null) : null;
  const ehMarcadorDeTubo = famDono !== null && ehFamiliaDeTubo(famDono) && !ehFamiliaDeTrechoDeTubo(famDono);
  const comEntrada = cat !== 'eletroduto' && cat !== 'tubulacao' && (cat !== 'conexao_tubo' || ehMarcadorDeTubo);
  const dir = l.lig.direcaoMundo;
  return {
    xyz: [...l.lig.posicaoMundo],
    alvo: { componentId: l.componentId, ligacaoId: l.lig.id },
    ...(comEntrada ? { direcao: dir } : {}),
    ...(ehTubo ? { saidaDeTubo: [dir[0] ?? 0, dir[1] ?? 0, dir[2] ?? 0] as [number, number, number] } : {}),
  };
}

function rotuloDeDerivacao(pts: readonly PontoTubo[], meio: MeioDeTubo, naOrigem: boolean): RotuloPecaLigacao {
  const pA = naOrigem ? pts[0]?.xyz : pts[pts.length - 1]?.xyz;
  const pB = naOrigem ? pts[1]?.xyz : pts[pts.length - 2]?.xyz;
  if (!pA || !pB) return 'Ramal';
  const e = meio.ext;
  const la = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1], e.b[2] - e.a[2]) || 1;
  const lb = dist3(pA, pB) || 1;
  const dot = Math.abs(
    ((e.b[0] - e.a[0]) / la) * ((pB[0] - pA[0]) / lb) +
      ((e.b[1] - e.a[1]) / la) * ((pB[1] - pA[1]) / lb) +
      ((e.b[2] - e.a[2]) / la) * ((pB[2] - pA[2]) / lb),
  );
  if (Math.abs(dot - SENO_45) <= 0.12) return 'Junção 45°';
  if (dot <= 0.08) return 'Tê 90°';
  return 'Ramal';
}

/**
 * Nome do caminho de uma rota porta a porta, para a barra dizer qual é cada opção: sem trecho intermediário é 'Direto';
 * com trecho acima das duas portas é 'Pelo forro'; abaixo, 'Pelo piso'; no mesmo nível, 'Pela parede'.
 */
export function rotuloDePortaAPorta(pts: readonly PontoTubo[], zA: number, zB: number, lang: Lang = 'pt'): RotuloPecaLigacao {
  if (pts.length <= 2) return traduzir(lang, 'tl_ligar_direto');
  const zs = pts.map((q) => q.xyz[2]);
  const folga = 0.05;
  if (Math.max(...zs) > Math.max(zA, zB) + folga) return traduzir(lang, 'tl_ligar_pelo_forro');
  if (Math.min(...zs) < Math.min(zA, zB) - folga) return traduzir(lang, 'tl_ligar_pelo_piso');
  return traduzir(lang, 'tl_ligar_pela_parede');
}

function paraAlternativa(ctx: ContextoTraco, levelId: Id, regras: ReturnType<typeof regrasDoTubo>, dn: number, v: Verificacao, luvaEmLinha: boolean, rotulo: RotuloPecaLigacao): AlternativaLigacao {
  const { pts } = v;
  const dns = v.dns ?? pts.slice(1).map(() => dn);
  const fantasmas = pts.slice(1).map((q, k) => ({ a: (pts[k] as PontoTubo).xyz, b: q.xyz, dn: dns[k] ?? dn }));
  return {
    ...planoVazio({ passos: [passoDaVerificacao(ctx, levelId, regras, dn, v, luvaEmLinha)], fantasmas }),
    rotuloPeca: rotulo,
    trechos: Math.max(1, pts.length - 1),
    comprimento: comprimentoDaCadeia(pts),
  };
}

function resolverAlvoNoAmbiente(p: Project, origem: LigacaoAberta, at: Vec2, levelId: Id, raioMax: number): LigacaoAberta | null {
  const sala = pickRoomAt(p, levelId, at);
  const dnO = dnNominal(p, origem.componentId, origem.lig);
  const cand: Array<{ l: LigacaoAberta; mesmaSala: boolean; dnIgual: boolean; dCursor: number; dOrig: number }> = [];
  for (const l of ligacoesAbertas(p)) {
    if (l.componentId === origem.componentId) continue;
    const comp = p.elements[l.componentId];
    if (!isComponent(comp) || comp.levelId !== levelId) continue;
    if (!origem.lig.aceita.includes(l.lig.dominio) || !l.lig.aceita.includes(origem.lig.dominio)) continue;
    if (origem.lig.fluxo !== 'ambos' && l.lig.fluxo !== 'ambos' && origem.lig.fluxo === l.lig.fluxo) continue;
    const dOrig = dist3(origem.lig.posicaoMundo, l.lig.posicaoMundo);
    if (dOrig > raioMax) continue;
    const pos2: Vec2 = { x: l.lig.posicaoMundo[0], y: l.lig.posicaoMundo[1] };
    const dCursor = Math.hypot(pos2.x - at.x, pos2.y - at.y);
    const mesmaSala = sala !== null && pickRoomAt(p, levelId, pos2) === sala;
    const dnIgual = Math.abs(dnNominal(p, l.componentId, l.lig) - dnO) <= TOL_DN_MM;
    cand.push({ l, mesmaSala, dnIgual, dCursor, dOrig });
  }
  cand.sort((a, b) => {
    if (a.mesmaSala !== b.mesmaSala) return a.mesmaSala ? -1 : 1;
    if (a.dnIgual !== b.dnIgual) return a.dnIgual ? -1 : 1;
    if (Math.abs(a.dCursor - b.dCursor) > 1e-6) return a.dCursor - b.dCursor;
    if (Math.abs(a.dOrig - b.dOrig) > 1e-6) return a.dOrig - b.dOrig;
    return a.l.componentId.localeCompare(b.l.componentId) || a.l.lig.id.localeCompare(b.l.lig.id);
  });
  return cand[0]?.l ?? null;
}

const chaveRota = (pts: readonly PontoTubo[]): string =>
  pts.map((q) => `${Math.round(q.xyz[0] * 1000)},${Math.round(q.xyz[1] * 1000)},${Math.round(q.xyz[2] * 1000)}`).join('|');

function saidasEChegadas(p: Project, a: PontoTubo, b: PontoTubo, orig: LigacaoAberta, dest: LigacaoAberta | null, famTuboId: string): { saidas: readonly Eixo[] | null; chegadas: readonly Eixo[] | null } {
  const eixoA = eixoDaDirecao(orig.lig.direcaoMundo);
  const cO = p.elements[orig.componentId];
  const ehTuboO = isComponent(cO) && cO.familyId === famTuboId && ehTuboDeProjeto(p, cO);
  const saidas = a.direcao ? (eixoA ? [eixoA] : null) : ehTuboO && eixoA ? EIXOS.filter((e) => e !== eixoOposto(eixoA)) : null;
  let chegadas: readonly Eixo[] | null = null;
  if (dest) {
    const eixoB = eixoDaDirecao(dest.lig.direcaoMundo);
    const cD = p.elements[dest.componentId];
    const ehTuboD = isComponent(cD) && cD.familyId === famTuboId && ehTuboDeProjeto(p, cD);
    if (b.direcao) chegadas = eixoB ? [eixoOposto(eixoB)] : null;
    else if (ehTuboD && eixoB) chegadas = EIXOS.filter((e) => e !== eixoB);
  }
  return { saidas, chegadas };
}

const ambienteFalso = ambienteEnsaioRota;

function candidatosDerivacao(e: EntradaRota, a: PontoTubo, b: PontoTubo, meio: MeioDeTubo, naOrigem: boolean): Array<{ v: Verificacao; rotulo: RotuloPecaLigacao }> {
  const regras = e.regras;
  if (!regras) return [];
  const fams = familiasDasRegras(e.projeto, regras);
  const planos: PlanoCadeia[] = [];
  // Com declividade diferente de zero a rota em eixos (que respeita a direção das entradas) é a que permite chegar de frente ao tê; a
  // reta fica só como último recurso quando não existe caminho em eixos.
  if (e.declividade === 0) {
    const reta = planejarPrumada(a.xyz, b.xyz, e.modo, e.declividade, e.ctx.familia.id);
    if (reta.bloqueio === null && reta.intermediarios.length === 0) planos.push({ pts: [a, b], dns: [e.dn] });
  }
  for (const modo of ['subir_primeiro', 'andar_primeiro'] as const) {
    planos.push(...rotasEmEixos({ ...e, modo }, a, b, naOrigem ? meio : null, naOrigem ? null : meio));
  }
  if (planos.length === 0) {
    const reta = planejarPrumada(a.xyz, b.xyz, e.modo, e.declividade, e.ctx.familia.id);
    if (reta.bloqueio === null && reta.intermediarios.length === 0) planos.push({ pts: [a, b], dns: [e.dn] });
  }
  const vistos = new Set<string>();
  const out: Array<{ v: Verificacao; rotulo: RotuloPecaLigacao }> = [];
  let primeiroErro: Verificacao | null = null;
  for (const pl of planos) {
    const plano = e.declividade === 0 ? pl : { ...pl, pts: caimentoDaRota(pl.pts, e.declividade) };
    const comPe = comPes(e, plano, naOrigem ? meio : null, naOrigem ? null : meio, fams);
    if ('motivo' in comPe) {
      primeiroErro ??= { bloqueio: comPe, pts: plano.pts, cadeia: [], dns: plano.dns };
      continue;
    }
    const chave = chaveRota(comPe.pts);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const v = conferirCadeia(e, comPe, [], true);
    if (!v.bloqueio) out.push({ v, rotulo: rotuloDeDerivacao(v.pts, meio, naOrigem) });
    else primeiroErro ??= v;
  }
  if (out.length === 0 && primeiroErro) return [{ v: primeiroErro, rotulo: 'Ramal' }];
  return out;
}

function candidatosPortaAPorta(p: Project, e: EntradaRota, a: PontoTubo, b: PontoTubo, orig: LigacaoAberta, dest: LigacaoAberta, famTuboId: string): Verificacao[] {
  const { saidas, chegadas } = saidasEChegadas(p, a, b, orig, dest, famTuboId);
  const regras = e.regras;
  const [r0, r1] = regras ? recuosDoJoelho(p, regras, e.dn, [0, 0, 0], [1, 0, 0], [1, 1, 0]) : [0, 0];
  const recuo = Math.max(r0, r1);
  const minimo = recuo > 0 ? 2 * recuo + MARGEM_JOELHOS : 0.05;
  // O desvio em U/Z também é um trecho entre dois joelhos: nunca menor que o mínimo (em bitola pequena 3×recuo fica abaixo).
  const desvio = recuo > 0 ? Math.max(3 * recuo, minimo) : DESVIO_PADRAO;
  const cadeias: PlanoCadeia[] = [];
  const vistos = new Set<string>();
  const adicionarPts = (pts: PontoTubo[]): void => {
    const k = chaveRota(pts);
    if (vistos.has(k)) return;
    vistos.add(k);
    cadeias.push({ pts, dns: pts.slice(1).map(() => e.dn) });
  };
  // Mesma parede: a opção padrão é seguir embutido dentro da espessura (ficha fix-embutido), com a direção das portas.
  if (e.respeitaEntradas && e.embutido !== false && e.ctx.pontas.inicio.dominio === 'eletroduto') {
    const embutido = planejarCaminhoEmbutido(p, e.levelId, a, b, { flexivel: e.ctx.pontas.inicio.flexivel ?? false });
    if (embutido && embutido.pontos.length >= 2) {
      adicionarPts(embutido.pontos.map((q): PontoTubo => ({ xyz: [q[0], q[1], q[2]], alvo: null })));
    }
  }
  for (const modo of ['subir_primeiro', 'andar_primeiro'] as const) {
    for (const c of listarCaminhosOrtogonais(a.xyz, b.xyz, saidas, chegadas, modo, minimo, desvio, 12)) {
      adicionarPts([a, ...c.intermediarios.map((q): PontoTubo => ({ xyz: [q[0], q[1], q[2]], alvo: null })), b]);
    }
  }
  if (cadeias.length === 0) return [verificarTraco({ ...e, respeitaEntradas: true }, a, b, [])];
  const viaveis: Verificacao[] = [];
  let primeiroErro: Verificacao | null = null;
  // Com declividade, a rota ortogonal (que respeita a direção das portas) ganha a cota do caimento a partir da origem.
  const cadeiasFinais = e.declividade === 0 ? cadeias : cadeias.map((c): PlanoCadeia => ({ ...c, pts: caimentoDaRota(c.pts, e.declividade) }));
  for (const c of cadeiasFinais) {
    const v = conferirCadeia(e, c, [], Boolean(regras && temConexoes(p, regras)));
    if (!v.bloqueio) viaveis.push(v);
    else primeiroErro ??= v;
    if (viaveis.length >= 6) break;
  }
  return viaveis.length > 0 ? viaveis : [primeiroErro ?? verificarTraco(e, a, b, [])];
}

/**
 * Declividade (%) do trecho criado pela ligação. Sem valor explícito, vale a declividade padrão do tipo de tubulação para o DN (notas de
 * projeto; esgoto desce no sentido do traçado). O sinal segue o escoamento: se a origem recebe (entrada) ou o destino sai (saída), o
 * fluxo vai do destino para a origem, então o traçado sobe da origem ao destino. Sem padrão, 0 (trecho horizontal).
 */
export function declividadeDaLigacao(
  p: Project,
  famTuboId: string,
  dn: number,
  dominio: string,
  fluxoOrigem: string,
  fluxoDestino: string,
  explicita?: number,
): number {
  if (explicita !== undefined) return explicita;
  let padrao = declividadePadraoDoTubo(famTuboId, dn, p);
  // Família de esgoto sem tipo próprio (genérica): cai na nota de declividade do esgoto pelo DN, desce no sentido do traçado.
  if (padrao === null && dominio === 'esgoto') {
    const nota = notaDe(p, dn <= 75 ? 'decl.esgoto.ateDn75' : 'decl.esgoto.dn100ouMais');
    padrao = Number.isFinite(nota) ? -Math.abs(nota) : 0;
  }
  const sentidoInvertido = fluxoOrigem === 'entrada' || fluxoDestino === 'saida';
  return sentidoInvertido ? -(padrao ?? 0) : (padrao ?? 0);
}

function bloqAlt(motivo: string, sugestao: string | null, a: V3, b: V3): AlternativaLigacao[] {
  return [{ ...bloqueio(motivo, sugestao, a, b), rotuloPeca: 'Direto', trechos: 0, comprimento: dist3(a, b) }];
}

/**
 * Calcula até `opc.maxAlternativas` (padrão 4) alternativas de ligação viáveis entre `origem` e `destino`,
 * ordenadas por menor quantidade de trechos e depois menor comprimento total.
 */
export function planejarLigacao(p: Project, origem: PontaAberta, destino: DestinoLigacao, opc: OpcoesLigacao = {}): AlternativaLigacao[] {
  const maxAlt = Math.min(4, Math.max(1, opc.maxAlternativas ?? 4));
  const raioMax = opc.raioMax ?? RAIO_BUSCA_PADRAO;
  const origPos: V3 = [...origem.lig.posicaoMundo];
  const compO = p.elements[origem.componentId];
  const levelId = isComponent(compO) ? compO.levelId : (p.levels[0]?.id ?? 'lv_0');

  let alvoResolvido: Exclude<DestinoLigacao, { tipo: 'ambiente' }>;
  if (destino.tipo === 'ambiente') {
    const achado = resolverAlvoNoAmbiente(p, origem, destino.at, destino.levelId, destino.raioMax ?? raioMax);
    if (!achado) {
      return bloqAlt(
        'Nenhuma ponta ou porta compatível encontrada neste ambiente.',
        'Sugestão: aproxime um trecho ou aparelho do mesmo sistema e bitola.',
        origPos,
        [destino.at.x, destino.at.y, origPos[2]],
      );
    }
    alvoResolvido = { tipo: 'porta', alvo: achado };
  } else {
    alvoResolvido = destino;
  }

  const destLig: LigacaoNoMundo | null = alvoResolvido.tipo === 'porta' ? alvoResolvido.alvo.lig : null;
  const destId: Id = alvoResolvido.tipo === 'porta' ? alvoResolvido.alvo.componentId : alvoResolvido.meio.c.id;
  const destPos: V3 = alvoResolvido.tipo === 'porta' ? [...alvoResolvido.alvo.lig.posicaoMundo] : ([...alvoResolvido.meio.xyz] as V3);

  if (destId === origem.componentId) {
    return bloqAlt('Não é possível ligar um elemento a ele mesmo.', 'Sugestão: selecione outra ponta ou aparelho.', origPos, destPos);
  }
  if (dist3(origPos, destPos) > raioMax) {
    return bloqAlt(`Destino além do limite de ${raioMax} m para rota automática.`, 'Sugestão: use a ferramenta Tubo com pontos intermediários.', origPos, destPos);
  }

  const domO = origem.lig.dominio;
  const domD = alvoResolvido.tipo === 'porta' ? alvoResolvido.alvo.lig.dominio : domO;
  if (destLig && (!origem.lig.aceita.includes(domD) || !destLig.aceita.includes(domO))) {
    return bloqAlt('Domínios diferentes: não é possível ligar pontos de sistemas incompatíveis.', 'Sugestão: escolha um ponto do mesmo domínio.', origPos, destPos);
  }
  if (destLig && origem.lig.fluxo !== 'ambos' && destLig.fluxo !== 'ambos' && origem.lig.fluxo === destLig.fluxo) {
    return bloqAlt('Fluxos incompatíveis: não é possível ligar entrada com entrada ou saída com saída.', null, origPos, destPos);
  }

  const famTuboId = familiaDeTuboPara(p, origem.componentId, destId, domO, origem.lig.diametro);
  const regras = famTuboId ? regrasDoTubo(famTuboId, domO) : null;
  const familia = famTuboId ? familiaExiste(p, famTuboId) : null;
  if (!famTuboId || !familia) {
    return bloqAlt('Sem família de tubo disponível no projeto para este domínio.', null, origPos, destPos);
  }

  const dnOrig = dnNominal(p, origem.componentId, origem.lig);
  const dnDest = alvoResolvido.tipo === 'porta' ? dnNominal(p, destId, alvoResolvido.alvo.lig) : alvoResolvido.meio.ext.dn;
  if (alvoResolvido.tipo === 'porta' && Math.abs(dnOrig - dnDest) > TOL_DN_MM) {
    // Com redução no tipo, o DN diferente deixa de ser bloqueio quando o destino é a porta de um COMPONENTE (aparelho, ralo,
    // caixa, peça, marcador de prumada...): a rota nasce no DN da origem e o encaixe entra na porta. Só o trecho de tubo com tubo
    // continua bloqueado (o encontro de trechos não insere redução entre bitolas diferentes).
    const donoDest = p.elements[destId];
    const famDest = isComponent(donoDest) ? p.componentFamilies?.[donoDest.familyId] : undefined;
    if (famDest === undefined || ehFamiliaDeTrechoDeTubo(famDest)) {
      return bloqAlt(`DN diferente: origem DN ${dnOrig} mm e destino DN ${dnDest} mm são incompatíveis.`, 'Sugestão: use uma redução ou escolha uma ponta de mesmo DN.', origPos, destPos);
    }
    if (!podeEncaixarDnDiferente(p, famTuboId, domO, dnDest, dnOrig)) {
      return bloqAlt(
        `DN diferente: não há redução/ampliação no tipo de tubulação para ligar a origem DN ${dnOrig} mm ao destino DN ${dnDest} mm.`,
        'Sugestão: escolha uma ponta de mesmo DN ou um tipo de tubulação com redução.',
        origPos,
        destPos,
      );
    }
  }

  const pPlan = projetoComFamilias(p, regras);
  const pontas = pontasDoTubo(familia, dnOrig);
  if (!pontas) {
    return bloqAlt(
      `A família de tubo "${familia.nome}" não tem as duas pontas esperadas no DN ${dnOrig} mm.`,
      'Sugestão: escolha outra bitola ou outro tipo de tubulação para este trecho.',
      origPos,
      destPos,
    );
  }
  const ctx: ContextoTraco = { familia, pontas };
  const luvaEmLinha = domO === 'eletroduto';
  const destFluxo = alvoResolvido.tipo === 'porta' ? alvoResolvido.alvo.lig.fluxo : 'ambos';
  const entrada: EntradaRota = {
    projeto: pPlan,
    ctx,
    regras,
    levelId,
    dn: dnOrig,
    modo: 'subir_primeiro' as ModoCota,
    declividade: declividadeDaLigacao(p, famTuboId, dnOrig, domO, origem.lig.fluxo, destFluxo, opc.declividade),
    luvaEmLinha,
    respeitaEntradas: true,
    embutido: true,
  };

  const a = pontoDaLigacao(pPlan, origem, famTuboId);
  const candidatas: AlternativaLigacao[] = [];

  let motivoDoEnsaio: string | null = null;
  if (alvoResolvido.tipo === 'meio') {
    const sem = semDerivacao(famTuboId, regras, domO);
    if (sem) return bloqAlt(sem.motivo, sem.sugestao, origPos, destPos);
    const meio = alvoResolvido.meio;
    if (meio.c.familyId !== famTuboId) {
      return bloqAlt('Domínios diferentes: o tubo de destino é de outro tipo.', null, origPos, destPos);
    }
    const b: PontoTubo = { xyz: [...meio.xyz], alvo: null, derivacao: true };
    const lista = candidatosDerivacao(entrada, a, b, meio, false);
    let bloq: { motivo: string; sugestao: string | null } | null = null;
    for (const item of lista) {
      if (item.v.bloqueio) {
        bloq ??= item.v.bloqueio;
        continue;
      }
      const alt = paraAlternativa(ctx, levelId, regras, dnOrig, item.v, luvaEmLinha, item.rotulo);
      if (opc.ensaiar === false) {
        candidatas.push(alt);
        continue;
      }
      const ensaio = ensaiarPlano(ambienteFalso(p) as never, alt, 'Ligar');
      if (ensaio.ok) candidatas.push(alt);
      else motivoDoEnsaio ??= ensaio.motivo;
    }
    if (candidatas.length === 0 && bloq) return bloqAlt(bloq.motivo, bloq.sugestao, origPos, destPos);
  } else {
    const b = pontoDaLigacao(pPlan, alvoResolvido.alvo, famTuboId);
    const lista = candidatosPortaAPorta(pPlan, entrada, a, b, origem, alvoResolvido.alvo, famTuboId);
    let bloq: { motivo: string; sugestao: string | null } | null = null;
    for (const v of lista) {
      if (v.bloqueio) {
        bloq ??= v.bloqueio;
        continue;
      }
      const alt = paraAlternativa(ctx, levelId, regras, dnOrig, v, luvaEmLinha, rotuloDePortaAPorta(v.pts, a.xyz[2], b.xyz[2], opc.lang ?? 'pt'));
      if (opc.ensaiar === false) {
        candidatas.push(alt);
        continue;
      }
      const ensaio = ensaiarPlano(ambienteFalso(p) as never, alt, 'Ligar');
      if (ensaio.ok) candidatas.push(alt);
      else motivoDoEnsaio ??= ensaio.motivo;
    }
    if (candidatas.length === 0 && bloq) return bloqAlt(bloq.motivo, bloq.sugestao, origPos, destPos);
    // Rótulos repetidos (dois caminhos pelo forro, por exemplo) ganham número: "Pelo forro", "Pelo forro 2".
    const usados = new Map<string, number>();
    for (const alt of candidatas) {
      const n = (usados.get(alt.rotuloPeca) ?? 0) + 1;
      usados.set(alt.rotuloPeca, n);
      if (n > 1) alt.rotuloPeca = `${alt.rotuloPeca} ${n}`;
    }
  }

  if (candidatas.length === 0) {
    // O motivo do ensaio é o que o usuário precisa: dizer só "não há rota" esconde a causa (DN sem redução, trecho curto...).
    if (motivoDoEnsaio) return bloqAlt(`Não há rota viável entre os dois pontos: ${motivoDoEnsaio}`, 'Sugestão: mude a cota, aproxime os pontos ou escolha uma ponta de mesmo DN.', origPos, destPos);
    return bloqAlt('Não há rota viável entre os dois pontos.', 'Sugestão: mude a cota ou aproxime os pontos com a ferramenta Tubo.', origPos, destPos);
  }
  candidatas.sort((x, y) => {
    if (x.trechos !== y.trechos) return x.trechos - y.trechos;
    if (Math.abs(x.comprimento - y.comprimento) > 1e-6) return x.comprimento - y.comprimento;
    return chaveRota(x.fantasmas.map((f) => ({ xyz: f.a, alvo: null }))).localeCompare(chaveRota(y.fantasmas.map((f) => ({ xyz: f.a, alvo: null }))));
  });
  // Sem o ensaio por alternativa (lote), a lista inteira volta: o chamador confere ao aplicar e as rotas curtas que
  // seriam descartadas pelo ensaio não podem empurrar as viáveis para fora do limite de `maxAlt`.
  return opc.ensaiar === false ? candidatas : candidatas.slice(0, maxAlt);
}
