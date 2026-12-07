# 0060 · Ações como capacidade de suplemento (canal de IA e MCP)

**Data:** 2026-11-22 · **Estado:** ACEITO; implementação em andamento (onda 0). Plano: [docs/ia/PLANO.md](../ia/PLANO.md).
**Relação com 0057:** estende a plataforma de suplementos — não cria canal paralelo. O que o [0057](0057-suplementos-geral.md)
decidiu (manifesto 2.0, permissões concedidas, escrita só por comandos validados, prévia, fase I) continua valendo.

## Contexto

A fase I da plataforma (prévia confirmável, token de pareamento, protocolo 1.1) mostrou que um suplemento consegue
dirigir o modelo com segurança, mas a **lista branca de comandos** (`packages/model/src/pluginCommands.ts`) é um
subconjunto do modelo: níveis, cotas, pranchas, seções, terreno, massa, móveis e estrutura ficaram de fora. Ao mesmo
tempo, as operações que o usuário realmente executa estão presas nos diálogos da faixa
(`apps/web/src/ui/ribbon/actions.ts`: `run: openDialog(...)`), sem serviço chamável.

Uma IA "com acesso a tudo" exigiria reimplementar o app ou automatizar pixels. Nenhuma das duas serve.

## Decisão

1. **Registro único de ações.** A operação de cada diálogo é extraída para uma definição headless
   (`ActionDef`: id, grupo, parâmetros em JSON Schema, `mutates`, `run → { commands?, result? }`). A faixa, o diálogo,
   o suplemento e o agente executam a **mesma** definição.
2. **Ação contribuída.** Um suplemento pode publicar ações sob `<pluginId>:<id>`; elas ficam disponíveis aos demais e ao
   agente, sem sobrescrever ação do host, com profundidade de chamada ≤ 3.
3. **Portas de suplemento.** `ctx.actions.{list,describe,run}`, `ctx.session.{open,close,list,cursor,selection,view}` e
   `ctx.capture(...)`, com permissões por grupo (`actions.model/project/docs/content`, `model.read/write`,
   `session.own`, `view.capture`, `actions.contribute`). Aditivo ao manifesto 2.x e ao protocolo (RPC 1.2).
4. **Sessões e cursor.** Cada sessão tem cursor, seleção, nível/vista/zoom e propostas **próprios**; não sequestra a
   seleção/vista do humano. Uma sessão por vez segura ferramenta interativa (lock). O cursor é observabilidade; a ação
   é parametrizada.
5. **Um caminho de escrita.** Toda mutação (de suplemento ou agente) passa por ensaio → prévia obrigatória → aplicação
   atômica em **um** passo de desfazer. Concorrência otimista por revisão (`rev`); conflito recusa com diff. Desfazer é
   global e ordenado; a sessão só desfaz o próprio lote se ele for o topo.
6. **MCP é suplemento.** O bridge (`tools/hestia-mcp`) é um suplemento externo (`kind: 'agent'`) que fala MCP por stdio
   e RPC por WebSocket em loopback. Como o app roda no navegador e não abre porta, o **bridge é o servidor** e o app
   conecta como cliente, com o pareamento por token 1.1. Mesmas concessões, mesma auditoria, mesmo portão.
7. **Contexto dirigido.** O agente lê por `describe`/`query` recortada, vê por `capture` (PNG determinístico) e confere
   por diff do ensaio; o projeto inteiro não é a interface principal.

## Consequências

- Um terceiro pode entregar "algo específico" como mais uma ação no catálogo (ex.: `com.acme:cotas.nbr`) e consumir as
  ações do host — sem fork e sem acesso ao `Project` mutável.
- Níveis, cotas, pranchas e terreno passam a existir para **todo** suplemento, não só para a IA.
- A superfície de risco cresce: só com permissões por grupo, prévia obrigatória, auditoria por plugin+sessão+ação,
  limite de taxa e kill switch. Nada concedido por padrão. Loopback sem TLS: o token prova identidade, não cifra.
- A faixa passa a depender do registro: a migração é refactor com paridade, coberta por teste.

## O que fica de fora

- Loja de suplementos, assinatura de pacote, cofre de token no desktop (segue no `localStorage`, com aviso).
- `net.fetch` para script (segue reservada e recusada): IA e nuvem ficam no processo externo.
- Edição colaborativa entre sessões; a concorrência é otimista, não em tempo real.
- "IA generativa de layout" como recurso da v1 (`docs/04-ROTEIRO.md`); este ADR entrega o canal, não o gerador.

## Implementação

- Contrato: `packages/action-api` (tipos, registro, validação, sessões, captura, mock). @ 2026-11-22: 33 testes verdes.
- Bridge: `tools/hestia-mcp` (em construção; mock primeiro).
- App: `apps/web/src/actions/**`, `apps/web/src/session/**` (em construção, onda 1).
- Documentos ao autor: `docs/ia/09-*`, `10-*`, `sdk/actions/**` (em construção).
