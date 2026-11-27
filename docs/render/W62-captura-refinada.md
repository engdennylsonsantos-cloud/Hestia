# W62 — captura com cara de foto (acumulação refinada)

**Estado:** implementado em CPU (sem GPU nesta frente). **Ficha:** W62 (2026-11-27). **Prévia:** inalterada
bit a bit nos caminhos estocásticos (`sample`/`capture = None` mantêm o comportamento anterior), agora
com teste explícito de que nenhum parâmetro da prévia muda (rodada 3).

## Regra de ouro (rodada 3)

Toda a W62 vive atrás de `FrameOptions::capture: Option<u32>`. `None` é a prévia **e** os quadros de
preparo; `Some(índice)` é só a amostra da captura. Cada parâmetro novo é escolhido com
`capture.map_or(<literal da integração>, <função da amostra>)`, e os literais da prévia são
constantes testadas (`capture_refine::{PREVIEW_SSR_RAYS, PREVIEW_AO_ROTATION,
preview_volumetric_jitter}`, `ssr_cpu::ssr_rays_per_pixel(false) = 1`).

| Uniform / parâmetro | Prévia (`capture = None`) | Captura (`Some(n)`) |
|---|---|---|
| `FrameUniform.sun_dir` | `sky.sun_direction` cru (a da integração) | disco solar da amostra `n` |
| `RtShadowParams.sun_axis` | sol normalizado (o da integração) | disco solar a partir do normalizado |
| CSM (`build_shadow_frame`) | `sky.sun_direction` cru | direção amostrada no disco |
| Planar `sun_dir` | `sky.sun_direction` cru | direção amostrada no disco |
| Volumétrico `sun_dir`/`sun_up` | `sky.sun_direction` cru | direção amostrada no disco |
| Volumétrico `params.w` | `preview_volumetric_jitter(quadro)` = `quadro % 64` | `volumetric_seed(n)` |
| `SsrFrame.counts.w` (semente) | `rt_frame` no still / `self.ssr_frame` na prévia | `noise_seed(n)` |
| `SsrFrame.counts2.x` (raios) | `ssr_rays_per_pixel(false)` = **1** | **4** |
| `AoUniform.counts.w` (rotação) | `PREVIEW_AO_ROTATION` = **0** | `ao_rotation(n)` = `n + 1` |
| IBL (chave/bake) | sol normalizado | sol normalizado (não muda por amostra) |
| DDGI | tier da prévia | tier `Capture` (`prepare_capture_gi`) |
| Sky/clouds/DDGI direção | `sky.sun_direction` | `sky.sun_direction` (central) |

O shader do AO (W62) usa `var jitter = (pattern + 0,5) / 16; if (counts.w > 0) { … }`: com
`counts.w == 0` roda exatamente a expressão da integração. O SSR tem o ramo `rays <= 1` copiado
sem alteração do código da W51. Nada disso depende de tempo, `HashMap` ou aleatoriedade real.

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

0. **Base de comparação**: rodar `diag_luzes` **em `86bb86dc`** (a base da W62) e no ramo, na mesma
   máquina/build, e comparar `gi_interior_on` dos dois. Não usar o `diag-27.log` de 14:58 (é anterior
   à W58). O portão é: captura do ramo dentro de ±5 % da **prévia do ramo** e prévia do ramo igual à
   prévia da base (mesmos hashes de PNG, idealmente).
1. **Imagem de 256 amostras** (`output.samples = 256`, preset `capture`) de um interior com canto fechado,
   janela e piso semibrilhante: limpa, **sem granulado** visível a 100 %; comparar com a de 16 amostras.
   A média tem de ficar dentro de ±5 % da prévia do mesmo build (brilho, não só ruído).
2. **SSR**: reflexo em piso/espelho sem “sal e pimenta”; rugosidade média (0,2–0,5) sem faiscar e sem perder
   o contato no chão. Custo: 4 raios/pixel na captura (só still). O piso não pode ficar “branco chapado”
   (seria `max(conf)` de volta ou `weight` somado em dobro).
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
de ±5 %.

## Baseline correto (rodada 3) — por que 113 vs 172,8 não é regressão da W62

O 113/110 que a ficha cita é do `~/hestia-tools/diag-27.log`, gravado **14:58 de 27/11**; o merge da
W58 (`86bb86dc`, raios de sol volumétricos, `1bc3d782`) só entrou **16:57**. Ou seja, o log de
referência é **anterior** à base desta frente. Prova objetiva do que a W62 mudou na imagem:

- `~/hestia-ssd/w62-previa-referencia.png` e `~/hestia-ssd/w62-previa-clara-errada.png` são o
  **mesmo arquivo** (md5 `3f84b69fd13eaab23179bbc5319ab2dd`): a prévia do ramo não mudou.
- `~/hestia-ssd/w62-captura-estourada.png` tem a mesma estrutura da referência: médias por região
  dentro de **1 nível** e média linear (EOTF) **174,2** contra **172,9** da prévia (**+0,75 %**,
  dentro de ±5 %); a diferença pixel a pixel é ruído (média |Δ| ≈ 2,9/255).
- Ambos os casos de interior (GI ligada e desligada) sobem juntos 108,8 → 174,4/172,8, inclusive
  `gi_interior_off`; a W62 não toca GDGI/IBL/volumétrico fora de `capture = Some`, então o salto é da
  base (W58), não da acumulação.
- A prévia do `diag_luzes` (`run_frame` → `ExposureFrame::Preview` → `still = false`) tem
  `full_res = false`, logo `ssr_rays_per_pixel(false) = 1` e `counts2 = [1,0,0,0]`; o ramo multi-raio
  do shader nem executa.

**Portanto:** o portão de energia é *captura vs prévia da mesma build* (é o que a acumulação controla)
e ele fecha em +0,87 %. O número 110–113 só volta se a base do coordenador for anterior à W58; nesse
caso é preciso rodar o `diag_luzes` **em `86bb86dc`** e comparar com o ramo, não usar o log de 14:58.

## Testes CPU desta frente

- `capture_refine::tests::{sementes_por_amostra_sao_literais, previa_devolve_os_literais_da_integracao, disco_solar_fica_dentro_do_raio_e_varia, direcao_do_sol_da_amostra_zero_e_literal, sequencia_e_deterministica, jitter_volumetrico_percorre_os_64_estados_sem_vies, rotacao_do_ao_cobre_as_fatias_sem_alterar_o_padrao_da_previa, disco_solar_nao_escala_a_radiancia_e_a_media_fica_no_centro}`
- `job::still::tests::{captura_refinada_e_deterministica_e_a_sequencia_de_sementes_e_literal, media_da_captura_fica_a_cinco_por_cento_da_previa_convergida, acumulador_e_a_media_aritmetica_com_arredondamento_de_meio_lsb}`
- `ssr_cpu::tests::{raios_por_pixel_sao_um_na_previa_e_quatro_na_captura, multi_raio_resolve_pela_media_de_todos_os_raios, confianca_do_multi_raio_e_a_media_e_nao_o_maximo, compositor_substitui_o_ibl_sem_somar_energia}`
- `ssr_naga` (uniform do SSR 288 B e os três shaders), `shader_validate` (AO com a rotação nova).

Valores literais fixados: sementes `[2654435761, 1013904226, 3668339987, 2027808452]`; rotação do AO
`[1, 2, 3, 4]`; jitter do volumétrico `[49, 34, 19, 4]` (média de 64 = `31,5`); prévia do volumétrico
`[0, 1, 2, 3, 4, …, 63, 0]`; raios `1` na prévia e `4` na captura; média da captura sintética ≤
`105/255` com prévia `100/255`; acumulador `[0,1,2] → 1`, `[1,2] → 2`, `[255,254] → 255`.

