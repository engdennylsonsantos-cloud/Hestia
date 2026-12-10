# Tarefa: refazer a ferramenta "Região preenchida" do Hestia (issue #68)

Você é o responsável por esta tarefa do começo ao fim. O Hestia é um app BIM (web e desktop) em TypeScript, monorepo com `packages/model`, `geom`, `engine`, `tools`, `render`, `io` e `apps/web`. Repositório local: `d:\Programas\Hestia`.

## Como trabalhar

- **O computador tem pouca memória (7,5 GB no total, muitas vezes menos de 1 GB livre) e não pode travar.** Isto vale mais que a pressa: no máximo um subagente executando código por vez (subagentes que só leem o código podem ser dois); nunca rode testes, typecheck, build ou servidor de dev ao mesmo tempo; durante o trabalho, rode só os testes dos arquivos afetados, com `npx vitest run <arquivo> --no-file-parallelism`. A suíte, o typecheck e o build ficam para o fim, um de cada vez.
- Divida o trabalho e use subagentes. Use subagentes baratos em tarefas mecânicas (textos de tradução, testes repetitivos, buscas no código) e subagentes caros onde o erro custa caro (modelo de dados, conversão de projetos antigos, desenho das hachuras, revisão). Economia nunca pode reduzir a qualidade: revise o que cada subagente entregar.
- Crie um worktree próprio a partir da `main` (v0.2.8), no branch `feat/regiao-preenchida`. Outros agentes trabalham em paralelo no mesmo repositório, então não troque o branch de `d:\Programas\Hestia`.
- Commits locais são permitidos. **Não faça push, merge, release nem comente em issues.**
- O comportamento abaixo já foi decidido pelo dono do projeto. Se aparecer uma decisão de fluxo ou de interface que não está aqui, **pare e pergunte**. Detalhes internos de implementação são seus.

## Situação atual

A Região preenchida é só um polígono com uma cor ou uma máscara.

- Ferramenta: `packages/tools/src/detailRegionTool.ts` (id `filledRegion`).
- Modelo: `DetailRegion { id, boundary, color?, mask? }` em `packages/model/src/types.ts`; comandos `add/update/removeDetailRegion` em `packages/model/src/annotations.ts`.
- Desenho em planta: `packages/render/src/plan/notes.ts`.
- Propriedades: `apps/web/src/ui/AnnotationProps.tsx`.
- Exportação: `packages/io/src/dxfNotes.ts`, `dxfSectionNotes.ts`, `apps/web/src/editor/dxfAreaPlan.ts`.
- Existe em planta de piso, planta de disciplina, planta de área e corte/elevação. Tudo isso precisa continuar funcionando.

## O que reaproveitar

- Modo de perímetro (piso, laje, forro, telhado): `packages/tools/src/perimeter*.ts` e `apps/web/src/ui/perimeter/`. Ele já tem a galeria de formas, os comandos de modificar e as aberturas (contornos internos viram furos). Hoje `SketchTarget` é `'roof' | 'floor' | 'slab' | 'ceiling'`.
- Botão "Editar perímetro": ação `editPerimeter` em `apps/web/src/ui/ribbon/actions.ts` (ícone `editperimeter`), painel `PERIMETRO` em `ribbon/context.ts`, menu de contexto em `ui/perimeter/perimeterEditavel.ts`. Hoje só aceita elementos de `project.elements`; a região é anotação de vista e vai precisar de adaptação.
- Famílias e "Editar tipo": `apps/web/src/ui/dialogs/LineStylesDialog.tsx`, `dialogs/familia/`, `packages/model/src/lineStyles.ts`.
- Hachuras: `packages/render/src/plan/hatch.ts`, `hatchDefs.ts`, `packages/render/src/sheet/hatch.ts`.

## Comportamento a implementar

### 1. Desenho
- A ferramenta abre o modo de perímetro, igual ao piso: caixa de formas (linha, retângulo, polígono inscrito e circunscrito, círculo, arcos, concordância, elipse), comandos de modificar, concluir e cancelar.
- Formas automáticas: face de parede, por perímetro, por ambiente.
- Abertura: um contorno fechado dentro de outro vira furo, como no piso. Caso de uso real: um gramado que contorna o prédio (lote por fora, prédio "por perímetro" como abertura).
- Em corte e elevação funcionam as formas de desenho; as automáticas são só em planta.

### 2. Seleção e edição
- Ao selecionar uma região, aparece a aba **Modificar** com o painel **Perímetro** e o botão **Editar perímetro**, com o **mesmo ícone** e o mesmo comportamento de pisos e telhados.
- O menu de contexto também oferece "Editar perímetro".
- Duplo clique reabre o contorno.

### 3. Tipos (família), com "Editar tipo" e prévia

| Grupo | Configurações |
|---|---|
| Identificação | Nome; duplicar, renomear, excluir |
| Hachura | Padrão, cor, espaçamento (mm no papel), ângulo, espessura da linha |
| Fundo | Cor ou transparente, opacidade |
| Contorno | Um dos Estilos de linha do projeto, ou sem contorno |
| Rótulo | Nada, nome, área ou ambos; altura do texto |

Tipos que já vêm prontos: Sólida, Máscara, Concreto, Terra, Aterro, Grama, Madeira, Vidro, Areia, Brita, Diagonal, Cruzada, Horizontal, Vertical.

### 4. Propriedades de cada região
- Tipo.
- Posição: **na frente** (padrão) ou **atrás** do modelo.
- Área, somente leitura, descontando os furos.

Cor e hachura pertencem ao tipo: editar o tipo atualiza todas as regiões dele.

### 5. Regras
- Regiões antigas são convertidas sozinhas e mantêm a aparência: cada cor usada vira um tipo; as com máscara viram "Máscara".
- Excluir um tipo em uso obriga a escolher o substituto. O último tipo não pode ser excluído.
- Resultado igual na tela, na prancha, no PDF e no DXF.
- Textos novos nos sete idiomas: pt, en, es, de, fr, it, pl.
- Fora do escopo: 3D, tabela de quantitativos, importação de hachuras `.pat`.

## Cuidados técnicos

- **Não altere `SCHEMA_VERSION`.** A `main` está em 33 e os branches da 0.2.9, ainda não integrados, já usam 36 e 37. Acrescente campos opcionais e faça a conversão das regiões antigas na leitura, de forma que rodar duas vezes não mude nada. Se isso for impossível, pare e pergunte.
- Espaçamento e ângulo configuráveis mexem no código que desenha todas as hachuras (shader, canvas, software e folha), inclusive as dos materiais. As hachuras dos materiais precisam sair exatamente como hoje.

## Etapas

Faça em ordem e só avance com a anterior testada:
1. Modelo, tipos, comandos e conversão das regiões antigas.
2. Desenho por perímetro, aberturas, seleção, aba Modificar e edição.
3. Hachuras novas, diálogo "Editar tipo" e exportação.

## Como verificar

No PowerShell, o Node precisa de mais memória neste projeto:

```
$env:NODE_OPTIONS="--max-old-space-size=8192"
npm run lint
npm run typecheck
npm run test:rapido
npm run build
```

Cada comportamento novo precisa de teste. Teste também no app (`npm run dev`): desenhar uma região com furo, editar o perímetro, editar um tipo e conferir a prancha.

## Entrega

Ao terminar, responda com: o que foi feito em cada etapa, o resultado real de cada comando de verificação (inclusive falhas), o que não foi testado e as dúvidas em aberto.
