# Auditoria de licença e calibração do AgX (F15)

## 1. Decisão sobre os arquivos OCIO / `.cube` do Blender

Na distribuição oficial do Blender 4.5 LTS:
- `4.5/datafiles/colormanagement/config.ocio` referencia `ocio-license.txt` (usada no OpenColorIO sob BSD-3-Clause para a estrutura do arquivo de configuração) e aponta `AgX_Base_sRGB.cube` (`LUT_3D_SIZE 57`, espaço `Linear FilmLight E-Gamut` em `lg2 [-12.47393, +12.5260688117]`, expoente final `2.4`).
- Os arquivos de distribuição do Blender estão sob a GNU GPL v2/v3+ (`copyright.txt`), e nem `AgX_Base_sRGB.cube` nem os artefatos binários/tabelas geradas trazem declaração individual permissiva explícita para redistribuição em produto sob outra licença.

Por segurança jurídica, **não** embarcamos `AgX_Base_sRGB.cube` nem cópias literais do `config.ocio`. Em vez disso, mantemos uma implementação **analítica clean-room** em WGSL e Rust CPU (`render-post/src/shaders/tonemap.wgsl` e `render-post/src/photo_cpu.rs`), formada por:

1. Matriz inset `3×3` (Rec.709 linear → espaço comprimido com preservação neutra por soma unitária de linhas).
2. Codificação `log2` na faixa de `25` stops (`[-12.473931, +12.526069]`).
3. Sigmóide algébrica estritamente monotônica em dois ramos (`dx / (1 + |dx|^p)^(1/p)`).
4. Matriz outset `3×3` (preservação neutra) e decodificação por potência `2.4` antes da OETF sRGB canônica.

## 2. Calibração medida contra o Blender 4.5.17 LTS

Grade de 4.096 cores HDR lineares Rec.709 (`-9..+6,5 EV`, incluindo rampa neutra e cores saturadas), renderizada de forma isolada pelo Blender 4.5 (`view_transform = 'AgX'`, `look = 'None'`, `exposure = 0`):

| Versão | `ΔE2000` médio (4096 cores) | `ΔE2000` P95 | `ΔE2000` méd. (cinzas neutros) | Observação |
|---|---:|---:|---:|---|
| Anterior (`pow 2.2`, faixa `16,5` stops) | `2.89` | `5.80` | `1.47` | Médios tons mais claros e sombras escuras |
| **Calibrada F15 (`pow 2.4`, faixa `25` stops)** | **`0.83`** | **`2.35`** | **`0.27`** | Sub-1 JND na média geral |
