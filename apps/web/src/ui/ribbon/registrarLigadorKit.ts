import { isComponent, type Id, type ProjectStore } from '@hestia/model';
import { ligarTodasAsPortas } from '@hestia/tools';
import { useUi } from '../../editor/state.ts';
import { envDeStore } from '../componentPropPeca.ts';
import { definirLigadorDeRede } from './kitAmbiente.ts';

/** Liga um lote de aparelhos inseridos por kit usando o motor em lote M13 (`ligarTodasAsPortas`). */
export function ligarKitARede(store: ProjectStore, ids: readonly Id[]): void {
  if (ids.length === 0) return;
  const primeiro = store.project.elements[ids[0]!];
  const nivelDoItem = isComponent(primeiro) ? primeiro.levelId : null;
  const nivelId = nivelDoItem ?? useUi.getState().levelId ?? store.project.levels[0]?.id ?? 'lv_0';
  const base = envDeStore(store);
  ligarTodasAsPortas({ ...base, levelId: () => nivelId }, { ids, nivelId });
}

/** Registra o ligador padrão M13 na paleta de kits (ficha M45). Chamado uma vez na inicialização do app. */
export function registrarLigadorDeRedePadrao(): void {
  definirLigadorDeRede(ligarKitARede);
}

