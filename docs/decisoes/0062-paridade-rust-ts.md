# 0062 — Paridade Rust x TypeScript: cada divergência, o motor certo e a correção

Data: 2026-12-09. Decisão do dono: corrigir o motor errado, não afrouxar a tolerância. Os testes de paridade (`tests/kernel-b1.wasm.test.ts`,
`tests/kernel-b3.wasm.test.ts`, `tests/kernel-invariantes-rust.wasm.test.ts`) reprovavam 11 casos antes desta decisão. Em cada caso abaixo:
a entrada mínima, o que cada motor devolve, qual está certo (com a prova) e a correção. Nenhuma tolerância foi mudada.

## Caso A — áreas com 4 a 6e-6 m² de diferença no `{cm}` das camadas (B1, sementes 5, 6, 9 e 11)

- **Entrada mínima.** Anel do perímetro de acabamento (papel 2) de um pavimento da semente 5, deslocado 10 cm para dentro pelo término `{cm}`:
  `(12,117; 8) (12,0475; 8) (12,0475; 12,111) (-0,121; 12,111) (-0,121; -0,121) (12,121; -0,121)`.
- **TS (Clipper).** Vértice do canto de baixo em `(12,020951; -0,021)`. **Rust (antes).** `(12,020950; -0,021)`. A diferença de 1 µm numa aresta de 8 m dá
  a diferença de 3,96e-6 m² do teste; as sementes 6, 9 e 11 têm o mesmo vértice com o mesmo tipo de desvio (4,06e-6 e 6,09e-6 m²).
- **Quem está certo: o TS.** O cruzamento exato da aresta `(12,121; -0,121)-(12,117; 8)` deslocada 0,1 m com `y = -0,021` é
  `x = 12,0209507328518...` m (cálculo à mão, em precisão de 50 dígitos), que arredonda ao micrômetro mais próximo em `12,020951`. O Rust ficava a
  0,73 µm do exato, o TS a 0,27 µm.
- **Causa.** O porte do `ClipperOffset` (`offset_clipper`) gera, no canto côncavo, os pontos `[ponta da aresta k, vértice, ponta da aresta j]`, e o cruzamento
  das pontas só nasce na união final. O Clipper arredonda esse cruzamento ao inteiro mais próximo do cruzamento exato; o `i_overlay` na grade de 1 µm
  divide a mesma aresta em passos sucessivos e acumula arredondamento (confirmado: as entradas inteiras da união eram idênticas às do Clipper).
- **Correção (Rust).** `offset_clipper` roda a união numa grade 1000 vezes mais fina (as coordenadas de entrada, inteiras em µm, continuam exatas) e devolve
  cada vértice ao µm mais próximo (`arredonda_clipper`); o anel que passar a tocar a si mesmo é dividido por `poligono_simples`. Teste:
  `ops::offset_clipper_arredonda_o_cruzamento_ao_micrometro_mais_proximo`.

## Caso B — número de partes de piso diferente (B3, semente 2, pavimento 0, piso 3, camada 0: 1 parte no Rust, 2 no TS)

- **Entrada mínima.** O piso 3 (caixa x 5,84 a 10,34, y 0,48910917 a 2,246879) e a parede 32, camada 2 (núcleo, prioridade 1, que vence o piso de prioridade 4), faixa 2
  (x 9,909 a 10,099, y 0,365 a 0,48910917, a partir de z = 0,113339). A parede só ENCOSTA na borda de baixo do piso (sobreposição de área zero).
- **TS.** A grade de 1e-7 do TS leva o fim da parede a `y = 0,4891092`, 3e-8 m além da borda do piso (`0,48910917`): as caixas "se sobrepõem", a parede entra como
  vencedora e a faixa de cota se divide em `[0,02; 0,113339]` e `[0,113339; 0,12]`, com o MESMO polígono nas duas. **Rust.** O `i_overlay` deixa a mesma parede em
  `y = 0,4891091695` (meio nanômetro abaixo do piso, 1,9e-10 m de folga): as caixas não se tocam, a parede não é candidata e a faixa fica inteira (`[0,02; 0,12]`).
- **Quem está certo: nenhum dos dois, o critério é que dependia do ruído.** A região é a mesma nas duas faixas de cota, e o sólido é o mesmo. O pré-filtro de caixas aceitava
  o contato (fronteira inclusiva) mas o decidia pela última casa do arredondamento: ±3e-8 m (TS) ou ±2e-10 m (Rust) viravam "toca" ou "não toca". Em contatos exatos
  os dois motores já dividiam igual (por isso o resto da suíte passava).
- **Correção (os dois motores).** O pré-filtro passa a ter folga de 1 µm: caixas que se encostam a menos de 1 µm contam como se tocassem (`BOX_PAD` em
  `packages/engine/src/junctionPlanar.ts`, `PAD_DA_CAIXA` em `crates/geom-wasm/src/b3.rs`). O resultado não depende mais do ruído abaixo da grade de 1 µm; contatos
  exatos e sobreposições reais ficam como estavam. Teste: `b3::testes::contato_a_menos_de_1_micrometro_conta_como_toque_e_nao_depende_do_ruido_da_grade`.
  (Uma primeira tentativa, fundir faixas vizinhas de polígono igual no TS, foi revertida: o Rust divide faixas iguais em todos os outros casos e a fusão quebrava 26 testes.)

## Caso C — camada de parede com erro de 4 cm (B3, semente 4, pavimento 1, parede 104, camada 2: 0,0399 m² a mais no Rust em z de 5,61 a 6,06)

- **Entrada mínima.** Parede de 3,376 m com perfil de topo `(0; 2,8) (1,5; 3,4) (3,5; 2,5)` e base em 2,85 m. O Rust representa o topo inclinado como uma faixa
  única `y` de 2,2007 a 3,8 (`[5,2; 6,2]`); o TS a divide em `y = 3,534` (onde o topo cruza 5,6 m) e achata o trecho final em 5,6.
- **Divergência.** Em z = 5,6125 o comparador media 0,0399 m² (= 0,15 x 0,266, a faixa `y` de 3,534 a 3,8 x espessura 0,15 m) só no Rust.
- **Quem está certo: os dois.** Pelo contrato (`slopedBandPieces`, `junctionLevel.ts`), as partes de uma faixa de topo inclinado são fatias da ENVOLVENTE de cota;
  quem consome as converte na peça real, onde só existe material em que o topo passa de `z`. Conferência à mão: o topo em `y = 3,7` (t = 3,11) vale
  `2,85 + 3,4 - 0,9 x (3,11 - 1,5) / 2 = 5,53 m`, abaixo de 5,6125, então NÃO há material ali; a fatia do Rust, tomada como região real, o inventava. A região real
  (fatia cortada pelo plano do topo) é igual nos dois motores.
- **Correção (comparador).** `regiaoFinalDaCamada` (`packages/engine/src/kernelComparaB3.ts`) passa a cortar a parte de uma faixa inclinada pela região da própria faixa na
  altura `z` (`regiaoNaAltura`), como o consumidor faz. Faixa plana continua comparada pela parte inteira. Não há tolerância nova.

## Caso D — furo fora do anel (invariante I3, semente 4, piso 6, camada 1)

- **Entrada mínima.** Contorno triangular `(7,130313; 6,581254) (7,879; 6,410368) (7,879; 7,146459) (7,878997; 7,146461) (7,130313; 6,581257)` com furo manual
  quadrado `(7,42..7,58; 6,42..6,58)`: a aresta de baixo do furo (`y = 6,42`) fica abaixo da aresta inclinada do contorno (em `x = 7,5` o contorno começa em `y = 6,497`).
- **TS e Rust (antes).** Sem nenhum furo de escada na caixa, os dois devolviam o polígono cru, com o furo atravessando o anel externo (a área "contorno menos furo"
  desconta a parte do furo que está fora do contorno; o teste existente de Rust afirmava esse comportamento como paridade).
- **Quem está certo: nenhum.** O polígono é "contorno MENOS furos" (é assim que o `polygon-clipping` e o `i_overlay` o leem, e os dois já o refazem quando há booleana);
  a região real é o contorno com um entalhe, não o contorno furado por fora.
- **Correção (os dois).** Rust: `cortar_furos` (`b1.rs`) refaz o polígono como `contorno - furos` quando `furo_sai_do_contorno` acusa o furo fora (grade de 1 nm, encostar
  na borda vale como dentro); polígonos válidos saem bit a bit como entravam. TS: `cutStairOpenings` chama `holesInsideContour` (`stairOpenings.ts`) com o mesmo critério. O teste
  de Rust `furo_manual_que_passa_do_contorno_nao_vira_regiao_a_mais` tinha a asserção de "área do polígono cru" (3,0); passou a 3,5 (4 menos 0,5 de furo dentro do contorno).
  Era a afirmação do defeito, não um requisito.

## Efeito colateral nos agregados

`kernel-b1.wasm.test.ts` reprovava também em "cobertura" (`vinculados com circuito fechado: 86 > 100`) e "propriedades do Rust" (área líquida de elemento -8,6 m²): os dois
saem das sementes que abortavam no meio (a soma da cobertura só roda depois que a semente passa) e do caso D (furo fora do anel, área líquida negativa).
