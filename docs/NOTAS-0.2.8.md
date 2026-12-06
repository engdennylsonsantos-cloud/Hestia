# Hestia 0.2.8: notas de versão

A 0.2.8 traz de volta o render, agora com imagem final em blocos e redução de ruído, e corrige a colocação de guarda-corpos e paredes nos níveis, deixando as propriedades deles mais parecidas com as do Revit.

## Guarda-corpo

- **No nível certo.** O guarda-corpo agora nasce e fica no nível em que foi desenhado. Antes, em pavimentos acima do térreo, ele ia parar no chão do térreo e sumia das plantas.
- **Trocar de nível.** Mudar o nível de um guarda-corpo leva a geometria junto, e guarda-corpos de escadas e rampas acompanham quando a escada muda de nível.
- **Painel com nível e cota base.** O painel de propriedades mostra o nível e a cota base do guarda-corpo.
- **Tipo com a ferramenta ativa.** Com a ferramenta Guarda-corpo ativa, o painel já mostra o tipo e o botão Editar tipo.

## Paredes

- **Topo e base coerentes.** Uma parede não pode mais terminar na base ou abaixo dela. O programa recusa e avisa, em vez de criar uma parede de 1 cm.
- **Aviso em projetos antigos.** Paredes já existentes com o topo abaixo da base aparecem na lista de pendências do projeto.
- **Criação sem surpresas.** A paleta de criação não carrega mais o nível de topo de outra planta: ao trocar de planta, ela volta ao padrão, mostra só os níveis acima e sugere o nível de cima.
- **Painel no estilo do Revit.** Ao trocar o topo para "sem conexão", a parede mantém a altura real. Ao escolher um nível de topo, o deslocamento volta a zero, e o painel mostra a altura resultante.
- **Paredes empilhadas entre níveis.** Paredes no mesmo eixo que vão do térreo ao 2º e do 2º ao 3º são aceitas normalmente. O aviso de sobreposição agora considera a altura, também entre níveis diferentes.

## Portas e janelas em parede cortina

- **Tamanho certo.** Portas e janelas mantêm a largura e a altura do tipo, sem esticar até o painel. A sobra vira painel da cortina.
- **Ajustar grade como padrão.** A grade se ajusta à porta, e a travessa fica só sobre o vão.
- **Portas grandes e tipos compostos.** Portas maiores que a célula e tipos com bandeira ou laterais encaixam sem buracos.
- **Janelas com peitoril.** A janela respeita o peitoril do tipo e ganha painel embaixo.
- **Sem batente em dobro.** O montante da cortina serve de batente onde a porta encosta nele.
- **Seleção.** Clique na porta ou janela da cortina para selecionar só ela, com o painel próprio.
- **Quantitativos.** A área de vidro bate com o que aparece no 3D.

## Render

O render volta nesta versão, refeito para ficar fluido e estável.

- **Prévia em tempo real.** Prévia limpa, sem granulado, com céu, nuvens, sol, sombras e luz rebatida.
- **Imagem final em blocos.** A captura é feita em blocos, como no V-Ray, e aparece na tela enquanto avança, já com a cor e o brilho da imagem final. Dá para cancelar ou parar e salvar a qualquer momento.
- **Redução de ruído incluída.** O Intel Open Image Denoise vem dentro do app e fica sempre ligado na imagem final.
- **Níveis de qualidade.** Rascunho, Boa, Alta (padrão) e Máxima, com tempo estimado, no lugar da barra de amostras.
- **Interiores.** Ambientes fechados não escurecem mais ao abrir ou editar, e a prévia de ambiente iluminado só pelo céu fica igual à imagem final.
- **Bordas sem serrilhado.** Linhas verticais, horizontais e diagonais saem lisas.
- **Luminárias.** A luz sai na posição certa em qualquer pavimento.
- **Vídeo.** As listas do vídeo (suavização, transição, resolução e outras) não escolhem mais uma opção sozinhas ao abrir.
- **Mais estável.** Cancelar não trava mais. Se o renderizador não responder, o app avisa em vez de ficar parado em 0 %. O registro do render fica em `~/.local/share/com.hestiabim.app/logs/render.log`.

## Localização e norte

- **Norte e local únicos para o projeto.** A localização aceita coordenadas UTM e geográficas, com fuso automático.
- **Definir norte na planta.** A ferramenta "Definir norte" (sem atalho) e a Seta norte (VA no perfil simples, NA no perfil Revit). Girar a seta no desenho atualiza o norte.
- **Painel Sol.** Mostra a localização e tem o botão "Editar localização".

## Portas e janelas

- **Catálogo maior.** Portas e janelas novas, incluindo porta camarão de 6 folhas e porta colonial.
- **Correções.** Porta pivotante, grade das janelas coloniais e puxador da PC-06.
- **Aviso de conflito com paredes**, com a porta aberta e fechada.
- **Pavimentos superiores.** O caixilho das portas e janelas volta a aparecer na planta dos pavimentos acima do térreo (#62).

## Linhas de detalhe

- **Família com tipos.** A linha de detalhe ganhou tipos, como as outras famílias: escolha no painel e na paleta, e "Editar tipo" abre a janela com prévia. Vêm prontos Fina, Média, Grossa, Oculta, Eixo, Projeção acima, Demolir, Limite de lote e Medida.
- **Aparência por tipo.** Peso (que acompanha a escala), cor e padrão: contínua, tracejada, traço-ponto, pontilhada e oculta.
- **Comprimento na linha.** O tipo pode mostrar o comprimento em cima da linha, girando junto e atualizando ao editar, com altura, fonte, unidade, casas, prefixo, sufixo e afastamento configuráveis. Funciona em arcos e sai na impressão e no PDF.

## Criador de móveis

- **Painel de medidas organizado.** Largura, altura e profundidade com as medidas prontas legíveis embaixo de cada campo.

## Telhados

- **União de telhados limpa.** Telhados unidos com inclinações e alturas diferentes não deixam mais faixas aparecendo por baixo do telhado principal.
- **Planta de cobertura completa.** Espigões, rincões e cumeeiras aparecem inteiros, cada água tem a sua seta de caimento, e a cota da cumeeira usa o símbolo de cota de nível. O triângulo solto nas empenas saiu da vista pronta.

## Agradecimentos

O README agora agradece ao projeto OpenSKP, usado na importação de arquivos do SketchUp.
