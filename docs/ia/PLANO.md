# Plano: ações como capacidade de suplemento (canal de IA, sessões, cursor e MCP)

Data: 2026-11-22. Estado: **entregue** — MCP fechado, chat nativo (MVP) e plugin produto criados. Fase 2.5
(tool calling no chat + subagentes) e lacunas menores (etiqueta.todos, abertura.numerar, lote de addViewSheet,
concessões V2 na tela, derivação massa→pisos/paredes) ficam para depois.
Documentos irmãos: `docs/ia/ESTADO.md` (retomada), `docs/plugins/07-pareamento-por-token.md`,
`docs/plugins/08-suplementos-v2.md` (§13), decisão [0057](../decisoes/0057-suplementos-geral.md).

Este arquivo é a única fonte do trabalho. Serve a três leitores: **o integrador (i1)**, **cada subagente** (§8 + a sua
ficha em §6) e **o dono** (§1, §4, §9). Regra de ouro: decisão de projeto não se inventa no meio da execução; dúvida
vira `PEDIDO` ao i1.

---

## 1. Objetivo

Dar a uma IA o **mesmo alcance de um usuário comum** no Hestia — modelar, documentar, configurar o projeto, ver o
resultado e desfazer — **sem criar um canal privilegiado**: tudo passa a ser uma **capacidade de suplemento**
(`actions` + `session` + `capture`), e o MCP é apenas um consumidor dela.

Consequência desejada: qualquer terceiro pode publicar um `.hestiapkg` que usa os mesmos acessos, especializa um
pedaço do fluxo (cotas da norma da empresa, cozinhas, revisão) ou **contribui uma ação nova** para os demais.

**Entrega final desta frente:** o canal (registro de ações, portas de plugin, sessões com cursor, captura, bridge MCP,
SDK e guia). O plugin real (`assistente-ia`) entra na onda 2 como primeiro consumidor.

## 2. O que não é

- Não é API paralela ao modelo: reusa `Command`, a lista branca, `validateProject`, o ensaio e o transporte 1.1.
- Não é automação por Playwright/CDP nem clique em pixel.
- Não é "IA generativa de layout" da v1 (`docs/04-ROTEIRO.md`); é o canal para uma IA externa dirigir o editor.
- Não muda a UI do usuário comum: flag `?agent=1`, painel próprio, nada concedido por padrão.
- Não dá rede ao suplemento script: o modelo roda no processo externo (`net.fetch` continua recusada).

## 3. Diagnóstico (por que a camada de ações, não o modelo)

| Evidência | O que mostra |
|---|---|
| `apps/web/src/ui/ribbon/actions.ts:184` — `ACTIONS: Record<ActionId, ActionDef>` | ~100 ações; a maioria é `run: openDialog(...)`: a operação real está atrás do diálogo |
| `apps/web/src/editor/controller.ts:695` — `editor.pointer(kind, info)` | o seam de ponteiro sintético já existe |
| `apps/web/src/main.tsx:50` — `window.__hestia` (só `?debug=1`) | o canal existe embrionário, sem contrato/permissão/estabilidade |
| `packages/model/src/pluginCommands.ts:53` | escrita já validada/ensaiada/atômica; a lista é subconjunto do modelo |
| `packages/model/src/defaults.ts:209` | projeto novo nasce com `lv_0` (0 m) e `lv_1` (3 m); sem `upsertLevel` não há multi-pavimento |
| `docs/plugins/08-suplementos-v2.md` §13 | prévia (`{ proposal }`), ensaio e pareamento por token já implementados |

O trabalho é **extrair as ações dos diálogos para um registro único** e expor o registro a todo suplemento.

## 4. Decisões fechadas

| # | Decisão |
|---|---|
| D1 | **Um kernel, três frentes**: UI humana, suplemento `.hestiapkg` e agente MCP compartilham validação, ensaio, atomicidade e desfazer. MCP é transporte. |
| D2 | **Ação parametrizada > clique sintético.** O agente chama o serviço que o diálogo chama. Diálogo continua do humano. |
| D3 | **Cursor é observabilidade, não mecanismo.** Cursor ghost por sessão; o agente age por coordenadas e `pick`. Uma sessão por vez segura ferramenta interativa (lock). |
| D4 | **Sessão é cidadã de primeira classe**: cursor, seleção, nível/vista/zoom e propostas próprios; **não** sequestra a seleção/vista globais do `useUi`. |
| D5 | **Contexto dirigido para modelo barato**: `describe`/`schema`, `query` por recorte, **captura PNG** e diff do ensaio. `model.read()` inteiro não é a interface principal. |
| D6 | **Concorrência otimista**: `rev` do projeto + ids tocados; conflito recusa o lote com diff. O orquestrador ainda divide por nível/zona. |
| D7 | **Desfazer** global e ordenado; a sessão só desfaz o **seu** lote se for o topo da pilha; senão `undo_not_mine`. |
| D8 | **Segurança**: loopback + token 1.1, permissões por grupo, auditoria por plugin+sessão+ação, limite de taxa e kill switch. |
| D9 | **Contrato congelado em G0.** Só `c0`/`i1` alteram `packages/action-api`; as frentes abrem `PEDIDO` e seguem com mock. |
| D10 | **Modelos**: `opencode-go/deepseek-v4.1-flash` para código/TS estrito; `opencode-go/qwen3.8-flash` (ou menores) para testes, docs, i18n e fixtures. **Nunca pro.** |
| D11 | **Vigia de RAM**: piso de **500 MiB** disponíveis; nenhum subagente novo sem slot. `scripts/ia/ram-vigia.mjs` (§7.2). |
| D12 | **Só ação headless é exposta**; a que depende de diálogo é dividida em "coletar parâmetros" (UI) + "executar" (ação). |

## 5. Contrato (congelado em G0)

### 5.1 Registro

```
ActionDef {
  id: string                     // host: "nivel.criar"; contribuída: "<pluginId>:<id>"
  group: 'model' | 'project' | 'docs' | 'content' | 'query'
  title, description             // { pt, en }
  params?: JsonSchema            // validado pelo host antes de executar
  headless: true                 // obrigatório para registrar
  mutates: boolean
  run(ctx, params) -> { commands?, result? }
}
```

- `commands` vão por **um único caminho de escrita** (`rehearse` → prévia → `apply` atômico, 1 desfazer).
- `query` nunca muta; `mutates` exige `model.write` e prévia.
- Permissões: `actions.model`, `actions.project`, `actions.docs`, `actions.content`, `model.read`, `model.write`,
  `session.own`, `view.capture`, `actions.contribute`.
- Ação contribuída: namespace `<pluginId>:<id>`, não sobrescreve ação do host, profundidade de chamada ≤ 3.

### 5.2 Portas de plugin

`ctx.actions.{list,describe,run}`; `ctx.session.{open,close,list,cursor,selection,view}`;
`ctx.capture({ kind, levelId?, sectionId?, sheetId?, width, height })`; `contributes.actions[]`.

### 5.3 Tools MCP (o bridge é suplemento externo `kind: 'agent'`)

`session.info`, `schema`, `query`, `action`, `apply`, `mutate`, `capture`, `selection`, `cursor`, `undo`.
`dryRun: true` é o padrão de `action` e devolve ensaio + diff + `proposalId`.

## 6. Ondas e subagentes

### Onda 0 (serial): c0-contrato — deepseek v4.1 flash

`packages/action-api` (tipos, registro, validação de params, mock), stubs por área, `kind: 'agent'` no manifesto,
RPC aditivo 1.2, flag `?agent=1`, esqueleto ponta a ponta e prompts/progressos de todas as frentes.
Portão: **G0**.

### Onda 1: nove frentes em paralelo (+ integrador)

| Subagente | Modelo | Entrega | Arquivos (dono) | Portão |
|---|---|---|---|---|
| **s1-sessao** | deepseek flash | sessões como porta de plugin, cursor ghost, seleção/vista próprias, lock, permissões, auditoria, kill switch, painel | `apps/web/src/session/**`, `ui/agent/**` | G1 |
| **a1-projeto** | deepseek flash | ações de níveis, unidades/settings/defaults/nome, terreno/lote/localização, massa | `apps/web/src/actions/project/**` + diálogos da área | G3a |
| **a2-documentacao** | deepseek flash | ações de cotas, textos/etiquetas/símbolos, seções/elevações, pranchas/viewports, plantas de área | `apps/web/src/actions/docs/**` + diálogos | G3b |
| **a3-conteudo** | deepseek flash | ações de móveis, famílias/componentes, pilares/vigas/sapatas, grades, cortina, face paint, inclinação | `apps/web/src/actions/content/**` + diálogos | G3c |
| **a4-modelo** | deepseek flash | ações centrais: paredes, aberturas, lajes, pisos, forros, coberturas, ambientes, apagar/editar | `apps/web/src/actions/model/**` | G3d |
| **q1-leitura-captura** | deepseek flash | `describe`, `query` dirigida, `rev`/conflito, captura PNG, diff do ensaio | `apps/web/src/actions/query*`, `capture*`, `rev*` | G2 |
| **w1-ponte-ui** | deepseek flash | migrar `ACTIONS` para o registro, ligar diálogos, eliminar lógica duplicada | **exclusivo** `apps/web/src/ui/ribbon/actions.ts` | G4 |
| **t1-mcp** | deepseek + qwen (doc) | bridge como suplemento externo `kind: 'agent'`, ~10 tools, `dryRun→apply`, mock host | `tools/hestia-mcp/**` | G5 |
| **d1-docs-publicos** | **qwen3.8 flash** | `sdk/actions/**`, guia do autor, referência, kit de conformidade | `docs/ia/09-*`, `10-*`, `sdk/actions/**` | G7 |
| **e1-e2e** | qwen3.8 flash | paridade ação↔faixa, "casa térrea" dourada, cenários de terceiro | `tests/e2e/agent-*`, fixtures | G3/G5 |
| **i1-integrador** | deepseek flash | merges, contrato, `npm run check`, correção de integração, demo | árvore única; `docs/ia/ESTADO.md` | todos |

Máximo real: **10 + integrador** (a4 entrou na onda 1 quando o G5 mostrou que a modelagem central não estava em
nenhuma frente). Confortável: **7** — corte `d1` e, se preciso, `w1` absorvido pelo i1. Nunca cortar `q1` (captura)
nem `c0`. **Nesta máquina, com piso de 500 MiB e reserva de 600 MiB por agente, o vigia libera 1 a 4 slots; a
liberação é por slot, nunca por pressa.**

### Onda 2: consumidores

| Subagente | Modelo | Entrega | Quando |
|---|---|---|---|
| **p1-plugin** | deepseek flash | `assistente-ia` real (LLM + sessão própria) **e** exemplo de terceiro que contribui uma ação (`com.exemplo:cotas.nbr`) e consome outra | pode nascer no mock em G2; fecha em G6 |

## 7. Vigia de RAM (D11)

### 7.1 Regra

- Piso: **500 MiB** de memória disponível. Reserva por subagente: **600 MiB**. Teto de slots: **2** (regra do dono,
 2026-11-22: acima disso a máquina trava).
- `slots = min(2, floor((disponível - 500) / 600))`; portão aberto se `slots >= 1`.
- **Sem rotação automática**: quando um subagente termina, NÃO se lança outro na vaga. O trabalho seguinte só começa
  quando a onda atual drenar (ou quando o dono pedir), e nunca com mais de 2 ativos.
- Antes de cada spawn: `node scripts/ia/ram-vigia.mjs --spawn-check 1` (exit 0 libera). **No máximo 2 subagentes
  ativos**; ao terminar um, não rotacionar outro na vaga — só iniciar a próxima frente quando a onda drenar.
- O vigia **não mata** ninguém: abaixo do piso, fecha o portão e avisa; o trabalho em curso continua. O integrador
  reduz a concorrência e, em crítico, pausa spawns até a memória voltar.

### 7.2 Comandos

```
node scripts/ia/ram-vigia.mjs --status         # JSON; exit 0 = aberto, 2 = fechado
node scripts/ia/ram-vigia.mjs --watch 5000     # grava /tmp/opencode/hestia-ram.json
node scripts/ia/ram-vigia.mjs --spawn-check 1
```

Estado do vigia: `/tmp/opencode/hestia-ram.json` (fora do repositório). Ambiente observado no início: 7.769 MiB
totais, ~1.800 MiB disponíveis, 24 núcleos, Node 26.13, sem git.

## 8. Regras comuns (árvore única, sem git)

1. **Dono de arquivo**: nenhuma frente edita arquivo de outra. Ação nova vai em `apps/web/src/actions/<área>/**`;
   **nunca** em `ui/ribbon/actions.ts` (só w1).
2. **Sem git nesta máquina**: nada de worktree/branch/commit. A integração é por dono de arquivo + `ESTADO.md`; antes de
   editar arquivo compartilhado, o dono avisa no progresso. Quando o git voltar, worktrees voltam a ser opcionais.
3. **Mock-first**: `t1`, `d1`, `e1` e `p1` desenvolvem contra o mock de `packages/action-api`; não esperam o app.
4. **Reuso obrigatório**: proibido reimplementar validação, ensaio, prévia, desfazer ou pareamento. Use
   `rehearsePluginBatch`/`applyPluginBatch`, `ProjectStore.transaction`, `pairing.ts`.
5. **Portão por frente**: `npx tsc -p tsconfig.json --noEmit`, `npx eslint <pastas>`, `npx vitest run <pastas>`,
   `node scripts/check-boundaries.mjs`. Suíte completa e `npm run check` são do i1.
6. **Estilo**: 420 linhas por arquivo, sem `any`/`@ts-ignore`/`console.log`, CRLF preservado, sem dependência nova sem
   aprovação do i1.
7. **Idioma**: português em documentos e commits; identificadores em inglês.

## 9. Portões

| Portão | Critério |
|---|---|
| **G0** | contrato congelado; registro + stubs; esqueleto andando; `ping` MCP |
| **G1** | duas sessões com cursores, seleções e vistas independentes; lock e kill switch |
| **G2** | `describe`, `query`, captura PNG determinística, `rev`/conflito, diff |
| **G3a/b/c** | paridade por grupo: ação = mesma operação da faixa, mesmo resultado observável |
| **G4** | ponte da UI: toda ação de **modelo/documento** exposta tem a faixa/diálogo usando a mesma função quando existe superfície; ações de **estado de UI** (painéis, zoom, abas, seleção de vista) ficam fora do registro por decisão de escopo — não são operações de projeto |
| **G5** | opencode via MCP projeta a casa térrea (paredes, aberturas, laje, telhado), gera cotas, corte e prancha, captura imagens |
| **G6** | ecossistema: plugin script contribui uma ação e consome outra; plugin externo abre sessão e cursor próprios |
| **G7** | terceiro sem o repositório: só com `docs/ia` + `sdk/actions`, cria, empacota e roda um plugin |

## 10. Riscos

| Risco | Mitigação |
|---|---|
| Extrair ações dos diálogos é o grosso | frentes a1/a2/a3, com catálogo mínimo por grupo; w1 dono da faixa |
| Modelo barato se perde no contexto | `describe` + `query` recortada + captura + diff |
| RAM curta (7,7 GiB, swap em uso) | vigia D11; 1 slot por vez quando preciso; nada de spawn em crítico |
| Conflito entre frentes | dono de arquivo; sem git, progresso em `ESTADO.md`; `rev` em runtime |
| Desfazer confuso | D7 + log por sessão + `undo_not_mine` |
| IA com escrita total | permissões por grupo, auditoria, limite, kill switch, prévia obrigatória |
| Suíte quebrar | G0 congelado; portão completo só no i1 |

## 11. Próximo passo

1. Onda 0 (c0): contrato + esqueleto + vigia + prompts. **Em execução.**
2. G0 verde → liberar onda 1 por slot de RAM (`s1`, `q1`, `a1`, `a2`, `w1`, `t1`, `d1`, `e1`).
3. G5 verde → `p1` (plugin real) e fechamento em G6/G7.
