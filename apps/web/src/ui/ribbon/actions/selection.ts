import { copyLinkOf, isComponent, isRoom } from '@hestia/model';
import { agruparSelecao, desagruparSelecao } from '@hestia/tools';
import { createSimilarTarget, startCreateSimilar } from '../../../editor/createSimilar.ts';
import { editor } from '../../../editor/controller.ts';
import { perimeterActions } from '../../../editor/perimeter.ts';
import { useUi } from '../../../editor/state.ts';
import { transfer } from '../../../editor/transfer.ts';
import { idPerimetroEditavel } from '../../perimeter/perimeterEditavel.ts';
import { t } from '../model.ts';
import type { ActionDef } from './ctx.ts';
import { envDeConjunto, naoTransferivel, noSel } from './helpers.ts';

/** Seleção, transferência e conjuntos: o que age sobre o que está selecionado. */
export const selectionActions = {
  sameType: {
    label: t('Mesmo tipo', 'Same Type'), icon: 'sametype',
    hint: t('Seleciona todas as instâncias do tipo do elemento selecionado.', 'Select all instances of the type.'),
    run: () => { editor.selectAllOfSelectedType(); },
    disabled: noSel,
  },
  sameName: {
    label: t('Mesmo nome', 'Same Name'), icon: 'samename',
    hint: t('Seleciona todos os ambientes do nível com o mesmo nome (hoje só ambientes).', 'Select all rooms with the same name.'),
    run: () => { editor.selectAllOfSelectedName(); },
    disabled: (c) => (c.selection.some((id) => isRoom(c.p.elements[id])) ? false : t('Selecione um ambiente primeiro.', 'Select a room first.')),
  },
  createSimilar: {
    label: t('Criar semelhante', 'Create Similar'), icon: 'copy',
    hint: t('Ativa a ferramenta do elemento selecionado, já com o tipo dele.', 'Starts the tool of the selected element with its type.'),
    shortcut: 'createSimilar',
    run: () => { startCreateSimilar(editor.project, (id) => editor.setTool(id)); },
    disabled: (c) => (createSimilarTarget(c.p, c.selection)
      ? false
      : t('Selecione um elemento de um só tipo (parede, porta, janela, piso, laje, forro, telhado, pilar, viga ou sapata).', 'Select one element of a single type (wall, door, window, floor, slab, ceiling, roof, column, beam or footing).')),
  },
  groupComponents: {
    label: t('Agrupar', 'Group'), icon: 'componentGroup',
    hint: t('Cria um conjunto com os componentes selecionados: eles passam a ser selecionados, movidos e copiados juntos.', 'Creates a group from the selected components: they are selected, moved and copied together.'),
    run: () => { agruparSelecao(envDeConjunto()); },
    disabled: (c) => (c.selection.some((id) => isComponent(c.p.elements[id])) ? false : t('Selecione componentes para agrupar.', 'Select components to group.')),
  },
  ungroupComponents: {
    label: t('Desagrupar', 'Ungroup'), icon: 'componentUngroup',
    hint: t('Desfaz o conjunto dos componentes selecionados; eles continuam no projeto, soltos.', 'Ungroups the selected components; they stay in the project, loose.'),
    run: () => { desagruparSelecao(envDeConjunto()); },
    disabled: (c) => (c.selection.some((id) => { const e = c.p.elements[id]; return isComponent(e) && e.groupId !== undefined; }) ? false : t('Selecione componentes de um conjunto.', 'Select components in a group.')),
  },
  moveLevel: {
    label: t('Nível…', 'Level…'), icon: 'layers',
    hint: t('Move a seleção para outro nível.', 'Move the selection to another level.'),
    run: () => useUi.setState({ dialog: 'moveLevel', dialogArg: null }),
    disabled: noSel,
  },
  editPerimeter: {
    label: t('Editar perímetro', 'Edit Perimeter'),
    icon: 'editperimeter',
    hint: t('Reabre o contorno do elemento selecionado na planta, para ajustar linhas, inclinação e balanço.', 'Reopens the outline of the selected element on the plan, to adjust lines, slope and overhang.'),
    run: () => {
      const id = idPerimetroEditavel(editor.project, useUi.getState().selection);
      if (id) perimeterActions.edit(id);
    },
    disabled: (c) => (idPerimetroEditavel(c.p, c.selection) ? false : t('Selecione um telhado, piso, laje, forro ou região preenchida', 'Select a roof, floor, slab, ceiling or filled region')),
  },
  copySelection: {
    label: t('Copiar', 'Copy'),
    icon: 'copy',
    hint: t('Copia a seleção; Ctrl+V cola seguindo o cursor.', 'Copies the selection; Ctrl+V pastes following the cursor.'),
    keys: 'Ctrl+C',
    run: () => { editor.copySelection(); },
    disabled: (c) => {
      if (c.selection.length === 0) return noSel(c);
      return transfer.copyableIds(c.p, c.selection).length === 0 ? naoTransferivel('Copiar') : false;
    },
  },
  cutSelection: {
    label: t('Recortar', 'Cut'),
    icon: 'cutscissors',
    hint: t('Copia e apaga a seleção; Ctrl+V cola seguindo o cursor.', 'Copies and deletes the selection; Ctrl+V pastes following the cursor.'),
    keys: 'Ctrl+X',
    run: () => { editor.cutSelection(); },
    disabled: (c) => {
      if (c.selection.length === 0) return noSel(c);
      return editor.canCutSelection(c.selection, c.p) ? false : naoTransferivel('Recortar');
    },
  },
  pasteAligned: {
    label: t('Colar', 'Paste'),
    icon: 'paste',
    hint: t('Cola o copiado seguindo o cursor; clique para posicionar.', 'Pastes what was copied following the cursor; click to place it.'),
    keys: 'Ctrl+V',
    run: () => { editor.pasteAligned(); },
    disabled: (c) => {
      if (c.view === 'sheet') return t('Não vale para pranchas.', 'Not available for sheets.');
      if (c.view !== 'plan') return t('Só em planta.', 'Plan views only.');
      return transfer.hasClip() ? false : t('Nada copiado ainda. Use Copiar ou Ctrl+C.', 'Nothing copied yet. Use Copy or Ctrl+C.');
    },
  },
  syncLinked: { label: t('Sincronizar', 'Sync'), icon: 'layers', hint: t('Sincroniza o andar-tipo inteiro (paredes, aberturas, pisos, forros...) a partir do nível selecionado, num passo de desfazer.', 'Syncs the whole typical floor (walls, openings, floors, ceilings...) from the selected level, in one undo step.'), run: () => { editor.syncLinkedSelection(); }, disabled: (c) => (c.selection.some((id) => copyLinkOf(c.p, id) !== null) ? false : t('Selecione um elemento de andar-tipo.', 'Select a typical-floor linked element.')) },
  unlinkLinked: { label: t('Desvincular', 'Unlink'), icon: 'cutscissors', hint: t('Desfaz o vínculo: as cópias ficam no projeto, mas não sincronizam mais.', 'Removes the link: copies stay but stop syncing.'), run: () => { editor.unlinkLinkedSelection(); }, disabled: (c) => (c.selection.some((id) => copyLinkOf(c.p, id) !== null) ? false : t('Selecione um elemento de andar-tipo.', 'Select a typical-floor linked element.')) },
  pasteAlignedLevels: {
    label: t('Alinhado aos níveis selecionados', 'Aligned to Selected Levels'),
    icon: 'paste',
    hint: t('Copia o que está copiado para os níveis escolhidos, mantendo o X/Y e os offsets do nível (vale em planta, 3D, corte e elevação).', 'Copies what was copied to the chosen levels, keeping X/Y and level offsets (works in plan, 3D, section and elevation).'),
    run: () => { editor.openPasteLevelsDialog(); },
    disabled: (c) => {
      if (c.view === 'sheet') return t('Não vale para pranchas.', 'Not available for sheets.');
      return transfer.hasClip() ? false : t('Nada copiado ainda. Use Copiar ou Ctrl+C.', 'Nothing copied yet. Use Copy or Ctrl+C.');
    },
  },
  delete: {
    label: t('Excluir', 'Delete'),
    icon: 'close',
    // No modo de perímetro, Excluir é o comando sobre as linhas do esboço (não apaga o projeto) e não precisa de seleção.
    run: () => { if (editor.perimetro.ativo) editor.perimetro.setModify('delete'); else editor.deleteSelection(); },
    disabled: (c) => (c.perimetro ? false : noSel(c)),
  },
} satisfies Record<
  'sameType' | 'sameName' | 'createSimilar' | 'groupComponents' | 'ungroupComponents' | 'moveLevel' | 'editPerimeter'
  | 'copySelection' | 'cutSelection' | 'pasteAligned' | 'syncLinked' | 'unlinkLinked' | 'pasteAlignedLevels' | 'delete',
  ActionDef
>;
