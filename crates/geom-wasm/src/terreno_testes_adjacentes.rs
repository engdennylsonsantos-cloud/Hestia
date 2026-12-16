//! Plataformas vizinhas de cotas diferentes (ex.: spa encostado na piscina): a transição é um degrau vertical na divisa, sem rampa atravessando as regiões.

use crate::terreno_fixture::{cena_com, RegiaoFx, TerrenoFx, t2};
use crate::terreno_testes::cotas;

/// A: (4,4)-(10,14), cota 8. B: (10,6)-(16,9), cota 9, encostada em A pelo lado leste (divisa x = 10, y de 6 a 9).
fn cena_vizinhas() -> crate::cena::Cena {
    let a = RegiaoFx::nova(1, 1, vec![[4.0, 4.0], [10.0, 4.0], [10.0, 14.0], [4.0, 14.0]], 8.0);
    let b = RegiaoFx::nova(2, 1, vec![[10.0, 6.0], [16.0, 6.0], [16.0, 9.0], [10.0, 9.0]], 9.0);
    cena_com(&[TerrenoFx { regioes: vec![a, b], ..t2(1) }])
}

#[test]
fn cada_plataforma_mantem_a_propria_cota_ate_a_divisa() {
    let mut cena = cena_vizinhas();
    // (x, y, cota literal): interior de A, perto da divisa em A, perto da divisa em B, interior de B.
    let casos = [(5.0, 7.5, 8.0), (7.0, 7.5, 8.0), (9.95, 7.5, 8.0), (10.05, 7.5, 9.0), (13.0, 7.5, 9.0), (7.0, 12.0, 8.0)];
    let pontos: Vec<[f64; 2]> = casos.iter().map(|c| [c.0, c.1]).collect();
    let z = cotas(&mut cena, &pontos, 1);
    for (k, c) in casos.iter().enumerate() {
        assert!((z[k].1 - c.2).abs() < 0.02, "({}, {}): cota {} em vez de {}", c.0, c.1, z[k].1, c.2);
    }
}

#[test]
fn nenhuma_rampa_atravessa_a_plataforma_mais_baixa() {
    let mut cena = cena_vizinhas();
    // Uma linha pelo meio de A, de x = 4,5 a 9,5, na altura da plataforma B: tudo em 8,0.
    let pontos: Vec<[f64; 2]> = (0..=10).map(|i| [4.5 + 0.5 * f64::from(i), 7.5]).collect();
    let z = cotas(&mut cena, &pontos, 1);
    for (k, p) in pontos.iter().enumerate() {
        assert!((z[k].1 - 8.0).abs() < 0.02, "({}, 7,5): cota {} (rampa na plataforma A)", p[0], z[k].1);
    }
}
