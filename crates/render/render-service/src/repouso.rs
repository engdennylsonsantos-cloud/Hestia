//! Refino em repouso da prévia ao vivo (ficha G-repouso, estilo Enscape).
//!
//! Módulo **puro**: sem GPU, threads ou relógio do sistema (`now_ms` vem do chamador). Quando câmera,
//! cena e settings permanecem inalterados além dos limiares da escada, a prévia sobe em qualidade
//! por etapas (`0,25 s` → `0,75 s` → `1,5 s` → `3 s`) com jitter sub-pixel e acumulação progressiva
//! até se aproximar de [`QualityPlan::for_capture`]; qualquer mudança zera o estado no mesmo quadro.

use render_core::niveis::{orcamento, NivelQualidade, OrcamentoNivel};
use render_core::settings::{IdleRefinementLevel, Quality};
use render_core::Tier;
use render_post::params::TAA_PROGRESSIVE_BB_SIGMA;

use crate::orcamento_quadro::Economia;

/// Atraso após a última interação para sair da escala adaptativa e iniciar a acumulação (ms).
// fonte: ficha G-repouso — repouso mínimo de 0,25 s (mesmo limiar da histerese W33a).
pub const REFINO_ATRASO_INICIAL_MS: u64 = 250;
/// Tempo parado para subir ao estágio 2: SSR/volumétrico cheios + mais taps de PCSS (ms).
// fonte: ficha G-repouso — degrau intermediário em 0,75 s.
pub const REFINO_ESTAGIO_2_MS: u64 = 750;
/// Tempo parado para subir ao estágio 3: plano `High` (CSM 2048², sombras RT, AO/DDGI altos).
// fonte: ficha G-repouso — degrau alto em 1,5 s.
pub const REFINO_ESTAGIO_3_MS: u64 = 1_500;
/// Tempo parado para subir ao estágio 4: aproximação do `QualityPlan::for_capture` (ms).
/// Começa em `2,25 s` para que, ao atingir a marca de `3,0 s`, já existam dezenas de amostras
/// limpas acumuladas no estágio final (convergência monotônica `0,25 s → 1 s → 3 s → 5 s`).
// fonte: ficha G-repouso-2 — entrada antecipada no degrau de captura após Stage 3 aquecer nuvens/DDGI.
pub const REFINO_ESTAGIO_4_MS: u64 = 2_250;
/// Tempo parado para subir ao estágio 5: traceador de caminhos progressivo GPU (ms).
// fonte: ficha G-pathtrace — inicia quando `maxLevel = pathtrace` após Stage 4 estabilizarBVH/cena.
pub const REFINO_ESTAGIO_5_PATHTRACE_MS: u64 = 3_250;

/// Limite de quadros acumulados por estágio intermediário para convergir sem gastar GPU à toa.
// fonte: ficha G-repouso — janelas progressivas de convergência por estágio.
pub const REFINO_MAX_QUADROS_ESTAGIO_1: u32 = 16;
// fonte: ficha G-repouso — janela do estágio 2.
pub const REFINO_MAX_QUADROS_ESTAGIO_2: u32 = 24;
// fonte: ficha G-repouso — janela do estágio 3.
pub const REFINO_MAX_QUADROS_ESTAGIO_3: u32 = 32;
/// Teto padrão de quadros acumulados no estágio final antes de encerrar o `settling`.
// fonte: ficha G-repouso — teto de acumulação estacionária (64 amostras Halton).
pub const REFINO_MAX_QUADROS_PADRAO: u32 = 64;
/// Teto de quadros acumulados no estágio de path tracing progressivo (`128 spp` em repouso).
// fonte: ficha G-pathtrace — convergência progressiva `1 spp/frame` em repouso até 128 amostras.
pub const REFINO_MAX_QUADROS_PATHTRACE: u32 = 128;

/// Taps mínimos do PCSS no estágio 2 (acima dos 8 taps padrão de prévia, rumo aos 16/24 da captura).
// fonte: ficha G-repouso — suavização intermediária de penumbra antes do degrau de captura.
pub const REFINO_PCSS_ESTAGIO_2_BLOCKER_TAPS: u32 = 12;
// fonte: ficha G-repouso — taps de filtro do PCSS no estágio 2.
pub const REFINO_PCSS_ESTAGIO_2_FILTER_TAPS: u32 = 16;

/// Taps de blocker de PCSS sob pressão (`economia_refino >= 1`): 4+8 taps acumulados pelo TAA.
// fonte: frente F6 — reduz custo de `fs_direct` a 1080p mantendo penumbra suave em 256 quadros.
pub const REFINO_PCSS_PROGRESSIVO_ECONOMIA_BLOCKER_TAPS: u32 = 4;
/// Taps base de PCSS durante o refino progressivo em repouso (rotação temporal pelo R2 acumula a penumbra).
// fonte: frente F6 — 8+8 taps em cada quadro convergem por acumulação sem estourar 16 ms.
pub const REFINO_PCSS_PROGRESSIVO_TAPS: u32 = 8;
/// Peso inicial do quadro 0 ao entrar em refino preservando o histórico interativo do TAA.
// fonte: frente F6 — mistura 50 % interativo + 50 % 1ª amostra cheia evita qualquer piora no 1º quadro.
pub const REFINO_QUADRO0_ALPHA: f32 = 0.5;
/// Orçamento DDGI por quadro no nível 0 de economia do refino (sondas, raios/sonda).
// fonte: frente F6 — 256×128 fecha as 8 passadas da captura em 64 quadros e depois trava em 0 ms.
pub const REFINO_DDGI_BUDGET_NIVEL_0: (u32, u32) = (256, 128);
/// Orçamento DDGI por quadro no nível 1 de economia do refino.
// fonte: frente F6 — 128×96 fecha as 8 passadas em 128 quadros (~1,8 ms/quadro) antes de travar em 0 ms.
pub const REFINO_DDGI_BUDGET_NIVEL_1: (u32, u32) = (128, 96);
/// Orçamento DDGI por quadro no nível 2 de economia do refino.
// fonte: frente F6 — 128×64 fecha as 8 passadas em 128 quadros (~1,3 ms/quadro) e trava em 0 ms.
pub const REFINO_DDGI_BUDGET_NIVEL_2: (u32, u32) = (128, 64);
/// Nível máximo de economia dinâmica durante o refino progressivo em repouso.
// fonte: frente F6 — níveis 0..=2 mantêm resolução cheia sem limpar o histórico TAA.
pub const REFINO_ECONOMIA_MAX: u8 = 2;
/// Janela de média móvel para o governador de tempo de quadro do refino.
// fonte: frente F6 — 4 quadros reagem em ~64 ms mantendo estabilidade.
pub const REFINO_JANELA_TEMPO_QUADROS: usize = 4;
/// Quadros rápidos seguidos necessários antes de subir a qualidade do refino de volta.
// fonte: frente F6 — histerese de 8 quadros evita oscilação entre degraus de economia.
pub const REFINO_HISTERESE_PROMOVER_QUADROS: u32 = 8;
/// Teto de tempo por quadro buscado pelo governador de refino para fluidez de UI (ms).
// fonte: frente F6 — orçamento de ~16 ms por quadro de refino.
pub const REFINO_ALVO_QUADRO_MS: f64 = 16.0;

/// Estágios da escada de refino em repouso.
#[repr(u8)]
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum EstagioRepouso {
    /// Em interação ou antes de vencer o atraso inicial: prévia normal com orçamento de 60 fps.
    #[default]
    Movendo = 0,
    /// `≥ 0,25 s`: resolução cheia fixa e acumulação sub-pixel com auto-exposição congelada.
    ResolucaoCheia = 1,
    /// `≥ 0,75 s`: SSR e volumétrico cheios + mais taps de PCSS + DDGI/AO elevados.
    RefinoMedio = 2,
    /// `≥ 1,5 s`: plano `Tier::High` (CSM 2048², sombra RT, AO/DDGI altos) + PCSS de captura.
    RefinoAlto = 3,
    /// `≥ 2,25 s`: plano `QualityPlan::for_capture` + SSR/volumétrico/DDGI/AO de captura.
    RefinoCaptura = 4,
    /// `≥ 3,25 s`: traceador de caminhos progressivo multi-bounce em compute GPU (`maxLevel = pathtrace`).
    PathTracing = 5,
}

impl EstagioRepouso {
    /// Índice numérico do estágio (`0..=4`).
    #[must_use]
    pub const fn nivel(self) -> u8 {
        self as u8
    }

    /// Verdadeiro quando o estágio está refinando acima da prévia interativa.
    #[must_use]
    pub const fn em_repouso(self) -> bool {
        !matches!(self, Self::Movendo)
    }
}

/// Configuração da escada de refino (limiares, teto do painel e orçamento do nível de máquina).
#[derive(Debug, Clone, PartialEq)]
pub struct RefinoConfig {
    pub ativo: bool,
    pub nivel_maximo: IdleRefinementLevel,
    pub atraso_inicial_ms: u64,
    pub estagio_2_ms: u64,
    pub estagio_3_ms: u64,
    pub estagio_4_ms: u64,
    pub estagio_5_ms: u64,
    pub max_quadros: u32,
    pub orcamento: OrcamentoNivel,
}

impl Default for RefinoConfig {
    fn default() -> Self {
        let orc = orcamento(NivelQualidade::Alto);
        Self {
            ativo: true,
            nivel_maximo: IdleRefinementLevel::Capture,
            atraso_inicial_ms: REFINO_ATRASO_INICIAL_MS,
            estagio_2_ms: REFINO_ESTAGIO_2_MS,
            estagio_3_ms: REFINO_ESTAGIO_3_MS,
            estagio_4_ms: REFINO_ESTAGIO_4_MS,
            estagio_5_ms: REFINO_ESTAGIO_5_PATHTRACE_MS,
            max_quadros: orc.amostras_refino_max,
            orcamento: orc,
        }
    }
}

impl RefinoConfig {
    /// Deriva a configuração a partir de `RenderSettings::quality` usando o orçamento `Alto`.
    #[must_use]
    pub fn from_quality(quality: &Quality) -> Self {
        Self::from_quality_and_orcamento(quality, orcamento(NivelQualidade::Alto))
    }

    /// Deriva a configuração combinando `RenderSettings::quality` com o orçamento do nível da máquina.
    #[must_use]
    pub fn from_quality_and_orcamento(quality: &Quality, orc: OrcamentoNivel) -> Self {
        let nivel_maximo = quality.idle_refinement_max_level();
        let base_max = orc.amostras_refino_max.max(1);
        let max_quadros = match nivel_maximo {
            IdleRefinementLevel::Preview => base_max.min(64),
            IdleRefinementLevel::High => base_max.min(128),
            IdleRefinementLevel::Capture => base_max,
            IdleRefinementLevel::Pathtrace => base_max.max(REFINO_MAX_QUADROS_PATHTRACE),
        };
        Self {
            ativo: quality.idle_refinement_enabled(),
            nivel_maximo,
            max_quadros,
            orcamento: orc,
            ..Self::default()
        }
    }

    /// Limiar de tempo mínimo (ms) para o próximo estágio após `estagio`, se ainda não estiver no teto.
    #[must_use]
    pub fn proximo_limiar_ms(&self, estagio: EstagioRepouso) -> Option<u64> {
        let teto = max_estagio_para(self.nivel_maximo);
        if estagio >= teto || !self.ativo {
            return None;
        }
        match estagio {
            EstagioRepouso::Movendo => Some(self.atraso_inicial_ms),
            EstagioRepouso::ResolucaoCheia | EstagioRepouso::RefinoMedio | EstagioRepouso::RefinoAlto | EstagioRepouso::RefinoCaptura => {
                (self.nivel_maximo == IdleRefinementLevel::Pathtrace).then_some(self.estagio_5_ms)
            }
            EstagioRepouso::PathTracing => None,
        }
    }
}

/// Estágio máximo permitido pelo patamar escolhido na UI (`Prévia | Alto | Captura | Traçado`).
#[must_use]
pub const fn max_estagio_para(nivel: IdleRefinementLevel) -> EstagioRepouso {
    match nivel {
        IdleRefinementLevel::Preview => EstagioRepouso::ResolucaoCheia,
        IdleRefinementLevel::High => EstagioRepouso::RefinoAlto,
        IdleRefinementLevel::Capture => EstagioRepouso::RefinoCaptura,
        IdleRefinementLevel::Pathtrace => EstagioRepouso::PathTracing,
    }
}

/// Determina o estágio alvo dado o tempo contínuo em repouso (`parado_ms`) e a configuração.
///
/// Frente F6: entra direto na acumulação progressiva única ao vencer `atraso_inicial_ms`, sem
/// degraus intermediários que zerariam o histórico do TAA.
#[must_use]
pub fn estagio_para_tempo(parado_ms: u64, config: &RefinoConfig) -> EstagioRepouso {
    if !config.ativo || parado_ms < config.atraso_inicial_ms {
        return EstagioRepouso::Movendo;
    }
    match config.nivel_maximo {
        IdleRefinementLevel::Preview => EstagioRepouso::ResolucaoCheia,
        IdleRefinementLevel::High => EstagioRepouso::RefinoAlto,
        IdleRefinementLevel::Capture => EstagioRepouso::RefinoCaptura,
        IdleRefinementLevel::Pathtrace => {
            if parado_ms >= config.estagio_5_ms {
                EstagioRepouso::PathTracing
            } else {
                EstagioRepouso::RefinoCaptura
            }
        }
    }
}

/// Teto de quadros acumulados dentro de um estágio específico.
#[must_use]
pub fn limite_quadros_estagio(estagio: EstagioRepouso, max_quadros: u32) -> u32 {
    let teto = max_quadros.max(1);
    match estagio {
        EstagioRepouso::Movendo => 0,
        EstagioRepouso::ResolucaoCheia | EstagioRepouso::RefinoMedio | EstagioRepouso::RefinoAlto | EstagioRepouso::RefinoCaptura => teto,
        EstagioRepouso::PathTracing => teto.max(REFINO_MAX_QUADROS_PATHTRACE),
    }
}

/// Peso do quadro atual (`alpha`) na média progressiva em repouso.
///
/// Quando `preservar_historico` é verdadeiro (entrada progressiva única a partir da prévia
/// interativa), começa em `0,5` no quadro 0 e usa `1/(k + 2)` nos seguintes para dar peso igual a
/// todas as amostras sem jamais piorar o 1º quadro do refino. Quando falso (`limpar_acumulacao`),
/// começa em `1,0` e usa `1/(k + 1)`.
#[must_use]
pub fn peso_acumulacao_progressivo(quadro_no_estagio: u32, limite_estagio: u32, preservar_historico: bool) -> f32 {
    let offset = if preservar_historico { 2 } else { 1 };
    let teto = limite_estagio.max(1).saturating_add(u32::from(preservar_historico));
    let denom = quadro_no_estagio.saturating_add(offset).min(teto) as f32;
    (1.0 / denom).clamp(0.0, 1.0)
}

/// Compatibilidade com o cálculo clássico `1/(k + 1)`.
#[must_use]
pub fn peso_acumulacao(quadro_no_estagio: u32, limite_estagio: u32) -> f32 {
    peso_acumulacao_progressivo(quadro_no_estagio, limite_estagio, false)
}

/// Parâmetros aplicados ao [`crate::frame_graph::FrameGraph`] no quadro atual.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PlanoRepouso {
    pub estagio: EstagioRepouso,
    pub forca_resolucao_cheia: bool,
    pub economia_override: Option<Economia>,
    pub acumulando: bool,
    pub limpar_acumulacao: bool,
    pub taa_alpha_still: f32,
    pub taa_bb_sigma: f32,
    pub congelar_exposicao: bool,
    pub tier_override: Option<Tier>,
    pub use_capture_plan: bool,
    pub pcss_blocker_min: u32,
    pub pcss_filter_min: u32,
    pub ssr_full_res: bool,
    pub ssr_habilitado: Option<bool>,
    pub ssr_downscale: Option<u32>,
    pub volumetric_downscale: Option<u32>,
    pub sombras_res_max: Option<u32>,
    pub ddgi_budget: Option<(u32, u32)>,
    pub escala_max_pct: u32,
    pub economia_refino: u8,
    pub alvo_amostras: u32,
    pub ddgi_boost_tier: Option<Tier>,
    pub ao_boost_tier: Option<Tier>,
    pub use_path_tracer: bool,
    pub amostra_indice: u32,
    pub concluido: bool,
    pub continuar_acumulando: bool,
}

impl PlanoRepouso {
    /// Plano neutro (movendo ou desligado): zero alteração sobre a prévia padrão W60.
    #[must_use]
    pub const fn inativo() -> Self {
        Self {
            estagio: EstagioRepouso::Movendo,
            forca_resolucao_cheia: false,
            economia_override: None,
            acumulando: false,
            limpar_acumulacao: false,
            taa_alpha_still: render_post::params::TAA_ALPHA_STILL,
            taa_bb_sigma: render_post::params::TAA_BB_SIGMA,
            congelar_exposicao: false,
            tier_override: None,
            use_capture_plan: false,
            pcss_blocker_min: 0,
            pcss_filter_min: 0,
            ssr_full_res: false,
            ssr_habilitado: None,
            ssr_downscale: None,
            volumetric_downscale: None,
            sombras_res_max: None,
            ddgi_budget: None,
            escala_max_pct: 100,
            economia_refino: 0,
            alvo_amostras: 0,
            ddgi_boost_tier: None,
            ao_boost_tier: None,
            use_path_tracer: false,
            amostra_indice: 0,
            concluido: true,
            continuar_acumulando: false,
        }
    }

    /// Monta o plano para o estágio e os contadores atuais sem economia extra.
    #[must_use]
    pub fn para_estado(estagio: EstagioRepouso, quadros_no_estagio: u32, _amostras_totais: u32, config: &RefinoConfig) -> Self {
        Self::para_estado_com_economia(estagio, quadros_no_estagio, _amostras_totais, config, 0)
    }

    /// Monta o plano com nível de economia dinâmica do governador de refino (`0..=REFINO_ECONOMIA_MAX`).
    #[must_use]
    pub fn para_estado_com_economia(
        estagio: EstagioRepouso,
        quadros_no_estagio: u32,
        _amostras_totais: u32,
        config: &RefinoConfig,
        economia_refino: u8,
    ) -> Self {
        if estagio == EstagioRepouso::Movendo || !config.ativo {
            return Self::inativo();
        }
        let econ = economia_refino.min(REFINO_ECONOMIA_MAX);
        let limite = limite_quadros_estagio(estagio, config.max_quadros);
        let teto = max_estagio_para(config.nivel_maximo);
        let concluido = estagio >= teto && quadros_no_estagio >= limite;
        let use_path_tracer = matches!(estagio, EstagioRepouso::PathTracing);
        let limpar_acumulacao = use_path_tracer && quadros_no_estagio == 0;
        let alpha = peso_acumulacao_progressivo(quadros_no_estagio, limite, !use_path_tracer);
        let escala_max_pct = ((config.orcamento.escala_max * 100.0).round() as u32).clamp(50, 100);
        let ssr_downscale = Some(match econ {
            0 => 1,
            1 => 2,
            _ => 4,
        });
        let ssr_cheio = econ == 0;
        let volumetric_downscale = Some(if econ == 0 {
            render_raster::volumetric::VOLUMETRIC_DOWNSCALE.max(2)
        } else {
            4
        });
        let ddgi_budget = Some(match econ {
            0 => REFINO_DDGI_BUDGET_NIVEL_0,
            1 => REFINO_DDGI_BUDGET_NIVEL_1,
            _ => REFINO_DDGI_BUDGET_NIVEL_2,
        });
        let sombras_res_max = Some(match econ {
            0 => config.orcamento.sombras_res,
            1 => config.orcamento.sombras_res.min(2_048),
            _ => config.orcamento.sombras_res.min(1_024),
        });
        let ssr_habilitado = Some(config.orcamento.ssr);
        let pcss_blocker = if econ >= 1 {
            REFINO_PCSS_PROGRESSIVO_ECONOMIA_BLOCKER_TAPS
        } else {
            REFINO_PCSS_PROGRESSIVO_TAPS
        };
        let pcss_filter = REFINO_PCSS_PROGRESSIVO_TAPS;
        let (tier_override, use_capture_plan, pcss_blocker_min, pcss_filter_min, ssr_full_res, ddgi_boost_tier, ao_boost_tier) =
            match estagio {
                EstagioRepouso::Movendo => unreachable!(),
                EstagioRepouso::ResolucaoCheia => (None, false, pcss_blocker, pcss_filter, false, None, None),
                EstagioRepouso::RefinoMedio => (
                    None,
                    false,
                    pcss_blocker,
                    pcss_filter,
                    ssr_cheio,
                    Some(Tier::High),
                    Some(Tier::High),
                ),
                EstagioRepouso::RefinoAlto => (
                    Some(Tier::High),
                    false,
                    pcss_blocker,
                    pcss_filter,
                    ssr_cheio,
                    Some(Tier::High),
                    Some(Tier::High),
                ),
                EstagioRepouso::RefinoCaptura | EstagioRepouso::PathTracing => (
                    Some(Tier::Capture),
                    true,
                    pcss_blocker,
                    pcss_filter,
                    ssr_cheio,
                    None,
                    None,
                ),
            };
        Self {
            estagio,
            forca_resolucao_cheia: true,
            economia_override: Some(Economia::CHEIO),
            acumulando: true,
            limpar_acumulacao,
            taa_alpha_still: alpha,
            taa_bb_sigma: TAA_PROGRESSIVE_BB_SIGMA,
            congelar_exposicao: true,
            tier_override,
            use_capture_plan,
            pcss_blocker_min,
            pcss_filter_min,
            ssr_full_res,
            ssr_habilitado,
            ssr_downscale,
            volumetric_downscale,
            sombras_res_max,
            ddgi_budget,
            escala_max_pct,
            economia_refino: econ,
            alvo_amostras: limite,
            ddgi_boost_tier,
            ao_boost_tier,
            use_path_tracer,
            amostra_indice: quadros_no_estagio,
            concluido,
            continuar_acumulando: !concluido && quadros_no_estagio < limite,
        }
    }

    /// Verdadeiro quando o quadro roda em qualquer estágio de refino acima da prévia interativa.
    #[must_use]
    pub const fn em_repouso(&self) -> bool {
        self.estagio.em_repouso()
    }
}

/// Taps de filtro espiral do PCSS em movimento com upscale (1 degrau acima dos 8 taps padrão).
// spec: ficha G-upscale (2026-11-28) — penumbra mais suave mantendo >= 60 fps a 720p.
pub const UPSCALE_PCSS_BLOCKER_TAPS: u32 = 8;
// spec: ficha G-upscale (2026-11-28) — 12 taps de filtro PCSS suavizam a penumbra sem estourar o orçamento.
pub const UPSCALE_PCSS_FILTER_TAPS: u32 = 12;
/// Direções extras de GTAO em movimento com upscale (10 vs 8 padrão, em meia resolução).
// spec: ficha G-upscale (2026-11-28) — oclusão de contato mais limpa sem custo de full-res.
pub const UPSCALE_AO_DIRECTIONS: u32 = 10;

/// Eleva o plano de sombreamento/AO em 1 degrau quando o upscale temporal em movimento está
/// ativo (`render < display`), reinvestindo parte da economia dos pixels em sombras PCSS mais
/// suaves e oclusão de maior qualidade sem comprometer os 60 fps (`720p`) / 45 fps (`1080p`).
#[must_use]
pub fn plan_para_upscale_em_movimento(mut plan: render_core::QualityPlan, upscaling_moving: bool) -> render_core::QualityPlan {
    if !upscaling_moving {
        return plan;
    }
    if plan.shadow.cascades > 0 {
        plan.shadow.pcss_blocker_taps = plan.shadow.pcss_blocker_taps.max(UPSCALE_PCSS_BLOCKER_TAPS);
        plan.shadow.pcss_filter_taps = plan.shadow.pcss_filter_taps.max(UPSCALE_PCSS_FILTER_TAPS);
    }
    if plan.tier == Tier::Medium {
        plan.ao.directions = plan.ao.directions.max(UPSCALE_AO_DIRECTIONS);
    }
    plan
}

/// Resultado de [`RefinoRepouso::observar`] para o loop da prévia.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct AcaoRepouso {
    pub estagio: EstagioRepouso,
    pub estagio_anterior: EstagioRepouso,
    pub estagio_mudou: bool,
    pub saiu_do_repouso: bool,
    pub plano: PlanoRepouso,
}

/// Máquina de estados pura do refino em repouso (sem relógio do sistema).
#[derive(Debug, Clone, Default)]
pub struct RefinoRepouso {
    ultimo_movimento_ms: Option<u64>,
    estagio_atual: EstagioRepouso,
    quadros_no_estagio: u32,
    amostras_totais: u32,
    economia_refino: u8,
    tempos_gpu: [f64; REFINO_JANELA_TEMPO_QUADROS],
    tempos_cursor: usize,
    tempos_qtd: usize,
    quadros_rapidos_seguidos: u32,
}

impl RefinoRepouso {
    /// Cria a máquina de estados no estágio inicial (`Movendo`).
    #[must_use]
    pub const fn novo() -> Self {
        Self {
            ultimo_movimento_ms: None,
            estagio_atual: EstagioRepouso::Movendo,
            quadros_no_estagio: 0,
            amostras_totais: 0,
            economia_refino: 0,
            tempos_gpu: [0.0; REFINO_JANELA_TEMPO_QUADROS],
            tempos_cursor: 0,
            tempos_qtd: 0,
            quadros_rapidos_seguidos: 0,
        }
    }

    /// Estágio atual sem avançar o relógio.
    #[must_use]
    pub const fn estagio(&self) -> EstagioRepouso {
        self.estagio_atual
    }

    /// Amostras já submetidas no estágio de refino corrente.
    #[must_use]
    pub const fn amostras_acumuladas(&self) -> u32 {
        self.quadros_no_estagio
    }

    /// Nível de economia dinâmica aplicado pelo governador de refino (`0..=2`).
    #[must_use]
    pub const fn economia_refino(&self) -> u8 {
        self.economia_refino
    }

    /// Alvo de amostras para o estágio atual dado `config`.
    #[must_use]
    pub fn alvo_amostras(&self, config: &RefinoConfig) -> u32 {
        if !config.ativo {
            return 0;
        }
        let estagio = if self.estagio_atual.em_repouso() {
            self.estagio_atual
        } else {
            max_estagio_para(config.nivel_maximo)
        };
        limite_quadros_estagio(estagio, config.max_quadros)
    }

    /// Verdadeiro quando o refino atingiu o estágio máximo e acumulou todas as amostras alvo.
    #[must_use]
    pub fn concluido(&self, config: &RefinoConfig) -> bool {
        if !config.ativo || !self.estagio_atual.em_repouso() {
            return false;
        }
        let teto = max_estagio_para(config.nivel_maximo);
        let limite = limite_quadros_estagio(self.estagio_atual, config.max_quadros);
        self.estagio_atual >= teto && self.quadros_no_estagio >= limite
    }

    /// Zera todo o histórico de repouso (ex.: após voltar da captura still).
    pub fn reiniciar(&mut self) {
        self.ultimo_movimento_ms = None;
        self.estagio_atual = EstagioRepouso::Movendo;
        self.quadros_no_estagio = 0;
        self.amostras_totais = 0;
        self.economia_refino = 0;
        self.tempos_gpu = [0.0; REFINO_JANELA_TEMPO_QUADROS];
        self.tempos_cursor = 0;
        self.tempos_qtd = 0;
        self.quadros_rapidos_seguidos = 0;
    }

    /// Alimenta o governador dinâmico do refino com o tempo de GPU medido (ms).
    /// Mantém cada quadro dentro do orçamento (~16 ms) sem reiniciar a acumulação do TAA.
    pub fn registrar_tempo_quadro(&mut self, gpu_ms: f64, alvo_ms: f64) {
        if !self.estagio_atual.em_repouso() || !gpu_ms.is_finite() || gpu_ms <= 0.0 {
            return;
        }
        self.tempos_gpu[self.tempos_cursor] = gpu_ms;
        self.tempos_cursor = (self.tempos_cursor + 1) % REFINO_JANELA_TEMPO_QUADROS;
        if self.tempos_qtd < REFINO_JANELA_TEMPO_QUADROS {
            self.tempos_qtd += 1;
        }
        let media = self.tempos_gpu[..self.tempos_qtd].iter().sum::<f64>() / self.tempos_qtd as f64;
        let teto = alvo_ms.clamp(10.0, REFINO_ALVO_QUADRO_MS);
        if media > teto * 1.05 {
            self.quadros_rapidos_seguidos = 0;
            if self.economia_refino < REFINO_ECONOMIA_MAX && self.tempos_qtd >= 2 {
                self.economia_refino += 1;
                self.tempos_qtd = 0;
                self.tempos_cursor = 0;
            }
        } else if media < teto * 0.72 && self.economia_refino > 0 {
            self.quadros_rapidos_seguidos = self.quadros_rapidos_seguidos.saturating_add(1);
            if self.quadros_rapidos_seguidos >= REFINO_HISTERESE_PROMOVER_QUADROS {
                self.economia_refino -= 1;
                self.quadros_rapidos_seguidos = 0;
                self.tempos_qtd = 0;
                self.tempos_cursor = 0;
            }
        } else {
            self.quadros_rapidos_seguidos = 0;
        }
    }

    /// Atualiza o estado para o instante `now_ms`. Qualquer mudança (`houve_mudanca = true`)
    /// derruba o refino para `Movendo` no mesmo quadro.
    pub fn observar(&mut self, now_ms: u64, houve_mudanca: bool, config: &RefinoConfig) -> AcaoRepouso {
        let anterior = self.estagio_atual;
        if !config.ativo {
            self.reiniciar();
            self.ultimo_movimento_ms = Some(now_ms);
            return AcaoRepouso {
                estagio: EstagioRepouso::Movendo,
                estagio_anterior: anterior,
                estagio_mudou: anterior != EstagioRepouso::Movendo,
                saiu_do_repouso: anterior.em_repouso(),
                plano: PlanoRepouso::inativo(),
            };
        }

        if houve_mudanca || self.ultimo_movimento_ms.is_none() {
            self.reiniciar();
            self.ultimo_movimento_ms = Some(now_ms);
            return AcaoRepouso {
                estagio: EstagioRepouso::Movendo,
                estagio_anterior: anterior,
                estagio_mudou: anterior != EstagioRepouso::Movendo,
                saiu_do_repouso: anterior.em_repouso(),
                plano: PlanoRepouso::inativo(),
            };
        }

        let parado_ms = now_ms.saturating_sub(self.ultimo_movimento_ms.unwrap_or(now_ms));
        let alvo = estagio_para_tempo(parado_ms, config);
        let mudou = alvo != anterior;
        if mudou {
            self.estagio_atual = alvo;
            self.quadros_no_estagio = 0;
            self.tempos_qtd = 0;
            self.tempos_cursor = 0;
            self.quadros_rapidos_seguidos = 0;
        }
        let plano = PlanoRepouso::para_estado_com_economia(
            self.estagio_atual,
            self.quadros_no_estagio,
            self.amostras_totais,
            config,
            self.economia_refino,
        );
        AcaoRepouso {
            estagio: self.estagio_atual,
            estagio_anterior: anterior,
            estagio_mudou: mudou,
            saiu_do_repouso: false,
            plano,
        }
    }

    /// Registra um quadro efetivamente submetido no estágio corrente para avançar o divisor `1/N`.
    pub fn registrar_quadro_submetido(&mut self) {
        if self.estagio_atual.em_repouso() {
            self.quadros_no_estagio = self.quadros_no_estagio.saturating_add(1);
            self.amostras_totais = self.amostras_totais.saturating_add(1);
        }
    }

    /// Deve forçar o despertar do gate quando o próximo limiar de tempo vencer mesmo após o
    /// estágio atual já ter atingido o próprio sub-limite de quadros?
    #[must_use]
    pub fn aguardando_proximo_limiar(&self, now_ms: u64, config: &RefinoConfig) -> bool {
        let Some(limiar) = config.proximo_limiar_ms(self.estagio_atual) else {
            return false;
        };
        let Some(inicio) = self.ultimo_movimento_ms else {
            return false;
        };
        now_ms.saturating_sub(inicio) >= limiar
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn entrada_direta_em_250ms_sem_zerar_historico_e_dentro_do_orcamento() {
        let cfg = RefinoConfig::default();
        let mut r = RefinoRepouso::novo();

        // t=0: abertura conta como referência; antes de 250 ms segue em prévia normal.
        assert_eq!(r.observar(0, false, &cfg).estagio, EstagioRepouso::Movendo);
        assert_eq!(r.observar(249, false, &cfg).estagio, EstagioRepouso::Movendo);

        // 0,25 s -> entra direto no alvo progressivo (`RefinoCaptura`), sem degraus com wipe.
        let a1 = r.observar(250, false, &cfg);
        assert_eq!(a1.estagio, EstagioRepouso::RefinoCaptura);
        assert!(a1.estagio_mudou);
        assert!(a1.plano.forca_resolucao_cheia);
        assert!(a1.plano.congelar_exposicao);
        assert!(a1.plano.acumulando);
        assert!(!a1.plano.limpar_acumulacao, "1º quadro preserva histórico TAA aquecido");
        assert!(a1.plano.ssr_full_res, "SSR em resolução cheia quando econ=0 garante paridade");
        assert_eq!(a1.plano.ssr_downscale, Some(1));
        assert_eq!(a1.plano.volumetric_downscale, Some(render_raster::volumetric::VOLUMETRIC_DOWNSCALE));
        assert_eq!(a1.plano.pcss_blocker_min, REFINO_PCSS_PROGRESSIVO_TAPS);
        assert_eq!(a1.plano.ddgi_budget, Some(REFINO_DDGI_BUDGET_NIVEL_0));
        assert_eq!(a1.plano.sombras_res_max, Some(2_048));
        assert_eq!(a1.plano.alvo_amostras, 256);

        // Em 3,0 s continua no mesmo estágio sem reiniciar acumulação.
        let a4 = r.observar(3_000, false, &cfg);
        assert_eq!(a4.estagio, EstagioRepouso::RefinoCaptura);
        assert!(!a4.estagio_mudou);
        assert!(!a4.plano.limpar_acumulacao);
    }

    #[test]
    fn orcamento_por_nivel_define_alvo_de_amostras_e_encerra_apos_convergir() {
        let basico_cfg = RefinoConfig::from_quality_and_orcamento(&Quality::default(), orcamento(NivelQualidade::Basico));
        assert_eq!(basico_cfg.max_quadros, 64);

        let medio_cfg = RefinoConfig::from_quality_and_orcamento(&Quality::default(), orcamento(NivelQualidade::Medio));
        assert_eq!(medio_cfg.max_quadros, 128);

        let alto_cfg = RefinoConfig::from_quality_and_orcamento(&Quality::default(), orcamento(NivelQualidade::Alto));
        assert_eq!(alto_cfg.max_quadros, 256);

        let ref_cfg = RefinoConfig::from_quality_and_orcamento(&Quality::default(), orcamento(NivelQualidade::Referencia));
        assert_eq!(ref_cfg.max_quadros, 1_024);

        let preview_cfg = RefinoConfig::from_quality_and_orcamento(
            &Quality {
                idle_refinement: Some(render_core::settings::IdleRefinementSettings {
                    enabled: true,
                    max_level: IdleRefinementLevel::Preview,
                }),
                ..Quality::default()
            },
            orcamento(NivelQualidade::Alto),
        );
        assert_eq!(preview_cfg.max_quadros, 64);
        assert_eq!(estagio_para_tempo(10_000, &preview_cfg), EstagioRepouso::ResolucaoCheia);

        let mut r = RefinoRepouso::novo();
        assert_eq!(r.observar(0, false, &basico_cfg).estagio, EstagioRepouso::Movendo);
        for step in 0..basico_cfg.max_quadros {
            let acao = r.observar(300 + u64::from(step) * 16, false, &basico_cfg);
            assert!(!acao.plano.concluido);
            assert!(acao.plano.continuar_acumulando);
            r.registrar_quadro_submetido();
        }
        assert!(r.concluido(&basico_cfg));
        let fim = r.observar(2_000, false, &basico_cfg);
        assert!(fim.plano.concluido);
        assert!(!fim.plano.continuar_acumulando);
    }

    #[test]
    fn movimento_zera_repouso_e_pesos_convergem_suavemente_desde_o_quadro_zero() {
        let cfg = RefinoConfig::default();
        let mut r = RefinoRepouso::novo();
        r.observar(0, false, &cfg);
        let a = r.observar(300, false, &cfg);
        assert_eq!(a.estagio, EstagioRepouso::RefinoCaptura);
        assert!(!a.plano.limpar_acumulacao);
        assert!((a.plano.taa_alpha_still - 0.5).abs() < 1e-6);

        r.registrar_quadro_submetido();
        let b = r.observar(316, false, &cfg);
        assert!(!b.plano.limpar_acumulacao);
        assert!((b.plano.taa_alpha_still - (1.0 / 3.0)).abs() < 1e-6);

        r.registrar_quadro_submetido();
        let c = r.observar(332, false, &cfg);
        assert!((c.plano.taa_alpha_still - 0.25).abs() < 1e-6);

        // Piso 1/64 no cálculo clássico.
        assert!((peso_acumulacao(100, 64) - (1.0 / 64.0)).abs() < 1e-6);

        // Qualquer mudança zera no mesmo quadro, descongelando exposição e voltando ao orçamento.
        let reset = r.observar(332, true, &cfg);
        assert_eq!(reset.estagio, EstagioRepouso::Movendo);
        assert!(reset.saiu_do_repouso);
        assert!(!reset.plano.forca_resolucao_cheia);
        assert!(!reset.plano.congelar_exposicao);
        assert!(!reset.plano.acumulando);
    }

    #[test]
    fn governador_dinamico_reduz_custo_acima_de_16ms_sem_zerar_acumulacao() {
        let cfg = RefinoConfig::default();
        let mut r = RefinoRepouso::novo();
        r.observar(0, false, &cfg);
        let q0 = r.observar(300, false, &cfg);
        assert_eq!(q0.plano.economia_refino, 0);

        // Quadros acima de 16 ms degradam economia_refino (0 -> 1 -> 2) sem perder amostras.
        r.registrar_quadro_submetido();
        r.registrar_tempo_quadro(22.0, 16.0);
        r.registrar_tempo_quadro(22.0, 16.0);
        assert_eq!(r.economia_refino(), 1);
        let q1 = r.observar(332, false, &cfg);
        assert_eq!(q1.plano.ddgi_budget, Some(REFINO_DDGI_BUDGET_NIVEL_1));
        assert_eq!(q1.plano.pcss_blocker_min, REFINO_PCSS_PROGRESSIVO_ECONOMIA_BLOCKER_TAPS);
        assert_eq!(q1.plano.pcss_filter_min, REFINO_PCSS_PROGRESSIVO_TAPS);
        assert_eq!(q1.plano.ssr_downscale, Some(2));
        assert!(!q1.plano.ssr_full_res);
        assert!(!q1.plano.limpar_acumulacao);
        assert_eq!(r.amostras_acumuladas(), 1);

        // Quadros rápidos seguidos promovem de volta após histerese.
        for _ in 0..REFINO_HISTERESE_PROMOVER_QUADROS {
            r.registrar_tempo_quadro(8.0, 16.0);
        }
        assert_eq!(r.economia_refino(), 0);
    }

    #[test]
    fn desligado_nunca_sai_do_estagio_movendo() {
        let cfg = RefinoConfig {
            ativo: false,
            ..RefinoConfig::default()
        };
        let mut r = RefinoRepouso::novo();
        assert_eq!(r.observar(0, false, &cfg).estagio, EstagioRepouso::Movendo);
        let parado = r.observar(10_000, false, &cfg);
        assert_eq!(parado.estagio, EstagioRepouso::Movendo);
        assert!(!parado.plano.forca_resolucao_cheia);
    }

    #[test]
    fn upscale_em_movimento_promove_pcss_e_ao_em_um_degrau() {
        let base = render_core::QualityPlan::for_tier(Tier::Medium);
        let unchanged = plan_para_upscale_em_movimento(base, false);
        assert_eq!(unchanged.shadow.pcss_blocker_taps, base.shadow.pcss_blocker_taps);
        assert_eq!(unchanged.ao.directions, base.ao.directions);

        let boosted = plan_para_upscale_em_movimento(base, true);
        assert!(boosted.shadow.pcss_blocker_taps >= UPSCALE_PCSS_BLOCKER_TAPS);
        assert!(boosted.shadow.pcss_filter_taps >= UPSCALE_PCSS_FILTER_TAPS);
        assert!(boosted.ao.directions >= UPSCALE_AO_DIRECTIONS);
    }

    #[test]
    fn pathtrace_entra_no_estagio_5_e_zera_no_mesmo_quadro_ao_mover() {
        let cfg = RefinoConfig {
            nivel_maximo: IdleRefinementLevel::Pathtrace,
            ..RefinoConfig::default()
        };
        let mut r = RefinoRepouso::novo();
        assert_eq!(r.observar(0, false, &cfg).estagio, EstagioRepouso::Movendo);
        let a4 = r.observar(REFINO_ESTAGIO_4_MS, false, &cfg);
        assert_eq!(a4.estagio, EstagioRepouso::RefinoCaptura);
        assert!(!a4.plano.use_path_tracer);

        let a5 = r.observar(REFINO_ESTAGIO_5_PATHTRACE_MS, false, &cfg);
        assert_eq!(a5.estagio, EstagioRepouso::PathTracing);
        assert!(a5.plano.use_path_tracer);
        assert!(a5.plano.limpar_acumulacao);
        assert!(a5.plano.forca_resolucao_cheia);
        assert!(a5.plano.congelar_exposicao);

        // Movimento zera para Movendo imediatamente sem passar pelos estágios anteriores.
        let reset = r.observar(REFINO_ESTAGIO_5_PATHTRACE_MS + 16, true, &cfg);
        assert_eq!(reset.estagio, EstagioRepouso::Movendo);
        assert!(reset.saiu_do_repouso);
        assert!(!reset.plano.use_path_tracer);
    }
}
