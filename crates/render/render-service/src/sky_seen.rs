//! Mapa do **céu visto** por vidros e espelhos (reflexo especular e transmissão), comum à prévia e à captura.
//!
//! O mapa do IBL (128², `fs_sky_octa`) ilumina a cena e é quase neutro de propósito; refletido num vidro ele
//! não tem nem a cor do poente nem as nuvens. Este mapa (1024² no hemisfério superior, com mips) guarda o céu
//! **exibido** composto com o cache direcional das nuvens, e só entra em caminhos especulares.

use bytemuck::{Pod, Zeroable};
use render_atmosphere::sky_gpu::SKY_CAPTURE_FORMAT;

/// Código WGSL da composição e dos mips.
pub const SKY_SEEN_WGSL: &str = include_str!("shaders/sky_seen.wgsl");
/// Lado do mapa (texels): o mesmo do cache direcional das nuvens.
pub const SKY_SEEN_SIZE: u32 = 1024;
/// Níveis de mip (1024 → 16): cobrem de vidro liso a superfície acetinada.
pub const SKY_SEEN_MIPS: u32 = 7;

#[repr(C)]
#[derive(Debug, Clone, Copy, Pod, Zeroable)]
struct SeenParams {
    v: [f32; 4],
}

/// Nuvens a compor sobre o céu (cache direcional da ligação da atmosfera).
pub struct SkySeenClouds<'a> {
    /// Radiância das nuvens por direção.
    pub radiance: &'a wgpu::TextureView,
    /// Transmitância das nuvens por direção.
    pub transmittance: &'a wgpu::TextureView,
    /// Escala da radiância para o raster (a mesma do céu exibido).
    pub scale: f32,
    /// Fade de abertura das nuvens.
    pub fade: f32,
}

/// Texturas e pipelines do céu visto.
pub struct SkySeenMap {
    raw_view: wgpu::TextureView,
    view: wgpu::TextureView,
    mip_views: Vec<wgpu::TextureView>,
    layout: wgpu::BindGroupLayout,
    uniform: wgpu::Buffer,
    none_view: wgpu::TextureView,
    compose: wgpu::RenderPipeline,
    down: wgpu::RenderPipeline,
    key: Option<u64>,
}

/// Chave do mapa: só é refeito quando o céu exibido muda de fato.
#[must_use]
pub fn sky_seen_key(values: &[f32], cloud_generation: Option<u64>) -> u64 {
    let mut hash = 0xcbf2_9ce4_8422_2325_u64;
    let mut mix = |v: u64| hash = (hash ^ v).wrapping_mul(0x0000_0100_0000_01b3);
    for v in values {
        mix(u64::from(v.to_bits()));
    }
    mix(cloud_generation.map_or(u64::MAX, |g| g));
    hash
}

impl SkySeenMap {
    /// Cria as texturas (zeradas: alfa 0 = "ainda sem céu") e os pipelines.
    #[must_use]
    pub fn new(device: &wgpu::Device, cache: Option<&wgpu::PipelineCache>) -> Self {
        let make = |label: &str, size: u32, mips: u32| {
            device.create_texture(&wgpu::TextureDescriptor {
                label: Some(label),
                size: wgpu::Extent3d {
                    width: size,
                    height: size,
                    depth_or_array_layers: 1,
                },
                mip_level_count: mips,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: SKY_CAPTURE_FORMAT,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_SRC,
                view_formats: &[],
            })
        };
        let raw_view = make("hestia.sky_seen.raw", SKY_SEEN_SIZE, 1).create_view(&wgpu::TextureViewDescriptor::default());
        let none_view = make("hestia.sky_seen.none", 1, 1).create_view(&wgpu::TextureViewDescriptor::default());
        let map = make("hestia.sky_seen", SKY_SEEN_SIZE, SKY_SEEN_MIPS);
        let view = map.create_view(&wgpu::TextureViewDescriptor::default());
        let mip_views = (0..SKY_SEEN_MIPS)
            .map(|mip| {
                map.create_view(&wgpu::TextureViewDescriptor {
                    base_mip_level: mip,
                    mip_level_count: Some(1),
                    ..Default::default()
                })
            })
            .collect();
        let tex = |binding| wgpu::BindGroupLayoutEntry {
            binding,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                sample_type: wgpu::TextureSampleType::Float { filterable: false },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        };
        let layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("hestia.sky_seen"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: wgpu::BufferSize::new(std::mem::size_of::<SeenParams>() as u64),
                    },
                    count: None,
                },
                tex(1),
                tex(2),
                tex(3),
            ],
        });
        let uniform = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("hestia.sky_seen.params"),
            size: std::mem::size_of::<SeenParams>() as u64,
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            mapped_at_creation: false,
        });
        let module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("hestia.sky_seen"),
            source: wgpu::ShaderSource::Wgsl(SKY_SEEN_WGSL.into()),
        });
        let pipe_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("hestia.sky_seen"),
            bind_group_layouts: &[Some(&layout)],
            immediate_size: 0,
        });
        let pipeline = |entry: &str| {
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: Some("hestia.sky_seen"),
                layout: Some(&pipe_layout),
                vertex: wgpu::VertexState {
                    module: &module,
                    entry_point: Some("vs_seen"),
                    compilation_options: wgpu::PipelineCompilationOptions::default(),
                    buffers: &[],
                },
                primitive: wgpu::PrimitiveState::default(),
                depth_stencil: None,
                multisample: wgpu::MultisampleState::default(),
                fragment: Some(wgpu::FragmentState {
                    module: &module,
                    entry_point: Some(entry),
                    compilation_options: wgpu::PipelineCompilationOptions::default(),
                    targets: &[Some(wgpu::ColorTargetState {
                        format: SKY_CAPTURE_FORMAT,
                        blend: None,
                        write_mask: wgpu::ColorWrites::ALL,
                    })],
                }),
                multiview_mask: None,
                cache,
            })
        };
        Self {
            raw_view,
            view,
            mip_views,
            compose: pipeline("fs_seen_compose"),
            down: pipeline("fs_seen_down"),
            layout,
            uniform,
            none_view,
            key: None,
        }
    }

    /// Bytes de GPU das texturas (mapa bruto + mapa com mips).
    #[must_use]
    pub const fn texture_bytes() -> u64 {
        let base = (SKY_SEEN_SIZE as u64) * (SKY_SEEN_SIZE as u64) * 8;
        base + base * 4 / 3
    }

    /// Vista com todos os mips, para amostragem.
    #[must_use]
    pub const fn view(&self) -> &wgpu::TextureView {
        &self.view
    }

    /// Alvo do céu bruto (entrada da composição).
    #[must_use]
    pub const fn raw_view(&self) -> &wgpu::TextureView {
        &self.raw_view
    }

    /// `true` (e registra a chave) quando o mapa precisa ser refeito.
    pub fn needs_update(&mut self, key: u64) -> bool {
        let stale = self.key != Some(key);
        self.key = Some(key);
        stale
    }

    /// Compõe as nuvens sobre [`Self::raw_view`] e gera os mips.
    pub fn encode(&self, device: &wgpu::Device, queue: &wgpu::Queue, encoder: &mut wgpu::CommandEncoder, clouds: Option<&SkySeenClouds<'_>>) {
        let params = SeenParams {
            v: clouds.map_or([0.0; 4], |c| [c.scale, 1.0, c.fade, 0.0]),
        };
        queue.write_buffer(&self.uniform, 0, bytemuck::bytes_of(&params));
        for mip in 0..self.mip_views.len() {
            let src = if mip == 0 { &self.raw_view } else { &self.mip_views[mip - 1] };
            let (rad, tr) = match clouds {
                Some(c) if mip == 0 => (c.radiance, c.transmittance),
                _ => (&self.none_view, &self.none_view),
            };
            let views = [src, rad, tr];
            let mut entries = vec![wgpu::BindGroupEntry {
                binding: 0,
                resource: self.uniform.as_entire_binding(),
            }];
            entries.extend(views.iter().zip(1..).map(|(view, binding)| wgpu::BindGroupEntry {
                binding,
                resource: wgpu::BindingResource::TextureView(view),
            }));
            let bind = device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("hestia.sky_seen"),
                layout: &self.layout,
                entries: &entries,
            });
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("sky-seen-compose"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &self.mip_views[mip],
                    depth_slice: None,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            pass.set_pipeline(if mip == 0 { &self.compose } else { &self.down });
            pass.set_bind_group(0, &bind, &[]);
            pass.draw(0..3, 0..1);
        }
    }
}
