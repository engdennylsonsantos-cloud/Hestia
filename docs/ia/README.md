# Canal de IA — documentos

Ações como capacidade de suplemento: o mesmo alcance de um usuário comum dado a uma IA (modelar, documentar,
configurar, ver, desfazer), sem canal privilegiado. Docs irmãos de suplemento em geral: [docs/plugins/09](../plugins/09-guia-do-autor.md)
e [docs/plugins/10](../plugins/10-referencia-da-api.md); decisão [0057](../decisoes/0057-suplementos-geral.md).

| Documento | Conteúdo | Estado |
|---|---|---|
| [PLANO.md](PLANO.md) | Fonte única do trabalho: objetivo, decisões D1–D12, contrato §5, ondas e frentes §6, vigia de RAM §7, regras §8, portões G0–G7 §9 | **Ativo** — MCP fechado; chat nativo em execução |
| [ESTADO.md](ESTADO.md) | Retomada: ambiente medido, feito, em andamento, próximo passo (mantido pelo integrador i1) | **Ativo** — atualizado 2026-11-22 21:00 UTC |
| [09-guia-do-autor.md](09-guia-do-autor.md) | Guia do autor de ações: o que é ação, grupos e permissões, três caminhos (script / externo com token / MCP), tutorial de 10 minutos com o mock, prévia/`rev`/desfazer, limites, proibido, contribuir, o que falta | **Escrito** — `ctx.actions` e o externo 1.2 já existem |
| [10-referencia-da-api.md](10-referencia-da-api.md) | Referência: tipos de `packages/action-api`, mock, tabela das 10 tools MCP, limites | **Escrito** — confere com `tools.ts` (59 testes em `tests/mcp`) |
| [12-chat.md](12-chat.md) | Chat nativo: painel, histórico por projeto, streaming, RPC `chat.*`, configuração do bridge | **MVP implementado** (`c1`/`c2`) |

| Peça de código | O que é | Estado |
|---|---|---|
| [packages/action-api](../../packages/action-api/src/index.ts) | Contrato congelado: tipos, registro, validação, sessões, captura, chat e mock — 33 testes verdes | **EXISTE**; só `c0`/`i1` alteram (D9) |
| [sdk/actions/](../../sdk/actions/README.md) | Kit do autor: reexport, exemplo executável, validador | **EXISTE** (roda contra o mock) |
| [tools/hestia-mcp](../../tools/hestia-mcp/README.md) | Bridge MCP: stdio + servidor WS, 10 tools, pareamento 1.1, RPC 1.2, chat com streaming — 59 testes em `tests/mcp` | **EXISTE** |
| [apps/web/src/session/](../../apps/web/src/session) e [apps/web/src/actions/](../../apps/web/src/actions) | Sessões/cursores/WS e registro de **53 ações** (projeto, modelo, terreno, materiais, docs, conteúdo, circulação) — 122 testes em `actions` | **EXISTE** |
| [apps/web/src/chat/](../../apps/web/src/chat) e [ChatPanel.tsx](../../apps/web/src/ui/agent/ChatPanel.tsx) | Chat nativo: histórico por projeto, streaming, exportar — 81 testes em `chat`+`session` | **EXISTE (MVP)** |
| [prompts/](prompts) | Prompts das frentes | **Histórico** |

Para terceiros (portão G7): o kit funciona hoje **contra o mock** — copie `packages/action-api/src` + `sdk/actions` mantendo a
layout relativa, ou clone o repositório (a publicação em npm ainda não existe). Para rodar **contra o app**, o caminho vivo é o
bridge MCP; as portas do suplemento script (`ctx.actions` etc.) ainda não nasceram. Ver §9 do guia.
