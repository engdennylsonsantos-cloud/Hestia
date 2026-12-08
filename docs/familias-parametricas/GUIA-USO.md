# Guia de uso: hidráulica, elétrica e incêndio, do zero

Este guia é para quem está começando. Ele vira a ajuda do programa (Ajuda ▸ Guia de uso). Cada item numerado é um passo: o programa mostra a barra "Próximo passo" com o mesmo caminho.

Avisos que valem para tudo:
- Os números que o programa usa (alturas, diâmetros, distâncias, tabelas) são valores típicos de mercado. Confira com o responsável técnico antes de usar no projeto. Todos aparecem em Gerenciar ▸ Notas de projeto e você pode mudá-los.
- O programa NÃO sugere onde colocar tomadas, interruptores, luminárias nem outros pontos elétricos: você coloca todos. Ele só confere o que você fez.
- O Quadro de cargas mostra uma SUGESTÃO de condutor, disjuntor e queda de tensão. É um cálculo básico para residência simples e precisa de conferência de responsável técnico. A hidráulica não tem dimensionamento.

## Casa térrea

### Antes de começar
1. Desenhe as paredes e as portas da casa (aba Arquitetura).
2. Crie um Espaço (ambiente) em cada cômodo e dê o nome: banheiro, cozinha, área de serviço, quarto, sala.
3. Abra Gerenciar ▸ Notas de projeto e dê uma olhada nas alturas e nos diâmetros padrão. Se precisar, mude um valor e, se quiser, marque "conferido" com o seu nome.

### Hidráulica
4. Vá em Sistemas ▸ Hidráulica e clique em Planta de Hidrossanitário. Você passa a ver só a hidráulica, com a arquitetura esmaecida.
5. Clique em Aparelho sanitário, abra a aba Kits, escolha Banheiro social e clique dentro do ambiente do banheiro. Entram o vaso, o lavatório e o chuveiro, já com as saídas de água e esgoto na altura certa.
6. Repita com o kit Cozinha com pia na cozinha e com o kit Área de serviço (tanque e máquina de lavar roupa).
7. Em Aparelho sanitário, grupo Reservatório e prumadas, coloque a Prumada de água fria e a Prumada de esgoto perto do banheiro (e a Coluna de ventilação, se o projeto pedir).
8. Selecione cada aparelho e clique em Ligar todas as portas. O programa liga cada saída à prumada do mesmo sistema e mostra um resumo do que ligou e do que ficou sem destino.
9. Se faltar algum trecho, use a ferramenta Ligar: clique em uma porta e depois na outra. A tecla Tab troca o caminho.
10. Clique em Verificar rede. A rede deve ficar sem pontas abertas.
11. Quer trocar uma peça por outra? Clique com o botão direito na peça e escolha Trocar por, e o programa mostra só as peças compatíveis.

### Elétrica
12. Vá em Sistemas ▸ Elétrico e clique em Planta de Elétrico.
13. Clique em Ponto elétrico, escolha Tomada e clique na parede onde você quer cada tomada. A caixa entra sozinha, na altura da nota de projeto. Faça o mesmo com Interruptor, Tomada de uso específico (chuveiro, ar-condicionado) e pontos de TV e dados. As luminárias entram pelo botão Luminária.
14. Se você clicar com um interruptor perto de uma tomada, os dois entram na mesma caixa, mesmo que depois fiquem em circuitos diferentes.
15. Clique em Quadro de distribuição e clique na parede onde ele vai ficar.
16. Abra Circuitos. Selecione as luminárias de um grupo e clique em Novo circuito com a seleção, tipo Iluminação. Faça o mesmo para as tomadas (tipo uso geral) e para o chuveiro (tipo uso específico). Se preferir, escolha o circuito e clique nos pontos para pintá-los.
17. Clique em Ligar todos os circuitos ao quadro. O programa traça os eletrodutos pelo caminho mais curto e mostra o comprimento de cada circuito.
18. Use a ferramenta Interruptor para dizer qual interruptor comanda quais luminárias: clique no interruptor, depois em cada luminária e aperte Enter.
19. Abra Conferir elétrica e resolva os avisos: ponto sem caixa, eletroduto com circuitos demais, circuito sem quadro. Os limites são notas de projeto que você pode mudar.
20. Abra Gerenciar ▸ Quadro de cargas. Para cada circuito você vê a potência, o comprimento do traçado e a SUGESTÃO de condutor, disjuntor e queda de tensão. Clique na linha para ver a conta. Você pode escolher outro valor à mão; o programa só avisa se ficar fora do limite. Em Tabelas de cálculo você ajusta as tabelas.

### Prevenção de incêndio
21. Vá em Sistemas ▸ Incêndio e clique em Preparar projeto de incêndio. O programa cria a planta do pavimento só com o sistema de incêndio.
22. Clique em Extintor, escolha o tipo e clique onde quer cada um. Depois clique em Mostrar cobertura: verde é o que o extintor alcança andando, vermelho é o que ficou de fora. Coloque a placa de extintor perto de cada um.
23. Para alarme, coloque você mesmo o acionador manual, a central, os detectores e os blocos de emergência (o programa não escolhe o lugar). Crie os circuitos de alarme e de emergência em Circuitos. Clique em Conferir alarme e emergência.
24. Se o projeto pede hidrante ou chuveiros automáticos, coloque o abrigo de hidrante e ligue-o com Ligar todas as portas, ou use Grade no ambiente para os chuveiros automáticos.
25. Use Rota de fuga: clique no ponto mais distante e depois na porta de saída. O programa mede o percurso e avisa se passa do limite. Clique em Sugerir placas para ver as placas de saída e as setas; aperte Enter para aceitar.

### Para terminar
26. Confira a barra Próximo passo: ela mostra o que ainda falta.
27. Exporte o IFC (Arquivo ▸ Exportar): os sistemas, os circuitos e as conexões vão junto.
28. Salve o projeto.

## Sobrado

### Pavimento térreo
1. Faça no térreo tudo o que a casa térrea pede (passos de hidráulica, elétrica e incêndio), até o Verificar rede e o Conferir elétrica.

### Pavimento superior
2. Crie o pavimento superior (aba Arquitetura ▸ Nível) e desenhe as paredes, portas, escada e os ambientes.
3. Coloque as prumadas no mesmo lugar dos dois pavimentos: uma prumada de água fria, de esgoto e de ventilação em cada pavimento, uma em cima da outra.
4. No banheiro de cima, use o kit Banheiro de suíte ou Banheiro social. Clique em Ligar todas as portas em cada aparelho: eles ligam na prumada do próprio pavimento.
5. Na elétrica, coloque os pontos do pavimento superior com Ponto elétrico, como no térreo. Crie os circuitos em Circuitos (um circuito pode ter pontos só de um pavimento).
6. Coloque uma caixa de passagem no pavimento superior e ligue-a ao quadro do térreo com um eletroduto de subida, usando a ferramenta Ligar na vista 3D. Depois use Ligar todos os circuitos ao quadro.
7. Use Planta de Hidrossanitário, Planta de Elétrico e Planta de Incêndio em cada pavimento para ver só o que interessa.
8. No incêndio, coloque extintores em cada pavimento. Desenhe uma Rota de fuga em cada pavimento: no superior até a escada, no térreo até a porta de saída.
9. Abra Conferir elétrica e o Quadro de cargas, resolva os avisos e confira o dimensionamento sugerido com o responsável técnico.
10. Exporte o IFC e salve o projeto.
