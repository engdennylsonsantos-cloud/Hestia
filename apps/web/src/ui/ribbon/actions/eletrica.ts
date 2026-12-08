import { t } from '../model.ts';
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

/** Ações do menu "Ponto elétrico" da faixa Elétrico (M51). */
export const eletricaActions = Object.fromEntries(
  ITENS_PONTO_ELETRICO.map((d) => [d.id, definir(d.id)]),
) as Record<ItemPontoEletrico, ActionDef>;
