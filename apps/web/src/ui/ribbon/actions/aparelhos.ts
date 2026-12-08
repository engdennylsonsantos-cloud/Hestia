import { t } from '../model.ts';
import type { ActionDef } from './ctx.ts';
import { openDialog } from './helpers.ts';

/** Aparelhos hidráulicos (ficha M44): o botão abre a paleta; a colocação é a inserção ao vivo da Biblioteca. */
export const aparelhosActions = {
  aparelhoSanitario: {
    label: t('Aparelho sanitário', 'Fixture'),
    icon: 'mepAparelhoSanitario',
    hint: t('Paleta de aparelhos e equipamentos hidráulicos (vaso, lavatório, pia, tanque, chuveiro, reservatório, bomba): clique na planta para colocar, com os pontos de água e esgoto nas alturas das notas de projeto.', 'Palette of plumbing fixtures and equipment (toilet, basin, sink, tub, shower, tank, pump): click on the plan to place, with water and drain points at the heights of the project notes.'),
    run: openDialog('aparelhoSanitario'),
    disabled: (c) => (c.view === 'plan' || c.view === '3d' ? false : t('Só em planta ou 3D.', 'Plan or 3D views only.')),
  },
} satisfies Record<'aparelhoSanitario', ActionDef>;
