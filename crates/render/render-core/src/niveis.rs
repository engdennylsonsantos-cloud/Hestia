//! Nível de qualidade **por máquina** (ficha r07).
//!
//! Módulo **puro**: recebe o perfil descrito por strings (o que a borda descobre do adaptador) e
//! devolve um nível e o orçamento correspondente. Não importa `wgpu`, não abre arquivo e não mede
//! tempo; a detecção real do adaptador fica fora do `render-core`.
//!
//! A escada tem quatro degraus. `Referencia` **nunca** é escolhida automaticamente: é o ajuste
//! manual de quem quer o teto absoluto (ainda na captura, com SSR e sombras a 4096²).
//!
//! Limiares em MB binários porque o campo é `vram_mb`/`ram_total_mb`: 1 GB aqui = 1024 MB.
//! Empates ficam no lado generoso (ex.: 6 GB exatos de RAM não são "menos de 6 GB").

use serde::{Deserialize, Serialize};

/// Nível de qualidade da máquina, em ordem crescente de custo.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum NivelQualidade {
    Basico,
    Medio,
    Alto,
    Referencia,
}

/// Escolha de nível vinda das preferências/ajustes do usuário (`auto` usa o nível detectado, FP-30).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EscolhaNivelMaquina {
    #[default]
    Auto,
    Basico,
    Medio,
    Alto,
    Referencia,
}

/// Resolve o nível efetivo a partir da escolha do usuário (`Auto` preserva o detectado;
/// escolhas explícitas, inclusive `Referencia`, prevalecem).
#[must_use]
pub const fn resolver_nivel(escolha: EscolhaNivelMaquina, detectado: NivelQualidade) -> NivelQualidade {
    match escolha {
        EscolhaNivelMaquina::Auto => detectado,
        EscolhaNivelMaquina::Basico => NivelQualidade::Basico,
        EscolhaNivelMaquina::Medio => NivelQualidade::Medio,
        EscolhaNivelMaquina::Alto => NivelQualidade::Alto,
        EscolhaNivelMaquina::Referencia => NivelQualidade::Referencia,
    }
}

/// Tipo de GPU informado pelo adaptador.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TipoGpu {
    Integrada,
    Dedicada,
    Software,
    Desconhecida,
}

/// Modo de iluminação global.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ModoGi {
    Desligado,
    Probes,
    /// Probes + parcela em tela (SSGI): o modo híbrido das máquinas dedicadas.
    ProbesETela,
}

/// Perfil da máquina que alimenta a escolha do nível.
///
/// `vram_mb` é `None` quando o backend não a expõe (WebGPU, por exemplo). Em GPU integrada o
/// valor, quando existe, representa a memória **compartilhada** disponível.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PerfilMaquina {
    pub tipo_gpu: TipoGpu,
    pub vram_mb: Option<u32>,
    pub ram_total_mb: u32,
    pub nome_adaptador: String,
    pub backend: String,
}

/// Orçamento de renderização de um nível.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OrcamentoNivel {
    /// Escala interna mínima (`[0,1]` sobre a resolução de saída).
    pub escala_min: f32,
    /// Escala interna máxima (`[0,1]`); o adaptador dinâmico fica dentro de `[min, max]`.
    pub escala_max: f32,
    /// Teto de tempo de GPU por quadro, em milissegundos.
    pub ms_alvo_gpu: f32,
    /// Lado da textura de sombra (CSM), em texels.
    pub sombras_res: u32,
    pub gi: ModoGi,
    /// Teto de amostras do refinamento de GI (denoise/temporal).
    pub amostras_refino_max: u32,
    pub ssr: bool,
    pub bloom: bool,
    pub taa: bool,
}

/// Abaixo disto a máquina é `Basico` qualquer que seja a GPU: 6 GB binários.
const RAM_MINIMA_MB: u32 = 6 * 1024;
/// RAM exigida para uma integrada subir a `Medio`: 12 GB binários.
const RAM_INTEGRADA_MEDIA_MB: u32 = 12 * 1024;
/// VRAM (ou memória compartilhada) exigida para uma integrada subir a `Medio`: 2 GB binários.
const VRAM_INTEGRADA_MEDIA_MB: u32 = 2 * 1024;
/// VRAM a partir da qual uma dedicada vai a `Alto`: 3 GB binários.
const VRAM_DEDICADA_ALTA_MB: u32 = 3 * 1024;

/// Escolhe o nível automático da máquina.
///
/// Regras, do mais restritivo ao mais generoso:
/// - `Software` **ou** RAM < 6 GB → `Basico` (render por CPU ou pressão de memória domina a GPU);
/// - `Integrada` → `Basico`, subindo a `Medio` só com VRAM/compartilhada ≥ 2 GB **e** RAM ≥ 12 GB;
/// - `Dedicada` com VRAM < 3 GB → `Medio`; com VRAM ≥ 3 GB → `Alto` (o corte "3–6 GB" e o "> 6 GB"
///   caem no mesmo degrau; `Alto` é o topo automático);
/// - `Desconhecida` → `Basico`: sem tipo comprovado, não se aposta em orçamento dedicado;
/// - VRAM ausente (`None`) numa dedicada → `Medio`, o lado conservador (não se assume ≥ 3 GB).
#[must_use]
pub fn escolher_nivel(p: &PerfilMaquina) -> NivelQualidade {
    // 6 GB exatos já passam; só o estritamente menor cai para `Basico`.
    if p.tipo_gpu == TipoGpu::Software || p.ram_total_mb < RAM_MINIMA_MB {
        return NivelQualidade::Basico;
    }

    match p.tipo_gpu {
        // Já tratado acima; a linha mantém o `match` exhaustivo e legível.
        TipoGpu::Software => NivelQualidade::Basico,
        TipoGpu::Integrada => {
            let vram_suficiente = p.vram_mb.is_some_and(|mb| mb >= VRAM_INTEGRADA_MEDIA_MB);
            if vram_suficiente && p.ram_total_mb >= RAM_INTEGRADA_MEDIA_MB {
                NivelQualidade::Medio
            } else {
                NivelQualidade::Basico
            }
        }
        TipoGpu::Dedicada => match p.vram_mb {
            // 3 GB exatos já contam como `Alto`; 6 GB e acima continuam `Alto`.
            Some(mb) if mb >= VRAM_DEDICADA_ALTA_MB => NivelQualidade::Alto,
            // Menos de 3 GB (inclusive 0) ou VRAM desconhecida: `Medio`.
            Some(_) | None => NivelQualidade::Medio,
        },
        TipoGpu::Desconhecida => NivelQualidade::Basico,
    }
}

/// Orçamento de cada nível.
///
/// Valores da ficha r07; as escolhas deixadas em aberto seguem a escada mais conservadora:
/// bloom desligado só no `Basico`, SSR só a partir do `Alto`, TAA em todos os níveis (é o que
/// segura o serrilhado com escala interna baixa). `ms_alvo_gpu` cresce com o nível porque o teto
/// de qualidade sobe junto; em `Referencia` aceita-se ~30 fps em troca da imagem final.
#[must_use]
pub const fn orcamento(n: NivelQualidade) -> OrcamentoNivel {
    match n {
        NivelQualidade::Basico => OrcamentoNivel {
            escala_min: 0.5,
            escala_max: 0.75,
            ms_alvo_gpu: 10.0,
            sombras_res: 1_024,
            gi: ModoGi::Probes,
            amostras_refino_max: 64,
            ssr: false,
            bloom: false,
            taa: true,
        },
        NivelQualidade::Medio => OrcamentoNivel {
            escala_min: 0.6,
            escala_max: 1.0,
            ms_alvo_gpu: 16.0,
            // A ficha admite "1024/2048" no `Medio`; com um único valor, fica o piso (1024),
            // deixando o salto para 2048 no `Alto`.
            sombras_res: 1_024,
            gi: ModoGi::ProbesETela,
            amostras_refino_max: 128,
            ssr: false,
            bloom: true,
            taa: true,
        },
        NivelQualidade::Alto => OrcamentoNivel {
            escala_min: 0.75,
            escala_max: 1.0,
            ms_alvo_gpu: 20.0,
            sombras_res: 2_048,
            gi: ModoGi::ProbesETela,
            amostras_refino_max: 256,
            ssr: true,
            bloom: true,
            taa: true,
        },
        NivelQualidade::Referencia => OrcamentoNivel {
            escala_min: 1.0,
            escala_max: 1.0,
            ms_alvo_gpu: 33.0,
            sombras_res: 4_096,
            gi: ModoGi::ProbesETela,
            amostras_refino_max: 1_024,
            ssr: true,
            bloom: true,
            taa: true,
        },
    }
}

/// Monta o perfil a partir do que a borda conhece, sem depender de `wgpu`.
///
/// `device_type` usa as strings estáveis do `wgpu` (`IntegratedGpu`, `DiscreteGpu`, `Cpu`);
/// qualquer outra grafia, inclusive vazia, é `Desconhecida` — não há adivinhação por nome de
/// adaptador. `backend` e `nome_adaptador` são preservados como vieram, para diagnóstico.
#[must_use]
pub fn perfil_de_info(nome: &str, device_type: &str, backend: &str, ram_total_mb: u32, vram_mb: Option<u32>) -> PerfilMaquina {
    let tipo_gpu = match device_type.to_ascii_lowercase().as_str() {
        "integratedgpu" => TipoGpu::Integrada,
        "discretegpu" => TipoGpu::Dedicada,
        "cpu" => TipoGpu::Software,
        _ => TipoGpu::Desconhecida,
    };
    PerfilMaquina {
        tipo_gpu,
        vram_mb,
        ram_total_mb,
        nome_adaptador: nome.to_owned(),
        backend: backend.to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn perfil(tipo: TipoGpu, vram_mb: Option<u32>, ram_total_mb: u32) -> PerfilMaquina {
        PerfilMaquina {
            tipo_gpu: tipo,
            vram_mb,
            ram_total_mb,
            nome_adaptador: "Adaptador de teste".to_owned(),
            backend: "vulkan".to_owned(),
        }
    }

    #[test]
    fn software_ou_ram_curta_e_basico_em_qualquer_caso() {
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Software, Some(65_536), 262_144)), NivelQualidade::Basico);
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, Some(24_576), 6_143)), NivelQualidade::Basico);
        // 6 GB exatos de RAM não são "menos de 6 GB".
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, Some(24_576), 6_144)), NivelQualidade::Alto);
    }

    #[test]
    fn integrada_sobe_a_medio_nos_dois_limiares() {
        // VRAM/compartilhada ≥ 2 GB e RAM ≥ 12 GB.
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Integrada, Some(2_048), 12_288)), NivelQualidade::Medio);
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Integrada, Some(8_192), 32_768)), NivelQualidade::Medio);

        // Um limiar faltando mantém `Basico`.
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Integrada, Some(2_047), 32_768)), NivelQualidade::Basico);
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Integrada, Some(4_096), 12_287)), NivelQualidade::Basico);
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Integrada, None, 32_768)), NivelQualidade::Basico);
    }

    #[test]
    fn dedicada_medio_abaixo_de_3_gb_e_alto_no_topo_automatico() {
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, Some(0), 32_768)), NivelQualidade::Medio);
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, Some(2_048), 32_768)), NivelQualidade::Medio);
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, Some(3_071), 32_768)), NivelQualidade::Medio);
        // 3 GB exatos já são `Alto`, e 6 GB ou mais continuam `Alto`.
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, Some(3_072), 32_768)), NivelQualidade::Alto);
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, Some(6_144), 32_768)), NivelQualidade::Alto);
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, Some(24_576), 32_768)), NivelQualidade::Alto);
        // Sem VRAM informada, o lado conservador é `Medio`.
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Dedicada, None, 32_768)), NivelQualidade::Medio);
    }

    #[test]
    fn desconhecida_e_basico_e_referencia_nunca_e_automatica() {
        assert_eq!(escolher_nivel(&perfil(TipoGpu::Desconhecida, Some(24_576), 65_536)), NivelQualidade::Basico);

        let todos = [
            perfil(TipoGpu::Integrada, Some(4_096), 65_536),
            perfil(TipoGpu::Dedicada, Some(24_576), 65_536),
            perfil(TipoGpu::Software, Some(24_576), 65_536),
            perfil(TipoGpu::Desconhecida, Some(24_576), 65_536),
        ];
        assert!(todos.iter().all(|p| escolher_nivel(p) != NivelQualidade::Referencia));
    }

    #[test]
    fn perfil_de_info_mapeia_as_strings_do_wgpu() {
        let integrada = perfil_de_info("Intel Iris Xe", "IntegratedGpu", "vulkan", 16_384, Some(8_192));
        assert_eq!(integrada.tipo_gpu, TipoGpu::Integrada);
        assert_eq!(integrada.vram_mb, Some(8_192));
        assert_eq!(integrada.ram_total_mb, 16_384);
        assert_eq!(integrada.nome_adaptador, "Intel Iris Xe");
        assert_eq!(integrada.backend, "vulkan");

        assert_eq!(
            perfil_de_info("RX 580", "DiscreteGpu", "vulkan", 16_384, Some(8_192)).tipo_gpu,
            TipoGpu::Dedicada
        );
        assert_eq!(perfil_de_info("llvmpipe", "Cpu", "gl", 16_384, None).tipo_gpu, TipoGpu::Software);
        // `GpuInfo::from_adapter` serializa em minúsculas (`discretegpu`, `integratedgpu`, `cpu`).
        assert_eq!(
            perfil_de_info("RX 580", "discretegpu", "vulkan", 8_192, Some(8_192)).tipo_gpu,
            TipoGpu::Dedicada
        );
        assert_eq!(
            perfil_de_info("Iris", "integratedgpu", "vulkan", 16_384, Some(4_096)).tipo_gpu,
            TipoGpu::Integrada
        );
        assert_eq!(perfil_de_info("llvmpipe", "cpu", "vulkan", 16_384, None).tipo_gpu, TipoGpu::Software);
        // Fora das três strings conhecidas, não se adivinha.
        assert_eq!(perfil_de_info("Virtual", "VirtualGpu", "dx12", 16_384, None).tipo_gpu, TipoGpu::Desconhecida);
        assert_eq!(perfil_de_info("", "", "", 16_384, None).tipo_gpu, TipoGpu::Desconhecida);
    }

    #[test]
    fn orcamento_segue_a_tabela() {
        let basico = orcamento(NivelQualidade::Basico);
        assert_eq!(
            (
                basico.escala_min,
                basico.escala_max,
                basico.ms_alvo_gpu,
                basico.sombras_res,
                basico.gi,
                basico.amostras_refino_max,
                basico.ssr,
                basico.bloom,
                basico.taa
            ),
            (0.5, 0.75, 10.0, 1_024, ModoGi::Probes, 64, false, false, true)
        );

        let medio = orcamento(NivelQualidade::Medio);
        assert_eq!(
            (
                medio.escala_min,
                medio.escala_max,
                medio.ms_alvo_gpu,
                medio.sombras_res,
                medio.gi,
                medio.amostras_refino_max,
                medio.ssr,
                medio.bloom,
                medio.taa
            ),
            (0.6, 1.0, 16.0, 1_024, ModoGi::ProbesETela, 128, false, true, true)
        );

        let alto = orcamento(NivelQualidade::Alto);
        assert_eq!(
            (
                alto.escala_min,
                alto.escala_max,
                alto.ms_alvo_gpu,
                alto.sombras_res,
                alto.gi,
                alto.amostras_refino_max,
                alto.ssr,
                alto.bloom,
                alto.taa
            ),
            (0.75, 1.0, 20.0, 2_048, ModoGi::ProbesETela, 256, true, true, true)
        );

        let referencia = orcamento(NivelQualidade::Referencia);
        assert_eq!(
            (
                referencia.escala_min,
                referencia.escala_max,
                referencia.ms_alvo_gpu,
                referencia.sombras_res,
                referencia.gi,
                referencia.amostras_refino_max,
                referencia.ssr,
                referencia.bloom,
                referencia.taa
            ),
            (1.0, 1.0, 33.0, 4_096, ModoGi::ProbesETela, 1_024, true, true, true)
        );
    }

    #[test]
    fn orcamento_e_monotonico_na_escada() {
        let niveis = [NivelQualidade::Basico, NivelQualidade::Medio, NivelQualidade::Alto, NivelQualidade::Referencia];
        for par in niveis.windows(2) {
            let menor = orcamento(par[0]);
            let maior = orcamento(par[1]);
            assert!(maior.escala_min >= menor.escala_min);
            assert!(maior.escala_max >= menor.escala_max);
            assert!(maior.sombras_res >= menor.sombras_res);
            assert!(maior.amostras_refino_max >= menor.amostras_refino_max);
            assert!(maior.ms_alvo_gpu >= menor.ms_alvo_gpu);
            assert!(maior.gi >= menor.gi);
            // `false < true`: um nível maior nunca desliga o que o menor já ligava.
            assert!(maior.ssr >= menor.ssr);
            assert!(maior.bloom >= menor.bloom);
            assert!(maior.taa >= menor.taa);
        }
    }

    #[test]
    fn escala_e_sempre_um_intervalo_valido() {
        for nivel in [NivelQualidade::Basico, NivelQualidade::Medio, NivelQualidade::Alto, NivelQualidade::Referencia] {
            let o = orcamento(nivel);
            assert!(o.escala_min > 0.0 && o.escala_min <= o.escala_max, "{nivel:?}");
            assert!(o.escala_max <= 1.0, "{nivel:?}");
        }
    }

    #[test]
    fn serde_usa_camel_case_no_fio() {
        let json = serde_json::to_value(orcamento(NivelQualidade::Alto)).unwrap();
        assert_eq!(json["escalaMin"], 0.75);
        assert_eq!(json["escalaMax"], 1.0);
        assert_eq!(json["msAlvoGpu"], 20.0);
        assert_eq!(json["sombrasRes"], 2_048);
        assert_eq!(json["gi"], "probesETela");
        assert_eq!(json["amostrasRefinoMax"], 256);
        assert_eq!(json["ssr"], true);
        assert!(json.get("escala_min").is_none());

        let perfil = perfil(TipoGpu::Dedicada, Some(8_192), 32_768);
        let json = serde_json::to_value(&perfil).unwrap();
        assert_eq!(json["tipoGpu"], "dedicada");
        assert_eq!(json["vramMb"], 8_192);
        assert_eq!(json["ramTotalMb"], 32_768);
        assert_eq!(json["nomeAdaptador"], "Adaptador de teste");
        assert_eq!(json["backend"], "vulkan");
        assert!(json.get("tipo_gpu").is_none());

        assert_eq!(serde_json::to_string(&NivelQualidade::Referencia).unwrap(), "\"referencia\"");
        assert_eq!(serde_json::to_string(&ModoGi::ProbesETela).unwrap(), "\"probesETela\"");
    }

    #[test]
    fn serde_volta_igual_do_json_camel_case() {
        let texto = r#"{
            "tipoGpu": "integrada",
            "vramMb": 4096,
            "ramTotalMb": 16384,
            "nomeAdaptador": "Iris Xe",
            "backend": "vulkan"
        }"#;
        let perfil: PerfilMaquina = serde_json::from_str(texto).unwrap();
        assert_eq!(perfil, perfil_de_info("Iris Xe", "IntegratedGpu", "vulkan", 16_384, Some(4_096)));

        let original = orcamento(NivelQualidade::Referencia);
        let ida = serde_json::to_string(&original).unwrap();
        let volta: OrcamentoNivel = serde_json::from_str(&ida).unwrap();
        assert_eq!(volta, original);
    }

    #[test]
    fn escolha_manual_sobrescreve_detectado_e_auto_preserva() {
        assert_eq!(resolver_nivel(EscolhaNivelMaquina::Auto, NivelQualidade::Medio), NivelQualidade::Medio);
        assert_eq!(resolver_nivel(EscolhaNivelMaquina::Basico, NivelQualidade::Alto), NivelQualidade::Basico);
        assert_eq!(
            resolver_nivel(EscolhaNivelMaquina::Referencia, NivelQualidade::Basico),
            NivelQualidade::Referencia
        );
        assert_eq!(serde_json::to_string(&EscolhaNivelMaquina::Auto).unwrap(), "\"auto\"");
    }
}
