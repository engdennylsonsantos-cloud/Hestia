/**
 * Validação de uma definição de ação SEM o app: confere id, título e as regras do registro
 * (`packages/action-api/src/registry.ts`) e devolve problemas legíveis em português, sem executar `run`.
 *
 * Uso (vitest ou `npx vite-node`):
 *   import { validarDefinicao } from '../../sdk/actions/validar.ts';
 *   const problemas = validarDefinicao(minhaAcao);
 *   if (problemas.length > 0) console.error(problemas);
 *
 * O registro do host aplica as MESMAS regras ao registrar (`createActionRegistry`); validar antes evita
 * `bad_id`/`not_headless`/`duplicate` só na hora de rodar.
 */

import { ACTION_GROUPS, actionIdIssue, permissionOf, type ActionDef } from './index.ts';

/** Problemas do id (vazio quando serve). Aceito: host `grupo.verbo...` ou contribuído `<pluginId>:<id>`. */
export function problemasDoId(id: string): string[] {
  const issue = actionIdIssue(id);
  return issue ? [issue] : [];
}

/** Monta o id de uma ação contribuída (`<pluginId>:<id>`) e confere o resultado. */
export function idDeAcaoContribuida(pluginId: string, id: string): { ok: true; id: string } | { ok: false; problemas: string[] } {
  const completo = `${pluginId}:${id}`;
  const problemas = problemasDoId(completo);
  return problemas.length === 0 ? { ok: true, id: completo } : { ok: false, problemas };
}

/** Permissão que o grupo exige no manifesto (para listar em `capabilities`). */
export const permissaoExigida = permissionOf;

/**
 * Confere a definição inteira: id, título bilíngue, grupo, `headless` e a regra "consulta não muta".
 * Devolve a lista de problemas; `[]` significa que o registro aceitaria a ação.
 */
export function validarDefinicao(def: ActionDef): string[] {
  const problemas: string[] = [...problemasDoId(def.id)];
  if (!ACTION_GROUPS.includes(def.group)) {
    problemas.push(`grupo inválido "${String(def.group)}": use um de ${ACTION_GROUPS.map((g) => `"${g}"`).join(', ')}`);
  }
  if (def.headless !== true) {
    problemas.push(`"${def.id}" precisa ser headless (\`headless: true\`): ação que abre diálogo não entra no registro`);
  }
  if (!def.title?.pt?.trim()) problemas.push(`"${def.id}": falta o título em português (\`title.pt\`)`);
  if (!def.title?.en?.trim()) problemas.push(`"${def.id}": falta o título em inglês (\`title.en\`)`);
  if (def.group === 'query' && def.mutates) {
    problemas.push(`"${def.id}": consulta (\`group: 'query'\`) nunca pode mutar (\`mutates: true\`)`);
  }
  if (def.params && def.params.type !== undefined && def.params.type !== 'object') {
    problemas.push(`"${def.id}": o nó raiz de \`params\` deve ser \`{ type: 'object', properties, required }\``);
  }
  return problemas;
}

/** true quando a definição passaria no registro. */
export function acaoValida(def: ActionDef): boolean {
  return validarDefinicao(def).length === 0;
}
