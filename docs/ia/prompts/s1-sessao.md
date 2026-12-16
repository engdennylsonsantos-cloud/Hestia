# Prompt — s1-sessao

Você é o subagente **s1-sessao** do plano `docs/ia/PLANO.md` (§5, §6, §8).

Repo: `/run/media/dennylson/HD_1TB/Projetos/GitHub/Hestia`

## Contexto
- Contrato de sessões em `packages/action-api/src/session.ts` (`createSessionHost`, `SessionInfo`, cursor, seleção,
  vista). Não altere esse pacote.
- O Hestia roda no navegador e **não abre porta**: o bridge MCP (`tools/hestia-mcp`, feito por t1) é o **servidor** WS
  em loopback; o app conecta como **cliente** (como já faz com o renderizador em `packages/plugin-api/src/transport.ts`).
- A seleção/vista do humano vivem em `apps/web/src/editor/state.ts` (`useUi`). A sessão do agente NÃO pode mexer nelas.

Leia: `packages/action-api/src/session.ts`, `apps/web/src/editor/state.ts`, `apps/web/src/editor/controller.ts`
(`pointer`, `setTool`), `apps/web/src/ui/ViewportCanvas.tsx` (overlay), `packages/plugin-api/src/{pairing,transport}.ts`.

## Entregue (só a sua área)
1. `apps/web/src/session/host.ts` — sessões do app sobre `createSessionHost`: abrir/fechar, cursor, seleção, vista;
   aplica o **lock de ferramenta** (uma sessão por vez em modo interativo; as demais só por ações) e mantém a
   seleção/vista globais intocadas. Expõe `list()` e eventos para a UI.
2. `apps/web/src/session/cursorOverlay.ts` + `apps/web/src/ui/agent/AgentCursors.tsx` — desenha os cursores ghost
   (cor, rótulo, trilha curta) sobre a vista ativa; nada de mover o ponteiro real. Painel `AgentSessions.tsx`:
   lista, seguir (a vista do humano acompanha), parar (kill switch) e "conectar agente".
3. `apps/web/src/session/audit.ts` — log por sessão (plugin/sessão/ação, até 200 entradas, em memória).
4. `apps/web/src/session/wsClient.ts` — cliente WS do agent host: conecta em `ws://127.0.0.1:<porta>` com token
   (campo na UI; sem localStorage novo além do existente), pareamento 1.1 e RPC 1.2 (request/response com id).
   Falha fechada e mensagens claras; sem reconexão automática.
5. Testes: `apps/web/src/session/*.test.ts` (sessões independentes, lock, audit, parser do RPC). O overlay pode ficar
   para o E2E.
6. Expor no `?debug=1` (`main.tsx`, 2 linhas) `session: () => import('./session/host.ts')`.

## Regras
- Não toque em `ui/ribbon/actions.ts`, `packages/action-api`, `tools/hestia-mcp`, `sdk/**`, `docs/ia/09-*`, `10-*`.
- Sem dependências novas; sem git; sem `any`/`@ts-ignore`/`console.log`; arquivos ≤ 420 linhas.
- Não rode `npx tsc -p tsconfig.json` (OOM). `npx vitest run apps/web/src/session` + tsconfig escopado.
- `node scripts/ia/ram-vigia.mjs --status` antes de terminar.

## Relatório
Arquivos; como o lock funciona; o que o WS cobre e o que falta do lado do bridge; testes.
