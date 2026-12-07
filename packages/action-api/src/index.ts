/**
 * Contrato público das ações do Hestia (docs/ia/PLANO.md §5, decisão D1).
 *
 * Uma AÇÃO é a operação que a faixa e os diálogos executam, exposta de forma parametrizada e headless. A mesma
 * definição serve a três frentes: a interface humana (w1 liga a faixa ao registro), os suplementos
 * (`ctx.actions`) e o agente por MCP (o bridge é um suplemento externo `kind: 'agent'`).
 *
 * Este pacote é SEM DEPENDÊNCIAS, como `@hestia/plugin-api`: nada de React, store, DOM ou `@hestia/model` aqui.
 * O host entrega o projeto como dado opaco (`ProjectSnapshot`) e aplica os comandos pelo caminho único de escrita
 * (`rehearsePluginBatch` → prévia → `applyPluginBatch`, atômico, um passo de desfazer).
 */

export * from './types.ts';
export * from './params.ts';
export * from './registry.ts';
export * from './session.ts';
export * from './capture.ts';
export * from './chat.ts';
export * from './chatCore/index.ts';
export * from './mock.ts';
