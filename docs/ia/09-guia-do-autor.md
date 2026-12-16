# Guia do autor de ações do Hestia (canal de IA)

Para quem quer escrever um plugin, um agente ou uma ação nova sobre o canal de IA do Hestia. Plano e decisões: [PLANO.md](PLANO.md) (§5 contrato, §8 regras, §9 portões); referência detalhada: [10-referencia-da-api.md](10-referencia-da-api.md); estado do trabalho: [ESTADO.md](ESTADO.md). Fontes: [10](../plugins/10-referencia-da-api.md) e [09](../plugins/09-guia-do-autor.md) tratam de suplementos em geral; aqui tratamos **só das ações** (`packages/action-api` + kit `sdk/actions/`). Unidades: metro (m), radiano (rad), milissegundos (ms), mebibytes (MiB).

Convenção deste documento: **EXISTE** = implementado e testado (o contrato `packages/action-api` e o mock); **EM CONSTRUÇÃO** = já há código em alguma frente, mas ainda não ligado ao app; **PROPOSTO/PROPOSTA** = definido no [PLANO](PLANO.md), zero código. Se um exemplo deste guia funciona com `npx vite-node`, ele é **EXISTE** contra o mock — não contra o Hestia de verdade.

## 1. O que é uma ação

Uma **ação** é a operação que a faixa e os diálogos executam, exposta de forma parametrizada e **headless** (sem janela). A mesma definição serve a três frentes (decisão D1): a interface humana, os suplementos `.hestiapkg` e o agente via MCP. Uma ação é um `ActionDef` (tipo **EXISTE**):

```ts
{
  id: 'nivel.criar',                 // host: `grupo.verbo`; contribuída: `<pluginId>:<id>`
  group: 'project',                  // model | project | docs | content | query
  title: { pt: 'Criar nível', en: 'Create level' },
  params: { type: 'object', properties: { name: {...}, elevation: {...} },
            required: ['name', 'elevation'], additionalProperties: false },
  headless: true,                    // literal `true`: ação que abre diálogo não entra no registro
  mutates: true,                     // `query` nunca muta
  run(ctx, params) { return { commands: [{ type: 'upsertLevel', level }], result: { id } }; },
}
```

Regras que valem sempre:

1. `run` **não escreve**: ele devolve `commands`, e o host aplica tudo por um único caminho — ensaio (`rehearse`), **prévia**, `apply` atômico, **um** passo de desfazer. O que `run` devolver em `result` é dado para o chamador, nunca aplicado.
2. O host valida os `params` contra o schema **antes** de chamar `run` (e recusa chave desconhecida — erro de digitação do modelo não passa em silêncio).
3. Ids de elementos novos **vêm do host** (`ctx.newId('lv')` → `lv_2`). Id inventado é recusado no lote.
4. Ação que hoje mora atrás de um diálogo é dividida em duas: "coletar parâmetros" fica na UI, "executar" vira ação (decisão D12). O diálogo continua sendo do humano.

### Grupos e permissões

Cada grupo exige uma permissão; o usuário concede no manifesto e o host confere **a cada chamada**:

| Permissão | Dá | Exige | Status |
|---|---|---|---|
| `actions.model` | executar ações do grupo `model` (paredes, aberturas, lajes, telhado) | — | PROPOSTA (PLANO §5.1; mapeada em `ACTION_PERMISSIONS` — **EXISTE** como tabela, ainda não na validação do manifesto) |
| `actions.project` | grupo `project` (níveis, unidades, terreno, nome) | — | PROPOSTA (idem) |
| `actions.docs` | grupo `docs` (cotas, textos, seções, pranchas) | — | PROPOSTA (idem) |
| `actions.content` | grupo `content` (móveis, famílias, grades, pilares) | — | PROPOSTA (idem) |
| `model.read` | grupo `query`; a leitura do projeto (`ctx.model.read` no suplemento, `ActionContext.read()` dentro da ação; ex.: `projeto.resumo`) | — | **EXISTE** (manifesto 2.0 e portas de suplemento) |
| `model.write` | aplicar lotes de comandos | `model.read` | **EXISTE** |
| `session.own` | abrir/fechar e mover a **própria** sessão (cursor, seleção, vista) | — | PROPOSTA |
| `view.capture` | capturar PNG de planta/3D/corte/prancha | a definir | PROPOSTA (dependência entre permissões ainda não tabelada) |
| `actions.contribute` | registrar uma ação nova (`<pluginId>:<id>`) | — | PROPOSTA |

Peça o mínimo, como em qualquer suplemento ([09 de plugins](../plugins/09-guia-do-autor.md) §3).

## 2. Os três caminhos para as mesmas ações

| Caminho | Como chama | Status |
|---|---|---|
| **Suplemento script** (`.hestiapkg`, Worker) | `ctx.actions.list/describe/run`, `ctx.session.*`, `ctx.capture(...)`, e `contributes.actions[]` para contribuir | **EM CONSTRUÇÃO** — nada disso existe em `packages/plugin-api` ainda (`INTEGRATION_KINDS` = `renderer, exporter, analysis`, sem `agent`; sem permissões `actions.*`); escreva contra o mock e o SDK |
| **Suplemento externo** (processo no mesmo computador) | WebSocket em loopback `127.0.0.1` + RPC; pareamento por token 1.1 | Transporte e token **EXISTEM** ([07](../plugins/07-pareamento-por-token.md)); o RPC 1.2 aditivo **existe** nos dois lados (`tools/hestia-mcp` + `apps/web/src/session/wsClient.ts`); falta o registro como suplemento do manifesto — hoje o bridge é um processo lançado à mão |
| **Agente via MCP** (opencode, Claude etc.) | `tools/hestia-mcp`: bridge com as 10 tools do PLANO §5.3, stdio + servidor WS real | **EXISTE (básico entregue por `t1`)** — roda contra o mock e tem WS de verdade com pareamento; a amarração final com o app é o portão G5; detalhes de wire no README do bridge e na referência §10 |

Os três chegam no **mesmo** registro, na mesma validação, no mesmo ensaio e no mesmo desfazer. MCP é transporte, não um canal privilegiado (D1). Nada no app concede automaticamente: a UI de agente existe atrás da flag `?agent=1` (painel de sessões, cursores ghost, kill switch — `apps/web/src/ui/agent/**`, `apps/web/src/session/**`); o caminho MCP já anda de ponta a ponta **contra o mock** (cenário dourado `tests/mcp/agent-casa.test.ts`), e contra o app real está em amarração final (portão G5, verde ainda não certificado). Os caminhos script/externo continuam se desenvolvendo contra o **mock** (§4; regra "mock-first", PLANO §8.3).

## 3. O que já dá para fazer hoje (e o que não dá)

- **Dá**: tudo do §4 contra o mock — registro, sessões, ensaio, `apply` atômico, desfazer e captura 1×1, tudo tipado com 33 testes verdes; e o **bridge MCP** por stdio contra esse mesmo mock: `npx vite-node tools/hestia-mcp/src/main.ts` (`initialize` → `tools/list` com as 10 tools; exemplos de linha no README do bridge e nos cenários `tests/mcp/agent-casa.test.ts` e `agent-terceiro.test.ts`). É exatamente o que o bridge e os testes de paridade usam.
- **Não dá ainda**: suplemento **script** usando as portas (`ctx.actions` / `ctx.session` / `ctx.capture` / `contributes.actions[]` / permissões `actions.*`) — nada disso está em `packages/plugin-api`; captura de **prancha** (`kind: 'sheet'`) no app — planta/corte/3D já são reais em `apps/web/src/actions/capture.ts`, a prancha chega com `a2`; o E2E dourado contra o app pelo canal (G5 — `tests/e2e/agent-casa.mjs` é condicional e ainda não rodou); e as ações de `model`/`docs`/`content` por inteiro (`a2`/`a3`/`a4` em andamento — da faixa, `w1` migrou `nivel.criar`, `nivel.editar` e `projeto.unidades`; o resto das ~110 ações ainda é diálogo, e cada área entra no registro quando sua frente chegar). Nada disso deve ser prometido no seu `README.md` de plugin antes dos portões do plano.

## 4. Tutorial: primeiro plugin em 10 minutos (sem abrir o app)

Pré-requisitos: Node 20+ e o kit do autor (`sdk/actions/`, que reexporta `packages/action-api` por caminho relativo). Se você não tem o monorepo completo, copie as pastas `packages/action-api/src/` e `sdk/actions/` **mantendo a layout relativa** (a publicação do contrato como pacote npm separado está **EM CONSTRUÇÃO**). Rode os exemplos com `npx vite-node` — no monorepo ele usa o binário local; fora dele, instale `vite-node` ou use `tsx` (o contrato usa sintaxe TS que o `node` puro não executa). O mesmo arquivo do tutorial, pronto para rodar, é [`sdk/actions/exemplo-agente.ts`](../../sdk/actions/exemplo-agente.ts).

**Passo 1 — abrir sessão e olhar o catálogo.**

```ts
import { abrirSessao, createMockHost } from './index.ts';

const host = createMockHost();
const { id: sessao, ctx } = abrirSessao(host, { name: 'meu-plugin', agent: 'teste' });
console.log(host.registry.list().map((a) => `${a.id} → ${a.permission}`));
```

**Passo 2 — descrever antes de chamar.** `describe` devolve `DescribedAction`: grupo, permissão, `params` e `mutates`. É como um modelo barato descobre o que chamar sem adivinhar (D5).

```ts
const nivel = host.registry.describe('nivel.criar');
console.log(nivel?.params?.required);   // ['name', 'elevation']
```

**Passo 3 — executar com prévia obrigatória.** `run` valida os parâmetros e devolve comandos; `apply` com `dryRun: true` ensaia e **não grava**:

```ts
const saida = await host.registry.run('nivel.criar', { name: 'Cobertura', elevation: 6 }, ctx);
const ensaio = host.apply(sessao, 'criar nível', saida.commands ?? [], { dryRun: true, baseRev: ctx.rev });
console.log(ensaio);   // { ok: true, applied: 0, rehearsal: { created: 0, changed: 1, deleted: 0, errors: [] } }
```

Uma chave que o schema não conhece (ex.: um `cor` além de `name`/`elevation`)? O host recusa a execução com `invalid_params`, sem chamar o seu `run` (`additionalProperties: false`; `details.issues` traz o caminho). Um `elevation` fora de −100..1000? Também recusado.

**Passo 4 — aplicar, conferir, desfazer.**

```ts
const aplicado = host.apply(sessao, 'criar nível', saida.commands ?? [], { baseRev: ctx.rev });
console.log(aplicado);                                   // { ok: true, applied: 1, rev: 2, ... }
console.log(host.apply(sessao, 'velho', [], { baseRev: ctx.rev }));  // { ok: false, code: 'conflict', rev: 2 }
console.log(host.undo(sessao));                          // { ok: true, rev: 1 } — só o SEU lote, se for o topo
```

**Passo 5 — ver o resultado (captura).** No mock, o PNG é 1x1 válido com as dimensões pedidas; no app, planta/corte/3D já desenham de verdade (`q1`; prancha ainda **EM CONSTRUÇÃO**):

```ts
const foto = await host.capture.capture({ kind: 'plan', levelId: 'lv_0', width: 640, height: 480 });
console.log(foto.mime, foto.width, foto.height);
```

**Passo 6 — contribuir uma ação e validar.**

```ts
import { createActionRegistry, type ActionDef } from './index.ts';
import { validarDefinicao } from './validar.ts';

const minha: ActionDef = {
  id: 'com.exemplo:resumo',            // namespace obrigatório (§5)
  group: 'query',
  title: { pt: 'Resumo curto', en: 'Short summary' },
  headless: true,
  mutates: false,
  run: (c) => ({ result: { rev: c.rev } }),
};
console.log(validarDefinicao(minha));              // [] = o registro aceita
const registro = createActionRegistry([minha]);
await registro.run('com.exemplo:resumo', {}, ctx); // resultado: { result: { rev: ... } }
```

Rodar tudo de uma vez: `npx vite-node sdk/actions/exemplo-agente.ts`.

## 5. Contribuir uma ação (para os outros usarem)

Formatos de id (a função `actionIdIssue` confere; o `sdk/actions/validar.ts` dá o texto do problema em português):

- Host: `grupo.verbo` — minúsculo, dois ou mais segmentos `[a-z0-9]` separados por ponto (`nivel.criar`, `parede.criar`). Um segmento só (`nivel`) é recusado.
- Suplemento: `<pluginId>:<id>` — o `pluginId` é o id reverso-DNS do manifesto (`dev.hestia.assistente-ia`, aceita hífen) e a parte depois de `:` segue o formato de host, com um ou mais segmentos (`cotas` vale; `resumo-curto` **não** — hífen só é aceito no `pluginId`; camelCase como `cotasNBR` também é recusado — o nome dourado dos testes usa `com.exemplo:cotas.nbr`, ver `tests/mcp/agent-terceiro.test.ts`).

Regras da contribuição (PLANO §5.1):

1. **Namespace obrigatório**: sua ação vive sob o seu `pluginId`; ela **não sobrescreve** ação do host nem de outro suplemento (id repetido é `duplicate`).
2. Só entra no registro o que é **headless** (`headless: true` literal; o registro lança `not_headless`).
3. Título e descrição nos dois idiomas (ou o registro recusa `bad_id`); o grupo decide a permissão (`permissionOf`).
4. `group: 'query'` com `mutates: true` é recusado — consulta não muda nada.
5. Profundidade de chamada **≤ 3**: a sua ação pode chamar outra ação (`ctx` vai junto), mas não pode montar cadeia mais funda que isso — o host confere o limite (a verificação automática no app está em construção; a regra vale para você desde já).
6. Você declara a ação em `contributes.actions[]` do manifesto — porta **EM CONSTRUÇÃO**; até lá, registre no seu próprio `createActionRegistry` e teste contra o mock (como no passo 6).
7. Devolva `commands` só com os tipos da lista branca do modelo e ids de `ctx.newId`; nunca aplique nada por conta própria.

## 6. Prévia, conflito, desfazer

- **Prévia obrigatória.** Nenhuma mutação chega ao projeto sem passar por ensaio + prévia confirmável (`{ proposal }` no caminho de suplemento; `dryRun`/`action` + `apply` no do agente). Não existe opção de desligar a prévia. O ensaio devolve `{ created, changed, deleted, errors }` e um diff; com `errors`, nada é aplicável.
- **`rev` e conflito.** O projeto tem revisão monotônica. Toda escrita informa a revisão que viu (`baseRev` / `ctx.rev`); se ela venceu, o host **recusa o lote inteiro** com `conflict` e o `rev` atual — nunca mistura sua mudança com a de outro. Ciclo correto: ler `rev` → rodar ações → aplicar; em `conflict`, **reler o estado e rodar de novo** (não force `baseRev`). O orquestrador divide o trabalho por nível/zona para reduzir conflito (D6).
- **Desfazer.** Global e ordenado; a sessão só desfaz **o seu** lote **se ele for o topo da pilha**; senão recebe `undo_not_mine` (e `empty` quando a pilha acabou). Cada `apply` com sucesso é **um** passo de desfazer com o rótulo `<nome do suplemento>: <label>`. Não presuma que o seu lote continua no topo: outra sessão ou o humano podem ter aplicado depois.

## 7. Limites

| Limite | Valor | Onde vale |
|---|---|---|
| Comandos por lote | **5000** | host real (`PLUGIN_BATCH_LIMITS`, **EXISTE**); o **mock** corta em **500** (`MAX_COMMANDS` interno) — teste lote grande sabendo disso |
| JSON por lote | **8 MiB** | host real (**EXISTE**); profundidade máxima de um comando: 64 |
| Ids emitidos não usados | 100.000 | host real (**EXISTE**) |
| Sessões abertas | 12 | contrato (**EXISTE**, `SESSION_LIMITS`; a 13ª é `forbidden`) |
| Nome da sessão / rótulo do cursor | 40 caracteres | contrato (**EXISTE**; nome vazio é `invalid_params`, rótulo é cortado em 40) |
| Seleção por sessão | 10.000 ids | contrato (**EXISTE**) |
| Coordenadas e zoom | finitos, `|v| ≤ 1.000.000` | contrato (**EXISTE**) |
| Lado da captura | inteiro entre 64 e 4096 px | contrato (**EXISTE**); padrões 1600×1200 (planta/3D/corte) e 2400×1697 (prancha A4 paisagem) |
| Chave de `params` | sem limite extra, mas schema restrito | sem `additionalProperties: true` e com `properties`, chave desconhecida é recusada |
| WS do bridge | 1 conexão; quadro até 1 MiB; mensagem JSON até 256 KiB; só loopback | `tools/hestia-mcp` (**EXISTE**) |
| Propostas do bridge | máx. 32 em memória; id `prop_<n>_<sessão>`; descartadas ao aplicar; `mutate` aceita até 500 comandos | `tools/hestia-mcp` (**EXISTE**) |
| Arquivo de código | **420 linhas** | regra do repositório (PLANO §8, eslint `max-lines`), para quem escreve dentro do monorepo |

## 8. O que é proibido

1. Ação que abre diálogo (não é headless) ou que depende de clique em pixel — isso é a D12, não uma exceção.
2. Aplicar comandos por conta própria, furar a prévia ou chamar `applyPluginBatch` sem ensaio: só existe **um** caminho de escrita.
3. Inventar id de elemento: use `ctx.newId`; id que não veio do host é recusado no lote.
4. Gravar no modelo sem `model.write`, executar grupo sem a permissão `actions.*` correspondente, ou pedir permissão que o manifesto não declara.
5. Mudar a seleção, o cursor ou a vista **globais** do humano: sessão tem os seus (D4); a sessão só age por coordenadas, `pick` e ações.
6. Sobrescrever ação do host, usar id fora do namespace, ou chamar ações em cadeia com profundidade > 3.
7. Rede a partir de suplemento script (`net.fetch` é reservada e recusada): quem precisa de modelo/L leve roda no processo externo com token.
8. Reimplementar validação, ensaio, prévia ou desfazer (PLANO §8.4): reuse o canal.
9. Editar `packages/action-api` sendo você outra frente: o contrato está congelado (D9); abra `PEDIDO` ao i1.
10. Prometer no seu plugin o que está marcado **EM CONSTRUÇÃO** aqui; e não adicione dependência nova sem aprovação.

## 9. O que ainda não existe (EM CONSTRUÇÃO — não prometa)

| Peça | Situação | Frente dona |
|---|---|---|
| Portas do suplemento script: `ctx.actions` / `ctx.session` / `ctx.capture` no Worker, `contributes.actions[]` e as permissões `actions.*` / `session.own` / `view.capture` / `actions.contribute` no manifesto | **EM CONSTRUÇÃO** — nada disso está em `packages/plugin-api` (`INTEGRATION_KINDS` = `renderer, exporter, analysis`; sem `kind: 'agent'`). O caminho do agente por enquanto é o bridge. | `c0` + `s1` |
| Ações úteis dos grupos `model`, `docs` e `content` | chegando: `a2-documentacao` e `a4-modelo` ativos, `a3-conteudo` na fila; hoje o registro do app (`apps/web/src/actions/registry.ts`) traz `project` e `query` | `a2`/`a3`/`a4` |
| Ponte da faixa: as ~110 ações ainda são diálogos | w1 concluído como estrutura (`ui/ribbon/actions/**`); migradas para o registro: `nivel.criar`, `nivel.editar`, `projeto.unidades`; o resto está em PEDIDO por área | `w1` + áreas |
| Captura de **prancha** (`kind: 'sheet'`) no app | planta/corte/3D **existem**; a prancha ainda devolve recusa | `q1`/`a2` |
| E2E dourado contra o app pelo canal MCP (G5) e plugin `assistente-ia` real (G6) | os cenários verdes são **contra o mock** (`tests/mcp`); `tests/e2e/agent-casa.mjs` é condicional e não rodou; `plugins-exemplo/assistente-ia` é regra fixa, sem IA | `e1`/`p1` |
| Publicação do contrato/SDK como pacote npm (G7 — terceiro sem o repositório) | não publicada; por ora copie `packages/action-api/src` + `sdk/actions` mantendo a layout | `d1`/`i1` |

## 10. Problemas comuns

| Sintoma | Causa e saída |
|---|---|
| `[bad_id] id inválido` | formato do id (§5): host é `grupo.verbo` com ponto; contribuída é `<pluginId>:<acao>` sem hífen na parte da ação; confira com `actionIdIssue` / `validarDefinicao` |
| `[not_headless]` | sua ação não tem `headless: true` literal — se ela abre diálogo, divida coleta de parâmetros (UI) de execução (D12) |
| `[duplicate]` | id já registrado; renomeie no seu namespace; nunca sobrescreva |
| `[invalid_params]` com `details.issues` | leia os caminhos (`name`, `pontos[1].x`); campo desconhecido = você escreveu fora do schema (ou o schema está sem `additionalProperties: true` de propósito) |
| `[not_found]` | ação ou sessão desconhecida: confira o id em `registry.list()` / `sessions.list()`; depois de `close`, o id não volta |
| `conflict` no apply | `baseRev` vencido: releia `rev`, rode as ações de novo contra o estado atual; não insista no lote velho |
| `undo_not_mine` | outra sessão/humano aplicou depois de você: o desfazer é do topo da pilha (D7); faça um lote corretivo em vez de desfazer às cegas |
| `[forbidden]` no open de sessão | 12 sessões abertas; feche as suas (porta `sessions.close`, contrato §6 da referência) antes de abrir novas |
| Ensaio com "tipo não suportado no mock" | você emitiu um `Command` fora dos 3 que o mock conhece (`upsertLevel`, `addWall`, `deleteElements`) — ok no app real, invisível no mock; valide paridade depois com `e1` |
| tool do bridge devolve `isError: true` | erro de negócio viaja no resultado, não no JSON-RPC: o `code` (tabela da referência §5) vem em `structuredContent.error.code`; `-32602` = args fora do schema; `-32002` = esquecer o `initialize` |
| app não conecta no bridge | portas padrão divergem hoje: servidor do bridge escuta `8791`, o `wsClient` do app usa `7420` — alinhe com `HESTIA_AGENT_PORT=7420`; token de 16 a 256 caracteres; só com `?agent=1` |
| `ctx.actions` é `undefined` no seu script | a porta ainda não existe no app (**EM CONSTRUÇÃO**, §9): desenvolva contra o mock e marque o recurso como futuro no seu README |
