//! Medidas puras do banco de fluidez headless (ficha r06).
//!
//! O exemplo `banco_fluidez` só faz E/S, relógio e GPU; aqui ficam os percentis, o resumo e a
//! montagem do JSON. Tudo é determinístico: a mesma lista de amostras gera o mesmo objeto, com
//! valores literais conferidos nos testes (sem GPU, sem relógio e sem arquivo).

use serde_json::{json, Value};

/// Identificador do formato do JSON gravado por `banco_fluidez --saida`.
// fonte: ficha r06 — o JSON é o contrato consumido pelo coordenador entre execuções.
pub const SCHEMA: &str = "hestia.banco-fluidez/1";

/// Estatísticas de uma série de tempos de quadro, em milissegundos.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct EstatisticasTempo {
    pub p50_ms: f64,
    pub p95_ms: f64,
    pub p99_ms: f64,
    pub min_ms: f64,
    pub max_ms: f64,
    pub media_ms: f64,
    pub amostras: usize,
}

/// Percentil por posto (nearest-rank): `p` em 0…1; `None` para lista vazia.
///
/// `p50` de 10 valores usa o 5º menor; `p95`/`p99` usam o teto do posto, como no `bench.rs`.
#[must_use]
pub fn percentil(amostras: &[f64], p: f64) -> Option<f64> {
    if amostras.is_empty() {
        return None;
    }
    let mut copia = amostras.to_vec();
    copia.sort_by(f64::total_cmp);
    let posto = (p.clamp(0.0, 1.0) * copia.len() as f64).ceil().max(1.0) as usize;
    Some(copia[posto.min(copia.len()) - 1])
}

/// p50/p95/p99, mínimo, máximo e média de uma série. A entrada não é alterada.
#[must_use]
pub fn estatisticas(amostras: &[f64]) -> Option<EstatisticasTempo> {
    if amostras.is_empty() {
        return None;
    }
    let min_ms = amostras.iter().copied().fold(f64::INFINITY, f64::min);
    let max_ms = amostras.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    Some(EstatisticasTempo {
        p50_ms: percentil(amostras, 0.50)?,
        p95_ms: percentil(amostras, 0.95)?,
        p99_ms: percentil(amostras, 0.99)?,
        min_ms,
        max_ms,
        media_ms: amostras.iter().sum::<f64>() / amostras.len() as f64,
        amostras: amostras.len(),
    })
}

/// Medição de um modo de câmera (parada, órbita ou caminhada) em uma cena/escala.
#[derive(Debug, Clone, PartialEq)]
pub struct MedicaoModo {
    pub modo: String,
    pub amostras_ms: Vec<f64>,
    /// Pico de RAM do processo (`VmHWM`) observado ao terminar o modo.
    pub ram_pico_mib: Option<f64>,
}

/// Medição de uma cena em uma escala de resolução.
#[derive(Debug, Clone, PartialEq)]
pub struct MedicaoCena {
    pub id: String,
    pub arquivo: String,
    pub triangulos: u64,
    pub modos: Vec<MedicaoModo>,
}

/// Medição de uma escala de resolução (1,0 / 0,75 / 0,5), com as cenas e modos.
#[derive(Debug, Clone, PartialEq)]
pub struct MedicaoEscala {
    pub escala: f64,
    pub largura_render: u32,
    pub altura_render: u32,
    pub cenas: Vec<MedicaoCena>,
}

/// Identidade do adaptador que executou o banco (nunca mascara software como GPU).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AdaptadorFluidez<'a> {
    pub nome: &'a str,
    pub backend: &'a str,
    pub tipo: &'a str,
    pub driver: &'a str,
    pub software: bool,
}

/// Entrada de [`json_resultado`]: tudo o que o relatório de fluidez precisa.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ResumoFluidez<'a> {
    /// Resolução de saída (a escala interna muda, a saída não).
    pub largura: u32,
    pub altura: u32,
    pub quadros: u32,
    pub aquecimento: u32,
    pub rapido: bool,
    /// Como o tempo por quadro foi medido (`submit+poll` no caminho atual).
    pub metodo_tempo: &'a str,
    /// O adaptador oferece `TIMESTAMP_QUERY` (o frame graph ainda não expõe a escrita).
    pub timestamps_suportados: bool,
    /// `true` somente se o exemplo conseguiu medir com timestamp queries de GPU.
    pub timestamps_usados: bool,
    pub adaptador: AdaptadorFluidez<'a>,
    /// Pico de RAM do processo ao fim da execução (`VmHWM`, MiB).
    pub ram_pico_mib: Option<f64>,
    pub escalas: &'a [MedicaoEscala],
}

/// Arredonda para `casas` decimais (usado só na fronteira do JSON/sumário).
#[must_use]
pub fn arredondar(valor: f64, casas: u32) -> f64 {
    let fator = 10_f64.powi(i32::try_from(casas).unwrap_or(3));
    (valor * fator).round() / fator
}

fn numero(valor: f64) -> Value {
    if valor.is_finite() {
        json!(arredondar(valor, 3))
    } else {
        Value::Null
    }
}

fn numero_opcao(valor: Option<f64>) -> Value {
    valor.map_or(Value::Null, numero)
}

fn modo_json(modo: &MedicaoModo) -> Value {
    let stats = estatisticas(&modo.amostras_ms);
    json!({
        "modo": modo.modo,
        "quadros": modo.amostras_ms.len(),
        "p50Ms": numero(stats.map_or(f64::NAN, |s| s.p50_ms)),
        "p95Ms": numero(stats.map_or(f64::NAN, |s| s.p95_ms)),
        "p99Ms": numero(stats.map_or(f64::NAN, |s| s.p99_ms)),
        "minMs": numero(stats.map_or(f64::NAN, |s| s.min_ms)),
        "maxMs": numero(stats.map_or(f64::NAN, |s| s.max_ms)),
        "mediaMs": numero(stats.map_or(f64::NAN, |s| s.media_ms)),
        "ramPicoMiB": numero_opcao(modo.ram_pico_mib),
        "amostrasMs": modo.amostras_ms.iter().map(|ms| numero(*ms)).collect::<Vec<_>>(),
    })
}

/// Monta o JSON documentado em `docs/banco-fluidez.md`.
///
/// A ordem das escalas/cenas/modos é a ordem de execução (nunca `HashMap`), então duas execuções
/// com as mesmas amostras geram exatamente o mesmo documento.
#[must_use]
pub fn json_resultado(resumo: &ResumoFluidez<'_>) -> Value {
    let escalas: Vec<Value> = resumo
        .escalas
        .iter()
        .map(|escala| {
            let cenas: Vec<Value> = escala
                .cenas
                .iter()
                .map(|cena| {
                    json!({
                        "id": cena.id,
                        "arquivo": cena.arquivo,
                        "triangulos": cena.triangulos,
                        "modos": cena.modos.iter().map(modo_json).collect::<Vec<_>>(),
                    })
                })
                .collect();
            json!({
                "escala": numero(escala.escala),
                "larguraRender": escala.largura_render,
                "alturaRender": escala.altura_render,
                "cenas": cenas,
            })
        })
        .collect();
    json!({
        "schema": SCHEMA,
        "resolucao": {
            "largura": resumo.largura,
            "altura": resumo.altura,
        },
        "quadros": resumo.quadros,
        "aquecimento": resumo.aquecimento,
        "rapido": resumo.rapido,
        "metodoTempo": resumo.metodo_tempo,
        "timestampsGpuSuportado": resumo.timestamps_suportados,
        "timestampsUsados": resumo.timestamps_usados,
        "adaptador": {
            "nome": resumo.adaptador.nome,
            "backend": resumo.adaptador.backend,
            "tipo": resumo.adaptador.tipo,
            "driver": resumo.adaptador.driver,
            "software": resumo.adaptador.software,
        },
        "ramPicoMiB": numero_opcao(resumo.ram_pico_mib),
        "escalas": escalas,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn serie_1_a_100() -> Vec<f64> {
        (1..=100).map(f64::from).collect()
    }

    #[test]
    fn percentis_nearest_rank_com_valores_literais() {
        // 1..=100: posto = ceil(p·n). p50 → 50; p95 → 95; p99 → 99.
        let amostras = serie_1_a_100();
        let stats = estatisticas(&amostras).expect("série não vazia");
        assert_eq!(stats.p50_ms, 50.0);
        assert_eq!(stats.p95_ms, 95.0);
        assert_eq!(stats.p99_ms, 99.0);
        assert_eq!(stats.min_ms, 1.0);
        assert_eq!(stats.max_ms, 100.0);
        assert_eq!(stats.media_ms, 50.5);
        assert_eq!(stats.amostras, 100);
        assert_eq!(percentil(&[10.0, 20.0, 30.0], 0.50), Some(20.0));
        assert_eq!(percentil(&[10.0, 20.0, 30.0], 0.99), Some(30.0));
        assert!(estatisticas(&[]).is_none());
        assert!(percentil(&[], 0.5).is_none());
    }

    #[test]
    fn json_do_banco_tem_o_formato_documentado() {
        let escalas = vec![MedicaoEscala {
            escala: 0.5,
            largura_render: 640,
            altura_render: 360,
            cenas: vec![MedicaoCena {
                id: "sintetica".to_owned(),
                arquivo: "tests/render/fixtures/scene-snapshot.small.json".to_owned(),
                triangulos: 12,
                modos: vec![
                    MedicaoModo {
                        modo: "parada".to_owned(),
                        amostras_ms: serie_1_a_100(),
                        ram_pico_mib: Some(321.5),
                    },
                    MedicaoModo {
                        modo: "orbita".to_owned(),
                        amostras_ms: vec![10.0, 20.0, 30.0],
                        ram_pico_mib: Some(322.0),
                    },
                    MedicaoModo {
                        modo: "caminhada".to_owned(),
                        amostras_ms: vec![5.0],
                        ram_pico_mib: None,
                    },
                ],
            }],
        }];
        let adaptador = AdaptadorFluidez {
            nome: "GPU sintética",
            backend: "vulkan",
            tipo: "discretegpu",
            driver: "driver-de-teste",
            software: false,
        };
        let resumo = ResumoFluidez {
            largura: 1280,
            altura: 720,
            quadros: 100,
            aquecimento: 10,
            rapido: false,
            metodo_tempo: "submit+poll",
            timestamps_suportados: true,
            timestamps_usados: false,
            adaptador,
            ram_pico_mib: Some(400.0),
            escalas: &escalas,
        };
        let json = json_resultado(&resumo);

        assert_eq!(json["schema"].as_str(), Some("hestia.banco-fluidez/1"));
        assert_eq!(json["resolucao"]["largura"].as_u64(), Some(1280));
        assert_eq!(json["resolucao"]["altura"].as_u64(), Some(720));
        assert_eq!(json["quadros"].as_u64(), Some(100));
        assert_eq!(json["aquecimento"].as_u64(), Some(10));
        assert_eq!(json["rapido"].as_bool(), Some(false));
        assert_eq!(json["metodoTempo"].as_str(), Some("submit+poll"));
        assert_eq!(json["timestampsGpuSuportado"].as_bool(), Some(true));
        assert_eq!(json["timestampsUsados"].as_bool(), Some(false));
        assert_eq!(json["ramPicoMiB"].as_f64(), Some(400.0));
        assert_eq!(json["adaptador"]["nome"].as_str(), Some("GPU sintética"));
        assert_eq!(json["adaptador"]["software"].as_bool(), Some(false));

        let escala = &json["escalas"][0];
        assert_eq!(escala["escala"].as_f64(), Some(0.5));
        assert_eq!(escala["larguraRender"].as_u64(), Some(640));
        assert_eq!(escala["alturaRender"].as_u64(), Some(360));

        let cena = &escala["cenas"][0];
        assert_eq!(cena["id"].as_str(), Some("sintetica"));
        assert_eq!(cena["triangulos"].as_u64(), Some(12));

        let modos = cena["modos"].as_array().expect("lista de modos");
        assert_eq!(modos.len(), 3);
        assert_eq!(modos[0]["modo"].as_str(), Some("parada"));
        assert_eq!(modos[0]["quadros"].as_u64(), Some(100));
        assert_eq!(modos[0]["p50Ms"].as_f64(), Some(50.0));
        assert_eq!(modos[0]["p95Ms"].as_f64(), Some(95.0));
        assert_eq!(modos[0]["p99Ms"].as_f64(), Some(99.0));
        assert_eq!(modos[0]["minMs"].as_f64(), Some(1.0));
        assert_eq!(modos[0]["maxMs"].as_f64(), Some(100.0));
        assert_eq!(modos[0]["mediaMs"].as_f64(), Some(50.5));
        assert_eq!(modos[0]["ramPicoMiB"].as_f64(), Some(321.5));
        let amostras = modos[0]["amostrasMs"].as_array().expect("amostras");
        assert_eq!(amostras.len(), 100);
        assert_eq!(amostras[0].as_f64(), Some(1.0));
        assert_eq!(amostras[99].as_f64(), Some(100.0));

        // Uma única amostra: p50 = p95 = p99 = 5,0 ms.
        assert_eq!(modos[2]["p50Ms"].as_f64(), Some(5.0));
        assert_eq!(modos[2]["p99Ms"].as_f64(), Some(5.0));
        assert!(modos[2]["ramPicoMiB"].is_null());
    }
}
