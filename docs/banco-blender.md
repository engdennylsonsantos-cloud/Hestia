# Banco de Comparação Hestia × Blender Cycles (0.2.8)

Suíte sintética e reproduzível para medir a distância visual e fotométrica entre o renderizador **Hestia** e o **Blender Cycles** como referência fisicamente baseada, sem depender de exportador de projeto.

## 1. Visão geral

Cada cena de teste é descrita em um único arquivo JSON neutro (`tests/render/blender-bench/scenes/*.json`, esquema `blender-bench/1.0`):

1. **Montador Hestia** ([`crates/render/render-service/examples/blender_bench/`](../crates/render/render-service/examples/blender_bench/main.rs)): lê o JSON, gera as malhas primitivas direto em memória (`SceneSnapshot`), calibra atmosfera/luzes/câmera/AgX, renderiza a captura no `FrameGraph` e grava `hestia.png` + `hestia.meta.json`.
2. **Montador Blender Cycles** ([`scripts/render-blender/render_blender.py`](../scripts/render-blender/render_blender.py)): lê o mesmo JSON via `blender -b --factory-startup --python`, cria primitivas e materiais *Principled BSDF*, ajusta unidades equivalentes no Cycles e grava `blender.png` + `blender.meta.json`.
3. **Preparador de texturas CC0** ([`scripts/render-blender/preparar_texturas.py`](../scripts/render-blender/preparar_texturas.py)): converte os `.webp` de `apps/web/public/texturas-basicas/` para `.png` e gera mapas OpenGL faltantes de tijolo de forma determinística.
4. **Comparador e relatório** ([`scripts/render-blender/compare.mjs`](../scripts/render-blender/compare.mjs)): compara os pares de imagens, gera trípticos (`Hestia | Blender | Diferença ΔE`), mede luminância, `ΔE2000`, `SSIM` e tempo, atribui nota de `0` a `10` por aspecto e ranqueia *"Onde o Hestia está mais longe do Cycles"* em HTML autocontido.

---

## 2. Como rodar

> Execute apenas fora de outros processos pesados (GPU do Hestia sempre com o aplicativo fechado) e use uma pasta de saída fora do worktree de código quando não quiser gerar artefatos temporários dentro do repositório (ex.: `/tmp/banco-blender`).

### Passo 1 — Preparar as texturas CC0 em PNG

```bash
python3 scripts/render-blender/preparar_texturas.py \
  --src apps/web/public/texturas-basicas \
  --out /tmp/banco-blender/textures
```

### Passo 2 — Renderizar as cenas no Hestia

```bash
cargo run --release -p render-service --example blender_bench -- \
  --scenes tests/render/blender-bench/scenes \
  --out /tmp/banco-blender \
  --tex-dir /tmp/banco-blender/textures
```

Use `--only 01,06` para rodar apenas cenas específicas durante diagnóstico.

### Passo 3 — Renderizar as mesmas cenas no Blender Cycles

```bash
blender -b --factory-startup --python scripts/render-blender/render_blender.py -- \
  --scenes tests/render/blender-bench/scenes \
  --out /tmp/banco-blender \
  --tex-dir /tmp/banco-blender/textures \
  --device CPU
```

Em máquinas com GPU compatível no Cycles, troque `--device CPU` por `OPTIX`, `CUDA` ou `HIP`.

### Passo 4 — Comparar e gerar o relatório HTML

```bash
node scripts/render-blender/compare.mjs \
  --scenes tests/render/blender-bench/scenes \
  --out /tmp/banco-blender \
  --strict
```

Saídas geradas em `/tmp/banco-blender/`:
- `relatorio.html`: relatório visual completo com KPIs globais, tabela de prioridades e trípticos embutidos.
- `resumo.json`: métricas numéricas e notas para rastreamento histórico.
- `<id>/comparacao.png` e `<id>/diferenca.png`: imagem lado a lado e mapa de calor `ΔE2000`.

---

## 3. Formato neutro JSON (`blender-bench/1.0`)

Esquema formal em [`tests/render/blender-bench/schema.json`](../tests/render/blender-bench/schema.json).

- **Sistema de coordenadas**: destro, **Z-up** em metros (`+X` leste, `+Y` norte, `+Z` cima).
- **Primitivas** (`box`, `plane`, `sphere`, `cylinder`):
  - Dimensões canônicas antes de `scale`:
    - `box`: cubo unitário `[-0,5, +0,5]³` (`1 × 1 × 1 m`).
    - `plane`: quadrado unitário `[-0,5, +0,5]²` em `z = 0`, normal `+Z`.
    - `sphere`: esfera de diâmetro `1,0 m` (`r = 0,5 m`).
    - `cylinder`: cilindro de diâmetro `1,0 m` e altura `1,0 m` (`z ∈ [-0,5, +0,5]`).
  - Ordem de rotação: Euler `XYZ` em graus (`Rz · Ry · Rx`), aplicada após `scale`.
- **Materiais PBR**:
  - `color` (`#rrggbb` sRGB), `roughness` (`0..1`), `metallic` (`0..1`), `transmission` (`0..1`), `ior` (`1..3`, padrão `1,5`), `opacity` opcional (`0..1` para alpha blend do raster), `emission` (`{ color, intensity }`), `texture` (`cc0` ou caminhos explícitos `color`/`normal`/`roughness`, `scaleMeters`, `rotationDeg`, `normalScale`, `uvSource`).
- **Luzes**:
  - `point`: `position`, `color`, `intensityCd` (candela), `range`.
  - `spot`: `position`, `direction`, `color`, `intensityCd` (candela), `innerConeDeg`, `outerConeDeg` (aberturas totais), `range`, `visibleLamp`, `lampRadius`.
  - `area`: `position`, `direction`, `up`, `width`, `height`, `color`, `luminanceCdM2` (cd/m²), `visibleLamp`.
- **Céu e sol** (`sky`):
  - `mode`: `"none"`, `"uniform"` ou `"physical"`.
  - `sun`: `direction` (vetor da cena **em direção ao sol**), `illuminanceLux` (lx), `angularDiameterDeg` (padrão `0,533°`), `fogDensity`, `fogHeight`.
- **Câmera e render**:
  - `camera`: `position`, `target`, `up`, `fovYDeg` (FOV vertical), `near`, `far`, `exposureEv`, `bloom`.
  - `render`: `width`, `height`, `samplesHestia`, `samplesCycles`, `tonemapping` (`"agx"` ou `"aces"`).

---

## 4. Equivalências fotométricas e de cor

O Hestia trabalha em unidades lineares escaladas internamente no raster pela constante `LIGHT_TO_RASTER_SCALE = 7.5e-5` (onde um sol de ~100 000 lx corresponde a `sun_color ≈ 2,4` na convenção `E / π`):

| Grandeza | Entrada JSON | Hestia | Blender Cycles | Equivalência / Observação |
|---|---|---|---|---|
| **Exposição manual** | `exposureEv` | `mult = 1 / (1,2 · 2^EV)` (`[-5, +5]`) | `view_settings.exposure = -EV - log2(1,2)` | Ambos aplicam exatamente `L * mult` em HDR linear antes do AgX. |
| **Tonemapping** | `"agx"` | `ToneCurve::Agx`, `ColorLook::Neutral` | `view_transform = 'AgX'`, `look = 'None'` | Mesma família AgX (Troy Sobotka) nos dois lados. |
| **Sol** | `illuminanceLux` (lx) | `sun.intensity * lighting.sunIntensity = lx / 100_000` | `SUN.energy = lx * 7.5e-5` | Área da direção é resolvida no Hestia via equinócio (`solar_position`) até `< 0,05°`. |
| **Luz pontual** | `intensityCd` (cd) | `LightKind::Point` em `cd` (shader × `7.5e-5`) | `POINT.energy = 4π * cd * 7.5e-5` (W) | Fluxo isotrópico total `Φ = 4π · I`. |
| **Luz spot** | `intensityCd` (cd), cones totais | `LightKind::Spot` em `cd`, `cos(cone/2)` | `SPOT.energy = 4π * cd * 7.5e-5`, `spot_size = outerCone`, `spot_blend = 1 - inner/outer` | Atenuação angular suave entre cone interno e externo. |
| **Área retangular** | `luminanceCdM2` (cd/m²), `W × H` | `LightKind::Area` em `cd/m²` (integral LTC/poligonal × `7.5e-5`) | `AREA (RECTANGLE)` `energy = π * W * H * cd/m² * 7.5e-5` | Fluxo lambertiano total `Φ = π · A · L`. |
| **Rugosidade** | `roughness` (`0..1`) | `gloss = 1 - roughness` | `Roughness = roughness` | Mapeamento perceptual direto (`α = r²`). |
| **Normal map** | `*_NormalGL.png` | `NormalConvention::Gl`, `ColorSpace::Linear` | `Non-Color` -> `NormalMap (Tangent)` | Ambos assumem canal `+Y` para cima (OpenGL). |
| **Noite vs sem céu** | `sky.mode = "none"` | `timeOfDay = 12.0` com `sun/sky = 0` | Fundo `#000000`, força `0` | Evita `LIGHT_NIGHT_BOOST = 120` no Hestia, preservando `7.5e-5` puro. |

---

## 5. Catálogo das 9 cenas sintéticas

1. **`01-cornell-box`** (`gi`): luz indireta DDGI × path tracing completo e sangramento de cor vermelho/verde.
2. **`02-esferas-rugosidade`** (`roughness_specular`): fileiras `roughness = 0..1` em metal e dielétrico, avaliando especular GGX e reflexo de ambiente.
3. **`03-vidro-agua`** (`glass_refraction`): esfera de vidro claro, placa verde e lâmina d'água (`IOR 1,52` e `1,333`) sobre padrão de alto contraste.
4. **`04-sol-cubo-ao`** (`shadows_ao`): sombra solar (disco `0,533°`), chapa inclinada, cilindro e oclusão de contato no piso.
5. **`05-sala-dia-janela`** (`interior_day`): interior fechado iluminado apenas por sol entrando pela janela sul, mancha de sol e teto indireto.
6. **`06-sala-noite-spots`** (`night_artificial`): 3 spots com cones `20/35`, `35/60`, `50/80` + área retangular + difusores e halo.
7. **`07-exterior-ceu`** (`exterior_sky`): horizonte, gradiente atmosférico, sol baixo a `20°` e névoa com blocos a `6 m`, `18 m` e `45 m`.
8. **`08-texturas-relevo`** (`normal_maps`): painéis com `Wood051`, `Bricks051` e `Tiles074` em luz rasante a `14°`.
9. **`09-emissivo-led`** (`emissive`): fita de LED quente, painel difusor frio, barra ciano e cilindros sob bloom sutil.

---

## 6. Métricas, nota por aspecto e prioridade

Para cada par `(hestia.png, blender.png)`:
- **`|ΔLum|` média e viés**: diferença absoluta média de luminância BT.709 (sRGB e linear) e sinal (`+` mais claro / `-` mais escuro que o Cycles).
- **`ΔE2000` (médio, P95, máximo)**: diferença perceptual CIEDE2000 em Lab D65; gera também o mapa de calor `0..10`.
- **`SSIM (Y)`**: similaridade estrutural gaussiana `11×11` no canal `Y`.
- **Tempos**: duração em ms de cada renderizador e razão de velocidade (`Cycles / Hestia`).

Nota composta (`0..10`):
- `45%` SSIM normalizado + `35%` penalidade por `ΔE médio` + `20%` penalidade por `|ΔLum| média`.
- As cenas são ordenadas da **menor nota para a maior** no ranking *"Onde o Hestia está mais longe do Cycles"*.

---

## 7. Limitações conhecidas e diferenças arquiteturais esperadas

- **Refração e cáusticas (`03-vidro-agua`)**: no modo padrão raster/híbrido, o Hestia usa passe de transparência em tela + SSR (`AlphaMode::Blend`), sem refração multi-rebote física nem sombras cáusticas coloridas reais como o Cycles.
- **GI multi-rebote (`01-cornell-box`, `05-sala-dia-janela`)**: o Hestia usa DDGI em grade de sondas em captura raster enquanto o Cycles integra múltiplos rebotes por caminho completo (diferenças esperadas em cantos profundos e intensidade de *color bleeding*).
- **Sombras de áreas e reflexos em emissivos (`06-sala-noite-spots`, `09-emissivo-led`)**: emissivos no GBuffer iluminam diretamente + bloom sem emitir raios de luz indireta reais na cena vizinha (exceto quando representados por luzes analíticas); luzes de área usam integral poligonal analítica sem sombra local completa nas fichas base.
- **Céu físico (`07-exterior-ceu`)**: o modelo Bruneton do Hestia e o Nishita do Cycles compartilham atmosfera física, porém a calibração absoluta de irradiância do céu (`0.085` no Background do Cycles) pode exigir ajuste fino empírico após a primeira bateria comparativa.
- **Selo de cena sem nuvens/terreno sintético**: para isolar cada aspecto, o montador Hestia desliga o plano infinito de terreno (`GroundMode::None`), nuvens e raios volumétricos nas cenas do banco.

---

## 8. Execução de referência e calibração (Blender 4.5.17 LTS)

- **Ambiente de referência**: Blender `4.5.17 LTS` (`CPU`, 128 amostras integrais em todas as 9 cenas, 9–41 s/cena) vs Hestia GPU (`--release`, 16 amostras, 249–644 ms/cena). Nenhuma cena excedeu ~10 min; todas rodaram sem redução de amostras.
- **Calibração fotométrica mantida**: as equivalências da §4 resultaram em viés médio de luminância próximo de zero nas cenas de iluminação direta/interna sem céu aberto (`-0,9%` em `06-sala-noite-spots`, `+0,9%` em `09-emissivo-led`, `+1,1%` em `08-texturas-relevo`, `+1,2%` em `01-cornell-box`, `+1,4%` em `03-vidro-agua`, `-1,6%` em `04-sol-cubo-ao`, `+3,6%` em `02-esferas-rugosidade`). Como não houve viés global uniforme em todas as cenas, nenhum fator extra de exposição foi aplicado.
- **Ajustes de paridade dos montadores**:
  - **Névoa em domínio finito no Cycles** (`render_blender.py`): `ShaderNodeVolumeScatter` foi colocado em um domínio finito (`bench.fog_domain`), pois ligá-lo ao `World` infinito atenuava raios de sol/céu a zero em `07-exterior-ceu`.
  - **Alinhamento de UVs em `box`/`plane`**: alinhadas as projeções por face do cubo no Cycles e a convenção vertical top-down (`v = 0` no topo em WebGPU) em `primitives.rs`.
  - **`visibleLamp` em áreas**: `visible_camera` do objeto `AREA` no Cycles passa a seguir `visibleLamp` do JSON (`01` e `06`).
- **Principais lacunas observadas (média global `8,04/10`)**: `07-exterior-ceu` (`6,99`, céu físico Bruneton/horizonte/névoa vs Nishita), `03-vidro-agua` (`7,19`, refração multi-rebote e sombras cáusticas no vidro/água) e `05-sala-dia-janela` (`7,49`, vazamento de luz na junta parede-teto e IBL/horizonte pela janela).
