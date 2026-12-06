//! O `settingsHash` do front (TS, `renderSettingsHash`) tem de casar com o canônico do Rust para QUALQUER número
//! que o usuário produza. O projeto "projeto escuro" tem `timeOfDay = 14.651275390625003`: o `serde_json` sem
//! `float_roundtrip` lia esse literal como `…004` (1 ULP), o hash divergia e o sidecar recusava TODO still com
//! `bad_request: settingsHash does not match canonical settings` — a captura ficava em 0 % para sempre.

use render_core::settings::RenderSettings;

/// Hash calculado pelo TS (`renderSettingsHash(cleanRenderSettings(settings))`) do mesmo arquivo; o vitest
/// `renderHash.projetoEscuro.test.ts` confere o mesmo valor do lado do front.
const HASH_TS: &str = "blake3:f6efe6ac270fe397601752f69694d76c91cb23ff7c1f42739dd9370f64cf4d13";

#[test]
fn literal_de_ponto_flutuante_do_projeto_real_nao_muda_o_hash() {
    let bruto = include_str!("../../../../tests/render/fixtures/settings.projeto-escuro.json");
    assert!(bruto.contains("14.651275390625003"));
    let settings: RenderSettings = serde_json::from_str(bruto).expect("settings do projeto real");
    assert_eq!(settings.settings_hash(), HASH_TS);
    // O literal precisa sobreviver ao ida e volta exato (sem 1 ULP de deriva).
    assert!((settings.atmosphere.time_of_day - 14.651_275_390_625_003_f64).abs() == 0.0);
}
