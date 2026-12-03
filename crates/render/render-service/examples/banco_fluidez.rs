//! Banco de fluidez headless do render (ficha r06).
//!
//! Roda o frame graph atual **sem janela** sobre três cenas padrão e mede o tempo por quadro em
//! três modos de câmera (parada, órbita contínua e caminhada), em três escalas de resolução
//! (1,0 / 0,75 / 0,5). Cada combinação mede `quadros` quadros (300 por padrão, 30 com `--rapido`)
//! depois de um aquecimento curto, e registra p50/p95/p99, mínimo, máximo, média e o pico de RAM
//! do processo (`/proc/self/status`, `VmHWM`, no Linux).
//!
//! O tempo é **submit+poll**: o `run_frame` submete o quadro e espera a leitura síncrona; é o mesmo
//! relógio de parede usado por `orcamento`. O frame graph ainda não expõe timestamp queries, então o
//! JSON declara `metodoTempo: "submit+poll"` e `timestampsUsados: false` (a capacidade do adaptador
//! aparece em `timestampsGpuSuportado`).
//!
//! Uso (precisa de GPU; o coordenador roda):
//! `cargo run --release -p render-service --example banco_fluidez -- [--saida <json>] [--rapido]`
//!
//! Sem GPU o exemplo sai com mensagem clara e código 1, sem panic. Documentação completa em
//! `docs/banco-fluidez.md`.

use std::path::{Path, PathBuf};
use std::time::Instant;

use render_core::scene::SceneSnapshot;
use render_core::settings::RenderSettings;
use render_core::{Camera, Vec3};
use render_service::banco_fluidez_medidas::{
    arredondar, estatisticas, json_resultado, AdaptadorFluidez, MedicaoCena, MedicaoEscala, MedicaoModo, ResumoFluidez,
};
use render_service::frame_graph::{FrameError, FrameGraph};
use serde_json::Value;

/// Resolução de saída do banco (a escala interna muda; a saída fica fixa).
// fonte: ficha r06 — mesma base de 1280×720 usada no `orcamento`.
const LARGURA: u32 = 1_280;
/// Resolução de saída do banco.
const ALTURA: u32 = 720;
/// Quadros medidos por cena/modo/escala no caminho completo.
// fonte: ficha r06 — 300 quadros para cada modo de câmera.
const QUADROS_PADRAO: u32 = 300;
/// Quadros medidos por cena/modo/escala em `--rapido` (teste rápido).
// fonte: ficha r06 — `--rapido` usa 30 quadros.
const QUADROS_RAPIDO: u32 = 30;
/// Quadros de aquecimento antes de cada medição (cache de nuvens, TAA e exposição assentam).
const AQUECIMENTO: u32 = 10;
/// Escalas de resolução interna, na ordem do relatório.
// fonte: ficha r06 — 1,0 / 0,75 / 0,5.
const ESCALAS: [f64; 3] = [1.0, 0.75, 0.5];
/// Rótulo do método de tempo usado atualmente pelo frame graph.
const METODO_TEMPO: &str = "submit+poll";

/// Uma cena padrão reaproveitada de `tests/render/`.
struct CenaPadrao {
    id: &'static str,
    arquivo: &'static str,
}

/// As três cenas do banco: a leve e a pesada do benchmark, mais a fixture mínima do contrato.
const CENAS: [CenaPadrao; 3] = [
    CenaPadrao {
        id: "REF-praca-v1",
        arquivo: "tests/render/reference/scenes/REF-praca-v1.json",
    },
    CenaPadrao {
        id: "REF-praca-heavy",
        arquivo: "tests/render/reference/scenes/REF-praca-heavy.json",
    },
    CenaPadrao {
        id: "fixture-minima",
        arquivo: "tests/render/fixtures/scene-snapshot.small.json",
    },
];

struct Args {
    saida: PathBuf,
    rapido: bool,
}

struct CenaCarregada {
    id: &'static str,
    arquivo: &'static str,
    snapshot: SceneSnapshot,
    triangulos: u64,
}

fn ler_args() -> Result<Args, String> {
    let mut saida = std::env::temp_dir().join("banco-fluidez.json");
    let mut rapido = false;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--saida" => saida = PathBuf::from(args.next().ok_or("--saida sem valor")?),
            "--rapido" => rapido = true,
            "-h" | "--help" => {
                println!(
                    "uso: banco_fluidez [--saida <json>] [--rapido]\n\
                     \n\
                     Roda 3 cenas × 3 modos (parada, órbita, caminhada) × 3 escalas (1.0, 0.75, 0.5).\n\
                     `--rapido` mede 30 quadros por combinação em vez de 300.\n\
                     `--saida` padrão: {}",
                    std::env::temp_dir().join("banco-fluidez.json").display()
                );
                std::process::exit(0);
            }
            outro => return Err(format!("opção desconhecida: {outro}")),
        }
    }
    Ok(Args { saida, rapido })
}

fn carregar_cenas(raiz: &Path) -> Result<Vec<CenaCarregada>, String> {
    CENAS
        .iter()
        .map(|cena| {
            let caminho = raiz.join(cena.arquivo);
            let bruto = std::fs::read_to_string(&caminho).map_err(|error| format!("{}: {error}", caminho.display()))?;
            let envelope: Value = serde_json::from_str(&bruto).map_err(|error| format!("{}: JSON inválido: {error}", caminho.display()))?;
            let snapshot = envelope
                .get("snapshot")
                .cloned()
                .ok_or_else(|| format!("{}: envelope sem `snapshot`", caminho.display()))?;
            let snapshot: SceneSnapshot =
                serde_json::from_value(snapshot).map_err(|error| format!("{}: snapshot fora de render-scene/1.2: {error}", caminho.display()))?;
            Ok(CenaCarregada {
                id: cena.id,
                arquivo: cena.arquivo,
                triangulos: triangulos(&snapshot),
                snapshot,
            })
        })
        .collect()
}

fn triangulos(cena: &SceneSnapshot) -> u64 {
    cena.entities
        .iter()
        .filter_map(|entidade| entidade.mesh.as_ref())
        .map(|malha| {
            if malha.index_count > 0 {
                u64::from(malha.index_count / 3)
            } else {
                (malha.indices.len() / 3) as u64
            }
        })
        .sum()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Modo {
    Parada,
    Orbita,
    Caminhada,
}

impl Modo {
    const TODOS: [Self; 3] = [Self::Parada, Self::Orbita, Self::Caminhada];

    const fn nome(self) -> &'static str {
        match self {
            Self::Parada => "parada",
            Self::Orbita => "orbita",
            Self::Caminhada => "caminhada",
        }
    }

    fn camera(self, base: Camera, indice: u32, total: u32) -> Camera {
        match self {
            Self::Parada => base,
            Self::Orbita => camera_orbita(base, indice, total),
            Self::Caminhada => camera_caminhada(base, indice, total),
        }
    }
}

/// Órbita contínua: uma volta completa em torno do alvo ao longo de `total` quadros.
fn camera_orbita(base: Camera, indice: u32, total: u32) -> Camera {
    let total = total.max(1);
    let alvo = base.target;
    let dx = base.position.x - alvo.x;
    let dy = base.position.y - alvo.y;
    let raio = (dx * dx + dy * dy).sqrt().max(1.0);
    let angulo0 = dy.atan2(dx);
    let angulo = angulo0 + std::f32::consts::TAU * (indice as f32 / total as f32);
    let mut camera = base;
    camera.position.x = alvo.x + raio * angulo.cos();
    camera.position.y = alvo.y + raio * angulo.sin();
    camera
}

/// Caminhada: 1,4 m/s a 60 fps, com quatro viradas de 90° ao longo do trecho.
fn camera_caminhada(base: Camera, indice: u32, total: u32) -> Camera {
    let total = total.max(1);
    let mut direcao = {
        let dx = base.target.x - base.position.x;
        let dy = base.target.y - base.position.y;
        let comprimento = (dx * dx + dy * dy).sqrt();
        if comprimento > f32::EPSILON {
            (dx / comprimento, dy / comprimento)
        } else {
            (1.0, 0.0)
        }
    };
    // 1,4 m/s a 60 fps: o mesmo passo do roteiro de andar do `banco_previa`.
    let passo = 1.4_f32 / 60.0;
    let segmento = (total / 5).max(1);
    let mut posicao = base.position;
    for i in 0..indice {
        if i > 0 && i % segmento == 0 {
            direcao = (-direcao.1, direcao.0);
        }
        posicao.x += direcao.0 * passo;
        posicao.y += direcao.1 * passo;
    }
    let mut camera = base;
    camera.position = posicao;
    camera.target = Vec3::new(posicao.x + direcao.0, posicao.y + direcao.1, posicao.z);
    camera
}

fn medir(
    graph: &mut FrameGraph,
    cena: &SceneSnapshot,
    settings: &RenderSettings,
    modo: Modo,
    camera: Camera,
    quadros: u32,
    aquecimento: u32,
) -> Result<Vec<f64>, String> {
    // Aquece na pose inicial do trecho medido: o primeiro quadro medido continua a mesma vista,
    // sem um salto de câmera que contaminaria o histórico do TAA.
    let pose_inicial = modo.camera(camera, 0, quadros);
    for _ in 0..aquecimento {
        graph
            .run_frame(cena, &pose_inicial, settings)
            .map_err(|error| format!("aquecimento do modo {}: {error}", modo.nome()))?;
    }
    let mut tempos = Vec::with_capacity(quadros as usize);
    for indice in 0..quadros {
        let pose = modo.camera(camera, indice, quadros);
        let inicio = Instant::now();
        graph
            .run_frame(cena, &pose, settings)
            .map_err(|error| format!("quadro {indice} do modo {}: {error}", modo.nome()))?;
        tempos.push(inicio.elapsed().as_secs_f64() * 1_000.0);
    }
    Ok(tempos)
}

#[cfg(target_os = "linux")]
fn ram_pico_mib() -> Option<f64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let kb = status
        .lines()
        .find_map(|linha| linha.strip_prefix("VmHWM:"))
        .and_then(|valor| valor.split_whitespace().next())
        .and_then(|valor| valor.parse::<u64>().ok())?;
    Some(kb as f64 / 1024.0)
}

#[cfg(not(target_os = "linux"))]
fn ram_pico_mib() -> Option<f64> {
    None
}

fn erro_gpu(erro: FrameError) -> String {
    match erro {
        FrameError::Gpu(mensagem) => format!("GPU indisponível — o banco de fluidez precisa de um adaptador wgpu (Vulkan/GL) para rodar headless: {mensagem}"),
        outro => format!("frame graph: {outro}"),
    }
}

fn executar() -> Result<(), String> {
    let args = ler_args()?;
    let quadros = if args.rapido { QUADROS_RAPIDO } else { QUADROS_PADRAO };
    let raiz = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let cenas = carregar_cenas(&raiz)?;
    let settings: RenderSettings = serde_json::from_str(include_str!("../../../../tests/render/contract/fixtures/settings.default.json"))
        .map_err(|error| format!("settings.default.json: {error}"))?;

    let mut graph = FrameGraph::new(LARGURA, ALTURA).map_err(erro_gpu)?;
    let adaptador_info = graph.adapter().clone();
    if adaptador_info.is_software {
        eprintln!(
            "aviso: adaptador de software ({}) — os tempos não servem como orçamento de GPU",
            adaptador_info.name
        );
    }
    let timestamps_suportados = {
        let (gpu, _) = graph.debug_targets();
        gpu.adapter.features().contains(wgpu::Features::TIMESTAMP_QUERY)
    };

    println!(
        "banco_fluidez: {} cenas × {} modos × {} escalas — {quadros} quadros (+{AQUECIMENTO} de aquecimento) a {LARGURA}×{ALTURA}",
        cenas.len(),
        Modo::TODOS.len(),
        ESCALAS.len()
    );
    println!(
        "adaptador: {} ({}, {}; software: {})",
        adaptador_info.name, adaptador_info.backend, adaptador_info.device_type, adaptador_info.is_software
    );
    println!(
        "tempo: {METODO_TEMPO} (timestamp de GPU suportado: {}, usado: não)",
        if timestamps_suportados { "sim" } else { "não" }
    );

    let mut escalas = Vec::with_capacity(ESCALAS.len());
    for escala in ESCALAS {
        let escala_pct = (escala * 100.0).round() as u32;
        graph.set_render_scale(escala_pct);
        let (largura_render, altura_render) = graph.render_dimensions();
        println!();
        println!("escala {escala:.2} — render {largura_render}×{altura_render}");
        let mut cenas_medidas = Vec::with_capacity(cenas.len());
        for cena in &cenas {
            println!("  {} ({} triângulos)", cena.id, cena.triangulos);
            let mut modos = Vec::with_capacity(Modo::TODOS.len());
            for modo in Modo::TODOS {
                let tempos = medir(&mut graph, &cena.snapshot, &settings, modo, cena.snapshot.camera, quadros, AQUECIMENTO)?;
                let ram = ram_pico_mib();
                if let Some(stats) = estatisticas(&tempos) {
                    println!(
                        "    {:<10} p50 {:>7.2}  p95 {:>7.2}  p99 {:>7.2} ms",
                        modo.nome(),
                        stats.p50_ms,
                        stats.p95_ms,
                        stats.p99_ms
                    );
                }
                modos.push(MedicaoModo {
                    modo: modo.nome().to_owned(),
                    amostras_ms: tempos,
                    ram_pico_mib: ram,
                });
            }
            cenas_medidas.push(MedicaoCena {
                id: cena.id.to_owned(),
                arquivo: cena.arquivo.to_owned(),
                triangulos: cena.triangulos,
                modos,
            });
        }
        escalas.push(MedicaoEscala {
            escala,
            largura_render,
            altura_render,
            cenas: cenas_medidas,
        });
    }

    let ram_pico = ram_pico_mib();
    let adaptador = AdaptadorFluidez {
        nome: &adaptador_info.name,
        backend: &adaptador_info.backend,
        tipo: &adaptador_info.device_type,
        driver: &adaptador_info.driver,
        software: adaptador_info.is_software,
    };
    let resumo = ResumoFluidez {
        largura: LARGURA,
        altura: ALTURA,
        quadros,
        aquecimento: AQUECIMENTO,
        rapido: args.rapido,
        metodo_tempo: METODO_TEMPO,
        timestamps_suportados,
        timestamps_usados: false,
        adaptador,
        ram_pico_mib: ram_pico,
        escalas: &escalas,
    };
    let json = json_resultado(&resumo);
    let texto = serde_json::to_string_pretty(&json).map_err(|error| format!("JSON do banco: {error}"))?;
    if let Some(pai) = args.saida.parent() {
        if !pai.as_os_str().is_empty() {
            std::fs::create_dir_all(pai).map_err(|error| format!("{}: {error}", pai.display()))?;
        }
    }
    std::fs::write(&args.saida, format!("{texto}\n")).map_err(|error| format!("{}: {error}", args.saida.display()))?;

    println!();
    println!(
        "RAM pico do processo (VmHWM): {}",
        ram_pico.map_or_else(|| "indisponível nesta plataforma".to_owned(), |mib| format!("{} MiB", arredondar(mib, 1)))
    );
    println!("json: {}", args.saida.display());
    Ok(())
}

fn main() {
    if let Err(erro) = executar() {
        eprintln!("banco_fluidez: {erro}");
        std::process::exit(1);
    }
}
