import { t } from '../model.ts';
import { iniciarQuadroEletrico } from '../quadroEletrico.ts';
import { familiaDaBiblioteca, ID_QUADRO_ELETRICO } from '@hestia/model';
import { editor } from '../../../editor/controller.ts';
import { openDialog } from './helpers.ts';
import { definicaoDoPonto, familiaDoPontoDisponivel, iniciarPontoEletrico, ITENS_PONTO_ELETRICO, type ItemPontoEletrico } from '../pontoEletrico.ts';
import type { ActionDef } from './ctx.ts';

const DICAS = t(
  'Clique na parede: o ponto entra dentro de uma caixa. Ctrl cria caixa nova, Alt usa a altura de bancada, Shift empilha; R gira e Esc cancela.',
  'Click on the wall: the point goes inside a box. Ctrl makes a new box, Alt uses the counter height, Shift stacks; R rotates and Esc cancels.',
);

function definir(id: ItemPontoEletrico): ActionDef {
  const def = definicaoDoPonto(id);
  return {
    label: t(def.pt, def.en),
    icon: id === 'pontoInterruptor' || id === 'pontoInterruptorParalelo' ? 'mepInterruptor' : 'mepTomada',
    hint: DICAS,
    run: () => { iniciarPontoEletrico(id); },
    disabled: (c) => {
      if (c.view !== 'plan' && c.view !== '3d') return t('Só em planta ou 3D.', 'Plan or 3D views only.');
      return familiaDoPontoDisponivel(def) ? false : t('Família ainda não disponível na biblioteca.', 'Family not yet available in the library.');
    },
  };
}

/** Quadro de distribuição na parede (M54), item do mesmo menu. */
const pontoQuadro: ActionDef = {
  label: t('Quadro de distribuição', 'Distribution board'),
  icon: 'mepQuadro',
  hint: t('Clique na parede: o quadro entra na altura da nota de projeto e ganha o nome QD1, QD2... R gira e Esc cancela.', 'Click on the wall: the board goes in at the project-note height and is named QD1, QD2... R rotates and Esc cancels.'),
  run: () => { iniciarQuadroEletrico(); },
  disabled: (c) => {
    if (c.view !== 'plan' && c.view !== '3d') return t('Só em planta ou 3D.', 'Plan or 3D views only.');
    return editor.project.componentFamilies?.[ID_QUADRO_ELETRICO] ?? familiaDaBiblioteca(ID_QUADRO_ELETRICO) ? false : t('Família ainda não disponível na biblioteca.', 'Family not yet available in the library.');
  },
};

/** Ações do menu "Ponto elétrico" da faixa Elétrico (M51 e M54). */
export const eletricaActions = {
  ...(Object.fromEntries(ITENS_PONTO_ELETRICO.map((d) => [d.id, definir(d.id)])) as Record<ItemPontoEletrico, ActionDef>),
  pontoQuadro,
  conferirEletrica: {
    label: t('Conferir elétrica', 'Check electrical'),
    icon: 'mepVerificarRede',
    hint: t('Abre o painel Circuitos na aba Conferir: dispositivo sem caixa, circuito sem quadro, luminária sem comando e limites das notas. Só avisa.', 'Opens the Circuits panel on the Check tab: device without box, circuit without panel, luminaire without switch and project-note limits. Warnings only.'),
    run: openDialog('circuitos', 'conferir'),
  } as ActionDef,
};
