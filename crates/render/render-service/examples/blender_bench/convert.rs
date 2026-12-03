//! Conversão do formato neutro `blender-bench/1.0` para `(SceneSnapshot, RenderSettings, Camera)` do Hestia.

use std::collections::BTreeMap;
use std::path::Path;

use render_atmosphere::{solar, SkyParams};
use render_core::scene::{
    AlphaMode, ColorSpace, LightKind, MaterialTexture, NormalConvention, SceneAxes, SceneEmissive, SceneEntity, SceneHash, SceneLight, SceneMaterial,
    SceneSnapshot, SceneTexture, SceneUnits, Terrain, TextureMapping, TextureSlot, UvSource, Visibility,
};
use render_core::settings::{
    ColorLook, ExposureMode, GroundMode, HorizonPlate, LightingSettings, PhotoSettings, RenderSettings, SkyMode, ToneCurve, VolumetricSettings,
};
use render_core::{blake3_tagged, Camera, Mat4, Projection, Vec3};

use crate::primitives::build_primitive_mesh;
use crate::scene_spec::{BenchScene, BenchTextureSpec};

/// Iluminância aproximada de referência do raster do Hestia quando `sun.intensity = 1.0` e `lighting.sun_intensity = 1.0`.
pub const HESTIA_REF_SUN_LUX: f64 = 100_000.0;

fn vec3(v: [f32; 3]) -> Vec3 {
    Vec3::new(v[0], v[1], v[2])
}

/// Resolve `(time_of_day, true_north_offset)` no equinócio (`2026-03-20`, lat=0, lon=0, fuso=0)
/// para que [`SkyParams::from_settings`] produza exatamente o vetor `target_dir` (apontando ao sol).
pub fn solve_equinox_sun_params(target_dir: [f32; 3]) -> Result<(f64, f64), String> {
    let dir = vec3(target_dir).try_normalized().ok_or_else(|| "direção solar nula ou não finita".to_owned())?;
    let target_elev = f64::from(dir.z.clamp(-1.0, 1.0)).asin();
    let target_az = f64::from(dir.x).atan2(f64::from(dir.y)).rem_euclid(std::f64::consts::TAU);

    if target_elev <= 0.0 {
        return Ok((5.5, 0.0));
    }

    // No equinócio no equador, entre 6h e 12h a elevação cresce monotonicamente de ~0° a ~90°.
    let mut lo = 6.0_f64;
    let mut hi = 12.0_f64;
    for _ in 0..48 {
        let mid = 0.5 * (lo + hi);
        let pos = solar::solar_position(0.0, 0.0, "2026-03-20", mid, 0.0);
        if f64::from(pos.elevation) < target_elev {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    let hour = 0.5 * (lo + hi);
    let pos = solar::solar_position(0.0, 0.0, "2026-03-20", hour, 0.0);
    // Ver `SkyParams::from_settings`: o azimute resultante é `pos.azimuth - true_north_offset`.
    let mut north_deg = (f64::from(pos.azimuth) - target_az).to_degrees().rem_euclid(360.0);
    if north_deg > 180.0 {
        north_deg -= 360.0;
    }
    Ok((hour, north_deg))
}

fn png_dimensions(bytes: &[u8]) -> (Option<u32>, Option<u32>) {
    // Assinatura PNG (8) + length/IHDR (8) + width (4) + height (4).
    if bytes.len() >= 24 && &bytes[0..8] == b"\x89PNG\r\n\x1a\n" && &bytes[12..16] == b"IHDR" {
        let w = u32::from_be_bytes([bytes[16], bytes[17], bytes[18], bytes[19]]);
        let h = u32::from_be_bytes([bytes[20], bytes[21], bytes[22], bytes[23]]);
        if w > 0 && h > 0 {
            return (Some(w), Some(h));
        }
    }
    (None, None)
}

fn try_register_texture(
    tex_dir: Option<&Path>,
    id: &str,
    rel: &str,
    color_space: ColorSpace,
    textures: &mut Vec<SceneTexture>,
) -> Result<Option<String>, String> {
    let Some(root) = tex_dir else {
        return Ok(None);
    };
    let path = root.join(rel);
    if !path.is_file() {
        return Ok(None);
    }
    let bytes = std::fs::read(&path).map_err(|e| format!("falha ao ler textura {}: {e}", path.display()))?;
    let mime = match path.extension().and_then(|s| s.to_str()).map(str::to_ascii_lowercase).as_deref() {
        Some("png") => "image/png",
        Some("jpg" | "jpeg") => "image/jpeg",
        other => {
            return Err(format!(
                "extensão de textura não suportada para {}: {other:?} (converta para .png)",
                path.display()
            ))
        }
    };
    let (width, height) = if mime == "image/png" { png_dimensions(&bytes) } else { (None, None) };
    let tex_id = id.to_owned();
    if !textures.iter().any(|t| t.id == tex_id) {
        textures.push(SceneTexture {
            id: tex_id.clone(),
            mime: mime.to_owned(),
            hash: blake3_tagged(&bytes),
            uri: rel.to_owned(),
            color_space,
            normal_convention: NormalConvention::Gl,
            width,
            height,
        });
    }
    Ok(Some(tex_id))
}

fn resolve_material_textures(
    mat_id: &str,
    spec: &BenchTextureSpec,
    tex_dir: Option<&Path>,
    textures: &mut Vec<SceneTexture>,
) -> Result<Vec<MaterialTexture>, String> {
    let color_rel = spec.color.clone().or_else(|| spec.cc0.as_ref().map(|c| format!("{c}.png")));
    let normal_rel = spec.normal.clone().or_else(|| spec.cc0.as_ref().map(|c| format!("{c}_NormalGL.png")));
    let rough_rel = spec.roughness.clone().or_else(|| spec.cc0.as_ref().map(|c| format!("{c}_Roughness.png")));

    let mut refs = Vec::new();
    let slots = [
        (TextureSlot::Color, "color", ColorSpace::Srgb, color_rel),
        (TextureSlot::Normal, "normal", ColorSpace::Linear, normal_rel),
        (TextureSlot::Roughness, "roughness", ColorSpace::Linear, rough_rel),
    ];
    for (slot, suffix, space, maybe_rel) in slots {
        if let Some(rel) = maybe_rel {
            let tid = format!("{mat_id}.{suffix}");
            if let Some(id) = try_register_texture(tex_dir, &tid, &rel, space, textures)? {
                refs.push(MaterialTexture { slot, texture_id: id });
            }
        }
    }
    Ok(refs)
}

/// Converte uma [`BenchScene`] para os tipos oficiais consumidos por `FrameGraph`.
pub fn to_hestia_scene(scene: &BenchScene, tex_dir: Option<&Path>) -> Result<(SceneSnapshot, RenderSettings, Camera), String> {
    let mut textures = Vec::new();
    let mut materials = Vec::with_capacity(scene.materials.len());
    for m in &scene.materials {
        let mut sm = SceneMaterial::renderer_default();
        sm.id = m.id.clone();
        sm.name = Some(m.id.clone());
        sm.color = m.color.clone();
        sm.gloss = (1.0 - m.roughness).clamp(0.0, 1.0);
        sm.metalness = m.metallic.clamp(0.0, 1.0);
        sm.double_sided = m.double_sided;
        if m.transmission > 0.0 || m.opacity.is_some_and(|o| o < 1.0) {
            sm.alpha_mode = AlphaMode::Blend;
            sm.opacity = m.opacity.unwrap_or_else(|| (1.0 - m.transmission).clamp(0.05, 0.99));
            sm.ior = Some(m.ior.clamp(1.0, 3.0));
        } else {
            sm.opacity = 1.0;
        }
        if let Some(em) = &m.emission {
            sm.emissive = Some(SceneEmissive {
                color: em.color.clone(),
                intensity: em.intensity.max(0.0),
            });
        }
        if let Some(ts) = &m.texture {
            sm.normal_scale = ts.normal_scale.max(0.0);
            sm.texture_mapping = TextureMapping {
                scale_meters: ts.scale_meters.max(1e-3),
                rotation_deg: ts.rotation_deg,
                offset_meters: [0.0, 0.0],
                repeat: true,
                variation: false,
            };
            sm.uv_source = match ts.uv_source.as_deref() {
                Some("world") => UvSource::World,
                _ => UvSource::Mesh,
            };
            sm.textures = resolve_material_textures(&m.id, ts, tex_dir, &mut textures)?;
        }
        materials.push(sm);
    }

    let mut entities = Vec::with_capacity(scene.primitives.len());
    for prim in &scene.primitives {
        let (mesh, aabb) = build_primitive_mesh(prim)?;
        let mut entity = SceneEntity::new(&prim.id, "generic");
        entity.name = Some(prim.id.clone());
        entity.material_ids = vec![prim.material_id.clone()];
        entity.transform = Mat4::IDENTITY;
        entity.mesh = Some(mesh);
        entity.aabb = Some(aabb);
        entities.push(entity);
    }

    let mut lights = Vec::with_capacity(scene.lights.len());
    for l in &scene.lights {
        let (kind, intensity, unit) = match l.kind.as_str() {
            "point" => (LightKind::Point, l.intensity_cd.unwrap_or(0.0), "cd"),
            "spot" => (LightKind::Spot, l.intensity_cd.unwrap_or(0.0), "cd"),
            "area" => (LightKind::Area, l.luminance_cd_m2.unwrap_or(0.0), "cd/m2"),
            other => return Err(format!("luz {} tem kind {other:?} não suportado", l.id)),
        };
        let direction = match l.direction {
            Some(d) => Some(vec3(d).try_normalized().ok_or_else(|| format!("luz {} tem direção nula", l.id))?),
            None => None,
        };
        lights.push(SceneLight {
            id: l.id.clone(),
            kind,
            position: vec3(l.position),
            direction,
            color: l.color.clone(),
            intensity,
            unit: unit.to_owned(),
            range: l.range,
            inner_cone_deg: l.inner_cone_deg,
            outer_cone_deg: l.outer_cone_deg,
            width: l.width,
            height: l.height,
            cast_shadow: l.cast_shadow,
            ies: None,
            ies_profile: None,
            ies_data: None,
            visible_lamp: l.visible_lamp,
            lamp_radius: l.lamp_radius,
            diffuser_color: None,
        });
    }

    let camera = Camera {
        projection: Projection::Perspective,
        position: vec3(scene.camera.position),
        target: vec3(scene.camera.target),
        up: vec3(scene.camera.up),
        fov_y: scene.camera.fov_y_deg.to_radians(),
        ortho_height: 0.0,
        near: scene.camera.near,
        far: scene.camera.far,
    };

    let mut settings = RenderSettings::default();
    settings.atmosphere.date = "2026-03-20".to_owned();
    settings.atmosphere.time_zone = 0;
    settings.atmosphere.latitude = 0.0;
    settings.atmosphere.longitude = 0.0;
    settings.atmosphere.clouds.density = 0.0;
    settings.atmosphere.clouds.variety = 0.0;
    settings.atmosphere.clouds.cirrus = 0.0;
    settings.atmosphere.clouds.contrails = 0;
    settings.atmosphere.fog.density = scene.sky.fog_density.unwrap_or(0.0).clamp(0.0, 1.0);
    settings.atmosphere.fog.height = scene.sky.fog_height.unwrap_or(50.0).clamp(1.0, 500.0);
    settings.atmosphere.sky.mode = SkyMode::Cubemap;
    settings.atmosphere.sky.horizon_plate = HorizonPlate::Off;
    settings.atmosphere.sky.skybox.file = None;
    settings.atmosphere.volumetric = Some(VolumetricSettings {
        enabled: false,
        intensity: 0.0,
    });
    settings.atmosphere.exposure.auto = false;
    settings.atmosphere.exposure.mode = Some(ExposureMode::Manual);
    settings.atmosphere.exposure.ev = scene.camera.exposure_ev.clamp(-5.0, 5.0);
    settings.atmosphere.grade.bloom = scene.camera.bloom.unwrap_or(0.0).clamp(0.0, 1.0);
    settings.atmosphere.grade.lens_flare = 0.0;
    settings.ground.mode = GroundMode::None;
    settings.shadows.cloud_shadow = false;
    settings.quality.ai_denoise = Some(true);
    settings.photo = Some(PhotoSettings {
        tone_curve: if scene.render.tonemapping == "aces" {
            ToneCurve::Aces
        } else {
            ToneCurve::Agx
        },
        color_look: ColorLook::Neutral,
        local_tonemap: 0.0,
        auto_white_balance: false,
        ..PhotoSettings::default()
    });

    let (sun_setting, sun_scale, sky_scale) = match scene.sky.mode.as_str() {
        "none" => {
            // Mantém o sol ao meio-dia com intensidades zeradas para evitar `LIGHT_NIGHT_BOOST = 120` no raster.
            settings.atmosphere.time_of_day = 12.0;
            settings.atmosphere.true_north_offset = 0.0;
            (0.0, 0.0, 0.0)
        }
        "uniform" => {
            settings.atmosphere.time_of_day = 12.0;
            settings.atmosphere.true_north_offset = 0.0;
            let sky_s = scene.sky.strength.unwrap_or(1.0).clamp(0.0, 2.0);
            (0.0, 0.0, sky_s)
        }
        "physical" => {
            if let Some(sun) = &scene.sky.sun {
                let (hour, north_deg) = solve_equinox_sun_params(sun.direction)?;
                settings.atmosphere.time_of_day = hour;
                settings.atmosphere.true_north_offset = north_deg;
                let ratio = (sun.illuminance_lux / HESTIA_REF_SUN_LUX).clamp(0.0, 4.0);
                if ratio <= 2.0 {
                    (ratio, 1.0, scene.sky.strength.unwrap_or(1.0).clamp(0.0, 2.0))
                } else {
                    (2.0, (ratio * 0.5).clamp(0.0, 2.0), scene.sky.strength.unwrap_or(1.0).clamp(0.0, 2.0))
                }
            } else {
                settings.atmosphere.time_of_day = 10.0;
                settings.atmosphere.true_north_offset = 0.0;
                (0.0, 0.0, scene.sky.strength.unwrap_or(1.0).clamp(0.0, 2.0))
            }
        }
        other => return Err(format!("sky.mode {other:?} não suportado")),
    };
    settings.atmosphere.sun.intensity = sun_setting;
    settings.lighting = Some(LightingSettings {
        artificial_intensity: 1.0,
        artificial_enabled: true,
        gi_intensity: 1.0,
        sky_intensity: sky_scale,
        sun_intensity: sun_scale,
        lamp_brightness: Some(1.0),
        lamp_halo: Some(1.0),
    });

    let _ = SkyParams::from_settings(&settings);
    let mut snapshot = SceneSnapshot {
        contract: render_core::params::SCENE_CONTRACT.to_owned(),
        project_id: "blender-bench".to_owned(),
        project_name: scene.name.clone(),
        revision: 1,
        units: SceneUnits::default(),
        axes: SceneAxes::default(),
        scene_hash: SceneHash::sha256("0".repeat(64)),
        entities,
        materials,
        textures,
        lights,
        camera,
        terrain: Terrain::default(),
        visibility: Visibility::default(),
        overrides: BTreeMap::new(),
    };
    snapshot.scene_hash = SceneHash::sha256(render_core::scene_hash(&snapshot));
    Ok((snapshot, settings, camera))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::scene_spec::parse_scene_json;
    use std::path::PathBuf;

    #[test]
    fn resolvedor_solar_alinha_direcao_a_menos_de_um_decimo_de_grau() {
        for raw_dir in [
            [0.55_f32, -0.55, 0.63],
            [0.68, -0.45, 0.575],
            [0.35, -0.78, 0.52],
            [0.65, 0.68, 0.342],
            [0.92, -0.30, 0.242],
        ] {
            let expected = vec3(raw_dir).try_normalized().unwrap();
            let (hour, north) = solve_equinox_sun_params(raw_dir).unwrap();
            let mut s = RenderSettings::default();
            s.atmosphere.date = "2026-03-20".to_owned();
            s.atmosphere.time_zone = 0;
            s.atmosphere.latitude = 0.0;
            s.atmosphere.longitude = 0.0;
            s.atmosphere.time_of_day = hour;
            s.atmosphere.true_north_offset = north;
            let sky = SkyParams::from_settings(&s);
            let dot = (sky.sun_direction[0] * expected.x + sky.sun_direction[1] * expected.y + sky.sun_direction[2] * expected.z).clamp(-1.0, 1.0);
            let angle_deg = dot.acos().to_degrees();
            assert!(angle_deg < 0.1, "desvio {angle_deg}° para {raw_dir:?}");
        }
    }

    use render_core::{validate_snapshot, Limits, TexturePolicy};

    #[test]
    fn todas_as_cenas_convertem_com_settings_e_ev_manuais_validos() {
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../../tests/render/blender-bench/scenes");
        for entry in std::fs::read_dir(&dir).unwrap().filter_map(Result::ok) {
            if entry.path().extension().is_none_or(|e| e != "json") {
                continue;
            }
            let raw = std::fs::read_to_string(entry.path()).unwrap();
            let spec = parse_scene_json(&raw).unwrap();
            let (snap, settings, _) = to_hestia_scene(&spec, None).unwrap();
            let issues = settings.validate();
            assert!(issues.is_empty(), "{}: {:?}", spec.id, issues);
            let report = validate_snapshot(&snap, &Limits::desktop(), TexturePolicy::RejectTooLarge);
            assert!(report.is_valid(), "{}: {:?}", spec.id, report.issues);
        }
    }
}
