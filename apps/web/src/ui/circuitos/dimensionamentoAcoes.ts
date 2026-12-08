import type { EscolhaCircuito, Id } from '@hestia/model';
import type { AlvoDeComandos } from './circuitosAcoes.ts';

/*
 * Ações da escolha manual de condutor e disjuntor (ficha M67): comandos do modelo (`setEscolhaCircuito`), um passo de desfazer cada.
 * A escolha nunca é recusada por estar fora do que o cálculo sugere: quem avisa é o motor (`verificarEscolha`).
 */

export type CampoEscolha = 'secaoMm2' | 'disjuntorA';

/** Escolha depois de mudar um campo (`null` = voltar à sugestão naquele campo); a outra metade da escolha é mantida. */
export function proximaEscolha(atual: EscolhaCircuito | undefined, campo: CampoEscolha, valor: number | null): EscolhaCircuito {
  const outra: CampoEscolha = campo === 'secaoMm2' ? 'disjuntorA' : 'secaoMm2';
  const novo: EscolhaCircuito = {};
  if (atual?.[outra] !== undefined) novo[outra] = atual[outra];
  if (valor !== null) novo[campo] = valor;
  return novo;
}

/** Grava a escolha do campo; escolha que fica vazia limpa o circuito. */
export function escolherCampo(alvo: AlvoDeComandos, circuitoId: Id, campo: CampoEscolha, valor: number | null): void {
  const atual = alvo.project.dimensionamentoEletrico?.escolhas?.[circuitoId];
  const e = proximaEscolha(atual, campo, valor);
  alvo.transaction('Escolher condutor e disjuntor do circuito', () => {
    alvo.exec({ type: 'setEscolhaCircuito', circuitoId, ...e });
  });
}

/** Apaga a escolha manual do circuito (volta a valer a sugestão). */
export function voltarASugestao(alvo: AlvoDeComandos, circuitoId: Id): void {
  if (alvo.project.dimensionamentoEletrico?.escolhas?.[circuitoId] === undefined) return;
  alvo.transaction('Voltar à sugestão do circuito', () => alvo.exec({ type: 'setEscolhaCircuito', circuitoId }));
}
