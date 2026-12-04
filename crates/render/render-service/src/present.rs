//! Passe `present` (0.2.8, F1): copia `ldr.linear` para a textura da superfície nativa.
//!
//! O tonemap grava o quadro final em `Rgba8Unorm` **já com sRGB codificado e dither** (W36). Este
//! passe só move os bytes para a swapchain: um triângulo de tela cheia que lê o `ldr` pixel a
//! pixel (`textureLoad`, 1:1, sem filtro) e escreve em um view **não-sRGB** da swapchain, então não
//! há conversão sRGB dupla e a troca RGBA↔BGRA é feita pelo próprio hardware. Nenhum shader de luz
//! ou de pós foi tocado: a imagem é a mesma que ia para o readback.
//!
//! No futuro (FSR 1) este é o lugar do escalonamento quando a resolução de render for menor que o
//! retângulo da janela.

use std::sync::mpsc::{Receiver, Sender};

/// Fonte do passe: copia `ldr` com alfa 1.
pub const PRESENT_WGSL: &str = r"
@group(0) @binding(0) var src: texture_2d<f32>;

struct VOut { @builtin(position) pos: vec4<f32> };

@vertex
fn vs_main(@builtin(vertex_index) index: u32) -> VOut {
    var corners = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
    var out: VOut;
    out.pos = vec4<f32>(corners[index], 0.0, 1.0);
    return out;
}

@fragment
fn fs_main(in: VOut) -> @location(0) vec4<f32> {
    let color = textureLoad(src, vec2<i32>(in.pos.xy), 0);
    return vec4<f32>(color.rgb, 1.0);
}
";

/// Decide se a apresentação usa FSR 1.0 (escala interna menor que o alvo da janela).
/// Quando `src_size == dst_size` (escala `1,0`) devolve `false` e pula qualquer passe FSR.
#[must_use]
pub const fn should_use_fsr1(src_size: (u32, u32), dst_size: (u32, u32)) -> bool {
    src_size.0 > 0 && src_size.1 > 0 && (src_size.0 < dst_size.0 || src_size.1 < dst_size.1)
}

/// Pipeline do passe `present` para um formato de saída.
pub struct PresentPass {
    pipeline: wgpu::RenderPipeline,
    layout: wgpu::BindGroupLayout,
    format: wgpu::TextureFormat,
    fsr1: Option<render_post::Fsr1>,
}

impl PresentPass {
    #[must_use]
    pub fn new(device: &wgpu::Device, target_format: wgpu::TextureFormat) -> Self {
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("hestia.present"),
            source: wgpu::ShaderSource::Wgsl(PRESENT_WGSL.into()),
        });
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("hestia.present.bgl"),
            entries: &[wgpu::BindGroupLayoutEntry {
                binding: 0,
                visibility: wgpu::ShaderStages::FRAGMENT,
                ty: wgpu::BindingType::Texture {
                    sample_type: wgpu::TextureSampleType::Float { filterable: false },
                    view_dimension: wgpu::TextureViewDimension::D2,
                    multisampled: false,
                },
                count: None,
            }],
        });
        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("hestia.present.layout"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("hestia.present"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &module,
                entry_point: Some("vs_main"),
                compilation_options: wgpu::PipelineCompilationOptions::default(),
                buffers: &[],
            },
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            fragment: Some(wgpu::FragmentState {
                module: &module,
                entry_point: Some("fs_main"),
                compilation_options: wgpu::PipelineCompilationOptions::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: target_format,
                    blend: None,
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            multiview_mask: None,
            cache: None,
        });
        Self {
            pipeline,
            layout,
            format: target_format,
            fsr1: None,
        }
    }

    /// Grava o passe escalando via FSR 1 (EASU + RCAS opcional com `rcas_stops`) apenas quando
    /// `should_use_fsr1(src_size, dst_size)` é verdadeiro; em `1,0` usa o blit direto sem alocar FSR.
    #[allow(clippy::too_many_arguments)]
    pub fn encode_scaled(
        &mut self,
        device: &wgpu::Device,
        encoder: &mut wgpu::CommandEncoder,
        src: &wgpu::TextureView,
        src_size: (u32, u32),
        dst: &wgpu::TextureView,
        dst_size: (u32, u32),
        rcas_stops: Option<f32>,
    ) {
        if !should_use_fsr1(src_size, dst_size) {
            self.encode(device, encoder, src, dst);
            return;
        }
        let format = self.format;
        let fsr1 = self.fsr1.get_or_insert_with(|| render_post::Fsr1::new(device, format));
        fsr1.encode_with_sharpness(encoder, device, src, src_size, dst, dst_size, rcas_stops);
    }

    /// Grava o passe: `src` (o `ldr.linear`) vira o conteúdo de `dst`.
    pub fn encode(&self, device: &wgpu::Device, encoder: &mut wgpu::CommandEncoder, src: &wgpu::TextureView, dst: &wgpu::TextureView) {
        let bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("hestia.present.bind"),
            layout: &self.layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(src),
            }],
        });
        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("present"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: dst,
                depth_slice: None,
                resolve_target: None,
                ops: wgpu::Operations {
                    load: wgpu::LoadOp::Clear(wgpu::Color::BLACK),
                    store: wgpu::StoreOp::Store,
                },
            })],
            depth_stencil_attachment: None,
            timestamp_writes: None,
            occlusion_query_set: None,
            multiview_mask: None,
        });
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &bind, &[]);
        pass.draw(0..3, 0..1);
    }
}

/// Numera os quadros submetidos e recolhe os que a GPU terminou (sem GPU: testável em CPU).
///
/// Substitui, na prévia nativa, a chegada do anel de leitura como sinal de "quadro N terminou"
/// que o orçamento W60 usa para medir o tempo de GPU.
pub struct DoneTracker {
    next_seq: u64,
    done_tx: Sender<u64>,
    done_rx: Receiver<u64>,
}

impl Default for DoneTracker {
    fn default() -> Self {
        let (done_tx, done_rx) = std::sync::mpsc::channel();
        Self { next_seq: 0, done_tx, done_rx }
    }
}

impl DoneTracker {
    /// Reserva a sequência do quadro que está sendo submetido (a mesma numeração do anel).
    pub fn reserve(&mut self) -> u64 {
        let seq = self.next_seq;
        self.next_seq = self.next_seq.wrapping_add(1);
        seq
    }

    /// Canal para o callback `on_submitted_work_done` marcar `seq` como terminado.
    #[must_use]
    pub fn sender(&self) -> Sender<u64> {
        self.done_tx.clone()
    }

    /// Sequência mais nova que a GPU terminou desde a última chamada (as velhas são descartadas).
    pub fn take_latest_done(&self) -> Option<u64> {
        let mut latest = None;
        while let Ok(seq) = self.done_rx.try_recv() {
            latest = Some(seq);
        }
        latest
    }
}

/// Estado de apresentação de um [`crate::frame_graph::FrameGraph`] com superfície.
pub struct PresentState {
    pub pass: PresentPass,
    pub done: DoneTracker,
    /// Já existe um quadro válido em `ldr` para reapresentar (`Expose`).
    pub has_frame: bool,
    /// Quadros apresentados desde a criação.
    pub presented: u64,
}

impl PresentState {
    #[must_use]
    pub fn new(pass: PresentPass) -> Self {
        Self {
            pass,
            done: DoneTracker::default(),
            has_frame: false,
            presented: 0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sequencias_sao_crescentes_e_so_a_mais_nova_pronta_sai() {
        let mut tracker = DoneTracker::default();
        assert_eq!([tracker.reserve(), tracker.reserve(), tracker.reserve()], [0, 1, 2]);
        assert_eq!(tracker.take_latest_done(), None);
        let sender = tracker.sender();
        sender.send(0).unwrap();
        sender.send(1).unwrap();
        assert_eq!(tracker.take_latest_done(), Some(1), "o quadro velho é descartado");
        assert_eq!(tracker.take_latest_done(), None);
        sender.send(2).unwrap();
        assert_eq!(tracker.take_latest_done(), Some(2));
    }

    #[test]
    fn shader_present_declara_as_duas_etapas_e_copia_o_ldr_sem_converter() {
        assert!(PRESENT_WGSL.contains("fn vs_main") && PRESENT_WGSL.contains("fn fs_main"));
        // Cópia direta do ldr: nada de pow/sRGB aqui (o tonemap já codificou).
        assert!(PRESENT_WGSL.contains("textureLoad"));
        assert!(!PRESENT_WGSL.contains("pow("));
    }

    #[test]
    fn fsr1_so_roda_quando_escala_menor_que_um() {
        assert!(!should_use_fsr1((1_920, 1_080), (1_920, 1_080)));
        assert!(!should_use_fsr1((0, 0), (1_920, 1_080)));
        assert!(should_use_fsr1((1_280, 720), (1_920, 1_080)));
        assert!(should_use_fsr1((960, 1_080), (1_920, 1_080)));
    }
}
