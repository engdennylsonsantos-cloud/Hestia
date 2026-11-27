# W62 — captura com cara de foto (acumulação refinada)

**Estado:** implementado em CPU (sem GPU nesta frente). **Ficha:** W62 (2026-11-27). **Prévia:** inalterada
bit a bit nos caminhos estocásticos (`sample`/`capture = None` mantêm o comportamento anterior).

## O que a captura faz agora, por amostra

| Efeito | Antes | Captura W62 |
|---|---|---|
| Jitter de projeção | Halton 1..8, já por amostra | sem mudança |
| SSR | semente = `rt_frame`, 1 raio/pixel, 64 passos | semente = `noise_seed(amostra)`, **4 raios** glossy/pixel, **96 passos**, resolução cheia |
| Volumétrico (`params.w`) | contador de quadros | `volumetric_seed(amostra)` |
| Sombra RT do sol | `rt_frame = amostra + 1` | mantém, e o eixo do cone usa a direção amostrada no disco solar |
| AO (GTAO) | padrão 4×4 fixo | rotação da fatia = `amostra + 1` (rotação áurea no shader) |
| Sol | direção única | **disco solar** (raio angular 4,65 mrad) amostrado por R2; céu/IBL/DDGI continuam no sol central |
| DDGI | 128 raios/sonda × 8 passadas | **256 raios/sonda** × 8 passadas (2 048 raios estratificados/sonda) |

Decisão registrada (regra 13 da ficha): o **termo de GI em espaço de tela** não entrou. O módulo `gi_link`
(F5.1/F5.4) existe, mas não está ligado ao grafo e somá-lo por cima do DDGI contaria GI indireto duas vezes;
ligá-lo exigiria uma máscara de cantos e ordenação nova no grafo — não é barato nem desta ficha. O ganho de
cantos vem do DDGI com o dobro de raios e do AO em resolução cheia (já modulando a irradiância do DDGI).

## Sementes (literais, índice 0-based)

- `noise_seed(n) = (n + 1) · 0x9E3779B1` em `u32`:
  `[2654435761, 1013904226, 3668339987, 2027808452, …]`
- `ao_rotation(n) = n + 1`: `[1, 2, 3, 4, …]`
- `volumetric_seed(n) = noise_seed(n) mod 64`: `[49, 34, 19, 4, …]`
- disco solar: R2 com `u1 = fract(0,5 + 0,7548777·(n+1))`, `u2 = fract(0,5 + 0,5698403·(n+1))`,
  `r = 0,00465·√u1`, `φ = 2π·u2`.

Nada usa tempo, `HashMap` ou aleatoriedade real: a mesma cena/settings/amostras refaz a mesma sequência e o
mesmo arquivo (o teste sintético de `job::still` compara os bytes de duas execuções).

## O que conferir na GPU (janela do coordenador)

1. **Imagem de 256 amostras** (`output.samples = 256`, preset `capture`) de um interior com canto fechado,
   janela e piso semibrilhante: limpa, **sem granulado** visível a 100 %; comparar com a de 16 amostras.
2. **SSR**: reflexo em piso/espelho sem “sal e pimenta”; rugosidade média (0,2–0,5) sem faiscar e sem perder
   o contato no chão. Custo: 4 raios/pixel na captura (só still).
3. **Penumbra do sol**: beiral/portal com borda de sombra suave e estável na média; sem degradê em faixas
   (a direção central continua valendo para céu e IBL, então o gradiente do céu não deve tremer).
4. **AO**: cantos sem mancha de 4×4; com 16+ amostras a média deve ficar lisa.
5. **Determinismo**: duas capturas iguais → mesmo `hash` do PNG; reabrir o app e repetir → mesmo `hash`.
6. **Custo**: medir o preparo do DDGI (256 raios/sonda) separado das amostras; se estourar o orçamento do
   still, voltar a 128 raios (uma constante em `params.rs`).

## Conta de energia (rodada 2)

A captura só pode ganhar **limpeza** (`1/√N`), nunca brilho. Cada efeito estocástico entra na média
como uma amostra não-enviesada do mesmo valor convergido; o acumulador é uma média aritmética pura
(`Accumulator::add` + `average`, `((Σ·2 + N) / (2N))`, viés ≤ ½ LSB). A conta por efeito:

| Efeito | Estimador por amostra | Média de N amostras |
|---|---|---|
| SSR multi-raio | `refl_rgb·weight = (1/R)·Σ sampled_k·conf_k` (erros = 0); `weight = (1/R)·Σ conf_k` | mesmo valor limpo; `R=1` é o caminho da prévia |
| Volumétrico | `params.w = noise_seed(n) mod 64`; jitter do IGN uniforme | 64 estados cobertos 1× cada (média 31,5 = centro) ⇒ integral |
| AO (GTAO) | rotação da fatia = `fract(base + (n+1)·φ)` | rotação não muda a integral de visibilidade do disco |
| Sombra RT / raios de sol | `rt_frame = n+1`, direção no disco solar | mesma visibilidade e mesma radiância (o sol é delta de cor constante) |
| DDGI | `Σ rad·w / Σ w` (média ponderada) por sonda | independente do número de raios (128 → 256 só reduz variância) |
| Exposição | `frozen_ev` da 1ª amostra (inalterado) | o mesmo EV em todas as amostras |

**Bug corrigido na rodada 2:** o SSR da captura usava `max(conf_k)` como confiança do pixel. Com 4
raios, um único acerto entre quatro trocava o IBL inteiro (peso 1 em vez de 0,25) e lavava reflexos;
agora usa `Σ conf_k / R`, que é o estimador não-enviesado (teste
`ssr_cpu::multi_raio_resolve_pela_media_de_todos_os_raios`, símbolo `resolve_ssr_rays`). O compositor
continua subtraindo `old_spec·weight` e somando `refl_rgb·weight` (identidade quando o reflexo é
igual ao IBL, teste `compositor_substitui_o_ibl_sem_somar_energia`). No interior do `diag_luzes` os
materiais têm gloss 0,15–0,25 ⇒ roughness 0,75–0,85 > `SSR_MAX_ROUGHNESS` (0,54), então o SSR nem
roda ali; a lavagem daquele caso não vem dele (ver medição abaixo).

**Medição na mesma build** (`diag_luzes`, `~/hestia-tools/diag-w62.log`, 960×540, RX 580):
`gi_interior_on` = **172,8/255**, `gi_interior_capture` = **174,3/255** ⇒ **+0,87 %**, dentro do portão
de ±5 %. O valor 113/255 citado é do `diag-gi-r2.log` de 26/11, **antes** da W58 (raios de sol
volumétricos); a prévia de hoje, na mesma build, também mede 172,8 — o brilho absoluto do interior vem
do volumétrico da W58 (presente na prévia e na captura), não da acumulação da W62. No exterior o mesmo
diag sobe só ~6 % (`h12`: 169,4 → 179,8), coerente com o fator ao ar livre `0,15`; o interior usa a
densidade cheia (`VOLUMETRIC_DENSITY_DEFAULT`), por isso o salto. O portão CPU
`job::still::media_da_captura_fica_a_cinco_por_cento_da_previa_convergida` fixa ±5 %.

## Testes CPU desta frente

- `capture_refine::tests::{sementes_por_amostra_sao_literais, disco_solar_fica_dentro_do_raio_e_varia, direcao_do_sol_da_amostra_zero_e_literal, sequencia_e_deterministica, jitter_volumetrico_percorre_os_64_estados_sem_vies, rotacao_do_ao_cobre_as_fatias_sem_alterar_o_padrao_da_previa, disco_solar_nao_escala_a_radiancia_e_a_media_fica_no_centro}`
- `job::still::tests::{captura_refinada_e_deterministica_e_a_sequencia_de_sementes_e_literal, media_da_captura_fica_a_cinco_por_cento_da_previa_convergida}`
- `ssr_cpu::tests::{multi_raio_resolve_pela_media_de_todos_os_raios, confianca_do_multi_raio_e_a_media_e_nao_o_maximo, compositor_substitui_o_ibl_sem_somar_energia}`
- `ssr_naga` (uniform do SSR 288 B e os três shaders), `shader_validate` (AO com a rotação nova).
