# Prompt — w1-ponte-ui

Você é o subagente **w1-ponte-ui** do plano `docs/ia/PLANO.md` (§5, §6, §8).

Repo: `/run/media/dennylson/HD_1TB/Projetos/GitHub/Hestia`

## Contexto
Hoje `apps/web/src/ui/ribbon/actions.ts` concentra as ações da faixa, e muitas são `run: openDialog('...')`. O registro
`apps/web/src/actions/registry.ts` (feito por a1) passa a ser a fonte única. Você é o **dono exclusivo** de
`ui/ribbon/actions.ts`; nenhuma outra frente mexe nele.

Leia: `apps/web/src/ui/ribbon/actions.ts`, `apps/web/src/ui/ribbon/model.ts` (ActionId/ActionDef),
`apps/web/src/actions/registry.ts` e `apps/web/src/actions/project/`, `apps/web/src/ui/dialogs/*` (só os usados).

## Objetivo
1. Migrar `ACTIONS` para um adaptador fino sobre o registro: para cada ação já exposta, `run` chama
   `registry.run(id, params)`; quando os parâmetros vierem de diálogo, o diálogo continua coletando e chama a ação
   (nunca duplica a lógica).
2. Regra de ouro: **zero lógica de negócio duplicada**. Se a ação ainda não existe no registro, mantenha o diálogo
   atual e registre um `PEDIDO` no seu relatório (não crie ação duplicada).
3. Não mude rótulos, atalhos, dicas, guardas nem comportamento visível. Migração é refactor com paridade.
4. Testes: `apps/web/src/ui/ribbon/actions.test.ts` (se já existir, estenda) verificando que as ações migradas chamam
   o registro e que as não migradas continuam abrindo o diálogo.

## Regras
- Só `apps/web/src/ui/ribbon/**` (+ testes da pasta) e, se indispensável, o diálogo da própria ação para chamar o
  registro (mínimo de linhas). Nunca `packages/action-api`, `tools/hestia-mcp`, `sdk/**`, `docs/ia/09-*`.
- Sem dependências novas; sem git; sem `any`/`@ts-ignore`/`console.log`; 420 linhas (o arquivo atual é maior: extraia
  por área para arquivos novos, mantendo `ACTIONS` como composição).
- Não rode `npx tsc -p tsconfig.json` (OOM). `npx vitest run apps/web/src/ui/ribbon` + tsconfig escopado.
- `node scripts/ia/ram-vigia.mjs --status` antes de terminar.

## Relatório
Ações migradas (lista), ações com `PEDIDO` (id + o que falta no registro), testes, e o que a faixa faz de diferente
(esperado: nada).
