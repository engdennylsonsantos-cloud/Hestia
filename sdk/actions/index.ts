/**
 * Kit do autor de ações do Hestia (docs/ia/09-guia-do-autor.md e docs/ia/10-referencia-da-api.md).
 *
 * Reexporta o contrato congelado de `packages/action-api` — tipos, registro, validação de parâmetros, sessões,
 * captura e mock — para que um terceiro escreva um plugin SEM abrir o app. É a fonte da verdade; nada aqui é
 * reimplementado.
 *
 * Estado (2026-11-22): o que este arquivo exporta EXISTE (com testes em `packages/action-api`). O que NÃO existe
 * ainda: as portas do app (`ctx.actions`, `ctx.session`, `ctx.capture` no `manifest.json`), o `contributes.actions`
 * e o bridge MCP (`tools/hestia-mcp`, em construção). Veja a §2 do guia.
 */

export * from '../../packages/action-api/src/index.ts';
