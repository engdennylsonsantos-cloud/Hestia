import { tipoDaFamiliaDeTubo, type PecaCompativel } from '@hestia/engine';
import { isComponent, type Component, type Id, type Project, type ProjectStore } from '@hestia/model';
import { aplicarReaplicarTipo, aplicarTrocaDePeca, opcoesDeTrocaComum, type ToolEnv } from '@hestia/tools';

/*
 * Ponte entre o store da interface (`ProjectStore`) e as ações de troca de peça de conexão / reaplicação
 * de tipo da ficha M11 (`trocaPecaAplicar.ts`). Pureza no cálculo das opções; mutações só dentro da
 * transação única de `store`.
 */

export interface ResumoPecaSelecao {
  atualFamilyId: Id | null;
  misto: boolean;
  opcoes: PecaCompativel[];
  tipoTubulacaoId: string | null;
}

export function envDeStore(store: ProjectStore): ToolEnv {
  return {
    project: () => store.project,
    exec: (c) => store.exec(c),
    transaction: (rotulo, fn) => store.transaction(rotulo, fn),
    say: () => {},
    done: () => {},
    levelId: () => store.project.levels[0]?.id ?? 'lv_0',
    selection: () => [],
    setSelection: () => {},
    gridStep: () => 0.1,
    metersPerPixel: () => 0.01,
    options: () => ({} as never),
  };
}

/** Calcula o resumo comum de troca de peça e o tipo de tubulação aplicável para os componentes selecionados. */
export function resumoPecasDaSelecao(p: Project, componentes: readonly Component[]): ResumoPecaSelecao {
  if (componentes.length === 0) return { atualFamilyId: null, misto: false, opcoes: [], tipoTubulacaoId: null };
  const primeira = componentes[0]!;
  const misto = componentes.some((c) => c.familyId !== primeira.familyId);
  const opcoes = opcoesDeTrocaComum(p, componentes.map((c) => c.id));
  const tipoTubo = tipoDaFamiliaDeTubo(primeira.familyId)?.id ?? null;
  return {
    atualFamilyId: misto ? null : primeira.familyId,
    misto,
    opcoes,
    tipoTubulacaoId: tipoTubo,
  };
}

/** Troca as peças selecionadas pelo painel de propriedades; retorna status amigável para barra/aviso. */
export function trocarPecaPeloPainel(
  store: ProjectStore,
  ids: readonly Id[],
  novaFamiliaId: Id,
  tipoId?: Id,
): { ok: boolean; trocadas: number; alertas: string[]; motivo?: string } {
  const validos = ids.filter((id) => isComponent(store.project.elements[id]));
  if (validos.length === 0) return { ok: false, trocadas: 0, alertas: [], motivo: 'Nenhuma peça selecionada.' };
  const r = aplicarTrocaDePeca(envDeStore(store), validos, novaFamiliaId, tipoId);
  return { ok: r.ok, trocadas: r.trocadas, alertas: r.alertas, motivo: r.motivo };
}

/** Reaplica as regras do tipo selecionado sobre toda a rede ligada em 1 transação. */
export function reaplicarTipoPeloPainel(
  store: ProjectStore,
  tipoOuElementoId?: Id,
): { ok: boolean; trocadas: number; alertas: string[]; motivo?: string } {
  return aplicarReaplicarTipo(envDeStore(store), tipoOuElementoId);
}
