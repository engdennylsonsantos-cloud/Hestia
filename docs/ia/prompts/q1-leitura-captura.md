# Prompt — q1-leitura-captura

Você é o subagente **q1-leitura-captura** do plano `docs/ia/PLANO.md` (§5, §6, §8).

Repo: `/run/media/dennylson/HD_1TB/Projetos/GitHub/Hestia`

## Contexto
Contrato congelado em `packages/action-api` (não alterar): `ActionDef`, `ActionContext`, `ActionRegistry`,
`createSessionHost`, `normalizeCapture`, `ActionError`. O host real precisa de leitura dirigida, revisão/conflito,
captura PNG e diff do ensaio.

Leia: `packages/action-api/src/*.ts`, `apps/web/src/editor/controller.ts` (store/project), `apps/web/src/ui/ViewportCanvas.tsx`
e `SectionCanvas.tsx` (como a vista é desenhada), `packages/render/src/plan/*` (se precisar de canvas offscreen),
`apps/web/src/plugins/batchPreview.ts` (diff de ensaio já existente — reusar ideia, não copiar à toa).

## Entregue (só a sua área)
1. `apps/web/src/actions/query/` — `query` do contrato: `projeto.resumo`, `niveis.listar`, `elementos.listar`
   (filtro por nível/bbox/kind, paginado), `elemento.ler`, `tipos.listar`, `selection.ler`. Somente leitura.
2. `apps/web/src/actions/rev.ts` — revisão do projeto: contador monotônico no host, `rev()` e `check(rev)` com
   `ActionError('conflict', ..., { rev })`; ids tocados por lote (`touched`) para o diff.
3. `apps/web/src/actions/capture.ts` — implementa a `CapturePort` real:
   - planta: desenha o plano do nível ativo com o pipeline existente (canvas offscreen ou o mesmo do app);
   - 3D e corte: reusa o que `ViewportCanvas`/`SectionCanvas` já produzem (não reimplemente renderização);
   - prancha: se não houver caminho barato, devolva `ActionError('internal', 'captura de prancha ainda não ligada')`
     e registre em `docs/ia/ESTADO.md` (uma linha).
   - determinístico: tamanho, nível e câmera explícitos; `normalizeCapture` valida.
4. `apps/web/src/actions/preview.ts` — diff do ensaio: criados/alterados/apagados/erros a partir de
   `rehearsePluginBatch` (ou equivalente), no formato do mock (`MockRehearsal`).
5. Testes em `apps/web/src/actions/query/` e `capture.test.ts` (unitários; para a captura, teste `normalizeCapture`
   e o caminho de erro; PNG real fica no E2E de e1).

## Regras
- Não toque em `ui/ribbon/actions.ts`, `packages/action-api`, `tools/hestia-mcp`, `sdk/**`, `docs/ia/09-*`.
- Sem dependências novas; sem git; sem `any`/`@ts-ignore`/`console.log`; arquivos ≤ 420 linhas.
- Não rode `npx tsc -p tsconfig.json` (OOM). Valide com `npx vitest run apps/web/src/actions` e tsconfig escopado.
- `node scripts/ia/ram-vigia.mjs --status` antes de terminar.

## Relatório
Arquivos; como a captura foi obtida (função do render reusada); o que ficou stub; testes.
