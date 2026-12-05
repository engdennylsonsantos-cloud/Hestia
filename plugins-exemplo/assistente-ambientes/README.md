# Assistente de Ambientes — um diálogo que orquestra ações do host

Exemplo de **suplemento de script** que transforma um pedido simples (tipo, largura, profundidade e o que incluir) num
lote de ações do host. O suplemento não desenha geometria: ele só escolhe **onde** criar e chama as ações do Hestia.

## O que faz

1. O comando **Assistente: criar ambiente...** (faixa **Assistente**, na aba Suplementos) abre o diálogo `ambiente`.
2. O handler `criar` lê o nível e o tipo de parede padrão com `ctx.model.read()` e chama, nesta ordem:
   - `parede.criar` **quatro vezes**, fechando o retângulo a partir de `(0, 0)`, com altura `peDireito`;
   - `piso.criar`, `laje.criar` e/ou `forro.criar`, com o contorno do mesmo retângulo, conforme os bools;
   - `ambiente.criar`, com o contorno e o nome do tipo (Sala, Cozinha, Banheiro ou Escritório);
   - `abertura.criar` para a **porta na parede 1** e a **janela na parede 3**, ambas no centro (o `offset` é omitido);
   - `cotas.automaticas` no nível, por último.
3. Os comandos de cada chamada são **concatenados** e devolvidos como `{ proposal: { label, commands, note } }`.
4. O Hestia **ensaia** o lote numa cópia do projeto, mostra a prévia e só aplica depois do clique em **Aplicar**, como
   **um** passo de Desfazer.

O suplemento nunca chama `ctx.model.apply` nem aplica nada sozinho. Se qualquer ação falhar ou não devolver comandos, o
lote é abortado com uma mensagem que cita o **id da ação**.

## Dois caminhos, o mesmo construtor

- **Diálogo da faixa** — `criar(ctx, valores)` valida os valores do diálogo, monta o lote e devolve `{ proposal }` para a
  prévia obrigatória.
- **Ação contribuída** — o manifesto publica `ambiente.criar` no catálogo do host como
  `com.hestia.assistente:ambiente.criar` (grupo `model`, `mutates: true`). Outro agente ou suplemento a chama com
  `tipo`, `largura` e `profundidade` obrigatórios; o handler `ambiente(ctx, params)` devolve `{ commands }` e quem
  chamou segue o mesmo fluxo de ensaio → prévia → Aplicar.

O id `ambiente.criar` sem prefixo, usado dentro do script, é a ação **do host** (a mesma que o app usa); o id com
prefixo é a ação publicada por este suplemento. Não há recursão: o handler contribuído chama a ação do host de mesmo
nome-base, que tem outra definição no catálogo.

## Permissões

| Permissão | Por quê |
|---|---|
| `model.read` | Ler níveis, tipos de parede e tipos de abertura do projeto; dependência de `actions.*`. |
| `model.write` | O lote proposto é aplicado pelo host na prévia/Aplicar. |
| `actions.model` | Executar `parede.criar`, `piso.criar`, `laje.criar`, `forro.criar`, `ambiente.criar` e `abertura.criar`. |
| `actions.docs` | Executar `cotas.automaticas` (grupo `docs`). |
| `actions.project` | Reservada para o fluxo de projeto do assistente; não é chamada nesta versão. |
| `actions.contribute` | Publicar `ambiente.criar` no catálogo do host. |
| `ui.commands` / `ui.ribbon` | Publicar o comando e o botão da faixa. |
| `ui.dialogs` | Abrir o diálogo declarativo `ambiente`. |

O usuário concede um subconjunto na instalação/ativação. Sem `actions.model`, a primeira chamada a `parede.criar` falha
com `PermissionDeniedError`; sem `actions.docs`, o lote para em `cotas.automaticas` (e a mensagem cita a ação). Toda
porta do host é assíncrona — daí os `await`.

## Padrões do diálogo e da ação

| Campo | Diálogo | Ação contribuída |
|---|---|---|
| `tipo` | choice `sala`, `cozinha`, `banheiro`, `escritorio` (padrão `sala`) | obrigatório, mesmo enum |
| `largura` / `profundidade` | `length` de 0,5 a 20 m (padrões 4 e 5) | obrigatórios, 0,5 a 20 |
| `peDireito` | `length`, padrão 2,8 m | opcional, padrão 2,8 |
| `piso` / `laje` / `forro` | bool; padrões ligado / ligado / desligado | opcionais, mesmos padrões |
| `porta` / `janela` / `cotas` | bool; padrão ligado | opcionais, padrão ligado |

## Aberturas no mesmo lote

As quatro paredes e as aberturas nascem no mesmo lote. Como a parede ainda é só comando na prévia, o plugin passa
`hostWall` (`id`, `a`, `b`) para `abertura.criar`; o host calcula a geometria e o `addOpening` aponta para a parede que
entra no mesmo `apply`. `hostId` continua valendo para paredes já existentes no projeto.

## Empacotar e instalar

```
npm run suplementos:empacotar -- plugins-exemplo/assistente-ambientes
```

Saída: `plugins-exemplo/dist/assistente-ambientes.hestiapkg`. Para só validar o manifesto e os handlers citados:

```
npm run suplementos:empacotar -- --validar plugins-exemplo/assistente-ambientes
```

No Hestia, abra **Suplementos → Instalar pacote...**, escolha o `.hestiapkg`, confira as permissões pedidas e ative. O
botão aparece na aba **Suplementos** e o comando também fica na busca de comandos.
