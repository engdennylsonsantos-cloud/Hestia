/**
 * Ações pontuais da faixa (o que não é ferramenta).
 *
 * A implementação mora em `actions/` por área: `annotate`, `selection`, `view`, `sheets`, `manage`, `schedules`,
 * `structure`, `terrain` e `collab`, com o contexto comum em `ctx.ts` e os ajudantes em `helpers.ts`. Este arquivo
 * é a porta de entrada (mesmos exports de antes) e a composição do registro `ACTIONS`.
 *
 * As ações já expostas no registro (`apps/web/src/actions/registry.ts`) não duplicam lógica: os diálogos de projeto
 * coletam os parâmetros e chamam `run` pela ponte em `actions/project.ts`. As demais seguem na faixa e estão no
 * relatório da frente w1 como PEDIDO de ação no registro.
 */
export { ACTIONS } from './actions/index.ts';
export { ctxNow } from './actions/ctx.ts';
export type { ActionDef, RibbonCtx } from './actions/ctx.ts';
