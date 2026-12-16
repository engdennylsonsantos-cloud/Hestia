use render_post::exposure_cpu::{retention, solve, Histogram};
use render_post::params::EXPOSURE_FRAME_DT_S;

#[test]
fn ceu_noturno_com_fachada_iluminada_nao_estoura_exposicao() {
    let mut pixels = vec![[1.0e-5_f32; 3]; 600];
    pixels.extend(vec![[2.0_f32; 3]; 400]);
    let hist = Histogram::from_pixels(&pixels);
    let p90 = hist.log2_percentile(0.90).expect("P90 presente");
    let mean = hist.log2_mean().expect("média log2 presente");
    assert!(
        (p90 - mean) <= 2.0,
        "média log2 não pode ser puxada além de 2 stops abaixo de P90 (p90={p90}, mean={mean})"
    );
    let ret = retention(2.0, EXPOSURE_FRAME_DT_S);
    let res = solve(&hist, 0.18, 0.0, None, ret);
    assert!(
        2.0 * res.multiplier < 1.5,
        "fachada iluminada (2,0) não deve estourar acima de 1,5× (mult={})",
        res.multiplier
    );
}

#[test]
fn contraste_cem_vezes_continua_inalterado_pelo_limite_de_sete_meio_stops() {
    let mut pixels = vec![[0.05_f32; 3]; 200];
    pixels.extend(vec![[5.0_f32; 3]; 200]);
    let hist = Histogram::from_pixels(&pixels);
    let low = hist.log2_percentile(0.40).expect("P40");
    let high = hist.log2_percentile(0.90).expect("P90");
    let mean = hist.log2_mean().expect("mean");
    let expected = (low + high) * 0.5;
    assert!((mean - expected).abs() < 1e-4, "expected {expected}, got {mean}");
}
