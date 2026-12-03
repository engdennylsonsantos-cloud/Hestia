#!/usr/bin/env python3
"""Renderizador headless Blender Cycles para cenas exportadas em glTF 2.0 (.glb) do Hestia.

Uso:
  blender -b --factory-startup -P scripts/render-blender/render_glb_cycles.py -- \
    --glb cena.glb --out saida.png --width 1920 --height 1080 --samples 64 \
    [--format PNG|EXR] [--sky-mode physical|uniform|none] [--sun-dir x,y,z] \
    [--sun-lux 100000] [--sun-angle-deg 0.533] [--exposure-ev 0.0] [--tonemapping agx|aces] \
    [--time-of-day 14.5 --date 2026-03-20 --lat -23.55 --lon -46.63 --tz -3 --north-offset 0] \
    [--device CPU|CUDA|OPTIX|HIP|METAL] [--denoise 1]
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

import bpy  # type: ignore
import bmesh  # type: ignore
from mathutils import Vector  # type: ignore

# Mesmas constantes fotometricas da bancada (`scripts/render-blender/render_blender.py`).
LIGHT_TO_RASTER_SCALE = 7.5e-5
CALIBRATION_K = 1.2

CUMULATIVOS_MES = (0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334)


def emit_progress(
    phase: str,
    fraction: float,
    sample: int = 0,
    total_samples: int = 0,
    elapsed_ms: float = 0.0,
    extra: dict | None = None,
) -> None:
    payload = {
        "phase": phase,
        "fraction": round(max(0.0, min(1.0, fraction)), 4),
        "sample": int(sample),
        "totalSamples": int(total_samples),
        "elapsedMs": round(elapsed_ms, 1),
    }
    if extra:
        payload.update(extra)
    print(f"HESTIA_BLENDER_PROGRESS {json.dumps(payload, separators=(',', ':'))}", flush=True)


def srgb_hex_to_linear(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.strip().lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        return (1.0, 1.0, 1.0)
    r8, g8, b8 = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)

    def eotf(v8: int) -> float:
        c = v8 / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (eotf(r8), eotf(g8), eotf(b8))


def day_of_year(date_str: str) -> int:
    parts = date_str.strip().split("-")
    if len(parts) != 3:
        return 80
    try:
        year, month, day = int(parts[0]), int(parts[1]), int(parts[2])
    except ValueError:
        return 80
    if not (1 <= month <= 12 and 1 <= day <= 31):
        return 80
    leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
    return CUMULATIVOS_MES[month - 1] + day + (1 if leap and month > 2 else 0)


def smoothstep_ramp(val: float, low: float, high: float) -> float:
    t = max(0.0, min(1.0, (val - low) / max(1e-6, high - low)))
    return t * t * (3.0 - 2.0 * t)


def solar_direction_from_time(
    latitude_deg: float,
    longitude_deg: float,
    date_str: str,
    local_hour: float,
    time_zone: float,
    north_offset_deg: float,
) -> tuple[Vector, float]:
    """Calcula vetor unitario Z-up apontando ao sol e elevacao em graus (paridade com solar.rs)."""
    day = float(day_of_year(date_str))
    gamma = (2.0 * math.pi / 365.0) * (day - 1.0 + (local_hour - 12.0) / 24.0)
    declination = (
        0.006918
        - 0.399912 * math.cos(gamma)
        + 0.070257 * math.sin(gamma)
        - 0.006758 * math.cos(2.0 * gamma)
        + 0.000907 * math.sin(2.0 * gamma)
        - 0.002697 * math.cos(3.0 * gamma)
        + 0.00148 * math.sin(3.0 * gamma)
    )
    phi = math.radians(latitude_deg)
    solar_hour = local_hour + (longitude_deg - 15.0 * time_zone) / 15.0
    hour_angle = math.radians((solar_hour - 12.0) * 15.0)
    sin_el = max(-1.0, min(1.0, math.sin(phi) * math.sin(declination) + math.cos(phi) * math.cos(declination) * math.cos(hour_angle)))
    el = math.asin(sin_el)
    east = -math.cos(declination) * math.sin(hour_angle)
    northward = math.sin(declination) * math.cos(phi) - math.cos(declination) * math.sin(phi) * math.cos(hour_angle)
    az = math.atan2(east, northward) % (2.0 * math.pi)
    e = math.cos(el) * math.sin(az)
    n = math.cos(el) * math.cos(az)
    north_rad = math.radians(north_offset_deg)
    dx = e * math.cos(north_rad) - n * math.sin(north_rad)
    dy = e * math.sin(north_rad) + n * math.cos(north_rad)
    dz = math.sin(el)
    vec = Vector((dx, dy, dz))
    if vec.length < 1e-6:
        vec = Vector((0.0, 0.0, 1.0))
    return (vec.normalized(), math.degrees(el))


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if bpy.context.scene.world is None:
        bpy.context.scene.world = bpy.data.worlds.new("HestiaWorld")


def normalize_imported_lights() -> None:
    """Ajusta intensidade fotometrica e reconstrui luzes de area usando `extras.hestiaLight`."""
    for obj in list(bpy.context.scene.objects):
        if obj.type != "LIGHT":
            continue
        raw = obj.get("hestiaLight") or obj.data.get("hestiaLight")
        if raw is None:
            continue
        meta = dict(raw) if hasattr(raw, "items") else {}
        kind = str(meta.get("kind", "point"))
        color = srgb_hex_to_linear(str(meta.get("color", "#ffffff")))
        intensity = float(meta.get("intensity", 100.0))

        if kind == "spot":
            ld = obj.data
            ld.energy = 4.0 * math.pi * intensity * LIGHT_TO_RASTER_SCALE
            ld.color = color
            outer = math.radians(float(meta.get("outerConeDeg", 60.0)))
            inner = math.radians(float(meta.get("innerConeDeg", 30.0)))
            ld.spot_size = max(1e-3, outer)
            ld.spot_blend = max(0.0, min(1.0, 1.0 - (inner / max(1e-4, outer))))
            ld.shadow_soft_size = float(meta.get("lampRadius", 0.04))
        elif kind == "area":
            w = max(0.01, float(meta.get("width", 1.0)))
            h = max(0.01, float(meta.get("height", 1.0)))
            area_data = bpy.data.lights.new(obj.name, type="AREA")
            area_data.shape = "RECTANGLE"
            area_data.size = w
            area_data.size_y = h
            area_data.energy = math.pi * w * h * intensity * LIGHT_TO_RASTER_SCALE
            area_data.color = color
            old_data = obj.data
            obj.data = area_data
            if old_data.users == 0:
                bpy.data.lights.remove(old_data)
            obj.visible_camera = bool(meta.get("visibleLamp", False))
        else:
            ld = obj.data
            ld.energy = 4.0 * math.pi * intensity * LIGHT_TO_RASTER_SCALE
            ld.shadow_soft_size = float(meta.get("lampRadius", 0.02))
            ld.color = color


def select_imported_camera(aspect: float) -> None:
    cam_obj = None
    for obj in bpy.context.scene.objects:
        if obj.type == "CAMERA":
            cam_obj = obj
            break
    if cam_obj is None:
        cam_data = bpy.data.cameras.new("HestiaCamera")
        cam_data.type = "PERSP"
        cam_data.lens_unit = "FOV"
        cam_data.angle = math.radians(45.0)
        cam_obj = bpy.data.objects.new("HestiaCamera", cam_data)
        cam_obj.location = Vector((0.0, -5.0, 2.0))
        cam_obj.rotation_euler = (Vector((0.0, 0.0, 0.5)) - cam_obj.location).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(cam_obj)

    cam_obj.data.sensor_fit = "VERTICAL"
    cam_obj.data.clip_start = max(0.01, float(cam_obj.data.clip_start))
    if cam_obj.data.type == "ORTHO" and aspect > 0.0:
        # glTF usa xmag; garante largura proporcional se ortografica
        pass
    bpy.context.scene.camera = cam_obj


def configure_world(
    sky_mode: str,
    sun_dir: Vector,
    sun_el_deg: float,
    sun_lux: float,
    sun_angle_deg: float,
    sun_color: str,
    sky_strength: float,
    sky_color: str,
    fog_density: float,
    fog_height: float,
) -> None:
    world = bpy.context.scene.world
    world.use_nodes = True
    nodes = world.node_tree.nodes
    links = world.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputWorld")
    out.location = (350, 0)
    bg = nodes.new("ShaderNodeBackground")
    bg.location = (80, 50)
    links.new(bg.outputs["Background"], out.inputs["Surface"])

    if sky_mode == "none":
        bg.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        bg.inputs["Strength"].default_value = 0.0
    elif sky_mode == "uniform":
        c = srgb_hex_to_linear(sky_color)
        bg.inputs["Color"].default_value = (c[0], c[1], c[2], 1.0)
        bg.inputs["Strength"].default_value = sky_strength
    else:
        daylight = 0.02 + 0.98 * smoothstep_ramp(sun_el_deg, -12.0, 8.0)
        sky_tex = nodes.new("ShaderNodeTexSky")
        sky_tex.location = (-220, 50)
        sky_tex.sky_type = "NISHITA"
        sky_tex.sun_disc = False
        elev = math.asin(max(-1.0, min(1.0, sun_dir.z)))
        az = math.atan2(sun_dir.x, sun_dir.y)
        sky_tex.sun_elevation = elev
        sky_tex.sun_rotation = az
        # Mesma escala calibrada de `render_blender.py`.
        bg.inputs["Strength"].default_value = 0.085 * sky_strength * daylight
        links.new(sky_tex.outputs["Color"], bg.inputs["Color"])

    if fog_density > 0.0:
        height = max(5.0, fog_height)
        bm_fog = bmesh.new()
        bmesh.ops.create_cube(bm_fog, size=1.0)
        fog_mesh = bpy.data.meshes.new("mesh.hestia.fog_domain")
        bm_fog.to_mesh(fog_mesh)
        bm_fog.free()
        fog_mat = bpy.data.materials.new("mat.hestia.fog_domain")
        fog_mat.use_nodes = True
        fnodes = fog_mat.node_tree.nodes
        flinks = fog_mat.node_tree.links
        fnodes.clear()
        fout = fnodes.new("ShaderNodeOutputMaterial")
        fscat = fnodes.new("ShaderNodeVolumeScatter")
        fscat.inputs["Color"].default_value = (0.72, 0.80, 0.90, 1.0)
        fscat.inputs["Density"].default_value = fog_density * 0.0025
        fscat.inputs["Anisotropy"].default_value = 0.35
        flinks.new(fscat.outputs["Volume"], fout.inputs["Volume"])
        fog_mesh.materials.append(fog_mat)
        fog_obj = bpy.data.objects.new("hestia.fog_domain", fog_mesh)
        fog_obj.location = (0.0, 50.0, 0.5 * height - 1.0)
        fog_obj.scale = (320.0, 320.0, height + 2.0)
        bpy.context.scene.collection.objects.link(fog_obj)

    sun_factor = smoothstep_ramp(sun_el_deg, -0.8, 8.0)
    if sky_mode == "physical" and sun_lux > 0.0 and sun_factor > 0.0:
        sun_data = bpy.data.lights.new("hestia.sun", type="SUN")
        sun_data.energy = sun_lux * sun_factor * LIGHT_TO_RASTER_SCALE
        sun_data.angle = math.radians(max(0.05, sun_angle_deg))
        if sun_color:
            sun_data.color = srgb_hex_to_linear(sun_color)
        sun_obj = bpy.data.objects.new("hestia.sun", sun_data)
        bpy.context.scene.collection.objects.link(sun_obj)
        sun_obj.rotation_euler = sun_dir.to_track_quat("Z", "Y").to_euler()


def configure_cycles(
    out_path: Path,
    fmt: str,
    width: int,
    height: int,
    samples: int,
    exposure_ev: float,
    tonemapping: str,
    device: str,
    denoise: bool,
    threads: int,
) -> str:
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = max(1, samples)
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.015
    sc.cycles.use_denoising = bool(denoise)
    if hasattr(sc.cycles, "denoiser"):
        try:
            sc.cycles.denoiser = "OPENIMAGEDENOISE"
        except TypeError:
            pass
    if threads > 0:
        sc.render.threads_mode = "FIXED"
        sc.render.threads = threads

    if device != "CPU":
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = device
            prefs.get_devices()
            any_dev = False
            for dev in prefs.devices:
                dev.use = dev.type == device
                any_dev = any_dev or dev.use
            sc.cycles.device = "GPU" if any_dev else "CPU"
        except Exception:
            sc.cycles.device = "CPU"
    else:
        sc.cycles.device = "CPU"

    sc.render.resolution_x = max(64, width)
    sc.render.resolution_y = max(64, height)
    sc.render.resolution_percentage = 100

    fmt_upper = fmt.upper()
    if fmt_upper == "EXR":
        sc.render.image_settings.file_format = "OPEN_EXR"
        sc.render.image_settings.color_mode = "RGBA"
        sc.render.image_settings.color_depth = "32"
    else:
        sc.render.image_settings.file_format = "PNG"
        sc.render.image_settings.color_mode = "RGB"
        sc.render.image_settings.color_depth = "8"

    sc.render.filepath = str(out_path)
    sc.display_settings.display_device = "sRGB"
    desired = "AgX" if tonemapping == "agx" else "Standard"
    actual_tm = desired
    try:
        sc.view_settings.view_transform = desired
        sc.view_settings.look = "None"
    except TypeError:
        actual_tm = "Standard"
        sc.view_settings.view_transform = "Standard"

    sc.view_settings.exposure = -exposure_ev - math.log2(CALIBRATION_K)
    sc.view_settings.gamma = 1.0
    return actual_tm


def parse_args() -> argparse.Namespace:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    p = argparse.ArgumentParser(description="Importa .glb do Hestia e renderiza com Cycles.")
    p.add_argument("--glb", required=True, help="Arquivo .glb de entrada")
    p.add_argument("--out", required=True, help="Caminho do PNG ou EXR de saida")
    p.add_argument("--width", type=int, default=1280)
    p.add_argument("--height", type=int, default=720)
    p.add_argument("--samples", type=int, default=64)
    p.add_argument("--format", default="PNG", choices=["PNG", "EXR", "png", "exr"])
    p.add_argument("--sky-mode", default="physical", choices=["physical", "uniform", "none"])
    p.add_argument("--sun-dir", default="", help="Vetor x,y,z apontando ao sol (Z-up)")
    p.add_argument("--sun-lux", type=float, default=100000.0)
    p.add_argument("--sun-angle-deg", type=float, default=0.533)
    p.add_argument("--sun-color", default="#ffffff")
    p.add_argument("--sky-strength", type=float, default=1.0)
    p.add_argument("--sky-color", default="#80a8d8")
    p.add_argument("--fog-density", type=float, default=0.0)
    p.add_argument("--fog-height", type=float, default=40.0)
    p.add_argument("--time-of-day", type=float, default=14.0)
    p.add_argument("--date", default="2026-03-20")
    p.add_argument("--lat", type=float, default=-23.55)
    p.add_argument("--lon", type=float, default=-46.63)
    p.add_argument("--tz", type=float, default=-3.0)
    p.add_argument("--north-offset", type=float, default=0.0)
    p.add_argument("--exposure-ev", type=float, default=0.0)
    p.add_argument("--tonemapping", default="agx", choices=["agx", "aces"])
    p.add_argument("--device", default="CPU", choices=["CPU", "CUDA", "OPTIX", "HIP", "METAL"])
    p.add_argument("--denoise", type=int, default=1)
    p.add_argument("--threads", type=int, default=0)
    return p.parse_args(argv)


def main() -> int:
    args = parse_args()
    t0 = time.perf_counter()
    glb_path = Path(args.glb)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    total_samples = max(1, int(args.samples))

    emit_progress("importing", 0.05, 0, total_samples, 0.0)
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(glb_path))

    emit_progress("configuring", 0.12, 0, total_samples, (time.perf_counter() - t0) * 1000.0)
    normalize_imported_lights()
    select_imported_camera(float(args.width) / max(1.0, float(args.height)))

    if args.sun_dir:
        parts = [float(x.strip()) for x in args.sun_dir.split(",")]
        if len(parts) != 3:
            raise ValueError("--sun-dir precisa de 3 numeros x,y,z")
        sun_dir = Vector((parts[0], parts[1], parts[2]))
        if sun_dir.length < 1e-6:
            sun_dir = Vector((0.0, 0.0, 1.0))
        sun_dir = sun_dir.normalized()
        sun_el_deg = math.degrees(math.asin(max(-1.0, min(1.0, sun_dir.z))))
    else:
        sun_dir, sun_el_deg = solar_direction_from_time(
            args.lat, args.lon, args.date, args.time_of_day, args.tz, args.north_offset
        )

    configure_world(
        sky_mode=args.sky_mode,
        sun_dir=sun_dir,
        sun_el_deg=sun_el_deg,
        sun_lux=float(args.sun_lux),
        sun_angle_deg=float(args.sun_angle_deg),
        sun_color=args.sun_color,
        sky_strength=float(args.sky_strength),
        sky_color=args.sky_color,
        fog_density=float(args.fog_density),
        fog_height=float(args.fog_height),
    )

    actual_tm = configure_cycles(
        out_path=out_path,
        fmt=args.format,
        width=args.width,
        height=args.height,
        samples=total_samples,
        exposure_ev=float(args.exposure_ev),
        tonemapping=args.tonemapping,
        device=args.device,
        denoise=bool(args.denoise),
        threads=int(args.threads),
    )

    def on_render_pre(_scene, _depsgraph=None):
        emit_progress("rendering", 0.15, 0, total_samples, (time.perf_counter() - t0) * 1000.0)

    def on_render_post(_scene, _depsgraph=None):
        emit_progress("saving", 0.97, total_samples, total_samples, (time.perf_counter() - t0) * 1000.0)

    bpy.app.handlers.render_pre.append(on_render_pre)
    bpy.app.handlers.render_post.append(on_render_post)

    bpy.ops.render.render(write_still=True)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    emit_progress(
        "done",
        1.0,
        total_samples,
        total_samples,
        elapsed_ms,
        extra={
            "output": str(out_path),
            "blenderVersion": bpy.app.version_string,
            "tonemapping": actual_tm,
            "device": bpy.context.scene.cycles.device,
        },
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
