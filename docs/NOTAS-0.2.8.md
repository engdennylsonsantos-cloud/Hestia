# Hestia 0.2.8: notas de versão

A 0.2.8 corrige a colocação de guarda-corpos e paredes nos níveis e deixa as propriedades deles mais parecidas com as do Revit.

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

## Render em tempo real

O render em tempo real continua desligado nesta versão e chega na 0.2.9, refeito para ficar fluido e estável.
