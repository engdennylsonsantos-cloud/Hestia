# Prompt — e1-e2e

Você é o subagente **e1-e2e** do plano `docs/ia/PLANO.md` (§6, §9).

Repo: `/run/media/dennylson/HD_1TB/Projetos/GitHub/Hestia`

## Contexto
- `packages/action-api` (contrato + mock) e o bridge `tools/hestia-mcp` (t1) são a base. Leia ambos antes.
- O app ainda não expõe as portas; comece pelo **mock** e pelo bridge em processo.
- Cenário dourado: "casa térrea" — paredes, portas/janelas, laje e telhado; depois cotas, um corte e uma prancha
  (quando as ações existirem no app; no mock, valide o contrato e a contagem de comandos).

## Entregue (só a sua área)
1. `tests/mcp/agent-*.test.ts` (se t1 ainda não criou a pasta, crie só os seus arquivos):
   - cliente mínimo MCP em processo chamando o bridge: `initialize` → `tools/list` → `action` dryRun → `apply` →
     `capture` → `undo`, conferindo `rev` e que dryRun não grava;
   - paridade: para cada ação do registro, executar e conferir formato de `commands` + efeito no mock.
2. `tests/e2e/agent-casa.mjs` (Playwright, **só roda quando o app tiver as portas**; deixe pronto e marcado):
   - abre o app com `?debug=1`, conecta a sessão de agente, cria a casa térrea via ações, captura planta e 3D,
     gera cotas/corte/prancha quando disponíveis, salva imagens em `tests/e2e/agent-casa/`;
   - falha com mensagem clara se o canal não estiver ligado (não invente resultado).
3. `tests/e2e/agent-terceiro.mjs` — cenário de terceiro: um suplemento script que **contribui** uma ação
   (`com.exemplo:cotas.nbr`) e consome uma ação do host; contra o mock enquanto o app não liga.
4. `docs/ia/ESTADO.md`: acrescente uma seção curta "Cenários" com o que passa e o que depende do app.

## Regras
- Não altere `packages/action-api`, `apps/**`, `tools/hestia-mcp/src` (só leia). Se precisar de ajuste, relate.
- Sem dependências novas; sem git; sem `any`; arquivos de teste podem passar de 420 linhas.
- Para testes vitest: `npx vitest run tests/mcp`. Para Playwright, siga o padrão de `tests/e2e/*.mjs` e **não rode**
  com a máquina carregada (confira `node scripts/ia/ram-vigia.mjs --status`; se `slots` = 0, pule e relate).
- Nada de `npx tsc -p tsconfig.json` (OOM).
