import type { ActionResult } from '@hestia/action-api';
import type { AutoCotaOptions, AutoCotaSecaoOptions } from '@hestia/engine';
import { areaPlanOf, type Id } from '@hestia/model';
import { missingTags } from '../../../editor/areaPlanActions.ts';
import { editor } from '../../../editor/controller.ts';
import { t as translate, useI18n } from '../../../editor/i18n.ts';
import { useUi } from '../../../editor/state.ts';
import { numberOpeningMarks } from '../../../editor/tagActions.ts';
import { t } from '../model.ts';
import { applyAction, applyActions, callAction } from './bridge.ts';
import { ctxNow, type ActionDef } from './ctx.ts';
import { openDialog, typeDialogFor } from './helpers.ts';

/** Falha de uma ação assíncrona: a mensagem do registro na barra de status. */
const falha = (e: unknown): void => {
  useUi.setState({ status: e instanceof Error ? e.message : { key: 'shr_status_op_rejected' } });
};

/**
 * Diálogo de cotas automáticas → ação `cotas.automaticas`. O diálogo coleta os critérios; aqui entram o nível e a
 * planta de área da vista ativa (o mesmo critério do controlador) e o lote fica num passo de desfazer.
 */
export async function applyAutoDimensions(opts: AutoCotaOptions): Promise<void> {
  const s = useUi.getState();
  const planId = s.view === 'plan' && s.planKind === 'area' && s.areaPlanId ? s.areaPlanId : undefined;
  const params: Record<string, unknown> = { levelId: s.levelId };
  if (planId !== undefined) params.planId = planId;
  for (const campo of [
    'lados', 'clique', 'offset', 'espacamento', 'geral', 'geometria', 'paredes', 'aberturas',
    'openingRef', 'wallRef', 'somenteExternas', 'escala', 'offsetMm', 'espacamentoMm', 'espessura',
    'contornos', 'internas',
  ] as const) {
    const valor = opts[campo];
    if (valor !== undefined) params[campo] = valor;
  }
  const result = await callAction('cotas.automaticas', params);
  applyAction(result, 'eds_undo_auto_dimensions');
  // Só as cotas novas contam (o lote pode trazer `removeDimension` das automáticas substituídas).
  const n = (result.commands ?? []).filter((c) => (c as { type?: string }).type === 'addDimension').length;
  useUi.setState({
    status: n === 0
      ? { key: 'eds_msg_auto_dimensions_none' }
      : {
          key: planId === undefined
            ? (n === 1 ? 'eds_msg_auto_dimensions_created_one' : 'eds_msg_auto_dimensions_created_many')
            : (n === 1 ? 'eds_msg_auto_dimensions_created_area_one' : 'eds_msg_auto_dimensions_created_area_many'),
          args: { n },
        },
  });
}

/**
 * Diálogo de cotas automáticas do corte/elevação → ação `cotas.secao`. O lote (remoção das automáticas da
 * vista + novas cotas) entra num passo de desfazer.
 */
export async function applySectionDimensions(opts: AutoCotaSecaoOptions, sectionId?: string): Promise<void> {
  const s = useUi.getState();
  const id = sectionId ?? s.sectionId;
  if (!id) return;
  const params: Record<string, unknown> = { levelId: s.levelId, sectionId: id };
  for (const campo of ['niveis', 'vaos', 'lado', 'escala', 'offsetMm', 'espacamentoMm'] as const) {
    const valor = opts[campo];
    if (valor !== undefined) params[campo] = valor;
  }
  const result = await callAction('cotas.secao', params);
  applyAction(result, 'eds_undo_auto_dimensions');
  const n = (result.commands ?? []).filter((c) => (c as { type?: string }).type === 'addDimension').length;
  useUi.setState({
    status: n === 0
      ? { key: 'eds_msg_auto_dimensions_none' }
      : {
          key: n === 1 ? 'eds_msg_auto_dimensions_section_one' : 'eds_msg_auto_dimensions_section_many',
          args: { n },
        },
  });
}

/**
 * "Etiquetar todos" na planta de área → uma chamada de `etiqueta.ambiente` por ambiente sem etiqueta, com a posição e
 * os campos que a etiqueta automática já calcula. As chamadas saem antes de aplicar (a ação recusa ambiente repetido)
 * e os comandos entram num passo de desfazer só.
 */
export async function tagMissingRooms(planId: Id): Promise<void> {
  const plan = areaPlanOf(editor.project, planId);
  if (!plan) return;
  const tags = missingTags(editor.project, plan);
  if (tags.length === 0) {
    useUi.setState({ status: { key: 'shr_status_rooms_all_tagged' } });
    return;
  }
  const results: ActionResult[] = [];
  for (const tag of tags) {
    results.push(await callAction('etiqueta.ambiente', {
      planId,
      roomId: tag.roomId,
      at: tag.at,
      orientation: tag.orientation,
      leader: tag.leader,
      fields: tag.fields,
      visible: tag.visible,
    }));
  }
  applyActions(results, 'eds_undo_tag_rooms');
  useUi.setState({
    status: {
      key: tags.length === 1 ? 'shr_status_rooms_tagged_one' : 'shr_status_rooms_tagged_many',
      args: { n: tags.length },
    },
  });
}

/** Cotas, etiquetas e textos: famílias, numeração e o diálogo de tipo do que está selecionado. */
export const annotateActions = {
  cotasAuto: {
    label: t('Cotas automáticas', 'Auto Dimensions'), icon: 'cotasAuto',
    hint: t('Cotas automáticas do nível ativo: escolha o que cotar, por onde medir e em quais lados.', 'Automatic dimensions for the active level.'),
    run: openDialog('cotasAuto'),
  },
  dimensionFamilies: {
    label: t('Famílias de cotas', 'Dimension Types'),
    icon: 'dimension',
    hint: t('Aparência nomeada das cotas (marcador, texto, leitura e formato); a família padrão é a da cota nova.', 'Named dimension appearance (marker, text, read convention and format); the default family is used for new dimensions.'),
    run: openDialog('dimensionFamilies'),
  },
  tagFamilies: {
    label: t('Famílias de etiquetas', 'Tag Types'),
    icon: 'tag',
    hint: t('Modelo de rótulo com parâmetros, contorno (círculo, hexágono, retângulo) e tamanho em mm de papel.', 'Label format with parameters, outline shape (circle, hexagon, rectangle) and size in paper mm.'),
    run: openDialog('tagFamilies'),
  },
  numberMarks: {
    label: t('Numerar marcas', 'Number Marks'),
    icon: 'tag',
    hint: t('Numera automaticamente P01, J01… nas portas e janelas sem marca e verifica duplicatas.', 'Automatically numbers P01, J01… on unmarked doors and windows and checks duplicates.'),
    // PEDIDO: `abertura.numerar` — a numeração automática não existe no registro.
    run: () => { numberOpeningMarks(false); },
  },
  tagRoom: {
    label: t('Etiquetar ambiente', 'Tag Room'),
    icon: 'tagRoom',
    hint: t('Ativa a etiqueta na categoria de ambiente para clicar no ambiente e rotulá-lo.', 'Activates tagging for rooms so you can click a room to tag it.'),
    // Ferramenta interativa: o clique arma a etiqueta; `etiqueta.ambiente` é a ação do agente, não do botão.
    run: () => {
      editor.setTool('tag');
    },
  },
  typeProps: {
    label: t('Propriedades de tipo', 'Type Properties'), icon: 'type',
    hint: t('Abre o tipo do elemento selecionado (ou o que a ferramenta ativa vai criar).', 'Opens the type of the selected element or of the active tool.'),
    run: () => {
      const d = typeDialogFor(ctxNow());
      if (d) useUi.setState({ dialog: d.dialog, dialogArg: d.arg });
    },
    disabled: (c) => (typeDialogFor(c) ? false : t('Selecione um elemento com tipo, ou ative uma ferramenta de criação.', 'Select an element with a type.')),
  },
  tagAll: {
    label: t('Etiquetar todos', 'Tag All'), icon: 'tag',
    hint: t('Etiqueta todos os elementos sem etiqueta desta vista.', 'Tag every untagged element in this view.'),
    run: () => {
      // Na planta de área, "Etiquetar todos" completa as etiquetas de AMBIENTE (Room Tag) da vista.
      const s = useUi.getState();
      if (s.view === 'plan' && s.planKind === 'area' && s.areaPlanId) {
        void tagMissingRooms(s.areaPlanId).catch(falha);
        return;
      }
      // Fora da planta de área o diálogo etiqueta elementos por categoria; PEDIDO: falta `etiqueta.todos` no registro.
      useUi.setState({ dialog: 'tagAll' });
    },
  },
  wallTags: {
    label: t('Códigos de parede', 'Wall Type Codes'), icon: 'tag',
    hint: t('Mostra ou oculta as etiquetas de elementos na vista.', 'Show or hide element labels in the view.'),
    run: () => editor.store.exec({ type: 'setSettings', patch: { showTags: !editor.project.settings.showTags } }, translate(useI18n.getState().lang, 'shr_undo_toggle_tags')),
    pressed: (c) => c.p.settings.showTags,
  },
} satisfies Record<
  'cotasAuto' | 'dimensionFamilies' | 'tagFamilies' | 'numberMarks' | 'tagRoom' | 'typeProps' | 'tagAll' | 'wallTags',
  ActionDef
>;
