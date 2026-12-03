# Banco de fluidez headless do render

Mede o tempo por quadro do frame graph atual **sem janela**, sobre três cenas padrão, para responder
"o render continua fluido quando a câmera para, orbita ou caminha, e quanto custa baixar a resolução?".
O banco é uma medição: ele não falha quando as metas de fps não são atingidas.

## Como rodar

O exemplo precisa de GPU (Vulkan ou GL) e roda no crate `render-service`:

```bash
cargo run --release -p render-service --example banco_fluidez -- --saida /tmp/banco-fluidez.json
```

Teste rápido (30 quadros por combinação, em vez de 300):

```bash
cargo run --release -p render-service --example banco_fluidez -- --rapido --saida /tmp/banco-fluidez-rapido.json
```

`--saida` é opcional; sem ele o JSON vai para o arquivo temporário `banco-fluidez.json` da pasta
temporária do sistema. O resumo legível sempre sai no stdout.

Sem GPU o exemplo imprime uma mensagem clara e encerra com código **1**, sem panic:

```
banco_fluidez: GPU indisponível — o banco de fluidez precisa de um adaptador wgpu (Vulkan/GL) para rodar headless: ...
```

## O que é medido

Para cada cena, modo e escala, o exemplo:

1. Aquece com 10 quadros (cache de nuvens, TAA e exposição assentam).
2. Mede 300 quadros (30 com `--rapido`) com o relógio de parede em volta de `FrameGraph::run_frame`.
3. Registra p50, p95, p99, mínimo, máximo, média e as amostras individuais em ms.
4. Lê o pico de RAM do processo em `/proc/self/status` (`VmHWM`) e converte para MiB.

O `run_frame` submete o quadro e espera a leitura síncrona; por isso o relógio cobre **submit+poll**,
incluindo a cópia de volta dos pixels. O frame graph atual não expõe timestamp queries de GPU. O JSON
declara `metodoTempo: "submit+poll"`, `timestampsUsados: false` e, quando o adaptador oferece a
feature, `timestampsGpuSuportado: true`; quando o caminho tiver timestamps, o método passa a ser
`"timestamp"` sem mudar o restante do formato.

### Cenas padrão

| id | arquivo | papel |
|---|---|---|
| `REF-praca-v1` | `tests/render/reference/scenes/REF-praca-v1.json` | cena leve do benchmark (1.114 triângulos) |
| `REF-praca-heavy` | `tests/render/reference/scenes/REF-praca-heavy.json` | cena pesada do benchmark (23.804 triângulos) |
| `fixture-minima` | `tests/render/fixtures/scene-snapshot.small.json` | fixture mínima do contrato `render-scene/1.2` |

As cenas são carregadas do disco, sem cópia no exemplo, e a câmera inicial de cada uma é a do próprio
snapshot.

### Modos de câmera

- **parada**: o mesmo enquadramento em todos os quadros (custo de um quadro estável).
- **orbita**: uma volta completa em torno do alvo ao longo dos quadros medidos, no plano horizontal.
- **caminhada**: 1,4 m/s a 60 fps, com quatro viradas de 90° ao longo do trecho (o mesmo passo do
  roteiro de andar do `banco_previa`), olhando para a frente.

### Escalas de resolução

A saída fica fixa em 1280×720; a escala muda a resolução **interna** pelo caminho de upscale do app:

| escala | resolução interna |
|---|---|
| 1,00 | 1280×720 |
| 0,75 | 960×540 |
| 0,50 | 640×360 |

## Formato do JSON

O esquema é `hestia.banco-fluidez/1`. A ordem das escalas, cenas e modos é a ordem de execução (sem
`HashMap`), então duas execuções com as mesmas amostras geram o mesmo documento.

```json
{
  "schema": "hestia.banco-fluidez/1",
  "resolucao": { "largura": 1280, "altura": 720 },
  "quadros": 300,
  "aquecimento": 10,
  "rapido": false,
  "metodoTempo": "submit+poll",
  "timestampsGpuSuportado": true,
  "timestampsUsados": false,
  "adaptador": {
    "nome": "…",
    "backend": "vulkan",
    "tipo": "discretegpu",
    "driver": "…",
    "software": false
  },
  "ramPicoMiB": 512.0,
  "escalas": [
    {
      "escala": 1.0,
      "larguraRender": 1280,
      "alturaRender": 720,
      "cenas": [
        {
          "id": "REF-praca-v1",
          "arquivo": "tests/render/reference/scenes/REF-praca-v1.json",
          "triangulos": 1114,
          "modos": [
            {
              "modo": "parada",
              "quadros": 300,
              "p50Ms": 4.21,
              "p95Ms": 5.03,
              "p99Ms": 6.18,
              "minMs": 3.8,
              "maxMs": 8.2,
              "mediaMs": 4.35,
              "ramPicoMiB": 512.0,
              "amostrasMs": [4.1, 4.2, 4.3]
            }
          ]
        }
      ]
    }
  ]
}
```

Os percentis usam posto *nearest-rank*: `p50` de 100 amostras é o 50º menor, `p95` o 95º e `p99` o
99º. Lista vazia vira `null`. O valor de `ramPicoMiB` é o `VmHWM` do processo: ele é monotônico, então
as medições seguintes tendem a herdar o pico das anteriores.

## Como ler o resultado

- Compare `p95`/`p99` entre escalas para ver o ganho real de baixar a resolução; o `p50` mostra o
  quadro típico e o `max` denuncia engasgos isolados.
- Compare `parada` × `orbita` × `caminhada` para separar custo de cena (parada) do custo de atualizar
  câmera/TAA/DDGI (movimento).
- Um adaptador com `software: true` (llvmpipe) não serve como orçamento de GPU; o exemplo avisa no
  stderr e mantém o número apenas como referência funcional.
- O banco é determinístico na estrutura e na ordem, mas os tempos variam com a máquina e a carga;
  rode com o app fechado e compare execuções na mesma sessão.

## Teste de CPU

O formato do JSON é validado por um teste unitário sem GPU, em
`crates/render/render-service/src/banco_fluidez_medidas.rs`:

```bash
cargo test -p render-service --lib banco_fluidez
```

O teste usa séries sintéticas com percentis literais (por exemplo, 1…100 → p50 50, p95 95, p99 99) e
confere o esquema, a resolução, os campos por modo e as amostras do JSON.
