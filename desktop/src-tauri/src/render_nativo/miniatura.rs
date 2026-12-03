//! Miniatura da vista nativa (0.2.8, r14/FP-11): a interface não recebe quadros pelo fio, então a
//! miniatura de cena sai do host. Aqui fica só o que é **puro** e roda em CPU (reamostragem por
//! média de área, guarda de quadro vazio, JSON do comando); a leitura dos pixels da janela filha é
//! do apresentador X11 (`x11.rs`).

use base64::Engine;
use serde::Serialize;

/// Tamanho padrão da miniatura (o mesmo de `editor/miniaturaCena.ts`).
pub const MINIATURA_LARGURA: u32 = 160;
pub const MINIATURA_ALTURA: u32 = 90;
/// Lado máximo aceito: o comando é barato de propósito (nada de capturar a imagem inteira).
pub const MINIATURA_LADO_MAX: u32 = 512;

/// Ordem dos canais dos pixels lidos da janela.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OrdemCanais {
    /// Bytes `B, G, R, X` (X11 com máscara vermelha `0xff0000`, o caso comum).
    Bgrx,
    /// Bytes `R, G, B, X`.
    Rgbx,
}

/// Miniatura pronta: RGBA8 opaco, `largura * altura * 4` bytes.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Miniatura {
    pub largura: u32,
    pub altura: u32,
    pub rgba: Vec<u8>,
}

/// Resposta do comando `render_miniatura_vista` (o RGBA vai em base64; a web codifica em WebP).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MiniaturaVista {
    pub width: u32,
    pub height: u32,
    pub rgba: String,
}

/// Dimensões pedidas, limitadas: ausente = 160×90; nunca zero e nunca acima de [`MINIATURA_LADO_MAX`].
#[must_use]
pub fn limitar_miniatura(largura: Option<u32>, altura: Option<u32>) -> (u32, u32) {
    let ajustar = |v: Option<u32>, padrao: u32| v.unwrap_or(padrao).clamp(1, MINIATURA_LADO_MAX);
    (
        ajustar(largura, MINIATURA_LARGURA),
        ajustar(altura, MINIATURA_ALTURA),
    )
}

/// `true` quando todos os pixels são pretos: janela ainda sem conteúdo (ou conteúdo que o X não
/// entregou). Miniatura assim não vale: a interface cai no caminho sem miniatura.
#[must_use]
pub fn quadro_vazio(src: &[u8]) -> bool {
    src.chunks_exact(4)
        .all(|p| p[0] == 0 && p[1] == 0 && p[2] == 0)
}

/// Reamostra `src` (`sw × sh`, 4 bytes por pixel na ordem `ordem`) para `dw × dh` RGBA opaco, pela
/// média da área de origem coberta por cada pixel de saída. `None` com tamanho zero ou buffer curto.
#[must_use]
pub fn reamostrar_area(
    src: &[u8],
    sw: u32,
    sh: u32,
    dw: u32,
    dh: u32,
    ordem: OrdemCanais,
) -> Option<Miniatura> {
    if sw == 0 || sh == 0 || dw == 0 || dh == 0 {
        return None;
    }
    let (sw_us, sh_us, dw_us, dh_us) = (sw as usize, sh as usize, dw as usize, dh as usize);
    if src.len() < sw_us * sh_us * 4 {
        return None;
    }
    let (ir, ib) = match ordem {
        OrdemCanais::Bgrx => (2, 0),
        OrdemCanais::Rgbx => (0, 2),
    };
    let mut rgba = vec![255_u8; dw_us * dh_us * 4];
    for y in 0..dh_us {
        let y0 = y * sh_us / dh_us;
        let y1 = ((y + 1) * sh_us / dh_us).clamp(y0 + 1, sh_us);
        for x in 0..dw_us {
            let x0 = x * sw_us / dw_us;
            let x1 = ((x + 1) * sw_us / dw_us).clamp(x0 + 1, sw_us);
            let (mut r, mut g, mut b, mut n) = (0_u64, 0_u64, 0_u64, 0_u64);
            for sy in y0..y1 {
                let linha = sy * sw_us * 4;
                for sx in x0..x1 {
                    let i = linha + sx * 4;
                    r += u64::from(src[i + ir]);
                    g += u64::from(src[i + 1]);
                    b += u64::from(src[i + ib]);
                    n += 1;
                }
            }
            let o = (y * dw_us + x) * 4;
            rgba[o] = ((r + n / 2) / n) as u8;
            rgba[o + 1] = ((g + n / 2) / n) as u8;
            rgba[o + 2] = ((b + n / 2) / n) as u8;
        }
    }
    Some(Miniatura {
        largura: dw,
        altura: dh,
        rgba,
    })
}

/// Pixels crus da janela -> resposta do comando. `None` se o quadro é vazio (preto) ou inválido.
#[must_use]
pub fn montar_miniatura(
    src: &[u8],
    sw: u32,
    sh: u32,
    ordem: OrdemCanais,
    alvo: (u32, u32),
) -> Option<MiniaturaVista> {
    if quadro_vazio(src) {
        return None;
    }
    let m = reamostrar_area(src, sw, sh, alvo.0, alvo.1, ordem)?;
    Some(MiniaturaVista {
        width: m.largura,
        height: m.altura,
        rgba: base64::engine::general_purpose::STANDARD.encode(&m.rgba),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Quadro BGRX `w × h` com um degradê horizontal (R sobe com x, G sobe com y, B fixo).
    fn degrade(w: u32, h: u32) -> Vec<u8> {
        let mut v = Vec::new();
        for y in 0..h {
            for x in 0..w {
                v.extend_from_slice(&[
                    40,
                    (y * 255 / h.max(1)) as u8,
                    (x * 255 / w.max(1)) as u8,
                    0,
                ]);
            }
        }
        v
    }

    #[test]
    fn padrao_e_160_por_90_e_o_limite_vale() {
        assert_eq!(limitar_miniatura(None, None), (160, 90));
        assert_eq!(limitar_miniatura(Some(0), Some(100_000)), (1, 512));
        assert_eq!(limitar_miniatura(Some(64), None), (64, 90));
    }

    #[test]
    fn reamostra_para_o_tamanho_pedido_e_troca_bgr_por_rgb() {
        // Quadro uniforme B=10 G=20 R=30: a saída é RGB = 30, 20, 10, alfa 255.
        let src: Vec<u8> = std::iter::repeat([10_u8, 20, 30, 0])
            .take(64 * 36)
            .flatten()
            .collect();
        let m = reamostrar_area(&src, 64, 36, 16, 9, OrdemCanais::Bgrx).expect("miniatura");
        assert_eq!((m.largura, m.altura), (16, 9));
        assert_eq!(m.rgba.len(), 16 * 9 * 4);
        assert!(m.rgba.chunks_exact(4).all(|p| p == [30, 20, 10, 255]));
        let rgbx = reamostrar_area(&src, 64, 36, 16, 9, OrdemCanais::Rgbx).expect("miniatura");
        assert_eq!(&rgbx.rgba[..4], &[10, 20, 30, 255]);
    }

    #[test]
    fn media_de_area_preserva_o_degrade_e_aceita_ampliar() {
        let src = degrade(320, 180);
        let m = reamostrar_area(&src, 320, 180, 160, 90, OrdemCanais::Bgrx).expect("miniatura");
        let canto_esq = m.rgba[0];
        let canto_dir = m.rgba[(159) * 4];
        assert!(canto_esq < 5, "R no início {canto_esq}");
        assert!(canto_dir > 250, "R no fim {canto_dir}");
        // Origem menor que o destino: cada pixel de saída ainda amostra ao menos um de origem.
        let pequena =
            reamostrar_area(&degrade(4, 2), 4, 2, 160, 90, OrdemCanais::Bgrx).expect("miniatura");
        assert_eq!(pequena.rgba.len(), 160 * 90 * 4);
    }

    #[test]
    fn entradas_invalidas_nao_entram_em_panico() {
        assert!(reamostrar_area(&[], 0, 10, 8, 8, OrdemCanais::Bgrx).is_none());
        assert!(reamostrar_area(&[0; 12], 4, 4, 8, 8, OrdemCanais::Bgrx).is_none());
        assert!(reamostrar_area(&[1; 64], 4, 4, 0, 8, OrdemCanais::Bgrx).is_none());
    }

    #[test]
    fn quadro_preto_nao_vira_miniatura() {
        let preto = vec![0_u8; 32 * 18 * 4];
        assert!(quadro_vazio(&preto));
        assert!(montar_miniatura(&preto, 32, 18, OrdemCanais::Bgrx, (160, 90)).is_none());
    }

    #[test]
    fn comando_com_padroes_devolve_160x90_em_base64() {
        let src = degrade(64, 36);
        let alvo = limitar_miniatura(None, None);
        let v = montar_miniatura(&src, 64, 36, OrdemCanais::Bgrx, alvo).expect("vista");
        assert_eq!((v.width, v.height), (160, 90));
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&v.rgba)
            .expect("base64");
        assert_eq!(bytes.len(), 160 * 90 * 4);
        let json = serde_json::to_value(&v).expect("json");
        assert_eq!(json["width"], 160);
        assert!(json["rgba"].is_string());
    }
}
