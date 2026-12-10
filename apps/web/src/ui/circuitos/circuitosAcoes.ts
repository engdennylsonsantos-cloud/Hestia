import { classeDoPonto } from '@hestia/engine';
import {
  notaDe,
  ehPontoEletrico,
  ehQuadro,
  proximaCorCircuito,
  proximoIdCircuito,
  proximoNomeCircuito,
  type CircuitoEletrico,
  type Command,
  type Id,
  type PontoCircuito,
  type Project,
  type TipoCircuito,
} from '@hestia/model';
import { t as traduzir, type Lang } from '../../editor/i18n.ts';

/*
 * Ações do painel Circuitos (ficha C4), sem JSX: cada uma monta comandos do modelo e roda numa única transação (um passo de
 * desfazer). Funcionam sobre qualquer objeto com `project` e `transaction/exec` (o `ProjectStore` do editor ou um de teste).
 */

export interface AlvoDeComandos {
  readonly project: Project;
  exec(cmd: Command, label?: string): void;
  transaction(label: string, fn: () => void): void;
}

/** Potência (VA) sugerida para pontos novos no painel: só um ponto de partida, o projetista edita ponto a ponto. */
export const POTENCIA_INICIAL_VA = 100;

/** Traduz uma chave do shard da elétrica no idioma pedido (padrão: português, como o resto do painel). */
export const textoDe = (chave: Parameters<typeof traduzir>[1], lang: Lang = 'pt', args?: Record<string, string | number>): string =>
  traduzir(lang, chave, args);

/** Resultado de atribuir a seleção: quantos entraram e quantos foram ignorados (não são ponto elétrico: quadro, eletroduto, curva, luva, caixa, outras peças). */
export interface ResultadoAtribuicao {
  atribuidos: number;
  ignorados: number;
}

/** Cria um circuito com nome, id e cor livres; o quadro inicial é o dado, ou o único quadro do projeto. Devolve o id. */
export function novoCircuito(alvo: AlvoDeComandos, quadroId?: Id): Id {
  const p = alvo.project;
  const cs = p.circuitosEletricos ?? {};
  const quadros = Object.values(p.elements).filter(ehQuadro);
  const quadro = quadroId ?? (quadros.length === 1 ? quadros[0]!.id : undefined);
  const circuito: CircuitoEletrico = { id: proximoIdCircuito(cs), nome: proximoNomeCircuito(cs), tipo: 'iluminacao', tensao: 127, pontos: [], cor: proximaCorCircuito(cs), ...(quadro !== undefined ? { quadroId: quadro } : {}) };
  alvo.exec({ type: 'addCircuitoEletrico', circuito });
  return circuito.id;
}

/** Atribui os pontos elétricos selecionados (tomada, interruptor, luminária, dispositivo; ficha C8a) ao circuito, todos com a mesma potência inicial. Num só passo de desfazer. */
export function atribuirSelecionados(alvo: AlvoDeComandos, circuitoId: Id, selecao: readonly Id[], potenciaVA: number | ((componenteId: Id) => number)): ResultadoAtribuicao {
  const p = alvo.project;
  const validos = selecao.filter((id) => ehPontoEletrico(p, p.elements[id]));
  if (validos.length === 0) return { atribuidos: 0, ignorados: selecao.length };
  alvo.transaction('m52_transacao_atribuir', () => {
    for (const id of validos) alvo.exec({ type: 'assignPontoCircuito', circuitoId, ponto: { componenteId: id, potenciaVA: typeof potenciaVA === 'function' ? potenciaVA(id) : potenciaVA } });
  });
  return { atribuidos: validos.length, ignorados: selecao.length - validos.length };
}

/** Define a potência (e, opcionalmente, o fator) de um ponto que já está no circuito. */
export function definirPotencia(alvo: AlvoDeComandos, circuitoId: Id, ponto: PontoCircuito): void {
  alvo.exec({ type: 'assignPontoCircuito', circuitoId, ponto });
}

export const tirarPonto = (alvo: AlvoDeComandos, componenteId: Id): void => alvo.exec({ type: 'removePontoCircuito', componenteId });
export const apagarCircuitoPorId = (alvo: AlvoDeComandos, id: Id): void => alvo.exec({ type: 'removeCircuitoEletrico', id });
export const renomear = (alvo: AlvoDeComandos, id: Id, nome: string): void => alvo.exec({ type: 'renameCircuitoEletrico', id, nome });
export const mudarQuadro = (alvo: AlvoDeComandos, id: Id, quadroId: Id | undefined): void => alvo.exec({ type: 'moveCircuitoEletrico', id, ...(quadroId !== undefined ? { quadroId } : {}) });
export const mudarTipo = (alvo: AlvoDeComandos, id: Id, tipo: TipoCircuito): void => alvo.exec({ type: 'updateCircuitoEletrico', id, patch: { tipo } });
export const mudarTensao = (alvo: AlvoDeComandos, id: Id, tensao: number): void => alvo.exec({ type: 'updateCircuitoEletrico', id, patch: { tensao } });
export const mudarCor = (alvo: AlvoDeComandos, id: Id, cor: string): void => alvo.exec({ type: 'updateCircuitoEletrico', id, patch: { cor } });
export const renomearQuadro = (alvo: AlvoDeComandos, id: Id, nome: string): void => alvo.exec({ type: 'renameQuadroEletrico', id, nome });

/** Roda a ação e devolve a mensagem de erro do modelo (português) em vez de lançar, para o painel mostrar. */
export function tentarAcao(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** Mensagem do painel depois de atribuir: quantos entraram e, se houve, 'N itens ignorados' (peças que não são ponto elétrico). */
export function mensagemDeAtribuicao(r: ResultadoAtribuicao, lang: Lang = 'pt'): string {
  if (r.atribuidos === 0) {
    if (r.ignorados === 0) return textoDe('m52_atribuicao_nenhum', lang);
    return r.ignorados === 1
      ? textoDe('m52_atribuicao_nenhum_detalhe_um', lang, { n: r.ignorados })
      : textoDe('m52_atribuicao_nenhum_detalhe', lang, { n: r.ignorados });
  }
  if (r.ignorados === 0) return textoDe('m52_atribuicao_feita', lang, { n: r.atribuidos });
  return r.ignorados === 1
    ? textoDe('m52_atribuicao_feita_ignorados_um', lang, { n: r.atribuidos })
    : textoDe('m52_atribuicao_feita_ignorados', lang, { n: r.atribuidos, ignorados: r.ignorados });
}

/** Formata VA: inteiro sem casas, senão uma casa (vírgula decimal do português). */
export function textoVA(va: number): string {
  // units-ok: VA não é grandeza do sistema de unidades do projeto (comprimento, área...); o texto já traz a unidade
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(va)} VA`;
}

// --- Circuitos fáceis (ficha M52): potência de partida pelas notas, circuito com a seleção, pintura e quadro --------------------

function notaOuPadrao(p: Project, chave: string, padrao: number): number {
  const v = notaDe(p, chave);
  return Number.isFinite(v) ? v : padrao;
}

/**
 * Potência (VA) de partida de um ponto novo, pela nota do que ele é: luminária = `circuito.potenciaPontoIluminacao`; tomada de uso
 * específico (família "especifica") = `...Tue`; outra tomada = `...Tug`. Quando a peça não diz (ou não é tomada nem luminária), vale o
 * tipo do circuito. Sem nota, 100 VA (`POTENCIA_INICIAL_VA`). É só ponto de partida: o usuário edita ponto a ponto.
 */
export function potenciaDePartida(p: Project, componenteId: Id | undefined, tipo: TipoCircuito): number {
  const e = componenteId === undefined ? undefined : p.elements[componenteId];
  const classe = e?.kind === 'component' ? classeDoPonto(p, e) : null;
  const chaveIlum = 'circuito.potenciaPontoIluminacao';
  const chaveTug = 'circuito.potenciaPontoTug';
  const chaveTue = 'circuito.potenciaPontoTue';
  let chave: string;
  if (classe === 'luminaria') chave = chaveIlum;
  else if (classe === 'tomada') chave = e?.kind === 'component' && /especifica/.test(e.familyId) ? chaveTue : chaveTug;
  else chave = tipo === 'iluminacao' ? chaveIlum : tipo === 'tomadas_uso_especifico' ? chaveTue : chaveTug;
  return notaOuPadrao(p, chave, POTENCIA_INICIAL_VA);
}

export interface ResultadoNovoComSelecao extends ResultadoAtribuicao {
  circuitoId: Id;
}

/**
 * "Novo circuito com a seleção": cria o circuito do tipo escolhido (tensão `circuito.tensaoPadrao`, nome e cor em rodízio) e atribui
 * os pontos elétricos selecionados com a potência de partida de cada um. Tudo numa transação (um Ctrl+Z desfaz o circuito e os pontos).
 */
export function novoCircuitoComSelecao(alvo: AlvoDeComandos, tipo: TipoCircuito, selecao: readonly Id[], quadroId?: Id): ResultadoNovoComSelecao {
  let resultado: ResultadoNovoComSelecao = { circuitoId: '', atribuidos: 0, ignorados: 0 };
  alvo.transaction('m52_transacao_novo_circuito', () => {
    const p = alvo.project;
    const cs = p.circuitosEletricos ?? {};
    const quadros = Object.values(p.elements).filter(ehQuadro);
    const quadro = quadroId ?? (quadros.length === 1 ? quadros[0]!.id : undefined);
    const circuito: CircuitoEletrico = {
      id: proximoIdCircuito(cs), nome: proximoNomeCircuito(cs), tipo, tipoManual: true, tensao: notaOuPadrao(p, 'circuito.tensaoPadrao', 127),
      pontos: [], cor: proximaCorCircuito(cs), ...(quadro !== undefined ? { quadroId: quadro } : {}),
    };
    alvo.exec({ type: 'addCircuitoEletrico', circuito });
    const r = atribuirSelecionados(alvo, circuito.id, selecao, (id) => potenciaDePartida(alvo.project, id, tipo));
    resultado = { circuitoId: circuito.id, ...r };
  });
  return resultado;
}

export type ResultadoPintura = 'adicionado' | 'retirado' | 'ignorado';

/** Pintura: clique num ponto do circuito o retira; fora dele, o adiciona (saindo de outro circuito, se estava). Peça que não é ponto elétrico é ignorada. */
export function pintarPonto(alvo: AlvoDeComandos, circuitoId: Id, componenteId: Id, lang: Lang = 'pt'): ResultadoPintura {
  const p = alvo.project;
  const circuito = p.circuitosEletricos?.[circuitoId];
  if (!circuito) throw new Error(textoDe('m52_erro_circuito_inexistente', lang, { id: circuitoId }));
  if (!ehPontoEletrico(p, p.elements[componenteId])) return 'ignorado';
  if (circuito.pontos.some((x) => x.componenteId === componenteId)) {
    tirarPonto(alvo, componenteId);
    return 'retirado';
  }
  alvo.exec({ type: 'assignPontoCircuito', circuitoId, ponto: { componenteId, potenciaVA: potenciaDePartida(p, componenteId, circuito.tipo) } });
  return 'adicionado';
}

/** "Pintando C2: 4 pontos, 400 VA" (texto da barra de status). */
export function textoDaPintura(p: Project, circuitoId: Id, lang: Lang = 'pt'): string {
  const c = p.circuitosEletricos?.[circuitoId];
  if (!c) return '';
  const va = c.pontos.reduce((s, x) => s + x.potenciaVA * (x.fator ?? 1), 0);
  return textoDe(c.pontos.length === 1 ? 'm52_pintura_status_um' : 'm52_pintura_status', lang, { nome: c.nome, n: c.pontos.length, va: textoVA(va) });
}

/** Move vários circuitos para um quadro (ou tira do quadro, com `undefined`) numa transação. */
export function moverCircuitosParaQuadro(alvo: AlvoDeComandos, ids: readonly Id[], quadroId: Id | undefined): void {
  alvo.transaction('m52_transacao_mover', () => {
    for (const id of ids) mudarQuadro(alvo, id, quadroId);
  });
}
