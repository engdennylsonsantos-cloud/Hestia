# Assistente (exemplo de IA) — consumindo ações do host

Exemplo de **suplemento de script** que transforma `sala 4x5` em quatro paredes **sem nenhuma IA real**. Ele existe
para provar o fluxo de ação + prévia ponta a ponta:

1. o comando da faixa **Assistente: descrever...** abre o diálogo `pedido`;
2. o handler `interpretar` lê o nível e o tipo padrão com `ctx.model.read()` e chama **quatro vezes**
   `ctx.actions.run('parede.criar', { a, b, levelId, typeId, height })` — a geometria e a validação da parede ficam
   com o host;
3. os comandos devolvidos por cada chamada são **concatenados** e voltam como
   `{ proposal: { label, commands, note } }`;
4. o Hestia **ensaia** o lote numa cópia do projeto, mostra a prévia e só aplica depois do clique em **Aplicar**, como
   **um** passo de Desfazer.

O suplemento nunca chama `ctx.model.apply` nem aplica nada sozinho. Se a frase não casar com a regra fixa (largura x
profundidade em metros, de 0,5 a 100), ele devolve uma mensagem comum e nenhuma prévia aparece.

## Permissões e fluxo

| Permissão | Por quê |
|---|---|
| `model.read` | Ler níveis e tipos de parede do projeto (e é a dependência de `actions.*`). |
| `actions.model` | Executar a ação do host `parede.criar` (grupo `model`). |
| `ui.commands` / `ui.ribbon` | Publicar o comando e o botão da faixa. |
| `ui.dialogs` | Abrir o diálogo declarativo `pedido`. |

O usuário concede o subconjunto na instalação/ativação. Sem `actions.model`, a primeira chamada a `parede.criar`
falha com `PermissionDeniedError`; sem `model.read`, o `ctx.model` e o `ctx.actions` nem aparecem. Toda porta do host é
assíncrona — por isso os `await`.

## Como um plugin real ligaria um modelo de linguagem

Rede (`net.fetch`) ainda não está habilitada para suplementos. Na prática, um plugin de IA real seria um **processo
externo** pareado: ele fala com o modelo e devolve a proposta ao Hestia. A única peça a trocar aqui é
`interpretarFrase`: no lugar da regra fixa, montar o pedido, chamar o modelo e converter a resposta em chamadas de
ações da lista branca (`parede.criar`, `parede.editar`, ...). A resposta do modelo é dado **não confiável**: o registro
de ações e o ensaio do host revalidam tudo. A prévia, o Aplicar e o Desfazer continuam sendo do Hestia.

## Empacotar

```
npm run suplementos:empacotar -- plugins-exemplo/assistente-ia
```

Saída: `plugins-exemplo/dist/assistente-ia.hestiapkg`.
