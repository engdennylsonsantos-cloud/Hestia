import {
  categoriaDaFamilia,
  centroDaPeca,
  ligacoesDoComponenteNoMundo,
  pecasCompativeis,
  planejarTrocaDeDnDaPeca,
  planejarTrocaDePeca,
  posicionarConexao,
  posicaoDaPontaNaBolsa,
  reaplicarTipo,
  regrasDoTubo,
  resolverFamilia,
  trechoDeTubo,
  type PecaCompativel,
  type PlanoTrocaDnPeca,
} from '@hestia/engine';
import {
  familiaDaBiblioteca,
  isComponent,
  newId,
  ProjectStore,
  type Command,
  type Component,
  type Familia,
  type Id,
  type Project,
} from '@hestia/model';
import { planejarLigacao } from './ligarRota.ts';
import { ligacoesAbertas } from './tuboApoio.ts';
import { extremosDoTubo } from './tuboGeometria.ts';
import { aplicarPlanoTrecho, problemasNovos, type V3 } from './tuboPegadoresPlano.ts';
import type { AmbienteTroca } from './trocaBitolaAplicar.ts';
import type { ToolEnv } from './types.ts';

/*
 * Aplicação de troca de peça de conexão (ficha M11): consome o motor puro da M10 (`pecasCompativeis`,
 * `planejarTrocaDePeca`, `reaplicarTipo`), trata `refazer_ramal` entre tê 90° e junção 45° via `Ligar`,
 * aceita seleção múltipla e grava tudo numa única transação (1 Ctrl+Z).
 */

export interface ResultadoTrocaPeca {
  ok: boolean;
  trocadas: number;
  recusadas: number;
  refezRamal: number;
  alertas: string[];
  motivo?: string;
}

export interface ResultadoReaplicarTipo {
  ok: boolean;
  trocadas: number;
  alertas: string[];
  motivo?: string;
}

/** Resultado da troca de DN de uma peça em linha (registro, tê, joelho). */
export interface ResultadoTrocaDnPeca {
  ok: boolean;
  recusa?: string;
  mensagens: string[];
  /** Reduções inseridas (2 numa peça em linha de dois lados). */
  reducoes: number;
}

const dot3 = (u: readonly number[], v: readonly number[]): number => (u[0] ?? 0) * (v[0] ?? 0) + (u[1] ?? 0) * (v[1] ?? 0) + (u[2] ?? 0) * (v[2] ?? 0);
const sub3 = (u: readonly number[], v: readonly number[]): V3 => [(u[0] ?? 0) - (v[0] ?? 0), (u[1] ?? 0) - (v[1] ?? 0), (u[2] ?? 0) - (v[2] ?? 0)];
const norm3 = (u: readonly number[]): number => Math.hypot(u[0] ?? 0, u[1] ?? 0, u[2] ?? 0);
const unit3 = (u: readonly number[]): V3 => { const n = norm3(u) || 1; return [(u[0] ?? 0) / n, (u[1] ?? 0) / n, (u[2] ?? 0) / n]; };
const bolsaOuPos = (l: { posicaoMundo: readonly number[]; encaixe?: { tipo: string; profundidade: number } }): V3 =>
  l.encaixe?.tipo === 'bolsa' && l.encaixe.profundidade > 0 ? posicaoDaPontaNaBolsa(l as never) : [l.posicaoMundo[0] ?? 0, l.posicaoMundo[1] ?? 0, l.posicaoMundo[2] ?? 0];
const dnDaLigacao = (p: Project, compId: Id, diamM: number): number => { const c = p.elements[compId]; return isComponent(c) && typeof c.values?.DN === 'number' ? c.values.DN : Math.round(diamM * 1000); };

function ambienteGravador(store: ProjectStore, base: ToolEnv, comandos: Command[]): ToolEnv {
  return {
    ...base,
    project: () => store.project,
    exec: (c) => {
      store.exec(c);
      comandos.push(c);
    },
    transaction: (_l, fn) => fn(),
    say: () => {},
    done: () => {},
  };
}

/** Interseção das peças compatíveis para todos os componentes selecionados (ou a lista única se `ids.length === 1`). */
export function opcoesDeTrocaComum(p: Project, ids: readonly Id[]): PecaCompativel[] {
  if (ids.length === 0) return [];
  const listas = ids.map((id) => pecasCompativeis(p, id));
  if (listas.some((l) => l.length === 0)) return [];
  if (listas.length === 1) return listas[0]!;
  const mapas = listas.slice(1).map((l) => new Map(l.map((item) => [item.familyId, item])));
  const comum: PecaCompativel[] = [];
  for (const primeiro of listas[0]!) {
    const pares = mapas.map((m) => m.get(primeiro.familyId));
    if (pares.some((x) => !x)) continue;
    const todos = [primeiro, ...(pares as PecaCompativel[])];
    const ok = todos.every((x) => x.compativel);
    const bloqueio = todos.find((x) => !x.compativel);
    comum.push({
      familyId: primeiro.familyId,
      nome: primeiro.nome,
      ...(primeiro.tipoId ? { tipoId: primeiro.tipoId } : {}),
      compativel: ok,
      ...(todos.some((x) => x.comReducao) ? { comReducao: true } : {}),
      ...(bloqueio?.recusa ? { recusa: bloqueio.recusa } : {}),
      ...(bloqueio?.motivo ? { motivo: bloqueio.motivo } : {}),
      ...(bloqueio?.sugestao ? { sugestao: bloqueio.sugestao } : {}),
    });
  }
  return comum;
}

function tipoRamalDaFamilia(_p: Project, f: Familia): 'te' | 'juncao45' | null {
  const cat = categoriaDaFamilia(f.id)?.categoria;
  if (cat === 'te' || cat === 'juncao45') return cat;
  if ((f.ligacoes?.length ?? 0) !== 3) return null;
  const dnAmostra = typeof f.tipos[0]?.valores.DN === 'number' ? f.tipos[0].valores.DN : 100;
  const res = resolverFamilia(f, { ...(f.tipoPadrao ? { tipoId: f.tipoPadrao } : {}), valores: { DN: dnAmostra, L: 1000 } });
  const l = res.ligacoes ?? [];
  if (l.length !== 3) return null;
  const angs = [
    (Math.acos(Math.max(-1, Math.min(1, dot3(unit3(l[0]!.direcao), unit3(l[2]!.direcao))))) * 180) / Math.PI,
    (Math.acos(Math.max(-1, Math.min(1, dot3(unit3(l[1]!.direcao), unit3(l[2]!.direcao))))) * 180) / Math.PI,
  ];
  return Math.min(...angs) < 70 ? 'juncao45' : 'te';
}

function direcoesRamalCandidatas(tipo: 'te' | 'juncao45', dA: V3, dB: V3, dR: V3): V3[] {
  const proj = dot3(dR, dA);
  const perp = unit3([dR[0] - proj * dA[0], dR[1] - proj * dA[1], dR[2] - proj * dA[2]]);
  if (norm3(perp) < 0.1) return [];
  if (tipo === 'te') return [perp];
  return [
    unit3([dA[0] + perp[0], dA[1] + perp[1], dA[2] + perp[2]]),
    unit3([dB[0] + perp[0], dB[1] + perp[1], dB[2] + perp[2]]),
  ];
}

function executarRefazerRamalNoRascunho(
  baseStore: ProjectStore,
  baseEnv: ToolEnv,
  compId: Id,
  famNova: Familia,
  tipoId?: Id,
): { ok: true; comandos: Command[]; avisos: string[] } | { ok: false; motivo: string } {
  const p = baseStore.project;
  const el = p.elements[compId];
  const famAtual = isComponent(el) ? p.componentFamilies?.[el.familyId] : undefined;
  const tipoNovo = tipoRamalDaFamilia(p, famNova);
  if (!isComponent(el) || !famAtual || !tipoNovo) {
    return { ok: false, motivo: 'A peça de destino não é um tê nem uma junção compatível.' };
  }
  const resolved = resolverFamilia(famAtual, { ...(el.typeId ? { tipoId: el.typeId } : {}), valores: { ...(el.values ?? {}), L: 1000 } });
  const ligs = ligacoesDoComponenteNoMundo(resolved, el);
  if (ligs.length !== 3) return { ok: false, motivo: 'A peça precisa ter exatamente 3 bocas.' };

  // Acha o par mais colinear (corrida) e a terceira boca (ramal).
  const pares: Array<[number, number, number]> = [[0, 1, 2], [0, 2, 1], [1, 2, 0]];
  pares.sort((x, y) => dot3(ligs[x[0]]!.direcaoMundo, ligs[x[1]]!.direcaoMundo) - dot3(ligs[y[0]]!.direcaoMundo, ligs[y[1]]!.direcaoMundo));
  const [iA, iB, iR] = pares[0]!;
  if (dot3(ligs[iA]!.direcaoMundo, ligs[iB]!.direcaoMundo) > -0.9) {
    return { ok: false, motivo: 'A peça não possui duas bocas colineares de corrida.' };
  }

  const lA = ligs[iA]!;
  const lB = ligs[iB]!;
  const lR = ligs[iR]!;
  const conR = el.ligacoes?.[lR.id];
  if (!conR) return { ok: false, motivo: 'Ramal desconectado.' };

  const dA = unit3(lA.direcaoMundo);
  const dB = unit3(lB.direcaoMundo);
  const dR = unit3(lR.direcaoMundo);
  const dnA = dnDaLigacao(p, compId, lA.diametro);
  const dnB = dnDaLigacao(p, compId, lB.diametro);
  const dnR = dnDaLigacao(p, compId, lR.diametro);
  const centro = centroDaPeca(p, el);

  const motivos: string[] = [];
  for (const dirRamo of direcoesRamalCandidatas(tipoNovo, dA, dB, dR)) {
    const pos = posicionarConexao(famNova, centro, {
      tipo: tipoNovo,
      familiaId: famNova.id,
      direcoes: [dA, dB, dirRamo],
      diametros: [dnA, dnB, dnR],
    });
    if (!pos) { motivos.push('posicionarConexao=null'); continue; }

    const rascunho = new ProjectStore(p);
    const gravados: Command[] = [];
    const exec = (c: Command): void => {
      rascunho.exec(c);
      gravados.push(c);
    };
    const tipoFinal = tipoId ?? pos.typeId ?? famNova.tipoPadrao ?? null;
    if (!rascunho.project.componentFamilies?.[famNova.id]) {
      exec({ type: 'upsertFamily', family: structuredClone(famNova) });
    }
    const sistemas = new Map<Id, string>();
    for (const lk of [lA, lB, lR]) {
      const sid = el.ligacoes?.[lk.id]?.sistemaId;
      if (sid && p.sistemasMep?.[sid]) sistemas.set(sid, p.sistemasMep[sid]!.nome);
      if (el.ligacoes?.[lk.id]) exec({ type: 'disconnectComponents', a: el.id, ligacaoA: lk.id });
    }
    exec({
      type: 'updateComponent',
      id: el.id,
      patch: {
        familyId: famNova.id,
        typeId: tipoFinal,
        x: pos.x,
        y: pos.y,
        z: pos.z,
        rotation: pos.rotation,
        inclinacao: pos.inclinacao,
        mirrored: false,
        values: { ...(el.values ?? {}), ...pos.values },
      },
    });

    // Ajusta os dois tubos de corrida nas novas bolsas e recua ligeiramente o tubo do ramal para dar espaço à curva.
    const atualEl = rascunho.project.elements[el.id] as Component;
    const novasPortas = ligacoesDoComponenteNoMundo(
      resolverFamilia(famNova, { ...(tipoFinal ? { tipoId: tipoFinal } : {}), valores: { ...(atualEl.values ?? {}), L: 1000 } }),
      atualEl,
    );
    const mapa = new Map(novasPortas.map((x) => [x.id, x]));
    const corrida = [
      { antiga: lA, novaId: pos.ligacoes[0] },
      { antiga: lB, novaId: pos.ligacoes[1] },
    ];
    let corridaOk = true;
    for (const item of corrida) {
      const conn = el.ligacoes?.[item.antiga.id];
      const porta = item.novaId ? mapa.get(item.novaId) : undefined;
      if (!conn || !porta) continue;
      const viz = rascunho.project.elements[conn.componenteId];
      const ext = isComponent(viz) ? extremosDoTubo(rascunho.project, viz) : null;
      if (ext && isComponent(viz)) {
        const ehA = conn.ligacaoId === ext.idA;
        const fixo = ehA ? ext.b : ext.a;
        const ponta = porta.encaixe?.tipo === 'bolsa' && porta.encaixe.profundidade > 0 ? posicaoDaPontaNaBolsa(porta) : porta.posicaoMundo;
        if (norm3(sub3(fixo, ponta)) < 0.02) { corridaOk = false; break; }
        const nA: V3 = ehA ? [...ponta] : [...ext.a];
        const nB: V3 = ehA ? [...ext.b] : [...ponta];
        const nt = trechoDeTubo(nA, nB, { id: viz.familyId }, ext.dn, { id: viz.id, levelId: viz.levelId });
        if (nt) exec({ type: 'updateComponent', id: viz.id, patch: { x: nt.x, y: nt.y, z: nt.z, rotation: nt.rotation, inclinacao: nt.inclinacao, values: { ...viz.values, L: nt.values?.L ?? 0 } } });
      }
      const sid = conn.sistemaId;
      exec({ type: 'connectComponents', a: el.id, ligacaoA: porta.id, b: conn.componenteId, ligacaoB: conn.ligacaoId, ...(sid && sistemas.has(sid) ? { sistemaId: sid } : {}) });
    }
    if (!corridaOk) { motivos.push('corrida_curta'); continue; }
    for (const [sid, nome] of sistemas) {
      if (rascunho.project.sistemasMep?.[sid] && rascunho.project.sistemasMep[sid]!.nome !== nome) {
        exec({ type: 'renameMepSystem', id: sid, nome });
      }
    }

    // Recua o tubo do ramal para dar folga à rota automática (45° ou 90°).
    const compR = rascunho.project.elements[conR.componenteId];
    const extR = isComponent(compR) ? extremosDoTubo(rascunho.project, compR) : null;
    if (extR && isComponent(compR)) {
      const ehA = conR.ligacaoId === extR.idA;
      const pontaAtual = ehA ? extR.a : extR.b;
      const fixo = ehA ? extR.b : extR.a;
      const compLen = norm3(sub3(fixo, pontaAtual));
      const recuo = Math.min(0.95, Math.max(0, compLen - 0.15));
      if (recuo > 0.15) {
        const dir = unit3(sub3(fixo, pontaAtual));
        const novaPonta: V3 = [pontaAtual[0] + dir[0] * recuo, pontaAtual[1] + dir[1] * recuo, pontaAtual[2] + dir[2] * recuo];
        const nt = trechoDeTubo(ehA ? novaPonta : extR.a, ehA ? extR.b : novaPonta, { id: compR.familyId }, extR.dn, { id: compR.id, levelId: compR.levelId });
        if (nt) exec({ type: 'updateComponent', id: compR.id, patch: { x: nt.x, y: nt.y, z: nt.z, rotation: nt.rotation, inclinacao: nt.inclinacao, values: { ...compR.values, L: nt.values?.L ?? 0 } } });
      }
    }

    const portaRamoId = pos.ligacoes[2];
    const proj = dot3(dR, dA);
    const perp = unit3([dR[0] - proj * dA[0], dR[1] - proj * dA[1], dR[2] - proj * dA[2]]);
    let origCompId = el.id;
    let origLigId = portaRamoId ?? '';
    const portaRamoObj = portaRamoId ? mapa.get(portaRamoId) : undefined;
    if (tipoNovo === 'juncao45' && portaRamoObj && extR && isComponent(compR)) {
      const rules = regrasDoTubo(compR.familyId, lR.dominio);
      const fam45Id = rules?.curva45;
      const fam45 = fam45Id ? (rascunho.project.componentFamilies?.[fam45Id] ?? familiaDaBiblioteca(fam45Id)) : undefined;
      const famTubo = rascunho.project.componentFamilies?.[compR.familyId];
      if (!fam45 || !famTubo) { motivos.push('sem_fam45'); continue; }
      if (!rascunho.project.componentFamilies?.[fam45.id]) exec({ type: 'upsertFamily', family: structuredClone(fam45) });
      const centroJ45: V3 = [
        portaRamoObj.posicaoMundo[0] + dirRamo[0] * 0.25,
        portaRamoObj.posicaoMundo[1] + dirRamo[1] * 0.25,
        portaRamoObj.posicaoMundo[2] + dirRamo[2] * 0.25,
      ];
      const pos45 = posicionarConexao(fam45, centroJ45, {
        tipo: 'curva45',
        familiaId: fam45.id,
        direcoes: [unit3([-dirRamo[0], -dirRamo[1], -dirRamo[2]]), perp],
        diametros: [dnR, dnR],
      });
      if (!pos45) { motivos.push('pos45=null'); continue; }
      const j45Id = newId('cm');
      exec({
        type: 'addComponent',
        component: { id: j45Id, kind: 'component', familyId: fam45.id, typeId: pos45.typeId ?? null, levelId: el.levelId, x: pos45.x, y: pos45.y, z: pos45.z, rotation: pos45.rotation, inclinacao: pos45.inclinacao, mirrored: false, values: pos45.values, mark: '' },
      });
      const portas45 = ligacoesDoComponenteNoMundo(resolverFamilia(fam45, { ...(pos45.typeId ? { tipoId: pos45.typeId } : {}), valores: { ...pos45.values, L: 1000 } }), rascunho.project.elements[j45Id] as Component);
      const p45In = portas45.find((x) => x.id === pos45.ligacoes[0]);
      const p45Out = portas45.find((x) => x.id === pos45.ligacoes[1]);
      if (!p45In || !p45Out) { motivos.push('p45=null'); continue; }
      const stub = trechoDeTubo(bolsaOuPos(portaRamoObj), bolsaOuPos(p45In), famTubo, dnR, { id: newId('cm'), levelId: el.levelId });
      const iniOut = bolsaOuPos(p45Out);
      const fimOut: V3 = [iniOut[0] + perp[0] * 0.15, iniOut[1] + perp[1] * 0.15, iniOut[2] + perp[2] * 0.15];
      const stubOut = trechoDeTubo(iniOut, fimOut, famTubo, dnR, { id: newId('cm'), levelId: el.levelId });
      if (!stub || !stubOut) { motivos.push('stub=null'); continue; }
      exec({ type: 'addComponent', component: stub });
      exec({ type: 'addComponent', component: stubOut });
      exec({ type: 'connectComponents', a: el.id, ligacaoA: portaRamoObj.id, b: stub.id, ligacaoB: extR.idA });
      exec({ type: 'connectComponents', a: stub.id, ligacaoA: extR.idB, b: j45Id, ligacaoB: p45In.id });
      exec({ type: 'connectComponents', a: j45Id, ligacaoA: p45Out.id, b: stubOut.id, ligacaoB: extR.idA });
      origCompId = stubOut.id;
      origLigId = extR.idB;
    } else if (tipoNovo === 'te' && portaRamoObj && extR && isComponent(compR)) {
      const famTubo = rascunho.project.componentFamilies?.[compR.familyId];
      if (!famTubo) { motivos.push('sem_famTubo'); continue; }
      const iniTe = bolsaOuPos(portaRamoObj);
      const fimTe: V3 = [iniTe[0] + perp[0] * 0.15, iniTe[1] + perp[1] * 0.15, iniTe[2] + perp[2] * 0.15];
      const stubTe = trechoDeTubo(iniTe, fimTe, famTubo, dnR, { id: newId('cm'), levelId: el.levelId });
      if (!stubTe) { motivos.push('stubTe=null'); continue; }
      exec({ type: 'addComponent', component: stubTe });
      exec({ type: 'connectComponents', a: el.id, ligacaoA: portaRamoObj.id, b: stubTe.id, ligacaoB: extR.idA });
      origCompId = stubTe.id;
      origLigId = extR.idB;
    }

    const ab = ligacoesAbertas(rascunho.project);
    const orig = ab.find((l) => l.componentId === origCompId && l.lig.id === origLigId);
    const dest = ab.find((l) => l.componentId === conR.componenteId && l.lig.id === conR.ligacaoId);
    if (!orig || !dest) { motivos.push(`abertas:${Boolean(orig)}/${Boolean(dest)}`); continue; }

    const alts = planejarLigacao(rascunho.project, orig, { tipo: 'porta', alvo: dest });
    const viavel = alts.find((a) => a.bloqueado === undefined);
    if (!viavel) { motivos.push(`ligar:${alts[0]?.bloqueado ?? 'vazio'}`); continue; }

    const recEnv = ambienteGravador(rascunho, baseEnv, gravados);
    const res = aplicarPlanoTrecho(recEnv, viavel, 'Refazer ramal');
    if (!res.ok) { motivos.push(`aplicar:${res.motivo}`); continue; }

    const novosErr = problemasNovos(p, rascunho.project);
    if (novosErr.length > 0) { motivos.push(`rede:${novosErr.join(',')}`); continue; }
    return { ok: true, comandos: gravados, avisos: res.avisos };
  }

  return { ok: false, motivo: `Não há rota automática viável para refazer o ramal (${motivos.join(' | ')}).` };
}

/** Aplica a troca para `novaFamiliaId` em todas as peças selecionadas em 1 única transação (1 Ctrl+Z). */
export function aplicarTrocaDePeca(
  env: ToolEnv,
  ids: readonly Id[],
  novaFamiliaId: Id,
  tipoId?: Id,
): ResultadoTrocaPeca {
  const antes = env.project();
  const famNova = antes.componentFamilies?.[novaFamiliaId] ?? familiaDaBiblioteca(novaFamiliaId);
  if (!famNova) {
    return { ok: false, trocadas: 0, recusadas: ids.length, refezRamal: 0, alertas: [], motivo: 'Família de destino não encontrada.' };
  }

  const store = new ProjectStore(antes);
  const gravados: Command[] = [];
  const alertas: string[] = [];
  let trocadas = 0;
  let recusadas = 0;
  let refezRamal = 0;
  let primeiroMotivo: string | undefined;

  for (const id of ids) {
    const plano = planejarTrocaDePeca(store.project, id, novaFamiliaId, tipoId);
    if (plano.ok) {
      if (plano.comandos.length > 0) {
        for (const c of plano.comandos) { store.exec(c); gravados.push(c); }
        trocadas++;
      }
      alertas.push(...plano.alertas);
      continue;
    }
    if (plano.recusa === 'refazer_ramal') {
      const ramal = executarRefazerRamalNoRascunho(store, env, id, famNova, tipoId);
      if (ramal.ok) {
        for (const c of ramal.comandos) { store.exec(c); gravados.push(c); }
        trocadas++;
        refezRamal++;
        alertas.push(...ramal.avisos);
        continue;
      }
      recusadas++;
      primeiroMotivo ??= ramal.motivo;
      continue;
    }
    recusadas++;
    primeiroMotivo ??= plano.motivo;
  }

  if (trocadas === 0 || gravados.length === 0) {
    return { ok: false, trocadas: 0, recusadas, refezRamal: 0, alertas, motivo: primeiroMotivo ?? 'Nenhuma peça compatível foi trocada.' };
  }
  const novos = problemasNovos(antes, store.project);
  if (novos.length > 0) {
    return { ok: false, trocadas: 0, recusadas: ids.length, refezRamal: 0, alertas, motivo: `Troca bloqueada: causaria ${novos[0]}.` };
  }

  env.transaction('Trocar peça de conexão', () => {
    for (const c of gravados) env.exec(c);
  });
  return { ok: true, trocadas, recusadas, refezRamal, alertas };
}

/** Reaplica as regras do tipo de tubulação sobre a rede/tipo em 1 única transação. */
export function aplicarReaplicarTipo(env: ToolEnv, tipoOuElementoId?: Id): ResultadoReaplicarTipo {
  const plano = reaplicarTipo(env.project(), tipoOuElementoId);
  if (!plano.ok) return { ok: false, trocadas: 0, alertas: plano.alertas, motivo: plano.motivo };
  if (plano.comandos.length > 0) {
    env.transaction('Reaplicar tipo na rede', () => {
      for (const c of plano.comandos) env.exec(c);
    });
  }
  return { ok: true, trocadas: plano.trocadas, alertas: plano.alertas };
}

/** Roda os comandos do plano num store descartável; devolve a mensagem do primeiro erro, ou `null` se tudo passou. */
function ensaiarDnPeca(env: AmbienteTroca, plano: PlanoTrocaDnPeca): string | null {
  const rascunho = new ProjectStore(env.project());
  try {
    for (const c of plano.comandos) rascunho.exec(c);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/**
 * Aplica o plano da troca de DN de uma peça: confere no rascunho e roda TODOS os comandos numa única transação (1 Ctrl+Z). Plano
 * recusado ou que falha no ensaio não altera nada.
 */
export function aplicarTrocaDeDnDaPeca(env: AmbienteTroca, plano: PlanoTrocaDnPeca): ResultadoTrocaDnPeca {
  if (!plano.ok) return { ok: false, recusa: plano.motivo ?? 'Troca de DN da peça recusada.', mensagens: [], reducoes: 0 };
  const mensagens = plano.reducoes > 0 ? [`${plano.reducoes} ${plano.reducoes === 1 ? 'redução inserida' : 'reduções inseridas'}.`] : [];
  if (plano.comandos.length === 0) return { ok: true, mensagens, reducoes: 0 };
  const erro = ensaiarDnPeca(env, plano);
  if (erro !== null) return { ok: false, recusa: `Não foi possível trocar o DN da peça: ${erro}`, mensagens: [], reducoes: 0 };
  env.transaction('Trocar DN da peça', () => {
    for (const c of plano.comandos) env.exec(c);
  });
  return { ok: true, mensagens, reducoes: plano.reducoes };
}

/** Planeja e aplica a troca do DN da peça `pecaId` para `novoDn` (mm), mantendo o DN dos tubos e inserindo reduções. */
export function trocarDnDaPeca(env: AmbienteTroca, pecaId: Id, novoDn: number): ResultadoTrocaDnPeca {
  return aplicarTrocaDeDnDaPeca(env, planejarTrocaDeDnDaPeca(env.project(), pecaId, novoDn));
}
