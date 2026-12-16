import type { Vec2 } from '@hestia/geom';
import type { Id, Project } from '@hestia/model';
import type { LigacaoAberta } from './tuboApoio.ts';
import {
  alcaDeLigacao,
  alcaDeLigacaoEm,
  alcasDeLigacao,
  ligacoesComAlca,
  posicaoDaAlca,
  previaDasAlcasDeLigacao,
  registrarAlcasDeLigacao,
  type AlcaDeLigacao,
} from './ligacaoAlcas.ts';
import type { GripProvider } from './selectGrips.ts';

/*
 * Compatibilidade da alça "+" das portas MEP (fix/e-arrastar-029) com a implementação única em `ligacaoAlcas.ts` (L4): as portas livres da
 * peça selecionada viram os mesmos pontos de ligação, com Tubo ou Eletroduto escolhido pelo sistema/DN da porta. Nada aqui desenha ou
 * registra alças de novo; são apelidos da implementação única.
 */

/** Porta livre com a posição da alça "+" na planta. */
export type AlcaDePorta = AlcaDeLigacao;

export const portasComAlca = ligacoesComAlca;

export const alcasDePortas = alcasDeLigacao;

export function alcaDePortaEm(p: Project, selecao: readonly Id[], levelId: Id, at: Vec2, mpp: number): LigacaoAberta | null {
  return alcaDeLigacaoEm(p, selecao, levelId, at, mpp);
}

export const previaDasAlcasDePortas = previaDasAlcasDeLigacao;

export const alcaDaPorta: GripProvider = alcaDeLigacao;

export { posicaoDaAlca };

/** Liga a alça das portas à ferramenta de seleção (uma vez só; delega para a implementação única). */
export function registrarAlcasDasPortasMep(): void {
  registrarAlcasDeLigacao();
}
