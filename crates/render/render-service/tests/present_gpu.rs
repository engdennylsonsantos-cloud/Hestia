//! Passe `present` (0.2.8, F1) em GPU: copia o `ldr.linear` (`Rgba8Unorm`, sRGB já codificado) para
//! um alvo `Bgra8Unorm` **sem converter cores** e com a troca RGBA→BGRA feita pelo hardware.
//!
//! Sem adaptador (CI) o teste sai sem falhar. Roda só na validação de qualidade (usa a GPU).

use render_raster::readback::read_texture;
use render_raster::{GpuContext, GpuError};
use render_service::present::PresentPass;

fn textura(gpu: &GpuContext, formato: wgpu::TextureFormat, usage: wgpu::TextureUsages, w: u32, h: u32) -> wgpu::Texture {
    gpu.device.create_texture(&wgpu::TextureDescriptor {
        label: Some("present-teste"),
        size: wgpu::Extent3d {
            width: w,
            height: h,
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: formato,
        usage,
        view_formats: &[],
    })
}

#[test]
fn present_copia_ldr_sem_converter_e_troca_rgba_por_bgra() {
    let gpu = match GpuContext::new_blocking() {
        Ok(gpu) => gpu,
        Err(GpuError::NoAdapter) => return,
        Err(error) => panic!("device wgpu indisponível: {error}"),
    };
    let (w, h) = (8_u32, 4_u32);
    // Fonte: um degradê conhecido; alfa 77 deve virar 255 na saída.
    let mut origem = Vec::new();
    for y in 0..h {
        for x in 0..w {
            origem.extend_from_slice(&[(x * 30) as u8, (200 - y * 40) as u8, (10 + x * 5 + y) as u8, 77]);
        }
    }
    let src = textura(
        &gpu,
        wgpu::TextureFormat::Rgba8Unorm,
        wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
        w,
        h,
    );
    gpu.queue.write_texture(
        wgpu::TexelCopyTextureInfo {
            texture: &src,
            mip_level: 0,
            origin: wgpu::Origin3d::ZERO,
            aspect: wgpu::TextureAspect::All,
        },
        &origem,
        wgpu::TexelCopyBufferLayout {
            offset: 0,
            bytes_per_row: Some(w * 4),
            rows_per_image: Some(h),
        },
        wgpu::Extent3d {
            width: w,
            height: h,
            depth_or_array_layers: 1,
        },
    );
    let dst = textura(
        &gpu,
        wgpu::TextureFormat::Bgra8Unorm,
        wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
        w,
        h,
    );
    let pass = PresentPass::new(&gpu.device, wgpu::TextureFormat::Bgra8Unorm);
    let mut encoder = gpu
        .device
        .create_command_encoder(&wgpu::CommandEncoderDescriptor { label: Some("present-teste") });
    pass.encode(
        &gpu.device,
        &mut encoder,
        &src.create_view(&wgpu::TextureViewDescriptor::default()),
        &dst.create_view(&wgpu::TextureViewDescriptor::default()),
    );
    gpu.queue.submit(Some(encoder.finish()));
    let saida = read_texture(&gpu, &dst, w, h).expect("leitura do alvo");
    assert_eq!(saida.len(), origem.len());
    for (pixel, (esperado, obtido)) in origem.chunks(4).zip(saida.chunks(4)).enumerate() {
        // Memória BGRA: B, G, R, A. Sem conversão sRGB: o byte é o mesmo (±1 do arredondamento do hardware).
        let confere = |a: u8, b: u8| a.abs_diff(b) <= 1;
        assert!(
            confere(obtido[0], esperado[2]) && confere(obtido[1], esperado[1]) && confere(obtido[2], esperado[0]) && obtido[3] == 255,
            "pixel {pixel}: RGBA {esperado:?} virou BGRA {obtido:?}"
        );
    }
}
