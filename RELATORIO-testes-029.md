# Relatório das falhas antigas de teste da base 0.2.9

Pasta de trabalho: `/home/dennylson/hestia-ssd/g-testes-029` (ramo `feat/g-testes-029`, a partir de `feat/mep-full-029`).

---

## 1. Resumo das falhas

| # | Falha | Causa | O que foi feito | Commit |
|---|-------|-------|-----------------|--------|
| 1 | `crates/render/render-raster/tests/materials.rs` → `w9_cor_do_material_multiplica_a_textura_embutida` | **Regressão de código**: o commit `cba506b77` passou a zerar `gpu.color[0..3]` para `1.0` sempre que havia textura de cor (`MaterialEntry::with_textures` em `crates/render/render-raster/src/material.rs:609`), sem restringir ao mapeamento planar (`uvSource = world`). Isso apagou o multiplicador de cor das texturas embutidas (`uvSource = mesh`, `mapping[3] == 1.0`). | **Código corrigido** em `crates/render/render-raster/src/material.rs:609-617` (`if color.is_some() && self.gpu.mapping[3] < 0.5`). | `78f07a8c6` |
| 2 | `crates/render/render-raster/tests/pbr.rs` → `difusa_sem_brilho_residual_fica_dentro_de_mais_8_por_cento_da_f1` | **Teste velho**: o commit `a452f73a5` alterou a fórmula da névoa de distância em `crates/render/render-raster/src/shaders/screen.wgsl:1001-1002` (`far_d = max(distance - 40.0, 0.0); haze = 1.0 - exp(-far_d * 0.0012)`). A 60 m, o fator subiu de `0,930354` para `0,988143`, mas o teste manteve `lambert_f1 = 0.200761` calculado com a curva antiga. | **Teste velho, aguardando aprovação** (sem edição no teste). | — |
| 3 | `crates/render/render-raster/tests/pbr.rs` → `plano_ao_sol_a_pino_bate_o_espelho_de_ggx` | **Teste velho**: mesma mudança de névoa do commit `a452f73a5` (`screen.wgsl:1001-1002`). O esperado ficou em `0,22348` (`× 0,930354`) em vez de `0,23737` (`× 0,988143`); o valor na GPU foi `0,23742676` (erro de `0,02%`). | **Teste velho, aguardando aprovação** (sem edição no teste). | — |
| 4 | `crates/render/render-raster/tests/shadows.rs` → `caixa_projeta_sombra_no_piso_e_o_sol_fica_limpo_sem_sombra` | **Teste velho**: mesma mudança de névoa do commit `a452f73a5` (`screen.wgsl:1001-1002`). `sunlit_reference()` usa `0,93036` (`0,141967`) em vez de `0,988143` (`0,150784`; medido na GPU: `0,15075684`). | **Teste velho, aguardando aprovação** (sem edição no teste). | — |
| 5 | `packages/render/src/plan/ouroZoom.test.ts` (81 de 88 falham) | **Teste velho**: `ouroZoom.json` ficou anterior aos commits `415a391df` e `65e12eaa7` (marca de corte a 70% e texto de `2,1 mm` em `packages/model/src/sectionView.ts` / `packages/render/src/plan/sectionMarks.ts`) e `f616e16b2` (famílias de rótulo de ambiente por escala em `packages/model/src/annotationFamilies.ts` / `packages/render/src/plan/rooms.ts`). Todos os 81 cenários que falham contêm vista de corte; os 6 sem vista de corte e em 1:100 (`casa 2 quartos` e `forro`) passam. A invariância ao zoom segue intacta (`zoomSemRecriar.test.ts` 5/5 e `zoomImagem.test.ts` 31/31). | **Teste velho, aguardando aprovação** (sem edição no teste/ouro). | — |
| 6 | `apps/web/src/plugins/externalTools.test.ts` (1 falha) | **Teste velho**: o commit `04d4e0213` deu ações reais à aba `analisar` (`painelAnalisarSistemas()` em `apps/web/src/ui/ribbon/sistemas/analisar.ts`), moveu `verificarRede` de `sistemas` para `analisar` e colocou `catalogoMep` no menu `mais` (`split`) de `sis-hidraulica`. | **Teste velho, aguardando aprovação** (sem edição no teste). | — |
| 7 | `apps/web/src/plugins/sceneBiblioteca.test.ts` (6 falhas no total) | **Teste velho**: (a) commit `f8b7cc470` normalizou `hexDeCorLinear` pelo pico (`packages/model/src/luzParaCena.ts:91-95`), alterando o id do difusor em 2700 K de `~lum_ffed8e_18.00` para `~lum_ffb96e_18.00` (2 falhas); (b) commit `ba59b77fd` adicionou `rugosidade` explícita no catálogo único `packages/model/src/catalogoMateriaisUnico.ts`, passando o `gloss` no contrato de `0,75 × gloss` para `1 − rugosidade` (4 falhas). | **Teste velho, aguardando aprovação** (sem edição no teste). | — |
| 8 | `apps/web/src/plugins/sceneExport.pbr.test.ts` (1 falha) | **Teste velho**: mesma mudança do commit `ba59b77fd` (`packages/model/src/catalogoMateriaisUnico.ts:110`): `comp_corpo` passou a ter `rugosidade: 0.62`, levando o `gloss` no contrato de `0.1875` para `0.38`. | **Teste velho, aguardando aprovação** (sem edição no teste). | — |
| 9 | `apps/web/src/plugins/sceneOuro.test.ts` (2 falhas) | **Teste velho**: os JSONs congelados `cozinha.json` e `cozinha-sem-procedurais.json` ficaram anteriores à inclusão de `mat_agua` nos materiais padrão (`packages/model/src/defaults.ts`, commit `740a6259a`) e à sua óptica de absorção/ondulação (commits `39d85524e`, `5d75fbb47`, `8a126657c`). Nenhuma outra entidade, textura ou hash divergiu. | **Teste velho, aguardando aprovação** (sem edição no teste/ouro). | — |

---

## 2. Saída final dos comandos de teste e do `tsc`

### Rust (`render-raster`)

- **Testes unitários:**
  - Comando: `cd crates/render && CARGO_BUILD_JOBS=6 ~/hestia-tools/pesado.sh cargo test --no-fail-fast -p render-raster --lib`
  - Resultado: `test result: ok. 365 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 0.47s`
- **Testes de integração (`materials`, `pbr`, `shadows`):**
  - Comando: `cd crates/render && CARGO_BUILD_JOBS=6 ~/hestia-tools/pesado.sh cargo test --no-fail-fast -p render-raster --test materials --test pbr --test shadows`
  - `tests/materials.rs`: **`15 passed; 0 failed; 9 ignored`** (`w9_cor_do_material_multiplica_a_textura_embutida ... ok`)
  - `tests/pbr.rs`: **`4 passed; 2 failed`** (`difusa_sem_brilho_residual_fica_dentro_de_mais_8_por_cento_da_f1` e `plano_ao_sol_a_pino_bate_o_espelho_de_ggx`, ambos por névoa antiga)
  - `tests/shadows.rs`: **`3 passed; 1 failed`** (`caixa_projeta_sombra_no_piso_e_o_sol_fica_limpo_sem_sombra`, por névoa antiga)

### TypeScript (`vitest`)

- Comando: `CI=1 ~/hestia-tools/pesado.sh npx vitest run --pool=forks --poolOptions.forks.singleFork packages/render/src/plan/ouroZoom.test.ts apps/web/src/plugins/externalTools.test.ts apps/web/src/plugins/sceneBiblioteca.test.ts apps/web/src/plugins/sceneExport.pbr.test.ts apps/web/src/plugins/sceneOuro.test.ts`
- Resumo por arquivo (`Test Files 5 failed (5)`, `Tests 91 failed | 39 passed (130)`):
  - `apps/web/src/plugins/sceneBiblioteca.test.ts`: 15 testes (`9 passed | 6 failed`)
  - `apps/web/src/plugins/sceneExport.pbr.test.ts`: 18 testes (`17 passed | 1 failed`)
  - `apps/web/src/plugins/sceneOuro.test.ts`: 3 testes (`1 passed | 2 failed`)
  - `apps/web/src/plugins/externalTools.test.ts`: 6 testes (`5 passed | 1 failed`)
  - `packages/render/src/plan/ouroZoom.test.ts`: 88 testes (`7 passed | 81 failed`)
- Verificação complementar da invariância ao zoom:
  - Comando: `CI=1 ~/hestia-tools/pesado.sh npx vitest run --pool=forks --poolOptions.forks.singleFork packages/render/src/plan/zoomImagem.test.ts packages/render/src/plan/zoomSemRecriar.test.ts`
  - Resultado: `Test Files 2 passed (2)`, `Tests 36 passed (36)` (`zoomSemRecriar.test.ts` 5/5, `zoomImagem.test.ts` 31/31).

### Verificação de tipos (`tsc`)

- Comando: `NODE_OPTIONS=--max-old-space-size=6144 ~/hestia-tools/pesado.sh npx tsc -p tsconfig.json --noEmit`
- Resultado: **limpo** (código de saída `0`, sem diagnósticos).

*(Nota: a pasta `crates/render/target` criada durante a compilação dos testes Rust foi removida ao final para manter o worktree sem artefatos de build.)*

---

## 3. Propostas exatas para os testes velhos (aguardando aprovação)

### Item 2 — `crates/render/render-raster/tests/pbr.rs` (`difusa_sem_brilho_residual_fica_dentro_de_mais_8_por_cento_da_f1`)

- **Justificativa (prova):** o commit `a452f73a5` alterou a atenuação atmosférica em `crates/render/render-raster/src/shaders/screen.wgsl:1001-1002` de `haze = 1.0 - exp(-distance * 0.0025)` para `far_d = max(distance - 40.0, 0.0); haze = 1.0 - exp(-far_d * 0.0012)`. A `distance = 60 m`, o fator de transmissão passou de `1 - 0,5 * (1 - exp(-60 * 0,0025)) = 0,930354` para `1 - 0,5 * (1 - exp(-20 * 0,0012)) = 0,988143`. Com isso, `Lambert F1 = 0,2158 * 0,988143 = 0,213241`, e a razão real medida na GPU (`0,22314453 / 0,213241 = 1,0464`) permanece dentro de `[1,00; 1,08]`.
- **Arquivo e linhas:** `crates/render/render-raster/tests/pbr.rs`, linhas 525–543.
- **Antes:**
```rust
    // Mesma geometria do teste anterior, com r = 1 (α = 1): D = 1/π, V = 0,25, F = 0,04.
    // Lambert da F1 = 0,2158 × 0,930354 = 0,200761; PBR = (0,2158 + π·(1/π)·0,25·0,04) × 0,930354 = 0,210058.
...
    let lambert_f1 = 0.200761_f32;
```
- **Depois:**
```rust
    // Mesma geometria do teste anterior, com r = 1 (α = 1): D = 1/π, V = 0,25, F = 0,04.
    // Névoa a 60 m (far_d = 20 m): fator 1 − 0,5·(1 − e^(−20·0,0012)) = 0,988143.
    // Lambert da F1 = 0,2158 × 0,988143 = 0,213241; PBR = (0,2158 + π·(1/π)·0,25·0,04) × 0,988143 = 0,223123.
...
    let lambert_f1 = 0.213241_f32;
```

### Item 3 — `crates/render/render-raster/tests/pbr.rs` (`plano_ao_sol_a_pino_bate_o_espelho_de_ggx`)

- **Justificativa (prova):** mesma alteração de névoa do commit `a452f73a5` (`crates/render/render-raster/src/shaders/screen.wgsl:1001-1002`). `0,2402134 * 0,988143 = 0,237365` (medido na GPU: `0,23742676`, erro `0,02% <= 3%`).
- **Arquivo e linhas:** `crates/render/render-raster/tests/pbr.rs`, linhas 497 e 514.
- **Antes:**
```rust
    // Lo = sun·NdotL·(difusa + π·D·V·F) = 0,2158 + π·0,0077708 = 0,2402134; × névoa 0,930354 = 0,22348.
...
    let spec = 0.22348_f32;
```
- **Depois:**
```rust
    // Lo = sun·NdotL·(difusa + π·D·V·F) = 0,2158 + π·0,0077708 = 0,2402134; × névoa 0,988143 = 0,23737.
...
    let spec = 0.23737_f32;
```

### Item 4 — `crates/render/render-raster/tests/shadows.rs` (`caixa_projeta_sombra_no_piso_e_o_sol_fica_limpo_sem_sombra`)

- **Justificativa (prova):** mesma alteração de névoa do commit `a452f73a5` (`crates/render/render-raster/src/shaders/screen.wgsl:1001-1002`). Com o novo fator `0,988143`, a referência analítica é `0,2158 * sen(45°) * 0,988143 = 0,150784` (medido na GPU: `0,15075684`, diferença `2,7e-5 < 2e-3`).
- **Arquivo e linhas:** `crates/render/render-raster/tests/shadows.rs`, linhas 366–370 e 395.
- **Antes:**
```rust
/// Luminância do piso ao sol sem sombra: albedo linear 0,2158 × n·l (sen 45° = 0,70711) × o fator
/// da névoa de horizonte da F1 a 60 m (`1 − 0,5·(1 − e^(−60·0,0025))` = 0,93036). Literal à mão.
fn sunlit_reference() -> f32 {
    0.2158 * std::f32::consts::FRAC_1_SQRT_2 * 0.93036
}
```
e na linha 395:
```rust
    assert!((sunlit_off - sunlit_reference()).abs() < 2e-3, "luz ao sol {sunlit_off} ≠ 0,1526 de referência");
```
- **Depois:**
```rust
/// Luminância do piso ao sol sem sombra: albedo linear 0,2158 × n·l (sen 45° = 0,70711) × o fator
/// da névoa de horizonte a 60 m (`1 − 0,5·(1 − e^(−(60−40)·0,0012))` = 0,988143). Literal à mão.
fn sunlit_reference() -> f32 {
    0.2158 * std::f32::consts::FRAC_1_SQRT_2 * 0.988143
}
```
e na linha 395:
```rust
    assert!((sunlit_off - sunlit_reference()).abs() < 2e-3, "luz ao sol {sunlit_off} ≠ 0,1508 de referência");
```

### Item 5 — `packages/render/src/plan/ouroZoom.json` (`packages/render/src/plan/ouroZoom.test.ts`)

- **Justificativa (prova):** a referência `ouroZoom.json` foi gravada no commit `9ece39bc4` (10/12). Depois disso, dois ajustes intencionais mudaram os desenhos de corte e rótulos de ambiente na planta:
  1. Commits `415a391df` e `65e12eaa7` (14/12): marca de corte em planta reduzida para 70% do tamanho original e texto padrão em `2,1 mm` (`packages/model/src/sectionView.ts`, `packages/render/src/plan/sectionMarks.ts`).
  2. Commit `f616e16b2` (15/12): famílias de rótulo de ambiente com tamanho por escala (`packages/model/src/annotationFamilies.ts`, `packages/render/src/plan/rooms.ts`), afetando escalas diferentes de 1:100 (`completo 1:50`, `prédio`, etc.).
- **Mudança proposta em `packages/render/src/plan/ouroZoom.json` (linhas 2–37 e 44–88; as 6 chaves `casa_2_quartos-*` e `forro-*` permanecem inalteradas):**

| Chave | Valor antigo | Valor novo |
|---|---|---|
| `completo-12` | `6b83d26ad1f92` | `fa8208b56b085` |
| `completo-60` | `3dfd924a703ac` | `31d0b34bbd47a` |
| `completo-220` | `39ffc42db253f` | `64e6457c92a79` |
| `completo_escuro-12` | `1082871aa3b6ee` | `1720a72454f02c` |
| `completo_escuro-60` | `217134aec5643` | `55ccefe2a0fad` |
| `completo_escuro-220` | `5fb4b45e0c34e` | `1a71afcbd4d4f0` |
| `completo_linhas_finas-12` | `6b83d26ad1f92` | `fa8208b56b085` |
| `completo_linhas_finas-60` | `1bd81b5d5d5d58` | `1a8a0b56993cfa` |
| `completo_linhas_finas-220` | `8b4f6bf6118a8` | `15b02d0168558e` |
| `completo_fino-12` | `c778f752e1cdc` | `1ae28efbe45c5e` |
| `completo_fino-60` | `59aa60e27bb40` | `1af30d4de85966` |
| `completo_fino-220` | `138d56a958946e` | `1916a9e0ce7786` |
| `completo_grosseiro-12` | `609ac7be6a7` | `2bc32060b417` |
| `completo_grosseiro-60` | `1b7fa0186516ee` | `2dbb1639ca80c` |
| `completo_grosseiro-220` | `d4a8ee4976acb` | `1713f20bab460` |
| `completo_arame-12` | `131618af1af512` | `146ddc6f384693` |
| `completo_arame-60` | `179f81e598d8f4` | `1e0231e70b7a52` |
| `completo_arame-220` | `11922f095936d6` | `15c9fa3e6056d4` |
| `completo_1_50-12` | `1694a79341e8f9` | `119804e488cc98` |
| `completo_1_50-60` | `1745c4df0779be` | `75797edd8166a` |
| `completo_1_50-220` | `a05ea152c3243` | `fa1497c40c437` |
| `completo_1_200-12` | `10041de6980d9f` | `16e293c98013cf` |
| `completo_1_200-60` | `1443e4fd7cfffd` | `862051c55eac9` |
| `completo_1_200-220` | `3586c3f627db4` | `fe7f9254f832a` |
| `completo_topo_alto-12` | `e7a33861ea501` | `2a229929ef9a8` |
| `completo_topo_alto-60` | `722b7585ae425` | `8b396f218ddf3` |
| `completo_topo_alto-220` | `1219e253023703` | `df69d82009bd8` |
| `premium_t_rreo-12` | `4d49f39644341` | `aeaf899708fb4` |
| `premium_t_rreo-60` | `5a45d33346b3b` | `e7e40c630b619` |
| `premium_t_rreo-220` | `8eac5f2aebdcc` | `66bed6f2c5350` |
| `premium_superior-12` | `7ebfd205d0482` | `f9cd9d7ac6f8` |
| `premium_superior-60` | `19e3b5dbcfa2af` | `16e8818b9fa9de` |
| `premium_superior-220` | `de3e2325434fb` | `142d2262366934` |
| `pr_dio-12` | `fcca9c31a494f` | `140714285b843e` |
| `pr_dio-60` | `1287de770b734c` | `95d8652f26e49` |
| `pr_dio-220` | `1d3b20eb4f07fd` | `1b2c9ee6819173` |
| `sele_o_de_paredes_e_abertura-12` | `149ba8938ab90f` | `9d377e3afd2f8` |
| `sele_o_de_paredes_e_abertura-60` | `187c8a24da9dab` | `1656370f8fb5ed` |
| `sele_o_de_paredes_e_abertura-220` | `1463734b9a9213` | `1a65853bfb800d` |
| `sele_o_de_piso_laje_e_ambiente-12` | `ef6c94fc1e41` | `a5c9dacd14444` |
| `sele_o_de_piso_laje_e_ambiente-60` | `ab1532e03ca3b` | `62aa1113149d3` |
| `sele_o_de_piso_laje_e_ambiente-220` | `2eef7511dd774` | `bbb4cdc73b02b` |
| `sele_o_de_telhado_e_escadas-12` | `12f2f9f4eb4410` | `126a8b7ebd744a` |
| `sele_o_de_telhado_e_escadas-60` | `103b07d90abba2` | `167d799e664ab` |
| `sele_o_de_telhado_e_escadas-220` | `144dec657913f1` | `142c41aadbb46d` |
| `sele_o_de_cota_e_corte-12` | `197a122c3080e4` | `195ddbf85dcfd3` |
| `sele_o_de_cota_e_corte-60` | `1dbce8a581e57f` | `13a211137eedce` |
| `sele_o_de_cota_e_corte-220` | `1056087e9304ce` | `44fc2907554b` |
| `pr_via_da_ferramenta-12` | `8fc02dd5de5a0` | `6d39cf2d85e69` |
| `pr_via_da_ferramenta-60` | `9278256581eb9` | `1a02d48cd8533d` |
| `pr_via_da_ferramenta-220` | `1fcea76bb349fe` | `163e49fa06e11d` |
| `captura_endpoint-12` | `cf15a2e9d6ea2` | `16165978ed3719` |
| `captura_endpoint-60` | `f16859989257d` | `9d267066e8c14` |
| `captura_endpoint-220` | `5ea8900ea4069` | `e3f0141352ffe` |
| `captura_face-12` | `70adb3193cb57` | `14e0ec4169ae76` |
| `captura_face-60` | `9f2e7025002f5` | `dc52b4d30a761` |
| `captura_face-220` | `187b523309073` | `ab070a2fbfa1d` |
| `captura_core-12` | `6a2c60ad5f2ab` | `de677a8768116` |
| `captura_core-60` | `1b66cf1bcd5d17` | `24f8287289fa4` |
| `captura_core-220` | `1c25d2a08a0742` | `9f2d14135f16b` |
| `captura_midpoint-12` | `ebb78c9c613e7` | `1615f65ff63fb8` |
| `captura_midpoint-60` | `1072c793d645a9` | `f50907f98e7f8` |
| `captura_midpoint-220` | `1779635cb73622` | `181157201f88b7` |
| `captura_intersection-12` | `a2e0749595bf4` | `311af884c538d` |
| `captura_intersection-60` | `67a1fc03bc7c6` | `14a2b2ad54cd07` |
| `captura_intersection-220` | `2cc22877bba76` | `7b9f84629240` |
| `captura_perpendicular-12` | `1553a7d39593ec` | `e886b6b0f250e` |
| `captura_perpendicular-60` | `6640ad9792421` | `d559c32b272e9` |
| `captura_perpendicular-220` | `12674c1a37184e` | `d37f47c6d72b2` |
| `captura_nearest-12` | `1e2c91404b40a3` | `8bf7e00beb13` |
| `captura_nearest-60` | `ea48061c0de34` | `1ff0571c764733` |
| `captura_nearest-220` | `1376d1db1a0b3` | `112b3b383a829f` |
| `captura_alignment-12` | `1b7f3a46cfb21c` | `1fcef3d617ae26` |
| `captura_alignment-60` | `f3fb1fbb37b4` | `177f2cc994e247` |
| `captura_alignment-220` | `11c141198362a0` | `1c3b1b2db06746` |
| `captura_grid-12` | `119dd3a39285e1` | `1b4cc87c14555d` |
| `captura_grid-60` | `616cfa03a28c1` | `c79fa5bcc3b36` |
| `captura_grid-220` | `fbb7e7da6ce1f` | `197e6bd04c72d` |
| `captura_ortho-12` | `1a713cf25d8316` | `1c5f028ad093b0` |
| `captura_ortho-60` | `1bd5093c8cf829` | `4560876afcb2d` |
| `captura_ortho-220` | `28b92c0fe35ec` | `68b75400732f3` |

### Item 6 — `apps/web/src/plugins/externalTools.test.ts`

- **Justificativa (prova):** o commit `04d4e0213` (decisão de organização da faixa por disciplina em 12/12) substituiu os itens `soon` da aba `analisar` por `painelAnalisarSistemas()` (`apps/web/src/ui/ribbon/tabsSoon.ts:75`, `apps/web/src/ui/ribbon/sistemas/analisar.ts`), transferiu `verificarRede` para `analisar` e agrupou `catalogoMep` dentro do menu `mais` (`kind: 'split'`) de `sis-hidraulica` (`apps/web/src/ui/ribbon/sistemas/hidraulica.ts:28`).
- **Arquivo e linhas:** `apps/web/src/plugins/externalTools.test.ts`, linhas 20–32.
- **Antes:**
```ts
  // Decisão da fase 2 (J3): Sistemas e Aço deixaram de ser placeholder (abrem a Biblioteca por sistema); só Analisar segue "em breve".
  it('Analisar segue "em breve", Sistemas e Aço têm ações reais e Colaborar expõe ações de sessão', () => {
    const soon = TABS.filter((t) => t.id === 'analisar')
      .flatMap((t) => t.panels.flatMap((p) => p.items));
    expect(soon.every((i) => i.kind === 'soon')).toBe(true);

    const acoes = (id: string): string[] => TABS.find((t) => t.id === id)!.panels.flatMap((p) => p.items)
      .flatMap((i) => (i.kind === 'stack' ? i.items : [i]))
      .filter((i) => i.kind === 'action')
      .map((i) => (i.kind === 'action' ? i.action : ''));
    expect(acoes('sistemas')).toEqual(expect.arrayContaining(['familiasHidro', 'verificarRede', 'catalogoMep', 'familiasEletrico', 'familiasHvac']));
    expect(acoes('aco')).toContain('familiasEstrutura');
```
- **Depois:**
```ts
  // Pré-moldado segue "em breve"; Sistemas, Analisar e Aço têm ações reais e Colaborar expõe ações de sessão.
  it('Pré-moldado segue "em breve", Sistemas, Analisar e Aço têm ações reais e Colaborar expõe ações de sessão', () => {
    const soon = TABS.filter((t) => t.id === 'premoldado')
      .flatMap((t) => t.panels.flatMap((p) => p.items));
    expect(soon.every((i) => i.kind === 'soon')).toBe(true);

    const desenrolar = (items: typeof TABS[number]['panels'][number]['items']): typeof items =>
      items.flatMap((i) => (i.kind === 'stack' ? desenrolar(i.items) : i.kind === 'split' ? desenrolar([i.main, ...i.menu]) : [i]));
    const acoes = (id: string): string[] => desenrolar(TABS.find((t) => t.id === id)!.panels.flatMap((p) => p.items))
      .filter((i) => i.kind === 'action')
      .map((i) => (i.kind === 'action' ? i.action : ''));
    expect(acoes('sistemas')).toEqual(expect.arrayContaining(['familiasHidro', 'catalogoMep', 'familiasEletrico', 'familiasHvac']));
    expect(acoes('analisar')).toEqual(expect.arrayContaining(['verificarRede', 'conferirEletrica', 'tabelasDimensionamento', 'quadroDeCargas']));
    expect(acoes('aco')).toContain('familiasEstrutura');
```

### Item 7 — `apps/web/src/plugins/sceneBiblioteca.test.ts`

- **Justificativa (prova):**
  1. **Difusor da luminária (2 falhas):** o commit `f8b7cc470` atualizou `hexDeCorLinear` em `packages/model/src/luzParaCena.ts:91-95` para normalizar pelo pico (`Math.max(1, cor.r, cor.g, cor.b)`), preservando a cromaticidade de fontes quentes (2700 K). O hex do difusor mudou de `#ffed8e` para `#ffb96e`.
  2. **`gloss` dos componentes (4 falhas):** o commit `ba59b77fd` definiu `rugosidade` explícita nos materiais `comp_*` do catálogo único (`packages/model/src/catalogoMateriaisUnico.ts:79-114`). No contrato, com rugosidade explícita vale `gloss = 1 − rugosidade` (`glossDoContrato` em `apps/web/src/plugins/resolverMaterial.ts:70-73`) em vez de `0,75 × gloss`.
- **Arquivo e linhas:** `apps/web/src/plugins/sceneBiblioteca.test.ts`, linhas 36, 162–168, 177–186, 198 e 306.
- **Antes:**
```ts
// Linha 36
  { familiaId: 'fam_luz_spot_embutir', categoria: 'luminaria', grupos: ['comp_aluminio', 'comp_vidro_incolor~lum_ffed8e_18.00'] },

// Linhas 162–168
    const esperado = [
      ['comp_corpo', '#c9a176', 0.1875],
      ['comp_fundo', '#c2b59f', 0.1125],
      ['comp_porta', '#ede7dc', 0.3],
      ['comp_rodape', '#3c4046', 0.225],
      ['comp_tampo', '#e9e5dc', 0.45],
    ] as const;

// Linhas 177–186
    const cores: Record<string, { color: string; gloss: number; opacity: number }> = {
      comp_corpo: { color: '#c9a176', gloss: 0.1875, opacity: 1 },
      comp_fundo: { color: '#c2b59f', gloss: 0.1125, opacity: 1 },
      comp_porta: { color: '#ede7dc', gloss: 0.3, opacity: 1 },
      comp_rodape: { color: '#3c4046', gloss: 0.225, opacity: 1 },
      comp_tampo: { color: '#e9e5dc', gloss: 0.45, opacity: 1 },
      comp_aluminio: { color: '#b9bec4', gloss: 0.585, opacity: 1 },
      comp_branco: { color: '#f4f4f1', gloss: 0.315, opacity: 1 },
      comp_grafite: { color: '#3c4046', gloss: 0.225, opacity: 1 },
    };

// Linha 198
    expect(material(cc, 'comp_nogueira')).toMatchObject({ color: '#5c3c28', gloss: 0.21, opacity: 1 });

// Linha 306
    expect(fundo).toMatchObject({ color: '#c2b59f', gloss: 0.1125, opacity: 1 });
```
- **Depois:**
```ts
// Linha 36
  { familiaId: 'fam_luz_spot_embutir', categoria: 'luminaria', grupos: ['comp_aluminio', 'comp_vidro_incolor~lum_ffb96e_18.00'] },

// Linhas 162–168 (1 − rugosidade de catalogoMateriaisUnico.ts)
    const esperado = [
      ['comp_corpo', '#c9a176', 0.38],
      ['comp_fundo', '#c2b59f', 0.28],
      ['comp_porta', '#ede7dc', 0.62],
      ['comp_rodape', '#3c4046', 0.5],
      ['comp_tampo', '#e9e5dc', 0.76],
    ] as const;

// Linhas 177–186
    const cores: Record<string, { color: string; gloss: number; opacity: number }> = {
      comp_corpo: { color: '#c9a176', gloss: 0.38, opacity: 1 },
      comp_fundo: { color: '#c2b59f', gloss: 0.28, opacity: 1 },
      comp_porta: { color: '#ede7dc', gloss: 0.62, opacity: 1 },
      comp_rodape: { color: '#3c4046', gloss: 0.5, opacity: 1 },
      comp_tampo: { color: '#e9e5dc', gloss: 0.76, opacity: 1 },
      comp_aluminio: { color: '#b9bec4', gloss: 0.72, opacity: 1 },
      comp_branco: { color: '#f4f4f1', gloss: 0.64, opacity: 1 },
      comp_grafite: { color: '#3c4046', gloss: 0.52, opacity: 1 },
    };

// Linha 198 (comp_nogueira tem rugosidade 0.56 ⇒ 1 - 0.56 = 0.43999999999999995 em ponto flutuante binário)
    expect(material(cc, 'comp_nogueira')).toMatchObject({ color: '#5c3c28', opacity: 1 });
    expect(material(cc, 'comp_nogueira').gloss).toBeCloseTo(0.44, 6);

// Linha 306
    expect(fundo).toMatchObject({ color: '#c2b59f', gloss: 0.28, opacity: 1 });
```

### Item 8 — `apps/web/src/plugins/sceneExport.pbr.test.ts`

- **Justificativa (prova):** mesma mudança do commit `ba59b77fd` (`packages/model/src/catalogoMateriaisUnico.ts:110`): `comp_corpo` recebeu `rugosidade: 0.62`, portanto no contrato `gloss = 1 − 0,62 = 0,38`.
- **Arquivo e linhas:** `apps/web/src/plugins/sceneExport.pbr.test.ts`, linhas 113–123.
- **Antes:**
```ts
    // Literais de `MATERIAIS_DE_COMPONENTE` (componentSolids.ts:21), como o 3D desenha; na B3.6 o acabamento ganha a
    // textura procedural do 3D (planar em metros) e a cor continua sendo o tint do material.
    expect(m).toEqual({
      id: 'comp_corpo',
      name: 'Componente · corpo',
      color: '#c9a176',
      gloss: 0.1875,
```
- **Depois:**
```ts
    // Literais do catálogo único (`catalogoMateriaisUnico.ts`, `comp_corpo` com `rugosidade: 0.62` ⇒ `gloss: 0.38`),
    // como o 3D desenha; na B3.6 o acabamento ganha a textura procedural do 3D (planar em metros) e a cor é o tint.
    expect(m).toEqual({
      id: 'comp_corpo',
      name: 'Componente · corpo',
      color: '#c9a176',
      gloss: 0.38,
```

### Item 9 — `apps/web/src/plugins/sceneOuro.test.ts` (`__ouro__/cozinha.json` e `__ouro__/cozinha-sem-procedurais.json`)

- **Justificativa (prova):** o commit `740a6259a` adicionou o material padrão `mat_agua` em `packages/model/src/defaults.ts` (`materials()`), e os commits `39d85524e`, `5d75fbb47` e `8a126657c` definiram sua aparência óptica (`ior: 1.33`, `absorption`, `ripple`). Os arquivos de referência congelados em `apps/web/src/plugins/__ouro__/` continuaram com 77 materiais (sem `mat_agua`). Não há nenhuma outra diferença em materiais, texturas ou hashes de entidades.
- **Arquivos e local:** `apps/web/src/plugins/__ouro__/cozinha.json` e `apps/web/src/plugins/__ouro__/cozinha-sem-procedurais.json` (inserção entre `mat_aco` e `mat_aluminio`, por volta da linha 496). Podem ser regenerados via `HESTIA_OURO=1` após aprovação.
- **Antes:** array `materials` com 77 itens, passando direto de `mat_aco` para `mat_aluminio`.
- **Depois:** array `materials` com 78 itens, incluindo o objeto abaixo logo após `mat_aco`:
```json
    {
      "id": "mat_agua",
      "name": "Água",
      "color": "#3f9fd0",
      "gloss": 0.6375,
      "opacity": 0.55,
      "alphaMode": "blend",
      "ior": 1.33,
      "optics": {
        "absorption": {
          "color": "#89e1ed",
          "distance": 3
        },
        "ripple": {
          "amplitude": 0.002,
          "wavelength": 0.45,
          "phase": 0
        }
      }
    },
```
