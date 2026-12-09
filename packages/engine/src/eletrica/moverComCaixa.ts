import { isComponent, type Id, type Project } from '@hestia/model';

/*
 * Mover o ponto elétrico junto com a caixa (ficha M51): a caixa é física e cada dispositivo guarda o id dela em
 * `Component.caixaId`. Mover um dispositivo leva a caixa e os demais dispositivos da mesma caixa; mover a caixa leva os
 * dispositivos dela. O conjunto anda rígido e quem move grava todas as poses numa única transação (um Ctrl+Z desfaz tudo).
 * `expandirMovimentoComCaixa` é PURA: lê o projeto, não altera nada e não lança.
 */

/** Dispositivos por caixa, guardados por projeto (o projeto é imutável, como nas demais leituras do motor). */
const DISPOSITIVOS = new WeakMap<Project, Map<Id, Id[]>>();

/** Dispositivos de cada caixa, lidos pelo `caixaId` e em ordem de id (caixa sem dispositivo não entra). */
function dispositivosPorCaixa(p: Project): Map<Id, Id[]> {
  const guardado = DISPOSITIVOS.get(p);
  if (guardado) return guardado;
  const porCaixa = new Map<Id, Id[]>();
  for (const e of Object.values(p.elements)) {
    if (!isComponent(e) || e.caixaId === undefined || !isComponent(p.elements[e.caixaId])) continue;
    const lista = porCaixa.get(e.caixaId);
    if (lista === undefined) porCaixa.set(e.caixaId, [e.id]);
    else if (!lista.includes(e.id)) lista.push(e.id);
  }
  for (const lista of porCaixa.values()) lista.sort();
  DISPOSITIVOS.set(p, porCaixa);
  return porCaixa;
}

/**
 * Ids que andam junto quando `ids` é movido: os pedidos (na ordem, o primeiro continua líder do arrasto) e, para cada
 * dispositivo com caixa, a caixa e os outros dispositivos dela; para cada caixa pedida, os dispositivos dela. Ids repetidos,
 * inexistentes ou que não são componentes ficam de fora.
 */
export function expandirMovimentoComCaixa(p: Project, ids: readonly Id[]): Id[] {
  const porCaixa = dispositivosPorCaixa(p);
  const out: Id[] = [];
  const vistos = new Set<Id>();
  const add = (id: Id): void => {
    if (vistos.has(id) || !isComponent(p.elements[id])) return;
    vistos.add(id);
    out.push(id);
  };
  const caixas: Id[] = [];
  const marcarCaixa = (id: Id): void => {
    if (!caixas.includes(id)) caixas.push(id);
  };
  for (const id of ids) {
    const c = p.elements[id];
    if (!isComponent(c)) continue;
    add(id);
    const caixaId = c.caixaId;
    if (caixaId !== undefined && isComponent(p.elements[caixaId])) marcarCaixa(caixaId);
    if (porCaixa.has(id)) marcarCaixa(id);
  }
  for (const caixa of caixas) {
    add(caixa);
    for (const dispositivo of porCaixa.get(caixa) ?? []) add(dispositivo);
  }
  return out;
}
