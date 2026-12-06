//! O OIDN empacotado no app (`desktop/src-tauri/resources/oidn`, no AppImage em
//! `usr/lib/Hestia/resources/oidn`) carrega a partir do diretório empacotado e remove ruído de verdade.
//! Sem a pasta (CI sem a biblioteca baixada) o teste avisa e não falha.

use std::path::PathBuf;

use render_post::oidn::{OidnBuffers, OidnSession};

fn pasta_empacotada() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../desktop/src-tauri/resources/oidn")
}

/// Ruído pseudoaleatório determinístico em `[-1, 1]`.
fn ruido(estado: &mut u64) -> f32 {
    *estado = estado.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
    ((*estado >> 40) as f32 / (1_u64 << 24) as f32) * 2.0 - 1.0
}

/// Variância média da luminância em janelas 4×4 de uma área plana (`x0..x1`, `y0..y1`).
fn variancia_local(rgb: &[f32], largura: u32, x0: u32, x1: u32, y0: u32, y1: u32) -> f64 {
    let mut soma = 0.0_f64;
    let mut janelas = 0_u32;
    let mut y = y0;
    while y + 4 <= y1 {
        let mut x = x0;
        while x + 4 <= x1 {
            let mut valores = Vec::with_capacity(16);
            for dy in 0..4 {
                for dx in 0..4 {
                    let i = (((y + dy) * largura + x + dx) * 3) as usize;
                    valores.push(f64::from(rgb[i] + rgb[i + 1] + rgb[i + 2]) / 3.0);
                }
            }
            let media = valores.iter().sum::<f64>() / 16.0;
            soma += valores.iter().map(|v| (v - media).powi(2)).sum::<f64>() / 16.0;
            janelas += 1;
            x += 4;
        }
        y += 4;
    }
    soma / f64::from(janelas.max(1))
}

#[test]
fn oidn_do_diretorio_empacotado_carrega_e_reduz_a_variancia_de_area_plana() {
    let dir = pasta_empacotada();
    if !dir.join("libOpenImageDenoise.so.2").is_file() && !dir.join("OpenImageDenoise.dll").is_file() && !dir.join("libOpenImageDenoise.2.dylib").is_file() {
        eprintln!(
            "oidn_empacotado: pasta {} sem a biblioteca (não baixada nesta máquina); teste ignorado",
            dir.display()
        );
        return;
    }
    let (w, h) = (128_u32, 128_u32);
    let n = (w * h) as usize;
    let mut estado = 7_u64;
    let mut cor = Vec::with_capacity(n * 3);
    for _ in 0..n {
        let r = ruido(&mut estado) * 0.35;
        cor.extend_from_slice(&[0.5 + r, 0.5 + r, 0.5 + r]);
    }
    let mut buf = OidnBuffers {
        width: w,
        height: h,
        color_rgb: cor,
        albedo_rgb: Some(vec![0.5; n * 3]),
        normal_rgb: Some([0.0_f32, 0.0, 1.0].repeat(n)),
    };
    let antes = variancia_local(&buf.color_rgb, w, 16, 112, 16, 112);
    let mut sessao = OidnSession::open_with_dir(Some(&dir), Some(2)).unwrap_or_else(|e| panic!("OIDN não carregou de {}: {e}", dir.display()));
    sessao.denoise_hdr(&mut buf).expect("denoise executa");
    let depois = variancia_local(&buf.color_rgb, w, 16, 112, 16, 112);
    eprintln!("oidn_empacotado: variância local plana antes={antes:.6} depois={depois:.8}");
    assert!(depois < antes * 0.05, "OIDN precisa derrubar a variância (antes {antes}, depois {depois})");
}

/// Imagem cheia (1080p) com o limite de memória e de threads padrão do app: um erro silencioso do
/// filtro aqui entregaria a captura crua.
#[test]
fn oidn_do_diretorio_empacotado_filtra_1080p_com_os_limites_padrao() {
    let dir = pasta_empacotada();
    if !dir.join("libOpenImageDenoise.so.2").is_file() {
        eprintln!("oidn_empacotado: biblioteca ausente; teste ignorado");
        return;
    }
    let (w, h) = (1920_u32, 1080_u32);
    let n = (w * h) as usize;
    let mut estado = 11_u64;
    let mut cor = Vec::with_capacity(n * 3);
    for _ in 0..n {
        let r = ruido(&mut estado) * 0.3;
        cor.extend_from_slice(&[0.4 + r, 0.4 + r, 0.4 + r]);
    }
    let mut buf = OidnBuffers {
        width: w,
        height: h,
        color_rgb: cor,
        albedo_rgb: Some(vec![0.5; n * 3]),
        normal_rgb: Some([0.0_f32, 0.0, 1.0].repeat(n)),
    };
    let antes = variancia_local(&buf.color_rgb, w, 64, 1856, 64, 1016);
    let inicio = std::time::Instant::now();
    let mut sessao = OidnSession::open_with_dir(Some(&dir), None).expect("sessão");
    sessao.denoise_hdr(&mut buf).expect("OIDN falhou em 1080p com os limites padrão");
    let depois = variancia_local(&buf.color_rgb, w, 64, 1856, 64, 1016);
    eprintln!(
        "oidn_empacotado 1080p: {:.2} s, variância {antes:.6} -> {depois:.8}",
        inicio.elapsed().as_secs_f64()
    );
    assert!(depois < antes * 0.05, "variância {antes} -> {depois}");
}
