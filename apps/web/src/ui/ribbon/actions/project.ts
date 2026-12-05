import type { Id, UnitsSettings } from '@hestia/model';
import { editor } from '../../../editor/controller.ts';
import { t as translate, useI18n } from '../../../editor/i18n.ts';
import { pinAutoTops } from '../../../editor/levelActions.ts';
import { applyAction, callAction } from './bridge.ts';

/**
 * Ponte dos diálogos de projeto com o registro: o diálogo coleta os parâmetros, a ação valida e devolve os comandos,
 * e `applyAction` os aplica pelo caminho de escrita do editor. Nenhuma regra de negócio mora aqui.
 */

/** Unidades escolhidas no diálogo → ação `projeto.unidades`. */
export async function applyUnits(units: UnitsSettings | undefined): Promise<void> {
  // PEDIDO: `projeto.unidades` recusa `units` vazio, então "Restaurar padrões" (units undefined) segue direto.
  if (!units) {
    editor.store.exec({ type: 'setSettings', patch: { units } });
    return;
  }
  applyAction(await callAction('projeto.unidades', { units }));
}

/**
 * "Novo nível" do diálogo de níveis → ação `nivel.criar`, no passo de desfazer do diálogo. A ação já devolve a fixação
 * dos topos automáticos das escadas e rampas; o `pinAutoTops` aqui só cobre o que mudou entre a chamada e a aplicação.
 */
export async function createLevel(name: string, elevation: number): Promise<void> {
  const result = await callAction('nivel.criar', { name, elevation });
  const label = translate(useI18n.getState().lang, 'dlm_undo_level_new');
  editor.store.transaction(label, () => {
    pinAutoTops(editor.store);
    applyAction(result);
  });
}

/** Renomear a linha do diálogo de níveis → ação `nivel.editar`. */
export async function renameLevel(levelId: Id, name: string): Promise<void> {
  applyAction(await callAction('nivel.editar', { levelId, name }));
}
