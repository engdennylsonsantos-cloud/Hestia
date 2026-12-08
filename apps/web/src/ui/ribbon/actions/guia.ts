import { t } from '../model.ts';
import type { ActionDef } from './ctx.ts';

/**
 * Botão Próximo passo (ficha M62). Com a barra oculta, mostra de novo; com ela visível, executa a sugestão atual. A lógica fica em
 * `guia/proximoPassoAcoes.ts`, carregada na hora do clique (ela lê a tabela de ações da faixa: importar direto faria um ciclo).
 */
export const guiaActions = {
  proximoPasso: {
    label: t('Próximo passo', 'Next step'),
    icon: 'check',
    hint: t('Mostra o próximo passo do projeto na disciplina em que você está trabalhando e faz a ação dele. O guia pode ser ocultado e mostrado de novo aqui.', 'Shows the next project step for the discipline you are working in and runs its action. The guide can be hidden and shown again here.'),
    run: () => { void import('../../guia/proximoPassoAcoes.ts').then((m) => m.executarProximoPasso()); },
  },
} satisfies Record<'proximoPasso', ActionDef>;
