# Referência da API de ações do Hestia

Complementa o [guia do autor de ações](09-guia-do-autor.md) e o [plano](PLANO.md) (§5). Fonte da verdade: `packages/action-api` (contrato congelado em G0 — só `c0`/`i1` alteram; abra `PEDIDO` ao i1 em vez de remexer). Fontes citadas existem na árvore: [types.ts](../../packages/action-api/src/types.ts), [params.ts](../../packages/action-api/src/params.ts), [registry.ts](../../packages/action-api/src/registry.ts), [session.ts](../../packages/action-api/src/session.ts), [capture.ts](../../packages/action-api/src/capture.ts), [mock.ts](../../packages/action-api/src/mock.ts) e o kit [sdk/actions/](../../sdk/actions/). Unidades: metro (m), radiano (rad), milissegundos (ms), mebibytes (MiB).

Marcações: **EXISTE** = implementado e com testes em `packages/action-api` (33 casos: `params`, `registry`, `session`, `mock`). **EM CONSTRUÇÃO** = há código entregue por alguma frente, mas ainda sem ponta a ponta certificada no portão. O bridge MCP **existe** (`tools/hestia-mcp`, frente `t1`): a §10 abaixo espelha o `src/tools.ts` real; a fonte do wire é o README do bridge e os testes em `tests/mcp` — nada aqui inventa além do que está na árvore.

## 1. O pacote

`@hestia/action-api` (`packages/action-api/package.json`, `private`, sem dependências — nada de React, store ou `@hestia/model`). O `src/index.ts` reexporta tudo, inclusive o mock. Desde a onda 1 o pacote está linkado no workspace (`node_modules/@hestia/action-api`) e o app importa por nome; o bridge, que mora em `tools/` (fora do glob de workspaces), importa por caminho relativo. O kit do autor (`sdk/actions/index.ts`) reexporta o contrato por caminho relativo; para trabalhar fora do monorepo, copie `packages/action-api/src` e `sdk/actions` mantendo a layout (publicação como pacote npm separado: **EM CONSTRUÇÃO**).

## 2. Tipos de ação

```ts
const ACTION_GROUPS = ['model', 'project', 'docs', 'content', 'query'] as const;

const ACTION_PERMISSIONS: Readonly<Record<ActionGroup, string>> = {
  model: 'actions.model',     project: 'actions.project',   docs: 'actions.docs',
  content: 'actions.content', query: 'model.read',
};

interface ActionDef {
  id: string;                     // host: `nivel.criar`; contribuída: `<pluginId>:<id>`
  group: ActionGroup;
  title: Bilingual;               // { pt, en } — obrigatório, não vazio
  description?: Bilingual;
  params?: ParamSchema;           // validado pelo host ANTES de rodar
  headless: true;                 // literal `true`: ação que abre diálogo não entra
  mutates: boolean;               // `query` nunca muta (o registro recusa)
  run: ActionRun;
}

type ActionRun = (
  ctx: ActionContext,
  params: Readonly<Record<string, JsonValue>>,
) => ActionResult | Promise<ActionResult>;

interface ActionContext {
  sessionId: string;
  pluginId: string | null;        // null = origem é a interface humana
  rev: number;                    // revisão do projeto no início da chamada (D6)
  read(): ProjectSnapshot;        // cópia imutável, opaca
  newId(prefix: string): string;  // ids novos VÊM daqui; ids inventados são recusados
}

interface ActionResult<R = JsonValue> {
  commands?: readonly unknown[];  // vão pelo caminho único de escrita (ensaio → prévia → apply)
  result?: R;                     // dado para o chamador; nunca aplicado
}

interface DescribedAction {       // forma pública de `list`/`describe` (sem `run`)
  id: string; group: ActionGroup; permission: string;
  title: Bilingual; description?: Bilingual; params?: ParamSchema; mutates: boolean;
}

type ProjectSnapshot = { readonly [key: string]: unknown };
```

`Bilingual = { readonly pt: string; readonly en: string }`; `JsonValue` é JSON puro (`JsonPrimitive = string | number | boolean | null` mais arrays/objetos readonly). **EXISTE.**

## 3. `ParamSchema` e validação (`params.ts`)

Subconjunto de JSON Schema, restrito de propósito. Campos aceitos:

| Campo | Efeito na validação |
|---|---|
| `type` | `'object' \| 'array' \| 'string' \| 'number' \| 'boolean'`; tipo errado para o ramo (um único erro, sem descer) |
| `required` | chave ausente ou `undefined` gera problema no caminho do campo |
| `properties` | define os campos conhecidos |
| `additionalProperties` | com `properties` presente e sem `true`, chave desconhecida é **recusada** (erro de digitação do modelo não passa em silêncio) |
| `enum` | igualdade estrita (`Object.is` para números); valor fora do enum é recusado |
| `minimum` / `maximum` | só em número; número **não finito** (`NaN`, `±Infinity`) já é recusado antes |
| `minLength` / `maxLength` | comprimento do texto |
| `minItems` / `maxItems` | tamanho da lista |
| `items` | schema de cada item; caminho sai como `pontos[1].x` |
| `default` | **informativo**: o validador não preenche; é a ação que decide (ex.: `parede.criar` usa `params.height ?? 2.8`) |
| `description` | texto livre ou `Bilingual` |

Funções:

```ts
interface ParamIssue { path: string; message: string }   // '' é a raiz
function validateParams(schema: ParamSchema | undefined, value: unknown): ParamIssue[];
function paramsOk(schema: ParamSchema | undefined, value: unknown): boolean;
```

Sem schema, tudo passa; `null` só passa em schema **sem** `type`; valor `undefined` onde o campo existe é "valor ausente". **EXISTE.**

## 4. Registro (`registry.ts`)

```ts
interface ActionRegistry {
  register(def: ActionDef): void;                 // lança ActionError
  registerAll(defs: readonly ActionDef[]): void;
  get(id: string): ActionDef | undefined;
  has(id: string): boolean;
  list(): readonly DescribedAction[];             // catálogo público, ordenado por id
  describe(id: string): DescribedAction | undefined;
  run(id: string, params: unknown, ctx: ActionContext): Promise<ActionResult>;
}
function createActionRegistry(iniciais?: readonly ActionDef[]): ActionRegistry;
function actionIdIssue(id: string): string | null;      // motivo, ou null se o id serve
function permissionOf(group: ActionGroup): string;      // ex.: 'actions.docs'
function ownerOfAction(id: string): string | null;      // pluginId se `<pluginId>:<id>`; senão null
```

Regras de `register`: id válido (abaixo), `headless === true` (`not_headless`), grupo conhecido, `title.pt` e `title.en` não vazios (tudo `bad_id`), `query` com `mutates: true` é `bad_id`, id repetido é `duplicate`.

Regras de `run`: ação desconhecida é `not_found`; `params` ausentes viram `{}`; violação de schema é `invalid_params` com `details.issues = [{ path, message }]`; exceção que não é `ActionError` vira `internal`; `commands` que não é lista vira `internal`. O registro **nunca aplica nada**: quem aplica é o host, pelo caminho único (D1/D12).

Formatos de id (as três expressões do arquivo):

| Forma | Regra | Exemplos válidos | Inválidos |
|---|---|---|---|
| Host (`grupo.verbo`) | minúsculo, 2+ segmentos separados por ponto, só `[a-z0-9]` | `nivel.criar`, `parede.criar` | `nivel` (sem ponto), `Nivel.criar`, `nivel_criar` |
| Plugin (`pluginId` da parte esquerda de `<pluginId>:<id>`) | 2+ segmentos `[a-z0-9-]` | `dev.hestia.assistente-ia`, `com.minhaempresa.nome` | `x:y` (plugin de 1 segmento) |
| Ação contribuída (parte depois de `:`) | 1+ segmentos `[a-z0-9]` | `cotas`, `resumo.curto` | `resumo-curto` (hífen não vale aqui) |

**EXISTE.**

## 5. Erros (`ActionError`)

```ts
class ActionError extends Error {
  readonly code: ActionErrorCode;   // um dos 8 abaixo
  readonly details?: Readonly<Record<string, unknown>>;
}
```

| `code` | Quando | `details` típico |
|---|---|---|
| `not_found` | ação ou sessão desconhecida | — |
| `not_headless` | registrar ação sem `headless: true` | — |
| `invalid_params` | schema recusado; cor/nome/coordenada/vista inválidos; lote com erro no mock | `issues` (no run) |
| `bad_id` | id fora do formato; grupo inválido; título vazio; consulta que muta | — |
| `duplicate` | id já registrado | — |
| `conflict` | concorrência otimista: `baseRev` vencido (D6). Hoje o mock **devolve** `conflict` como valor no `apply` (`MockApplyResult`, com `rev` atual) — não lança; o host real deve lançar `ActionError('conflict', …, { rev })` (em construção, `q1`) | `rev` atual |
| `forbidden` | limite ou política (ex.: teto de 12 sessões no mock) | — |
| `internal` | exceção da ação embrulhada; `commands` que não é lista | — |

A mensagem é para log/depuração; o **cliente trata o `code`**. O `details` do `invalid_params` de `run` lista `{ path, message }` por problema. **EXISTE.**

## 6. Sessões (`session.ts`)

```ts
interface Cursor { x: number; y: number; label?: string; visible: boolean }
type SessionViewKind = 'plan' | '3d' | 'section';
interface SessionView { kind: SessionViewKind; levelId?: string; sectionId?: string; zoom?: number }
interface SessionInfo {
  id: string; name: string; color: string;            // cor `#rrggbb`
  agent: string | null;                               // cliente que abriu; null = humano
  cursor: Cursor; selection: readonly string[]; view: SessionView;
}
interface OpenSessionOptions { name: string; color?: string; agent?: string | null; view?: Partial<SessionView>; cursor?: Partial<Cursor> }
interface SessionHost {
  open(options: OpenSessionOptions): SessionInfo;
  close(id: string): void;
  list(): readonly SessionInfo[];
  info(id: string): SessionInfo;
  setCursor(id: string, patch: Partial<Cursor>): SessionInfo;
  setSelection(id: string, ids: readonly string[]): SessionInfo;
  setView(id: string, patch: Partial<SessionView>): SessionInfo;
}
function createSessionHost(gerarId?: () => string): SessionHost;   // padrão: `ses_1`, `ses_2`...

const SESSION_COLORS = ['#b5523a', '#2f6f9f', '#2f8f5b', '#8a5bb5', '#b58a2f', '#9f2f6f'];
const SESSION_LIMITS = { maxSessions: 12, maxNameLength: 40, maxSelection: 10_000, maxCoordinate: 1_000_000 };
```

Comportamento conferido por testes: nome aparado, 1..40 caracteres (`invalid_params`); 13ª sessão é `forbidden`; cor fora de `#rrggbb` é `invalid_params` (sem cor, alterna a paleta); vista só `plan|3d|section`; rótulo do cursor é cortado em 40 caracteres; seleção é deduplicada e rejeita id vazio; coordenada e zoom devem ser finitos e `|v| ≤ 1e6`; `close`/`info` de sessão inexistente é `not_found`. A sessão **nunca** toca na seleção/vista do humano (D4). O app já tem host de sessões real (`apps/web/src/session/**` — `s1`: `host.ts`, `store.ts`, `cursorOverlay.ts`, `rpcHandlers.ts`, `wsClient.ts`), com cursores ghost, painel e kill switch montados atrás de `?agent=1`; a certificação ponta a ponta é o portão G5 (**EM CONSTRUÇÃO**).

## 7. Captura (`capture.ts`)

```ts
type CaptureKind = 'plan' | '3d' | 'section' | 'sheet';
interface CaptureVec3 { x: number; y: number; z: number }
interface CaptureCamera { eye: CaptureVec3; target: CaptureVec3; up?: CaptureVec3; fov?: number }
interface CaptureBBox { min: { x: number; y: number }; max: { x: number; y: number } }
interface CaptureRequest {
  kind: CaptureKind; levelId?: string; sectionId?: string; sheetId?: string; width?: number; height?: number;
  camera?: CaptureCamera;  // só a captura 3d desenha com ela
  bbox?: CaptureBBox;      // só a captura plan enquadra a região
}
interface CaptureResult { kind: CaptureKind; mime: 'image/png'; base64: string; width: number; height: number }  // base64 sem prefixo `data:`
interface CapturePort { capture(request: CaptureRequest): Promise<CaptureResult> }

const CAPTURE_LIMITS = {
  minLado: 64, maxLado: 4096,
  minFov: 10, maxFov: 120, maxBBox: 1_000_000,
  padraoPlanta: { width: 1600, height: 1200 }, padrao3d: { width: 1600, height: 1200 },
  padraoCorte: { width: 1600, height: 1200 },  padraoPrancha: { width: 2400, height: 1697 },
};
function normalizeCapture(request: CaptureRequest): NormalizedCapture;
```

`normalizeCapture` exige a fonte: `plan` pede `levelId`, `section` pede `sectionId`, `sheet` pede `sheetId`; lados devem ser inteiros em 64..4096 (`invalid_params`); sem tamanho, usa o padrão do tipo. `camera` exige vetores finitos, `eye != target` e `fov` em 10..120; `bbox` exige `min < max` nos dois eixos e no máximo 1e6 m por lado, e só vale para `plan` (3D/corte/prancha recusam). Sem `camera`, o 3D usa a câmera viva; sem `bbox`, a planta usa a extensão do nível. O mock devolve `PNG_1X1` (PNG 1x1 válido, exportado) com as dimensões pedidas no metadado. **EXISTE** (contrato e mock). O app **já desenha** planta, corte e 3D de verdade (`apps/web/src/actions/capture.ts`, `q1` concluído); a **prancha** (`kind: 'sheet'`) devolve `ActionError('internal', 'captura de prancha ainda não ligada')` — **EM CONSTRUÇÃO**, volta com `a2`.

## 8. Mock do host (`mock.ts`)

Base do bridge, dos testes de paridade e deste guia. **EXISTE**, com testes; **não é o produto** (o host real reusa as mesmas definições).

```ts
type MockLevel = { id: string; name: string; elevation: number };
type MockProject = { rev: number; levels: MockLevel[]; elements: Record<string, unknown>; nextId: number };
type MockRehearsal = { created: number; changed: number; deleted: number; errors: string[] };
type MockApplyResult =
  | { ok: true; applied: number; rev: number; rehearsal: MockRehearsal }
  | { ok: false; code: 'conflict' | 'invalid_params' | 'unsupported' | 'forbidden'; message: string; rev: number };

interface MockHost {
  readonly registry: ActionRegistry;
  readonly sessions: SessionHost;
  readonly capture: CapturePort;
  info(sessionId: string): MockHostInfo;      // { session, rev, levels, elements, actions, capture: { kinds } }
  project(): MockProject;                       // cópia imutável
  context(sessionId: string): ActionContext;
  apply(sessionId: string, label: string, commands: readonly unknown[],
        opts?: { dryRun?: boolean; baseRev?: number }): MockApplyResult;
  undo(sessionId: string): { ok: true; rev: number } | { ok: false; code: 'empty' | 'undo_not_mine'; message: string };
}
function createMockHost(opts?: { projeto?: Partial<MockProject>; sessions?: SessionHost }): MockHost;
function mockActions(): readonly ActionDef[];   // as 3 ações de exemplo
function abrirSessao(host: MockHost, options?: OpenSessionOptions): { id: string; ctx: ActionContext };
const PNG_1X1: string;                          // base64 do PNG 1x1
```

Projeto padrão: `rev: 1`, níveis `lv_0` "Térreo" (0 m) e `lv_1` "Pavimento 2" (3 m), sem elementos. `abrirSessao` usa nome `teste` e agente `teste` por omissão.

Ações do mock (`mockActions()`):

| id | grupo | permissão | parâmetros | comando produzido |
|---|---|---|---|---|
| `projeto.resumo` | `query` | `model.read` | nenhum | nada (só `result`: `rev`, `levels`, contagem de `elements`) |
| `nivel.criar` | `project` | `actions.project` | `name` (1..40), `elevation` (−100..1000), ambos obrigatórios | `upsertLevel` |
| `parede.criar` | `model` | `actions.model` | `a`, `b` (`{x, y}`, obrigatórios), `height` (0.1..20, default informativo 2.8) | `addWall` |

Ordem de `apply`: sessão precisa existir (senão `ActionError not_found`); `baseRev ≠ rev` devolve `conflict` (com `rev` atual); o ensaio conta `upsertLevel` como `changed`, `addWall` como `created`, `deleteElements` como `deleted` e **recusa qualquer outro tipo** ("tipo não suportado no mock", no `rehearsal.errors`, que vira `invalid_params` no apply); com `dryRun: true` devolve o ensaio **sem gravar** (e sem conferir o rótulo); sem `dryRun`, rótulo vazio é `invalid_params`; sucesso grava, `rev + 1` e registra um passo na pilha. Limite de lote do mock: **500 comandos** (o host real usa 5000 — §9). `undo`: `empty` se a pilha acabou; `undo_not_mine` se o topo pertence a outra sessão (D7); restaura `rev`, níveis, elementos e contador de ids.

Observação honesta: o tipo `MockApplyResult` declara os códigos `unsupported` e `forbidden`, mas o caminho atual nunca os devolve (comando não suportado sai como `invalid_params`). **EM CONSTRUÇÃO**: os stubs do app (`kind: 'agent'`, portas `ctx.actions`) ainda não existem.

## 9. Caminho de escrita real (o que o host aplica)

A camada de escrita que o app já tem para suplementos é a mesma que as ações vão usar (PLANO §3, decisão D1; **EXISTE** em `packages/model/src/pluginCommands.ts`, `PLUGIN_BATCH_LIMITS`):

| Limite | Valor |
|---|---|
| Comandos por lote | **5000** (`maxCommands`; `maxCommandsPerAction` do manifesto só pede menos, o host nunca amplia) |
| JSON por lote | **8 MiB** (`maxBytes` = 8.388.608) |
| Profundidade de um comando | 64 |
| Ids emitidos por plugin ainda não usados | 100.000 |

Fora do lote aceito: formato não-JSON, tipo fora da lista branca, id não emitido por `newId`, erro novo de `validateProject` depois do ensaio — tudo recusa **o lote inteiro**, nada entra no histórico. Ensaio (`rehearsePluginBatch`) e prévia confirmável (`{ proposal }`, [08 §13](../plugins/08-suplementos-v2.md)) **EXISTEM** para suplementos; ligá-los às ações do agente: **EM CONSTRUÇÃO** (`q1`, `s1`).

## 10. Tools MCP (`tools/hestia-mcp`)

O bridge **existe** (entregue pela frente `t1`; testes verdes em `tests/mcp`). É um processo Node que fala **MCP por stdio** (JSON-RPC 2.0, uma mensagem por linha; `initialize` abre a sessão única do agente) e fala com o host por `HostTransport`: `mock` (padrão — o `createMockHost` deste pacote) ou `ws` (servidor WebSocket real em `127.0.0.1`; o app conecta como **cliente**, direção D8). A tabela espelha `tools/hestia-mcp/src/tools.ts`; o wire detalhado mora no README do bridge.

| Tool | Parâmetros | Devolve (conteúdo do resultado) | Erros que a tool levanta |
|---|---|---|---|
| `session.info` | `{}` | `{host, session, rev, levels, elements, actions, capture:{kinds}}` | `not_found` (sessão) |
| `schema` | `{action?}` | sem id: `{count, actions: DescribedAction[]}`; com id: `DescribedAction` | `not_found` |
| `query` | `{kind='projeto.resumo', params?}` | `{kind, rev, summary}` — hoje só `projeto.resumo` | `invalid_params` (outro `kind`) |
| `action` | `{id, params?, dryRun?=true}` | ensaio: `{proposalId, commands, rehearsal, diff, result}`; `dryRun: false` aplica na hora e não gera proposta | `not_found`, `invalid_params`, `conflict` |
| `apply` | `{proposalId, rev}` (obrigatórios) | `{proposalId, actionId, applied, rev, rehearsal, result?}` — atômico, um passo de desfazer | `not_found` (proposta), `forbidden` (proposta de outra sessão), `conflict` (`rev` ≠ ensaio) |
| `mutate` | `{commands (1..500), label?='mutate', dryRun?=true, rev?=atual}` | mesmo ciclo `action`/`apply` para comandos crus | `invalid_params`, `conflict`, `forbidden` |
| `capture` | `{kind, levelId?, sectionId?, sheetId?, width?, height?, camera?, bbox?}` | `CaptureResult` como conteúdo MCP (texto com metadados + imagem PNG em base64) | `invalid_params`, `internal` (prancha) |
| `selection` | `{ids?, mode?='set'|'add'|'remove'}` | `{selection}` — sem `ids`, lê a seleção atual | `invalid_params` |
| `cursor` | `{x?, y?, label?, visible?}` | `{cursor}` — sem patch, lê o cursor atual | `invalid_params` |
| `undo` | `{}` | `{undone:true, rev}` | `forbidden` com `details.hostCode='undo_not_mine'`; `not_found` com `details.hostCode='empty'` |

Convenções de erro: erro de negócio volta como **resultado** com `isError: true` e `structuredContent.error = {code, message, details?}` — o `code` é o da §5; requisição malformada, tool desconhecida ou args fora do schema são erro JSON-RPC `-32602`; tool antes do `initialize` é `-32002`. Propostas vivem em memória do bridge: id `prop_<seq>_<sessão>`, máximo 32, descartadas ao aplicar. Variáveis: `HESTIA_TRANSPORT` (`mock`|`ws`; `HESTIA_MCP_TRANSPORT` ainda aceito como fallback), `HESTIA_AGENT_BIND` (só loopback), `HESTIA_AGENT_PORT` (padrão do servidor `8791`), `HESTIA_AGENT_TOKEN` (16..256 caracteres; obrigatório no modo `ws`). O `ws` do bridge usa o pareamento 1.1 com a forma **do agent host** — nonces hex, prova HMAC única (`"hestia-agent/1.1\n<s>\n<c>"`), que **diverge** do pareamento de suplementos do protocolo 1.1 ([07](../plugins/07-pareamento-por-token.md), base64, prova mútua); a convergência dos dois é TODO registrado no README do bridge. Do lado do app, os 9 métodos RPC 1.2 já estão registrados (`apps/web/src/session/rpcHandlers.ts`); o que **não existe** é o registro do bridge como suplemento no manifesto (`kind: 'agent'` fora de `INTEGRATION_KINDS`) e as portas `ctx.*` do Worker — **EM CONSTRUÇÃO**.

## 11. Limites do autor (convenções do repositório)

Além dos limites de runtime (§6, §7, §9), PLANO §8 vale para quem escreve código aqui: **420 linhas por arquivo** (regra `max-lines` do eslint em `packages`/`apps`; testes fora), sem `any`, sem `@ts-ignore`, sem `console.log` em código de produto, sem dependência nova sem aprovação do i1, CRLF preservado (a área está em LF), identificadores em inglês e documentos em português. Não rode `npx tsc -p tsconfig.json` (OOM nesta máquina): use tsconfig escopado (ex.: `sdk/actions` + `packages/action-api`, como em `/tmp/opencode/tsconfig.sdk-actions.json`).

## 12. Kit do autor

| Item | Onde | Uso |
|---|---|---|
| Reexport do contrato | [sdk/actions/index.ts](../../sdk/actions/index.ts) | `import { createMockHost } from './index.ts';` |
| Exemplo executável | [sdk/actions/exemplo-agente.ts](../../sdk/actions/exemplo-agente.ts) | `npx vite-node sdk/actions/exemplo-agente.ts` |
| Validador de ação | [sdk/actions/validar.ts](../../sdk/actions/validar.ts) | `validarDefinicao(def)`, `idDeAcaoContribuida(pluginId, id)`, `permissaoExigida(group)` |
| Testes do contrato | `packages/action-api/src/*.test.ts` | `npx vitest run packages/action-api` |
| Canal MCP (bridge + cenários) | `tools/hestia-mcp/**`, `tests/mcp/**` | `npx vitest run tests/mcp`; correr o bridge: `npx vite-node tools/hestia-mcp/src/main.ts` |
