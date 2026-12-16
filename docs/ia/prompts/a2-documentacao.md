# Prompt — a2-documentacao

Você é o subagente **a2-documentacao** do plano `docs/ia/PLANO.md` (§5, §6, §8).

Repo: `/run/media/dennylson/HD_1TB/Projetos/GitHub/Hestia`

## Contexto
O registro de ações (`apps/web/src/actions/registry.ts`) já tem projeto e consultas. **Não edite** esse arquivo: entregue
`docsActions` em `apps/web/src/actions/docs/index.ts` e deixe o registro para o i1 (relate como PEDIDO).

Leia antes: `packages/action-api/src/{types,registry}.ts`, `apps/web/src/actions/{registry,preview}.ts`,
`apps/web/src/actions/project/index.ts` (padrão de ação), `apps/web/src/ui/dialogs/AutoCotaDialog.tsx`,
`apps/web/src/ui/dialogs/AddViewDialog.tsx`, `apps/web/src/ui/dialogs/SheetDialog.tsx`,
`apps/web/src/editor/sheetActions.ts`, `apps/web/src/editor/tagActions.ts`, `apps/web/src/editor/areaPlanActions.ts`,
e os comandos correspondentes em `packages/model/src/{annotations,sheetCommands}.ts` e `section` (seções).

## Entregue (headless, sempre devolvendo `commands`)
Prioridade nesta ordem; pare e relate se algo não tiver caminho puro:
1. `cotas.automaticas` — gera cotas do nível (reuse o serviço de `@hestia/tools` que o diálogo usa; parâmetros: levelId,
   lados/modo equivalentes aos do diálogo). Devolve `commands` de `addDimension` (e o que mais o diálogo gerar).
2. `secao.criar` — cria uma `SectionView` a partir de dois pontos + nível (comando `addView`), validando os pontos.
3. `prancha.criar` / `prancha.listar` / `viewport.adicionar` — `addSheet`, leitura e `addViewport`, com tamanho de papel
   validado (A4/A3/A2/A1/A0 e orientação), fonte da vista existente (`level`, `section`, `areaPlan`, `3d`).
4. `texto.criar`, `etiqueta.ambiente` (room tag / `addRoomTag`), `plantaArea.criar` (`addAreaPlan`).
5. Se sobrar tempo: `consulta.tabela.<categoria>` (walls, slabs, rooms, openings) devolvendo linhas de quantitativo como
   consulta (`group: 'query'`), reusando os cálculos existentes.

Cada ação: `headless: true`, `mutates` correto, `params` em JSON Schema, ids novos por `ctx.newId(prefixo)` e validação
com `ActionError('invalid_params'|'not_found', ...)`. Nada de abrir diálogo, nada de aplicar comando.

## Regras
- Só `apps/web/src/actions/docs/**` (+ testes). Não toque em `registry.ts`, `main.tsx`, `ui/ribbon/**`, `packages/action-api`,
  `tools/hestia-mcp`, `sdk/**`, `docs/ia/09-*`.
- Sem dependências novas; sem git; sem `any`/`@ts-ignore`/`console.log`; arquivos ≤ 420 linhas.
- Não rode `npx tsc -p tsconfig.json` (OOM). `npx vitest run apps/web/src/actions/docs` + tsconfig escopado (inclua
  `node_modules/vite/client.d.ts`).
- `node scripts/ia/ram-vigia.mjs --status` antes de terminar.

## Relatório
Ações entregues (id, parâmetros, comandos); o que ficou de fora e por quê; PEDIDO de registro; testes.
