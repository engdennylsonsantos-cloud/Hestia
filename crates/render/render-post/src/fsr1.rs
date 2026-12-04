//! FSR 1.0 (EASU + RCAS) como passe isolado de escalonamento espacial (ficha r08).
//!
//! `EASU` escala a imagem de entrada para uma textura intermediária na resolução de saída com
//! 12 amostras e direção adaptativa à borda; `RCAS` aplica a nitidez robusta por contraste nessa
//! intermediária e grava na saída. Os dois estágios são pipelines de tela cheia independentes e
//! este módulo **não conhece o frame graph**: quem liga fornece as views e os tamanhos.
//!
//! As constantes seguem as funções originais do FidelityFX (`FsrEasuCon`/`FsrRcasCon`) e são
//! calculadas em CPU por funções puras ([`fsr_easu_con`] e [`fsr_rcas_con`]), testáveis sem GPU.
//! A textura intermediária é criada (ou recriada, quando muda o tamanho) sob demanda dentro do
//! próprio [`Fsr1`]; a entrada e a saída têm o formato passado em [`Fsr1::new`].
//!
//! O filtro roda no espaço codificado da textura, como o FSR 1.0 original. Para HDR linear
//! (`Rgba16Float`) os valores são filtrados como estão; para LDR sRGB o `textureLoad` já entrega
//! o valor decodificado e o alvo sRGB reencoda uma única vez na escrita.

use bytemuck::{Pod, Zeroable};
use wgpu::util::DeviceExt;

pub const FSR1_EASU_SHADER: &str = include_str!("shaders/fsr1_easu.wgsl");
pub const FSR1_RCAS_SHADER: &str = include_str!("shaders/fsr1_rcas.wgsl");

/// Nitidez RCAS padrão, em stops (0 = máxima, 2 = mínima; o FSR 1.0 usa 0,2).
// spec: AMD FidelityFX FSR 1.0 — `FsrRcasCon` com nitidez 0,2 por padrão.
pub const FSR1_SHARPNESS_DEFAULT: f32 = 0.2;

/// Faixa da nitidez em stops aceita por [`fsr_rcas_con`].
pub const FSR1_SHARPNESS_MIN: f32 = 0.0;
pub const FSR1_SHARPNESS_MAX: f32 = 2.0;

/// Constantes de `FsrEasuCon` para um upscale sem viewport recortada (`inputViewport == inputSize`).
#[repr(C)]
#[derive(Debug, Clone, Copy, PartialEq, Pod, Zeroable)]
pub struct FsrEasuCon {
    pub con0: [f32; 4],
    pub con1: [f32; 4],
    pub con2: [f32; 4],
    pub con3: [f32; 4],
}

/// Uniform do RCAS: `x = exp2(-nitidez)` (`FsrRcasCon`), demais componentes reservadas.
#[repr(C)]
#[derive(Debug, Clone, Copy, PartialEq, Pod, Zeroable)]
pub struct FsrRcasCon {
    pub con: [f32; 4],
}

/// Porte direto de `FsrEasuCon` (`ffx_fsr1.h`), calculado em `f64` e arredondado uma vez para `f32`.
///
/// `input_viewport_*` é a região amostrada da entrada e `input_size_*` o tamanho total dela; sem
/// recorte os dois pares são iguais. Os parâmetros são dimensões em pixels (não em UV).
#[must_use]
pub fn fsr_easu_con(
    input_viewport_width: f32,
    input_viewport_height: f32,
    input_width: f32,
    input_height: f32,
    output_width: f32,
    output_height: f32,
) -> FsrEasuCon {
    assert!(input_width > 0.0 && input_height > 0.0, "fsr1: entrada vazia");
    assert!(output_width > 0.0 && output_height > 0.0, "fsr1: saída vazia");
    assert!(input_viewport_width > 0.0 && input_viewport_height > 0.0, "fsr1: viewport vazio");
    let f = |value: f64| value as f32;
    let (ivw, ivh) = (f64::from(input_viewport_width), f64::from(input_viewport_height));
    let (iw, ih) = (f64::from(input_width), f64::from(input_height));
    let (ow, oh) = (f64::from(output_width), f64::from(output_height));
    FsrEasuCon {
        con0: [f(ivw / ow), f(ivh / oh), f(0.5 * ivw / ow - 0.5), f(0.5 * ivh / oh - 0.5)],
        con1: [f(1.0 / iw), f(1.0 / ih), f(1.0 / iw), f(-1.0 / ih)],
        con2: [f(-1.0 / iw), f(2.0 / ih), f(1.0 / iw), f(2.0 / ih)],
        con3: [0.0, f(4.0 / ih), 0.0, 0.0],
    }
}

/// Converte `(enabled, strength)` do painel (`quality.sharpness`, `0..=1`) em stops RCAS
/// (`0.0 = nitidez máxima`, `2.0 = mínima`). Devolve `None` quando desligado ou `<= 0` para
/// permitir pular o passe RCAS.
#[must_use]
pub fn fsr1_rcas_stops_from_sharpness(enabled: bool, strength: f32) -> Option<f32> {
    if !enabled || !strength.is_finite() || strength <= 0.0 {
        return None;
    }
    let clamped = strength.clamp(0.0, 1.0);
    Some((FSR1_SHARPNESS_MAX * (1.0 - clamped)).clamp(FSR1_SHARPNESS_MIN, FSR1_SHARPNESS_MAX))
}

/// Converte `(enabled, strength)` (`0..=1`) para força escalar `[0..=1]` usada no RCAS em linha
/// durante upscale temporal/HDR (`tonemap`/`taa`). `0.0` desliga o afiamento.
#[must_use]
pub fn upscale_rcas_strength_from_sharpness(enabled: bool, strength: f32) -> f32 {
    if !enabled || !strength.is_finite() || strength <= 0.0 {
        return 0.0;
    }
    strength.clamp(0.0, 1.0)
}

/// Porte direto de `FsrRcasCon`: `con = exp2(-nitidez)` com a nitidez presa a `0..=2` stops.
///
/// Nitidez 0 aplica a força máxima do CAS e 2 a mínima (convenção do FSR 1.0). Um valor não
/// finito cai no padrão de 0,2 stop, em vez de propagar NaN para o uniform.
#[must_use]
pub fn fsr_rcas_con(sharpness: f32) -> f32 {
    let stops = if sharpness.is_finite() {
        sharpness.clamp(FSR1_SHARPNESS_MIN, FSR1_SHARPNESS_MAX)
    } else {
        FSR1_SHARPNESS_DEFAULT
    };
    f64::from(stops).exp2().recip() as f32
}

struct Intermediate {
    // Mantida viva junto da view; o wgpu já conta a referência, `_texture` documenta a posse.
    _texture: wgpu::Texture,
    view: wgpu::TextureView,
    width: u32,
    height: u32,
    format: wgpu::TextureFormat,
}

#[derive(Default)]
struct Cache {
    intermediate: Option<Intermediate>,
    easu_uniform: Option<(FsrEasuCon, wgpu::Buffer)>,
    rcas_uniform: Option<(f32, wgpu::Buffer)>,
}

/// Pipelines do FSR 1.0 e textura intermediária do EASU. Não conhece o frame graph.
pub struct Fsr1 {
    format: wgpu::TextureFormat,
    easu_pipeline: wgpu::RenderPipeline,
    rcas_pipeline: wgpu::RenderPipeline,
    easu_uniform_layout: wgpu::BindGroupLayout,
    rcas_uniform_layout: wgpu::BindGroupLayout,
    texture_layout: wgpu::BindGroupLayout,
    cache: std::sync::Mutex<Cache>,
}

fn uniform_layout(device: &wgpu::Device, label: &str, size: u64) -> wgpu::BindGroupLayout {
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(label),
        entries: &[wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Buffer {
                ty: wgpu::BufferBindingType::Uniform,
                has_dynamic_offset: false,
                min_binding_size: wgpu::BufferSize::new(size),
            },
            count: None,
        }],
    })
}

fn texture_layout(device: &wgpu::Device, label: &str) -> wgpu::BindGroupLayout {
    device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
        label: Some(label),
        entries: &[wgpu::BindGroupLayoutEntry {
            binding: 0,
            visibility: wgpu::ShaderStages::FRAGMENT,
            ty: wgpu::BindingType::Texture {
                // `textureLoad` não filtra: aceita qualquer formato float, inclusive não-filtrável.
                sample_type: wgpu::TextureSampleType::Float { filterable: false },
                view_dimension: wgpu::TextureViewDimension::D2,
                multisampled: false,
            },
            count: None,
        }],
    })
}

#[allow(clippy::too_many_arguments)]
fn pipeline(
    device: &wgpu::Device,
    module: &wgpu::ShaderModule,
    layout: &wgpu::PipelineLayout,
    label: &str,
    vertex: &str,
    fragment: &str,
    format: wgpu::TextureFormat,
) -> wgpu::RenderPipeline {
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(label),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module,
            entry_point: Some(vertex),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            buffers: &[],
        },
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        fragment: Some(wgpu::FragmentState {
            module,
            entry_point: Some(fragment),
            compilation_options: wgpu::PipelineCompilationOptions::default(),
            targets: &[Some(wgpu::ColorTargetState::from(format))],
        }),
        multiview_mask: None,
        cache: None,
    })
}

impl Fsr1 {
    /// Cria os pipelines do EASU e do RCAS para `format` (entrada, intermediária e saída).
    #[must_use]
    pub fn new(device: &wgpu::Device, format: wgpu::TextureFormat) -> Self {
        let easu_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("hestia.fsr1.easu"),
            source: wgpu::ShaderSource::Wgsl(FSR1_EASU_SHADER.into()),
        });
        let rcas_module = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("hestia.fsr1.rcas"),
            source: wgpu::ShaderSource::Wgsl(FSR1_RCAS_SHADER.into()),
        });
        let easu_uniform_layout = uniform_layout(device, "hestia.fsr1.easu.uniform", std::mem::size_of::<FsrEasuCon>() as u64);
        let rcas_uniform_layout = uniform_layout(device, "hestia.fsr1.rcas.uniform", std::mem::size_of::<FsrRcasCon>() as u64);
        let texture_layout = texture_layout(device, "hestia.fsr1.texture");
        let easu_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("hestia.fsr1.easu.layout"),
            bind_group_layouts: &[Some(&easu_uniform_layout), Some(&texture_layout)],
            immediate_size: 0,
        });
        let rcas_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("hestia.fsr1.rcas.layout"),
            bind_group_layouts: &[Some(&rcas_uniform_layout), Some(&texture_layout)],
            immediate_size: 0,
        });
        Self {
            format,
            easu_pipeline: pipeline(
                device,
                &easu_module,
                &easu_layout,
                "hestia.fsr1.easu.pipeline",
                "vs_fsr1_easu",
                "fs_fsr1_easu",
                format,
            ),
            rcas_pipeline: pipeline(
                device,
                &rcas_module,
                &rcas_layout,
                "hestia.fsr1.rcas.pipeline",
                "vs_fsr1_rcas",
                "fs_fsr1_rcas",
                format,
            ),
            easu_uniform_layout,
            rcas_uniform_layout,
            texture_layout,
            cache: std::sync::Mutex::new(Cache::default()),
        }
    }

    /// Grava no `encoder` o EASU (entrada → intermediária) e o RCAS (intermediária → `saida`).
    ///
    /// `tamanho_saida` é o tamanho da view de saída (e da intermediária); a intermediária é
    /// recriada quando o tamanho muda. `nitidez` é a do RCAS, em stops (`0..=2`).
    ///
    /// # Panics
    /// Se algum tamanho for zero ou se a saída não tiver o formato passado em [`Fsr1::new`]
    /// (o wgpu acusa o descasamento ao gravar o passe).
    #[allow(clippy::too_many_arguments)]
    pub fn encode(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        device: &wgpu::Device,
        entrada: &wgpu::TextureView,
        tamanho_entrada: (u32, u32),
        saida: &wgpu::TextureView,
        tamanho_saida: (u32, u32),
        nitidez: f32,
    ) {
        self.encode_with_sharpness(encoder, device, entrada, tamanho_entrada, saida, tamanho_saida, Some(nitidez));
    }

    /// Variante de [`Self::encode`] em que `nitidez_stops = None` executa **apenas** o passe EASU
    /// direto na view `saida` (sem alocar intermediária nem rodar o RCAS).
    #[allow(clippy::too_many_arguments)]
    pub fn encode_with_sharpness(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        device: &wgpu::Device,
        entrada: &wgpu::TextureView,
        tamanho_entrada: (u32, u32),
        saida: &wgpu::TextureView,
        tamanho_saida: (u32, u32),
        nitidez_stops: Option<f32>,
    ) {
        let (input_width, input_height) = tamanho_entrada;
        let (output_width, output_height) = tamanho_saida;
        assert!(input_width > 0 && input_height > 0, "fsr1: entrada vazia");
        assert!(output_width > 0 && output_height > 0, "fsr1: saída vazia");

        let con = fsr_easu_con(
            input_width as f32,
            input_height as f32,
            input_width as f32,
            input_height as f32,
            output_width as f32,
            output_height as f32,
        );

        let mut cache = self.cache.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let easu_buffer = match &cache.easu_uniform {
            Some((cached, buffer)) if *cached == con => buffer.clone(),
            _ => {
                let buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("hestia.fsr1.easu.con"),
                    contents: bytemuck::bytes_of(&con),
                    usage: wgpu::BufferUsages::UNIFORM,
                });
                cache.easu_uniform = Some((con, buffer.clone()));
                buffer
            }
        };

        let easu_group0 = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("hestia.fsr1.easu.con.bind"),
            layout: &self.easu_uniform_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: easu_buffer.as_entire_binding(),
            }],
        });
        let easu_group1 = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("hestia.fsr1.easu.texture.bind"),
            layout: &self.texture_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(entrada),
            }],
        });

        let Some(nitidez) = nitidez_stops else {
            drop(cache);
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("fsr1.easu"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: saida,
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
            pass.set_pipeline(&self.easu_pipeline);
            pass.set_bind_group(0, &easu_group0, &[]);
            pass.set_bind_group(1, &easu_group1, &[]);
            pass.draw(0..3, 0..1);
            return;
        };

        let rcas_con = fsr_rcas_con(nitidez);
        let recreate = match &cache.intermediate {
            Some(intermediate) => intermediate.width != output_width || intermediate.height != output_height || intermediate.format != self.format,
            None => true,
        };
        if recreate {
            let texture = device.create_texture(&wgpu::TextureDescriptor {
                label: Some("hestia.fsr1.intermediaria"),
                size: wgpu::Extent3d {
                    width: output_width,
                    height: output_height,
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: wgpu::TextureDimension::D2,
                format: self.format,
                usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
                view_formats: &[],
            });
            let view = texture.create_view(&wgpu::TextureViewDescriptor::default());
            cache.intermediate = Some(Intermediate {
                _texture: texture,
                view,
                width: output_width,
                height: output_height,
                format: self.format,
            });
        }
        let intermediate_view = cache
            .intermediate
            .as_ref()
            .map(|intermediate| intermediate.view.clone())
            .expect("fsr1: intermediária criada");
        let rcas_uniform = FsrRcasCon {
            con: [rcas_con, 0.0, 0.0, 0.0],
        };
        let rcas_buffer = match &cache.rcas_uniform {
            Some((cached, buffer)) if *cached == rcas_con => buffer.clone(),
            _ => {
                let buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                    label: Some("hestia.fsr1.rcas.con"),
                    contents: bytemuck::bytes_of(&rcas_uniform),
                    usage: wgpu::BufferUsages::UNIFORM,
                });
                cache.rcas_uniform = Some((rcas_con, buffer.clone()));
                buffer
            }
        };
        drop(cache);

        let rcas_group0 = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("hestia.fsr1.rcas.con.bind"),
            layout: &self.rcas_uniform_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: rcas_buffer.as_entire_binding(),
            }],
        });
        let rcas_group1 = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("hestia.fsr1.rcas.texture.bind"),
            layout: &self.texture_layout,
            entries: &[wgpu::BindGroupEntry {
                binding: 0,
                resource: wgpu::BindingResource::TextureView(&intermediate_view),
            }],
        });

        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("fsr1.easu"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: &intermediate_view,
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
        pass.set_pipeline(&self.easu_pipeline);
        pass.set_bind_group(0, &easu_group0, &[]);
        pass.set_bind_group(1, &easu_group1, &[]);
        pass.draw(0..3, 0..1);
        drop(pass);

        let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
            label: Some("fsr1.rcas"),
            color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                view: saida,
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
        pass.set_pipeline(&self.rcas_pipeline);
        pass.set_bind_group(0, &rcas_group0, &[]);
        pass.set_bind_group(1, &rcas_group1, &[]);
        pass.draw(0..3, 0..1);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn uniformes_tem_o_span_do_wgsl() {
        // 4 × vec4 = 64 B no EASU; 1 × vec4 = 16 B no RCAS.
        assert_eq!(std::mem::size_of::<FsrEasuCon>(), 64);
        assert_eq!(std::mem::size_of::<FsrRcasCon>(), 16);
    }

    #[test]
    fn shaders_fsr1_parseiam_e_validam_na_cpu() {
        for (name, source) in [("fsr1_easu", FSR1_EASU_SHADER), ("fsr1_rcas", FSR1_RCAS_SHADER)] {
            let module =
                wgpu::naga::front::wgsl::parse_str(source).unwrap_or_else(|error| panic!("{name}: parse WGSL falhou:\n{}", error.emit_to_string(source)));
            wgpu::naga::valid::Validator::new(wgpu::naga::valid::ValidationFlags::all(), wgpu::naga::valid::Capabilities::empty())
                .validate(&module)
                .unwrap_or_else(|error| panic!("{name}: validação naga falhou:\n{}", error.emit_to_string(source)));
        }
    }

    #[test]
    #[allow(clippy::excessive_precision)]
    fn easu_con_bate_com_a_referencia_de_960x540_para_1920x1080() {
        let con = fsr_easu_con(960.0, 540.0, 960.0, 540.0, 1920.0, 1080.0);
        assert_eq!(con.con0, [0.5, 0.5, -0.25, -0.25]);
        assert_eq!(
            con.con1,
            [0.0010416666666666667, 0.001851851851851852, 0.0010416666666666667, -0.001851851851851852]
        );
        assert_eq!(
            con.con2,
            [-0.0010416666666666667, 0.003703703703703704, 0.0010416666666666667, 0.003703703703703704]
        );
        assert_eq!(con.con3, [0.0, 0.007407407407407408, 0.0, 0.0]);
    }

    #[test]
    #[allow(clippy::excessive_precision)]
    fn easu_con_bate_com_a_referencia_de_1280x720_para_1920x1080() {
        let con = fsr_easu_con(1280.0, 720.0, 1280.0, 720.0, 1920.0, 1080.0);
        // 1280/1920 = 2/3; 0,5·(2/3) − 0,5 = −1/6.
        assert_eq!(con.con0, [0.6666667, 0.6666667, -0.16666667, -0.16666667]);
        assert_eq!(con.con1, [0.00078125, 0.0013888889, 0.00078125, -0.0013888889]);
        assert_eq!(con.con2, [-0.00078125, 0.0027777778, 0.00078125, 0.0027777778]);
        assert_eq!(con.con3, [0.0, 0.0055555556, 0.0, 0.0]);
    }

    #[test]
    #[allow(clippy::excessive_precision)]
    fn rcas_con_e_exp2_negativo_com_a_nitidez_em_stops() {
        // Literais de 2^-stops: máxima em 0 stop, 0,8705505632961241 em 0,2 e 0,25 em 2.
        assert_eq!(fsr_rcas_con(0.0), 1.0);
        assert!((fsr_rcas_con(0.2) - 0.8705505632961241).abs() <= 1.0e-7);
        assert_eq!(fsr_rcas_con(2.0), 0.25);
        assert_eq!(fsr_rcas_con(-1.0), 1.0);
        assert_eq!(fsr_rcas_con(3.0), 0.25);
        assert!((fsr_rcas_con(f32::NAN) - 0.8705505632961241).abs() <= 1.0e-7);
    }

    #[test]
    fn sharpness_do_painel_mapeia_para_stops_rcas_e_forca_do_upscale() {
        assert_eq!(fsr1_rcas_stops_from_sharpness(false, 0.8), None);
        assert_eq!(fsr1_rcas_stops_from_sharpness(true, 0.0), None);
        assert_eq!(fsr1_rcas_stops_from_sharpness(true, f32::NAN), None);
        assert_eq!(fsr1_rcas_stops_from_sharpness(true, 1.0), Some(0.0));
        let mid = fsr1_rcas_stops_from_sharpness(true, 0.4).unwrap();
        assert!((mid - 1.2).abs() < 1e-5);
        assert_eq!(upscale_rcas_strength_from_sharpness(false, 0.7), 0.0);
        assert_eq!(upscale_rcas_strength_from_sharpness(true, 0.0), 0.0);
        assert_eq!(upscale_rcas_strength_from_sharpness(true, 0.75), 0.75);
    }

    /// Bilinear de referência para o teste de GPU (mesma convenção de centro de texel do FSR).
    #[cfg(not(target_arch = "wasm32"))]
    fn bilinear_luma(source: &[f32], source_width: u32, source_height: u32, width: u32, height: u32) -> Vec<f32> {
        let mut out = Vec::with_capacity((width * height) as usize);
        for y in 0..height {
            let fy = (y as f32 + 0.5) * source_height as f32 / height as f32 - 0.5;
            let y0 = fy.floor().max(0.0) as u32;
            let y1 = (y0 + 1).min(source_height - 1);
            let ty = (fy - fy.floor()).clamp(0.0, 1.0);
            for x in 0..width {
                let fx = (x as f32 + 0.5) * source_width as f32 / width as f32 - 0.5;
                let x0 = fx.floor().max(0.0) as u32;
                let x1 = (x0 + 1).min(source_width - 1);
                let tx = (fx - fx.floor()).clamp(0.0, 1.0);
                let at = |px: u32, py: u32| source[(py * source_width + px) as usize];
                out.push((at(x0, y0) * (1.0 - tx) + at(x1, y0) * tx) * (1.0 - ty) + (at(x0, y1) * (1.0 - tx) + at(x1, y1) * tx) * ty);
            }
        }
        out
    }

    /// Maior degrau horizontal no interior (ignora a moldura, onde a borda limita as amostras).
    #[cfg(not(target_arch = "wasm32"))]
    fn max_horizontal_step(image: &[f32], width: u32, height: u32, border: u32) -> f32 {
        let mut max_step = 0.0_f32;
        for y in border..height - border {
            for x in border..width - border - 1 {
                let step = (image[(y * width + x + 1) as usize] - image[(y * width + x) as usize]).abs();
                max_step = max_step.max(step);
            }
        }
        max_step
    }

    #[test]
    #[cfg(not(target_arch = "wasm32"))]
    fn gpu_easu_rcas_preserva_luminancia_e_afia_bordas() {
        use render_raster::readback::{f16_to_f32, read_texture};
        use render_raster::GpuContext;

        let gpu = match GpuContext::new_blocking() {
            Ok(gpu) => gpu,
            Err(render_raster::GpuError::NoAdapter) => return,
            Err(error) => panic!("device wgpu indisponível: {error}"),
        };

        const SOURCE: u32 = 64;
        const TARGET: u32 = 128;
        const CELL: u32 = 8;
        let mut source = Vec::with_capacity((SOURCE * SOURCE) as usize);
        let mut bytes = Vec::with_capacity((SOURCE * SOURCE * 8) as usize);
        for y in 0..SOURCE {
            for x in 0..SOURCE {
                let value = if ((x / CELL) + (y / CELL)).is_multiple_of(2) { 1.0_f32 } else { 0.0 };
                source.push(value);
                // `1.0` em binary16 = 0x3C00; `0.0` = 0x0000; alfa 1.
                let bits = if value > 0.5 { 0x3C00_u16 } else { 0x0000 };
                for channel in [bits, bits, bits, 0x3C00] {
                    bytes.extend_from_slice(&channel.to_le_bytes());
                }
            }
        }
        let input = gpu.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("teste.fsr1.entrada"),
            size: wgpu::Extent3d {
                width: SOURCE,
                height: SOURCE,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba16Float,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        gpu.queue.write_texture(
            input.as_image_copy(),
            &bytes,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(SOURCE * 8),
                rows_per_image: Some(SOURCE),
            },
            wgpu::Extent3d {
                width: SOURCE,
                height: SOURCE,
                depth_or_array_layers: 1,
            },
        );
        let output = gpu.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("teste.fsr1.saida"),
            size: wgpu::Extent3d {
                width: TARGET,
                height: TARGET,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba16Float,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let input_view = input.create_view(&wgpu::TextureViewDescriptor::default());
        let output_view = output.create_view(&wgpu::TextureViewDescriptor::default());
        let fsr = Fsr1::new(&gpu.device, wgpu::TextureFormat::Rgba16Float);
        let mut encoder = gpu.device.create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("teste.fsr1") });
        fsr.encode(
            &mut encoder,
            &gpu.device,
            &input_view,
            (SOURCE, SOURCE),
            &output_view,
            (TARGET, TARGET),
            FSR1_SHARPNESS_DEFAULT,
        );
        gpu.queue.submit(Some(encoder.finish()));
        let readback = read_texture(&gpu, &output, TARGET, TARGET).expect("readback do FSR");
        let mut luma = Vec::with_capacity((TARGET * TARGET) as usize);
        for texel in readback.chunks_exact(8) {
            let value = f16_to_f32(u16::from_le_bytes([texel[0], texel[1]]));
            assert!(value.is_finite(), "FSR produziu NaN/infinito");
            luma.push(value);
        }

        let mean = luma.iter().sum::<f32>() / luma.len() as f32;
        // Xadrez com metade dos texels em 1 e metade em 0: a média tem de ficar em 0,5 (±2 %).
        assert!((mean - 0.5).abs() <= 0.01, "média de luminância {mean} fora de 0,5 ± 2 %");

        let reference = bilinear_luma(&source, SOURCE, SOURCE, TARGET, TARGET);
        let fsr_step = max_horizontal_step(&luma, TARGET, TARGET, CELL);
        let bilinear_step = max_horizontal_step(&reference, TARGET, TARGET, CELL);
        assert!(
            fsr_step > bilinear_step * 1.02,
            "FSR ({fsr_step}) não ficou mais nítido que o bilinear ({bilinear_step})"
        );
    }
}
