import { ligarTodasAsPortas } from '@hestia/tools';
import { editor } from '../../../editor/controller.ts';
import { useUi } from '../../../editor/state.ts';
import { componentesDaSelecao } from '../../componentPropAcoes.ts';
import { envDeStore } from '../../componentPropPeca.ts';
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
  /**
   * Auditoria de usabilidade P2-1: o mesmo "Ligar todas as portas" do painel de Propriedades, agora na faixa e no menu de
   * contexto. Aceita seleção mista (vaso + lavatório + chuveiro): liga as portas abertas de cada peça numa transação.
   */
  ligarTodasPortas: {
    label: t('Ligar todas as portas', 'Connect all ports'),
    icon: 'mepLigar',
    hint: t('Liga as portas abertas de todos os aparelhos selecionados à rede ou à prumada do mesmo sistema. Funciona com seleção mista e mostra o resumo na barra.', 'Connects the open ports of every selected fixture to the network or riser of the same system. Works with a mixed selection and shows the summary in the status bar.'),
    run: () => {
      const s = useUi.getState();
      const ids = componentesDaSelecao(editor.project, s.selection).map((c) => c.id);
      if (ids.length === 0) {
        useUi.setState({ status: { key: 'm13_nenhuma_selecao' } });
        return;
      }
      const r = ligarTodasAsPortas(envDeStore(editor.store), { ids, nivelId: s.levelId });
      useUi.setState({ status: { key: 'm13_resumo_status', args: { ok: r.ligadas, pend: r.pendentes } } });
    },
    disabled: (c) => (c.view === 'plan' || c.view === '3d' ? false : t('Só em planta ou 3D.', 'Plan or 3D views only.')),
  },
} satisfies Record<'aparelhoSanitario' | 'ligarTodasPortas', ActionDef>;
