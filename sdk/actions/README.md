# Kit do autor de ações (`sdk/actions`)

Peças para escrever um plugin/agente do canal de IA **sem abrir o app**: o contrato congelado
([`packages/action-api`](../../packages/action-api/src/index.ts), **EXISTE**, com 33 testes), um exemplo executável
contra o mock e um validador de definições. Guia passo a passo: [docs/ia/09-guia-do-autor.md](../../docs/ia/09-guia-do-autor.md).
Referência de tipos e limites: [docs/ia/10-referencia-da-api.md](../../docs/ia/10-referencia-da-api.md).
Estado geral do canal (o que ainda é EM CONSTRUÇÃO): [docs/ia/PLANO.md](../../docs/ia/PLANO.md) e [ESTADO.md](../../docs/ia/ESTADO.md).

| Arquivo | O que é |
|---|---|
| [index.ts](index.ts) | Reexporta o contrato (`types`, `params`, `registry`, `session`, `capture`, `mock`) por caminho relativo — é a fonte da verdade, nada é reimplementado aqui |
| [exemplo-agente.ts](exemplo-agente.ts) | Tutorial executável: sessão → `describe` → `run` → prévia (`dryRun`) → `apply` → `undo` → captura → contribuir uma ação |
| [validar.ts](validar.ts) | `validarDefinicao(def)`, `problemasDoId(id)`, `idDeAcaoContribuida(pluginId, id)`, `permissaoExigida(group)`, `acaoValida(def)` — as regras do registro em texto português, sem executar `run` |

## Rodar o exemplo

```
npx vite-node sdk/actions/exemplo-agente.ts
```

Saída esperada (verificada; o `rev` sobe 1→2→3 e volta a 2 no desfazer, e o PNG vem 640x480 com base64 de 96 caracteres):

```
sessão: ses_1 — rev inicial: 1
nivel.criar exige actions.project — parâmetros: ["name","elevation"]
run devolveu ids: { id: 'lv_2' } e 1 comando(s)
ensaio: {"ok":true,"applied":0,"rev":1,"rehearsal":{"created":0,"changed":1,"deleted":0,"errors":[]}}
aplicado: {"ok":true,"applied":1,"rev":2,"rehearsal":{"created":0,"changed":1,"deleted":0,"errors":[]}}
parede aplicada: {"ok":true,"applied":1,"rev":3,"rehearsal":{"created":1,"changed":0,"deleted":0,"errors":[]}}
desfazer: {"ok":true,"rev":2}
captura: image/png 640x480 base64 com 96 caracteres
validação da minha ação: ok
minha ação rodou: {"niveis":0,"rev":1}
```

O contrato usa sintaxe TS que `node` puro não executa (classe com parâmetros `readonly`); por isso o runner é
`vite-node` (já no repositório) ou `tsx`. Fora do monorepo, copie `packages/action-api/src` e `sdk/actions`
**mantendo a layout relativa** (`sdk/actions/index.ts` aponta para `../../packages/action-api/src/index.ts`); a
publicação como pacote npm está **EM CONSTRUÇÃO**.

## Usar no seu plugin (script ou processo externo)

```ts
import { createMockHost, abrirSessao, createActionRegistry, type ActionDef } from '<caminho>/sdk/actions/index.ts';
import { validarDefinicao } from '<caminho>/sdk/actions/validar.ts';

const minha: ActionDef = {
  id: 'com.exemplo:cota',            // namespace <pluginId>:<id> obrigatório para contribuição
  group: 'docs',                     // → permissão actions.docs
  title: { pt: 'Cota rápida', en: 'Quick dimension' },
  headless: true,                    // sem diálogo; ação com diálogo não entra no registro
  mutates: false,                    // true exigiria model.write + prévia obrigatória
  run: (ctx) => ({ result: { rev: ctx.rev } }),
};

if (validarDefinicao(minha).length > 0) throw new Error(validarDefinicao(minha).join('; '));
const registro = createActionRegistry([minha]);
```

Em teste (vitest — o caminho abaixo parte de `tests/<alguma-pasta>/`; ajuste conforme a profundidade):

```ts
import { abrirSessao, createMockHost } from '../../sdk/actions/index.ts';
const host = createMockHost();
const { id, ctx } = abrirSessao(host, { name: 'teste' });
const saida = await host.registry.run('nivel.criar', { name: 'Cobertura', elevation: 6 }, ctx);
expect(host.apply(id, 'nível', saida.commands ?? [], { dryRun: true, baseRev: ctx.rev })).toMatchObject({ ok: true });
```

## Conferir sem o app

```
npx vitest run packages/action-api                          # testes do contrato (EXISTE)
npx tsc -p <tsconfig escopado: sdk/actions + action-api>    # tipos (o tsconfig da raiz estoura a RAM aqui)
npx eslint sdk/actions packages/action-api
```

As portas do suplemento script (`ctx.actions`, `ctx.session`, `ctx.capture` no Worker, `contributes.actions[]` no
manifesto) ainda **não existem** em `packages/plugin-api` — em construção (PLANO §6). O bridge MCP já existe
(`tools/hestia-mcp`) e roda este mesmo mock por stdio; no app, sessões e captura já nasceram atrás de `?agent=1`, com a
amarração final (G5) em curso. Não prometa no manifesto nem no README do seu plugin o que só funciona contra o mock.
