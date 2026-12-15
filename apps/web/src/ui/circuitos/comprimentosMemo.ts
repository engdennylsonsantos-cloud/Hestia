import { comprimentoDoCircuito } from '@hestia/engine';
import type { Id, Project } from '@hestia/model';

/*
 * Comprimento dos circuitos no painel Circuitos: o projeto é imutável por versão (cada edição produz outro objeto), então o
 * resultado fica guardado pela referência do projeto e pela lista de circuitos consultados. Abrir e fechar a janela várias
 * vezes (ou editar algo fora do circuito) não recalcula o mesmo trajeto; o motor também memoriza vizinhança e caminhos
 * por quadro no próprio projeto.
 */

type CircuitoComPontos = { id: Id; quadroId?: Id; pontos: Array<{ componenteId: Id }> };

const memo = new WeakMap<Project, Map<string, Record<Id, number | null>>>();

/** Comprimento (m) de cada circuito, `null` = sem caminho; memoizado por projeto imutável e ids dos circuitos. */
export function comprimentosDosCircuitos(p: Project, circuitos: readonly CircuitoComPontos[]): Readonly<Record<Id, number | null>> {
  const chave = circuitos.map((c) => c.id).join('|');
  let porChave = memo.get(p);
  if (!porChave) {
    porChave = new Map();
    memo.set(p, porChave);
  }
  const guardado = porChave.get(chave);
  if (guardado) return guardado;
  const feito: Record<Id, number | null> = {};
  for (const c of circuitos) feito[c.id] = comprimentoDoCircuito(p, c).comprimentoM;
  porChave.set(chave, feito);
  return feito;
}
