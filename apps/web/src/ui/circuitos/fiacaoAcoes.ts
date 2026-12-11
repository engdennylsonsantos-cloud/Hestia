import { configDaFiacao } from '@hestia/engine';
import type { ConfigFiacao, Project } from '@hestia/model';
import type { AlvoDeComandos } from './circuitosAcoes.ts';

/*
 * Ações dos ajustes da fiação (sobra, ocupação máxima, marcas na planta): um comando do modelo (`setConfigFiacao`) por edição,
 * um passo de desfazer cada. O campo volta a ser omitido quando o valor editado é o padrão, para o arquivo não guardar o que não mudou.
 */

/** Ajustes que o usuário pode mudar nesta tela. */
export type AjusteFiacao = Pick<ConfigFiacao, 'sobraPct' | 'sobraPorCaixaM' | 'ocupacaoMaxPct' | 'marcasNaPlanta'>;

/** Aplica o ajuste sobre o que já está gravado; valor igual ao padrão tira o campo. */
export function ajustarFiacao(alvo: AlvoDeComandos, ajuste: AjusteFiacao): void {
  const padrao = configDaFiacao({ ...alvo.project, dimensionamentoEletrico: undefined } as Project);
  const atual: ConfigFiacao = { ...(alvo.project.dimensionamentoEletrico?.fiacao ?? {}) };
  const novo: ConfigFiacao = { ...atual, ...ajuste };
  if (novo.sobraPct === padrao.sobraPct) delete novo.sobraPct;
  if (novo.sobraPorCaixaM === padrao.sobraPorCaixaM) delete novo.sobraPorCaixaM;
  if (novo.ocupacaoMaxPct === padrao.ocupacaoMaxPct) delete novo.ocupacaoMaxPct;
  if (novo.marcasNaPlanta === true) delete novo.marcasNaPlanta;
  alvo.transaction('Alterar ajustes da fiação', () => alvo.exec({ type: 'setConfigFiacao', config: Object.keys(novo).length === 0 ? null : novo }));
}
