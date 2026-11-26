//! W32: a prévia continua renderizando até a imagem convergir (GPU, só na janela de qualidade).
//!
//! Muda a densidade das nuvens **sem mexer a câmera** e exige que o `FrameStats::settling` vire
//! `false` em ≤ 20 quadros. O cache de direção das nuvens assa 16 blocos por quadro (256 blocos), e
//! enquanto ele não fecha a textura anterior continua valendo — o sintoma que esta ficha corrige.
//! Sem TAA e com EV manual o `settling` depende só do cache, então o número é estável.
//!
//! Pula sem GPU/adaptador, como os demais testes de render. Marcado `#[ignore]`: o coordenador roda
//! a GPU na janela de validação, nunca o executor.

mod common;

use render_core::scene::{MeshArrays, MeshGroup, SceneSnapshot};
use render_core::settings::{PreviewQuality, RenderSettings};
use render_core::{Camera, Vec3};
use render_service::frame_graph::FrameGraph;

const W: u32 = 160;
const H: u32 = 120;
/// Teto do requisito: o cache fecha em 16 quadros; 20 dá folga para o primeiro quadro da chave nova.
// fonte: ficha W32 — "a prévia converge para o cache novo em ≤ 20 tiques".
const MAX_TICKS: u32 = 20;

/// Chão claro sob o céu: dá um horizonte para as nuvens aparecerem.
fn scene() -> SceneSnapshot {
    let corners = [[-30.0, -30.0, 0.0], [30.0, -30.0, 0.0], [30.0, 30.0, 0.0], [-30.0, 30.0, 0.0]];
    let arrays = MeshArrays {
        positions: corners.concat(),
        normals: [0.0, 0.0, 1.0].repeat(4),
        uvs: Vec::new(),
        indices: vec![0, 1, 2, 0, 2, 3],
    };
    let groups = vec![MeshGroup {
        start: 0,
        count: 6,
        material_id: Some("chao".to_owned()),
    }];
    let mut snapshot = common::inline_snapshot(1, vec![common::inline_mesh_entity("chao", arrays, groups)]);
    let mut material = common::material("chao");
    material.color = "#c0c0c0".to_owned();
    snapshot.materials.push(material);
    snapshot.scene_hash = render_core::scene::SceneHash::sha256(render_core::scene_hash(&snapshot));
    snapshot
}

#[test]
#[ignore = "gpu: roda só na validação de qualidade"]
fn mudar_a_densidade_das_nuvens_converge_em_ate_20_tiques_sem_mexer_a_camera() {
    let mut graph = match FrameGraph::new(W, H) {
        Ok(graph) => graph,
        Err(error) => {
            eprintln!("preview_settling_gpu: teste ignorado — sem GPU/wgpu nesta máquina ({error})");
            return;
        }
    };
    let snapshot = scene();
    let camera = Camera {
        fov_y: 50.0_f32.to_radians(),
        near: 0.1,
        far: 1000.0,
        ..Camera::look_at(Vec3::new(0.0, -12.0, 2.0), Vec3::new(0.0, 0.0, 0.0), Vec3::new(0.0, 0.0, 1.0))
    };
    let mut settings = RenderSettings::default();
    settings.quality.preview = PreviewQuality::High;
    settings.atmosphere.clouds.density = 0.3;
    // Isola o cache: sem TAA, sem histórico de GI e EV manual, o `settling` só reflete as nuvens.
    settings.quality.temporal_aa = false;
    settings.atmosphere.exposure.auto = false;

    // Primeira geração do cache: a prévia também precisa dos ~16 quadros para assentar.
    let mut warmup = 0;
    while graph.run_frame(&snapshot, &camera, &settings).expect("frame de aquecimento").stats.settling {
        warmup += 1;
        assert!(warmup < 32, "a primeira geração do cache não fechou em 32 quadros");
    }

    // Densidade nova ⇒ chave nova do cache; a textura antiga segue até a geração fechar.
    settings.atmosphere.clouds.density = 0.7;
    let mut frames = 0;
    let mut saw_settling = false;
    loop {
        let frame = graph.run_frame(&snapshot, &camera, &settings).expect("frame da convergência");
        frames += 1;
        saw_settling |= frame.stats.settling;
        if !frame.stats.settling {
            break;
        }
        assert!(frames <= MAX_TICKS, "a prévia não convergiu em {MAX_TICKS} tiques (parou em {frames})");
    }
    assert!(saw_settling, "o primeiro quadro da chave nova precisa informar `settling = true`");
    assert!(frames <= MAX_TICKS, "cache novo em {frames} quadros (teto {MAX_TICKS})");
    eprintln!("W32: densidade nova convergiu em {frames} quadros (aquecimento {warmup})");
}
