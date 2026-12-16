/**
 * Ações de documentação (docs/ia/PLANO.md §5, frente a2): cotas automáticas, seções/elevações, pranchas e vistas,
 * textos/etiquetas/plantas de área e quantitativos como consulta.
 *
 * Todas são headless: devolvem `commands` (ou `result`, nas consultas) e o host ensaia, mostra a prévia e aplica o lote
 * atômico. Nenhuma abre diálogo nem escreve no projeto.
 *
 * PEDIDO ao i1: em `apps/web/src/actions/registry.ts`, incluir `docsActions` na criação do registro, ao lado de
 * `projectActions` e `queryActions`.
 */

import type { ActionDef } from '@hestia/action-api';
import { anotacaoActions } from './anotacoes.ts';
import { cotasActions } from './cotas.ts';
import { pranchaActions } from './pranchas.ts';
import { secaoActions } from './secoes.ts';
import { tabelaActions } from './tabelas.ts';

export { anotacaoActions } from './anotacoes.ts';
export { cotasActions } from './cotas.ts';
export { pranchaActions } from './pranchas.ts';
export { secaoActions } from './secoes.ts';
export { tabelaActions } from './tabelas.ts';

/** Conjunto registrado pelo host para o grupo `docs` (e as consultas de quantitativo). */
export const docsActions: readonly ActionDef[] = [
  ...cotasActions,
  ...secaoActions,
  ...pranchaActions,
  ...anotacaoActions,
  ...tabelaActions,
];
