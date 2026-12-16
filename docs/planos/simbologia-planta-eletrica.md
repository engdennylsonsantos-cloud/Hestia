# Plano: simbologia de planta baixa (elétrica) e editor de símbolos

Status: **plano, nada implementado.** Escrito para ser retomado em outra sessão.
Base de código a considerar: branch `feat/mep-full-029` (0.2.9). A `main` (0.2.8) não tem MEP nem conjuntos de símbolos.

## 1. Objetivo

1. Representar em planta baixa os elementos do projeto elétrico (tomada, interruptor, luminária, quadro, eletroduto) com símbolos convencionais.
2. Os símbolos devem ser **editáveis** pelo usuário, para cada escritório ajustar o desenho.
3. Deve ser possível trocar de norma (Brasil, IEC, NEMA) trocando o conjunto de símbolos ativo.
4. Nada de ponta solta: o editor de símbolos tem de ter caixa de formas, snaps e comandos, e o usuário tem de saber onde é a origem do símbolo.

Ordem combinada com o dono: primeiro o lançamento do MEP (em andamento, com pendências), **depois** a representação em planta.

## 2. Referências encontradas

| Fonte | Uso | Observação |
|---|---|---|
| ABNT NBR 5444 (1989), símbolos gráficos para instalações elétricas prediais | Referência principal | **Cancelada em 11/2014**, sem substituta indicada. Texto oficial é pago. Avisar o usuário na interface. |
| Aula UFV "Normas e simbologia" (gesep.ufv.br), com tabelas de Cavalin e Crevelin, *Instalações elétricas prediais*, Érica, 14ª ed., 2006 | Leitura das tabelas | As tabelas são imagens do livro (direitos autorais). **Redesenhar, não copiar.** |
| ABNT NBR 6492:2021, documentação técnica de projetos arquitetônicos | Prancha: legenda, norte, escala, cota de nível, corte | **Não define simbologia elétrica.** |
| ABNT NBR 5261 (princípios de desenho de símbolos) e NBR 12520 (condutores e conexões) | Apoio | Só vi a ficha no catálogo; não li. |
| CadForum (cadforum.cz), Cadbull | Blocos CAD genéricos | Não garantidos como NBR 5444. Redistribuição proibida. Só inspiração. |
| IEC 60617, NEMA/ANSI, NBR 8160 (hidrossanitário) | Outras normas | **Não encontrei fonte pública.** Lacuna. |

Tabelas da NBR 5444 lidas nos slides: dutos e distribuição, quadros, interruptores, luminárias e tomadas.
Tomadas: baixa (300 mm), média (1.300 mm), alta (2.000 mm), de piso, antena, relógio.
Interruptores: simples de 1, 2 e 3 seções, paralelo, conjunto com tomada.
Luminárias: incandescente no teto (também embutida), arandela, fluorescente.
Quadros: terminal e geral, embutido e aparente, caixa de telefone, medidor.
Dutos: embutido em teto/parede, embutido no piso, telefone, campainha, condutores.
Cada símbolo traz regras de anotação: circuito entre traços, potência em VA ou W, letra do ponto de comando.

Pendente: interruptor intermediário, emergência, sensor e o capítulo de "uso da simbologia", que os slides não mostram. **Conferir com o PDF completo da norma, se o dono tiver.**

## 3. O que já existe no código (0.2.9, verificado por leitura)

- `Familia.simbolos`: símbolos de planta dentro da família, com fórmulas (L, A, P, hInst). Elétrica em `packages/model/src/familia/biblioteca/mepSimbolosEletrica.ts` (tomada, tomada dupla, interruptor, TV/dados, quadro, caixas, luminária de teto). Sanitária em `mepSimbolosSanitaria.ts`.
- Convenção dos dispositivos de parede: face traseira em `y = P`, projeção para o ambiente em `-Y`, centro em `L / 2`. O símbolo gira com a instância.
- **Conjuntos de símbolos** (`packages/model/src/conjuntosSimbolos.ts`): camada 2D independente da família. Um conjunto do escritório substitui o desenho de famílias específicas; as demais caem no fallback (por padrão o do programa). Escolha por projeto e por vista. Escala em mm de modelo ou de papel. Importar/exportar JSON (`hestia.conjunto-simbolos`, versão 1).
- Limites do conjunto: chave = **id da família**; medidas **literais**, sem fórmulas; primitivos só **linha, arco e texto**; no máximo 64 conjuntos, 256 desenhos, 256 primitivos por desenho.
- UI atual: `apps/web/src/ui/dialogs/conjuntosSimbolos/ConjuntosSimbolosPainel.tsx` (duplicar, importar, exportar, editar primitivos) e `apps/web/src/ui/familia/FamiliaSimboloTela.tsx` (tela 2D da família: clique cria primitivo, arrastar alça move ponto). Resolução no motor em `packages/engine/src/componentes/simbolosResolvidos.ts`.
- Não vi: snap, grade, zoom, rotação, espelhar, copiar, mover vários, caixa de formas.

## 4. Como a representação se comporta, por grupo de elemento

1. **Na face da parede** (tomada, interruptor, TV/dados, quadro embutido, caixa 4x2): barra de encosto na parede e haste para o ambiente. A rotação com a parede já vem do sistema local da família. O que muda o desenho é o **tipo de instalação**: altura (baixa/média/alta), embutido/aparente, uso específico (hachura). Não depende da orientação da parede.
2. **No teto** (ponto de luz, octogonal, spot): círculo no ponto. Variantes embutido (círculo duplo) e sobreposto. Fluorescente é retângulo e tem orientação.
3. **No piso** (tomada de piso): quadrado com triângulo.
4. **Linear** (eletroduto): não é símbolo pontual, é **estilo de linha**. Contínua para teto/parede, tracejada para piso, mais diâmetro e traços de condutor. Pertence à representação do tubo. **Verificar** se o app já controla isso.
5. **No vão ou dentro da parede** (campainha e interfone no batente, sensor de janela, motor de portão): **não verificado** se uma família pode ser hospedada numa abertura. Fase posterior.

## 5. Arquitetura proposta

- **Cada norma é um conjunto de símbolos.** "NBR 5444 (Brasil)", depois IEC e NEMA, e "Meu escritório" derivado de qualquer um. Trocar de norma = trocar o conjunto ativo do projeto ou da vista.
- **Símbolos primeiro, famílias depois.** Desenhar o conjunto inteiro, inclusive dos elementos que ainda não existem (interruptor de 2/3 teclas, intermediário, conjunto interruptor+tomada, tomada de piso, arandela, fluorescente, quadro de medição, emergência, sensor, campainha, ventilador). Os sem família ficam só no conjunto e numa **página de legenda**. As famílias entram depois, uma a uma, já apontando para o desenho. Evita código morto em famílias que ninguém usa.
- **Geração por código, edição por desenho.** Um script gera o JSON do conjunto com funções pequenas (`triangulo()`, `circuito()`, `encosto()`), garantindo coerência entre variantes. O usuário nunca vê código: abre o conjunto e edita visualmente.
- **Medidas em papel** para todos os símbolos (tamanho constante na prancha). O ponto de inserção é do modelo; o desenho é em mm de papel em torno dele. **Decisão do dono ainda pendente.**
- **Embutido no programa ou arquivo importável?** Embutido é mais fácil para o usuário e mistura dados de norma com o código. Importável é mais limpo e exige um passo a mais. **Decisão do dono pendente.**

## 6. Editor de símbolos

Tela dedicada, aberta a partir do conjunto ou da família. Regra do dono: durante a edição, **só o menu Modificar tem ferramentas ativas** (as ferramentas de criar elementos do projeto ficam desligadas; as de desenhar e modificar formas valem só dentro do editor). Interpretação a confirmar.

- **Caixa de formas:** linha, polilinha, arco, círculo, retângulo, polígono, texto, **preenchimento**. Círculo e polígono preenchido não existem no formato atual do conjunto (hoje só linha, arco e texto).
- **Snaps:** extremidade, ponto médio, centro, interseção, perpendicular, tangente, grade, polar (15° e 45°), **origem**.
- **Comandos:** mover, copiar, girar, espelhar, escalar, aparar, estender, deslocar, apagar. Cada ação é um comando com desfazer.
- **Entrada numérica** de comprimento e ângulo durante o desenho.
- **Propriedades:** coordenadas, espessura, tracejado, preenchimento.
- **Zoom e pan** livres, fundo com grade.

### Ponto de origem (para a seta não ficar deslocada)

1. A origem é **sempre visível**: cruz com círculo, cor própria, não apagável nem editável como forma.
2. **Eixos locais** X e Y saindo da origem e uma seta de "frente" (lado do ambiente). Para elementos de parede, uma **linha de parede** ao fundo.
3. A origem tem **snap**: qualquer ponto pode ser pregado nela.
4. **Alça para mover a origem**: reposiciona o símbolo inteiro em vez de refazer o desenho.
5. **Pré-visualização em contexto**: painel ao lado mostra o símbolo aplicado a uma parede ou teto.
6. **Avisos** se o símbolo ficar longe da origem ou do lado errado da parede.
7. A **âncora vem pré-definida pelo grupo** de elemento (parede: origem na face, frente = ambiente; teto/piso: centro; linear: direção). O usuário só confirma.
8. Símbolos com direção (seta da tomada, haste): marca-se a "frente" no editor e o símbolo **gira com o elemento**; o usuário não gira o desenho.

## 7. Fases

**Fase 0, verificações no código** (antes de qualquer implementação):
1. O conjunto aceita vários desenhos por família (por tipo ou parâmetro)? Senão, escolher entre uma família por variante e uma "chave de variante" no desenho.
2. Uma família pode ser hospedada numa abertura?
3. O estilo de linha e as anotações do eletroduto (diâmetro, traços de condutor) já existem?
4. Como entram as anotações que dependem do modelo (circuito entre traços, potência em VA)? O desenho do conjunto tem texto fixo; provavelmente é o mecanismo de etiquetas.
5. O editor de formas do modelo (linhas, snaps) pode ser reaproveitado no editor de símbolos?

**Fase 1, conjunto "NBR 5444 (referência)" por código:**
- Gerar o JSON com os símbolos das tabelas lidas, mais os dos elementos que ainda não têm família.
- Acrescentar o primitivo de **preenchimento** (aditivo, não muda `SCHEMA_VERSION`).
- Página de **legenda** automática na prancha.
- Aviso na interface de que a NBR 5444 está cancelada.
- Testes: cada desenho dentro dos limites do conjunto, importa e exporta sem perda, a legenda lista todos.

**Fase 2, anotações vinculadas:** circuito entre traços, potência, letra do comando, altura quando diferente da padrão, lidos dos dados do modelo.

**Fase 3, famílias que faltam**, uma a uma, apontando para o desenho do conjunto.

**Fase 4, editor de símbolos** (seção 6). É a maior: é uma ferramenta própria, bem maior que gerar um conjunto. Fica depois da Fase 1 para ser testado com símbolos reais.

**Fase 5, outras normas:** IEC 60617 e NEMA/ANSI, quando houver fonte pública. Altura padrão da tomada, tipo de tomada e idioma das anotações **não são só desenho**; precisam de tratamento à parte.

**Fase 6, hidrossanitário:** buscar fontes (catálogos Tigre, Krona e Amanco já têm acesso liberado na rede do ambiente). Sem fonte até agora.

## 8. Riscos e pontos em aberto

- **Direitos autorais:** redesenhar os símbolos, sem usar as imagens do livro. O texto da NBR 5444 é da ABNT.
- **Norma cancelada:** avisar o usuário.
- **Qualidade do 0.2.9:** várias branches de MEP têm commits marcados "sem testes rodados". Rodar a suíte de símbolos e famílias antes de integrar.
- **A branch `feat/mep-full-029` está 4.683 commits à frente da `main`.** Confirmar qual é a versão mais recente antes de implementar.
- **Fase 4 é grande** e pode ser dividida.
- **Pendências do lançamento elétrico** (ver `docs/planos/` quando registradas): 27 ligações sem caminho, 6 tubos cruzando vão de porta ou janela, 5 trechos expostos (0,71 m), 27 octogonais individuais para spot.
- **Bug do app já identificado:** `cotaHorizontal` (`packages/engine/src/eletrica/eletrodutoFacil.ts`) devolve cota absoluta enquanto as portas usam cota relativa ao nível, o que desloca o eletroduto em pavimentos acima do térreo.

## 9. Decisões pendentes do dono

1. Conjunto da NBR 5444 **embutido no programa** ou **arquivo importável**?
2. Medidas em **papel** para todos os símbolos?
3. A regra "só o menu Modificar tem ferramentas ativas" significa o que foi descrito na seção 6?
4. O editor completo pode ficar para a segunda etapa (Fase 4)?
5. O dono tem o PDF completo da NBR 5444 para conferir o que os slides não mostram?
