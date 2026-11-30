#!/usr/bin/env python3
"""Montador Blender Cycles para o banco de comparação Hestia x Blender (blender-bench/1.0).

Uso:
  blender -b --factory-startup --python scripts/render-blender/render_blender.py -- \
    --scenes tests/render/blender-bench/scenes --out tests/render/out/blender-bench \
    [--tex-dir tests/render/out/blender-bench/textures] [--device CPU|CUDA|OPTIX|HIP] [--only 01,04]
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
from mathutils import Euler, Matrix, Vector  # type: ignore

# Fator de escala fotométrica do raster do Hestia (crates/render/render-raster/src/params.rs).
LIGHT_TO_RASTER_SCALE = 7.5e-5
CALIBRATION_K = 1.2


def srgb_hex_to_linear(hex_color: str) -> tuple[float, float, float]:
    h = hex_color.lstrip("#")
    r8, g8, b8 = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)

    def eotf(v8: int) -> float:
        c = v8 / 255.0
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (eotf(r8), eotf(g8), eotf(b8))


def reset_scene() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if bpy.context.scene.world is None:
        world = bpy.data.worlds.new("BenchWorld")
        bpy.context.scene.world = world


def set_bsdf_input(bsdf, names: tuple[str, ...], value) -> None:
    for name in names:
        sock = bsdf.inputs.get(name)
        if sock is not None:
            sock.default_value = value
            return


def build_mesh_for_primitive(prim: dict) -> bpy.types.Mesh:
    kind = prim["kind"]
    segs = int(prim.get("segments", 32))
    bm = bmesh.new()

    if kind == "box":
        bmesh.ops.create_cube(bm, size=1.0)
        # UVs [0, 1]^2 alinhadas ao `gen_box` do Hestia (u horizontal, v para +Z nas laterais).
        uv_layer = bm.loops.layers.uv.new("UVMap")
        for face in bm.faces:
            n = face.normal
            for loop in face.loops:
                co = loop.vert.co
                if n.z > 0.5:
                    uv = (co.x + 0.5, co.y + 0.5)
                elif n.z < -0.5:
                    uv = (co.x + 0.5, -co.y + 0.5)
                elif n.y < -0.5:
                    uv = (co.x + 0.5, co.z + 0.5)
                elif n.y > 0.5:
                    uv = (-co.x + 0.5, co.z + 0.5)
                elif n.x < -0.5:
                    uv = (-co.y + 0.5, co.z + 0.5)
                else:
                    uv = (co.y + 0.5, co.z + 0.5)
                loop[uv_layer].uv = uv
    elif kind == "plane":
        bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=0.5)
        uv_layer = bm.loops.layers.uv.new("UVMap")
        for face in bm.faces:
            for loop in face.loops:
                co = loop.vert.co
                loop[uv_layer].uv = (co.x + 0.5, co.y + 0.5)
    elif kind == "sphere":
        rings = max(8, segs // 2)
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=0.5)
        for face in bm.faces:
            face.smooth = True
    elif kind == "cylinder":
        bmesh.ops.create_cone(
            bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=0.5,
            radius2=0.5,
            depth=1.0,
        )
        for face in bm.faces:
            face.smooth = abs(face.normal.z) < 0.9
    else:
        bm.free()
        raise ValueError(f"Primitiva desconhecida: {kind}")

    mesh = bpy.data.meshes.new(f"mesh.{prim['id']}")
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def build_material(mat_spec: dict, tex_dir: Path | None) -> bpy.types.Material:
    mat = bpy.data.materials.new(mat_spec["id"])
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out_node = nodes.new("ShaderNodeOutputMaterial")
    out_node.location = (400, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (100, 0)
    links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    r, g, b = srgb_hex_to_linear(mat_spec["color"])
    set_bsdf_input(bsdf, ("Base Color",), (r, g, b, 1.0))
    set_bsdf_input(bsdf, ("Roughness",), float(mat_spec["roughness"]))
    set_bsdf_input(bsdf, ("Metallic",), float(mat_spec.get("metallic", 0.0)))
    set_bsdf_input(bsdf, ("IOR",), float(mat_spec.get("ior", 1.5)))

    transmission = float(mat_spec.get("transmission", 0.0))
    if transmission > 0.0:
        set_bsdf_input(bsdf, ("Transmission Weight", "Transmission"), transmission)

    emission = mat_spec.get("emission")
    if emission:
        er, eg, eb = srgb_hex_to_linear(emission["color"])
        set_bsdf_input(bsdf, ("Emission Color", "Emission"), (er, eg, eb, 1.0))
        set_bsdf_input(bsdf, ("Emission Strength",), float(emission["intensity"]))

    tex_spec = mat_spec.get("texture")
    if tex_spec and tex_dir:
        cc0 = tex_spec.get("cc0")
        color_rel = tex_spec.get("color") or (f"{cc0}.png" if cc0 else None)
        normal_rel = tex_spec.get("normal") or (f"{cc0}_NormalGL.png" if cc0 else None)
        rough_rel = tex_spec.get("roughness") or (f"{cc0}_Roughness.png" if cc0 else None)

        tex_coord = nodes.new("ShaderNodeTexCoord")
        tex_coord.location = (-850, 0)
        mapping = nodes.new("ShaderNodeMapping")
        mapping.location = (-650, 0)
        scale_m = max(1e-3, float(tex_spec.get("scaleMeters", 1.0)))
        uv_scale = 1.0 / scale_m
        mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, 1.0)
        mapping.inputs["Rotation"].default_value = (0.0, 0.0, math.radians(float(tex_spec.get("rotationDeg", 0.0))))
        uv_src = tex_spec.get("uvSource", "mesh")
        coord_out = tex_coord.outputs["Generated" if uv_src == "world" else "UV"]
        links.new(coord_out, mapping.inputs["Vector"])

        def load_img(rel: str | None, colorspace: str):
            if not rel:
                return None
            p = tex_dir / rel
            if not p.is_file():
                return None
            img = bpy.data.images.load(str(p), check_existing=True)
            img.colorspace_settings.name = colorspace
            return img

        col_img = load_img(color_rel, "sRGB")
        if col_img is not None:
            tex_c = nodes.new("ShaderNodeTexImage")
            tex_c.location = (-360, 220)
            tex_c.image = col_img
            links.new(mapping.outputs["Vector"], tex_c.inputs["Vector"])
            links.new(tex_c.outputs["Color"], bsdf.inputs["Base Color"])

        rough_img = load_img(rough_rel, "Non-Color")
        if rough_img is not None:
            tex_r = nodes.new("ShaderNodeTexImage")
            tex_r.location = (-360, -40)
            tex_r.image = rough_img
            links.new(mapping.outputs["Vector"], tex_r.inputs["Vector"])
            links.new(tex_r.outputs["Color"], bsdf.inputs["Roughness"])

        norm_img = load_img(normal_rel, "Non-Color")
        if norm_img is not None:
            tex_n = nodes.new("ShaderNodeTexImage")
            tex_n.location = (-360, -300)
            tex_n.image = norm_img
            links.new(mapping.outputs["Vector"], tex_n.inputs["Vector"])
            nmap = nodes.new("ShaderNodeNormalMap")
            nmap.location = (-120, -300)
            nmap.space = "TANGENT"
            nmap.inputs["Strength"].default_value = float(tex_spec.get("normalScale", 1.0))
            links.new(tex_n.outputs["Color"], nmap.inputs["Color"])
            links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def configure_world(scene_data: dict) -> None:
    sky_spec = scene_data["sky"]
    mode = sky_spec["mode"]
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

    if mode == "none":
        bg.inputs["Color"].default_value = (0.0, 0.0, 0.0, 1.0)
        bg.inputs["Strength"].default_value = 0.0
    elif mode == "uniform":
        c = srgb_hex_to_linear(sky_spec.get("color", "#80a8d8"))
        bg.inputs["Color"].default_value = (c[0], c[1], c[2], 1.0)
        bg.inputs["Strength"].default_value = float(sky_spec.get("strength", 1.0))
    else:
        sky_tex = nodes.new("ShaderNodeTexSky")
        sky_tex.location = (-220, 50)
        sky_tex.sky_type = "NISHITA"
        sky_tex.sun_disc = False
        sun = sky_spec.get("sun")
        if sun:
            d = Vector(sun["direction"]).normalized()
            elev = math.asin(max(-1.0, min(1.0, d.z)))
            az = math.atan2(d.x, d.y)
            sky_tex.sun_elevation = elev
            sky_tex.sun_rotation = az
        # Escala calibrada para igualar a radiância do IBL do Hestia sob o mesmo EV manual.
        bg.inputs["Strength"].default_value = 0.085 * float(sky_spec.get("strength", 1.0))
        links.new(sky_tex.outputs["Color"], bg.inputs["Color"])

    fog_density = float(sky_spec.get("fogDensity", 0.0))
    if fog_density > 0.0:
        # Domínio finito para névoa no Cycles: acoplar Volume Scatter ao World infinito
        # zera raios de sol/céu em distância infinita e escurece toda a cena.
        fog_height = max(5.0, float(sky_spec.get("fogHeight", 40.0)))
        bm_fog = bmesh.new()
        bmesh.ops.create_cube(bm_fog, size=1.0)
        fog_mesh = bpy.data.meshes.new("mesh.bench.fog_domain")
        bm_fog.to_mesh(fog_mesh)
        bm_fog.free()
        fog_mat = bpy.data.materials.new("mat.bench.fog_domain")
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
        fog_obj = bpy.data.objects.new("bench.fog_domain", fog_mesh)
        fog_obj.location = (0.0, 50.0, 0.5 * fog_height - 1.0)
        fog_obj.scale = (320.0, 320.0, fog_height + 2.0)
        bpy.context.scene.collection.objects.link(fog_obj)

    if mode == "physical" and sky_spec.get("sun"):
        sun_spec = sky_spec["sun"]
        d = Vector(sun_spec["direction"]).normalized()
        sun_data = bpy.data.lights.new("bench.sun", type="SUN")
        sun_data.energy = float(sun_spec["illuminanceLux"]) * LIGHT_TO_RASTER_SCALE
        sun_data.angle = math.radians(float(sun_spec.get("angularDiameterDeg", 0.533)))
        if sun_spec.get("color"):
            sun_data.color = srgb_hex_to_linear(sun_spec["color"])
        sun_obj = bpy.data.objects.new("bench.sun", sun_data)
        bpy.context.scene.collection.objects.link(sun_obj)
        sun_obj.rotation_euler = d.to_track_quat("Z", "Y").to_euler()


def configure_lights(scene_data: dict) -> None:
    for lspec in scene_data.get("lights", []):
        kind = lspec["kind"]
        color = srgb_hex_to_linear(lspec["color"])
        pos = Vector(lspec["position"])
        if kind == "point":
            ld = bpy.data.lights.new(lspec["id"], type="POINT")
            ld.energy = 4.0 * math.pi * float(lspec.get("intensityCd", 0.0)) * LIGHT_TO_RASTER_SCALE
            ld.shadow_soft_size = 0.02
            ld.color = color
            obj = bpy.data.objects.new(lspec["id"], ld)
            obj.location = pos
            bpy.context.scene.collection.objects.link(obj)
        elif kind == "spot":
            ld = bpy.data.lights.new(lspec["id"], type="SPOT")
            ld.energy = 4.0 * math.pi * float(lspec.get("intensityCd", 0.0)) * LIGHT_TO_RASTER_SCALE
            ld.color = color
            outer = math.radians(float(lspec.get("outerConeDeg", 60.0)))
            inner = math.radians(float(lspec.get("innerConeDeg", 30.0)))
            ld.spot_size = max(1e-3, outer)
            ld.spot_blend = max(0.0, min(1.0, 1.0 - (inner / max(1e-4, outer))))
            ld.shadow_soft_size = float(lspec.get("lampRadius", 0.04))
            obj = bpy.data.objects.new(lspec["id"], ld)
            obj.location = pos
            direction = Vector(lspec.get("direction", [0.0, 0.0, -1.0])).normalized()
            obj.rotation_euler = (-direction).to_track_quat("Z", "Y").to_euler()
            bpy.context.scene.collection.objects.link(obj)
        elif kind == "area":
            ld = bpy.data.lights.new(lspec["id"], type="AREA")
            ld.shape = "RECTANGLE"
            w = float(lspec.get("width", 1.0))
            h = float(lspec.get("height", 1.0))
            ld.size = w
            ld.size_y = h
            lum = float(lspec.get("luminanceCdM2", 1000.0))
            ld.energy = math.pi * w * h * lum * LIGHT_TO_RASTER_SCALE
            ld.color = color
            obj = bpy.data.objects.new(lspec["id"], ld)
            obj.location = pos
            direction = Vector(lspec.get("direction", [0.0, 0.0, -1.0])).normalized()
            up_vec = Vector(lspec.get("up", [0.0, 1.0, 0.0])).normalized()
            if abs(direction.dot(up_vec)) > 0.999:
                up_vec = Vector((1.0, 0.0, 0.0)) if abs(direction.x) < 0.9 else Vector((0.0, 1.0, 0.0))
            right = direction.cross(up_vec).normalized()
            real_up = right.cross(direction).normalized()
            rot = Matrix((right, real_up, -direction)).transposed().to_4x4()
            obj.matrix_world = Matrix.Translation(pos) @ rot
            obj.visible_camera = bool(lspec.get("visibleLamp", False))
            bpy.context.scene.collection.objects.link(obj)


def configure_camera(scene_data: dict) -> None:
    cam_spec = scene_data["camera"]
    cam_data = bpy.data.cameras.new("BenchCamera")
    cam_data.type = "PERSP"
    cam_data.sensor_fit = "VERTICAL"
    cam_data.lens_unit = "FOV"
    cam_data.angle = math.radians(float(cam_spec["fovYDeg"]))
    cam_data.clip_start = float(cam_spec.get("near", 0.05))
    cam_data.clip_end = float(cam_spec.get("far", 250.0))

    cam_obj = bpy.data.objects.new("BenchCamera", cam_data)
    bpy.context.scene.collection.objects.link(cam_obj)

    pos = Vector(cam_spec["position"])
    target = Vector(cam_spec["target"])
    up = Vector(cam_spec.get("up", [0.0, 0.0, 1.0]))
    forward = (target - pos).normalized()
    right = forward.cross(up).normalized()
    real_up = right.cross(forward).normalized()
    rot = Matrix((right, real_up, -forward)).transposed().to_4x4()
    cam_obj.matrix_world = Matrix.Translation(pos) @ rot
    bpy.context.scene.camera = cam_obj


def configure_cycles_render(scene_data: dict, device: str, out_png: Path) -> str:
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = int(scene_data["render"]["samplesCycles"])
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = 0.015
    sc.cycles.use_denoising = True
    if hasattr(sc.cycles, "denoiser"):
        try:
            sc.cycles.denoiser = "OPENIMAGEDENOISE"
        except TypeError:
            pass
    if device != "CPU":
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.compute_device_type = device
            prefs.get_devices()
            for dev in prefs.devices:
                dev.use = dev.type == device
            sc.cycles.device = "GPU"
        except Exception:
            sc.cycles.device = "CPU"
    else:
        sc.cycles.device = "CPU"

    sc.render.resolution_x = int(scene_data["render"]["width"])
    sc.render.resolution_y = int(scene_data["render"]["height"])
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGB"
    sc.render.image_settings.color_depth = "8"
    sc.render.filepath = str(out_png)

    sc.display_settings.display_device = "sRGB"
    desired = "AgX" if scene_data["render"]["tonemapping"] == "agx" else "Standard"
    actual_tm = desired
    try:
        sc.view_settings.view_transform = desired
        sc.view_settings.look = "None"
    except TypeError:
        actual_tm = "Standard"
        sc.view_settings.view_transform = "Standard"
    ev = float(scene_data["camera"]["exposureEv"])
    sc.view_settings.exposure = -ev - math.log2(CALIBRATION_K)
    sc.view_settings.gamma = 1.0
    return actual_tm


def render_one(scene_file: Path, out_dir: Path, tex_dir: Path | None, device: str) -> None:
    scene_data = json.loads(scene_file.read_text(encoding="utf-8"))
    reset_scene()

    mats = {ms["id"]: build_material(ms, tex_dir) for ms in scene_data["materials"]}
    for prim in scene_data["primitives"]:
        mesh = build_mesh_for_primitive(prim)
        mesh.materials.append(mats[prim["materialId"]])
        obj = bpy.data.objects.new(prim["id"], mesh)
        obj.location = prim["position"]
        obj.rotation_mode = "XYZ"
        rot = prim.get("rotationDeg", [0.0, 0.0, 0.0])
        obj.rotation_euler = Euler((math.radians(rot[0]), math.radians(rot[1]), math.radians(rot[2])), "XYZ")
        obj.scale = prim["scale"]
        bpy.context.scene.collection.objects.link(obj)

    configure_world(scene_data)
    configure_lights(scene_data)
    configure_camera(scene_data)

    scene_out = out_dir / scene_data["id"]
    scene_out.mkdir(parents=True, exist_ok=True)
    png_path = scene_out / "blender.png"
    actual_tm = configure_cycles_render(scene_data, device, png_path)

    t0 = time.perf_counter()
    bpy.ops.render.render(write_still=True)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    meta = {
        "engine": "blender_cycles",
        "blenderVersion": bpy.app.version_string,
        "sceneId": scene_data["id"],
        "aspect": scene_data["aspect"],
        "width": int(scene_data["render"]["width"]),
        "height": int(scene_data["render"]["height"]),
        "samples": int(scene_data["render"]["samplesCycles"]),
        "elapsedMs": round(elapsed_ms, 2),
        "exposureEv": float(scene_data["camera"]["exposureEv"]),
        "tonemapping": actual_tm,
        "device": bpy.context.scene.cycles.device,
    }
    (scene_out / "blender.meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(f"[blender] {scene_data['id']} -> {png_path} ({elapsed_ms:.1f} ms)")


def main() -> int:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    parser = argparse.ArgumentParser(description="Renderiza cenas blender-bench/1.0 no Blender Cycles.")
    parser.add_argument("--scenes", default="tests/render/blender-bench/scenes", help="Pasta ou arquivo JSON")
    parser.add_argument("--out", default="tests/render/out/blender-bench", help="Pasta de saída")
    parser.add_argument("--tex-dir", default="", help="Pasta com texturas CC0 preparadas (.png)")
    parser.add_argument("--device", default="CPU", choices=["CPU", "CUDA", "OPTIX", "HIP", "METAL"])
    parser.add_argument("--only", default="", help="Filtro por prefixo/id separado por vírgula")
    args = parser.parse_args(argv)

    scenes_path = Path(args.scenes)
    out_dir = Path(args.out)
    tex_dir = Path(args.tex_dir) if args.tex_dir else None
    only = [x.strip() for x in args.only.split(",") if x.strip()]

    files = [scenes_path] if scenes_path.is_file() else sorted(scenes_path.glob("*.json"))
    for f in files:
        if only:
            stem = f.stem
            if not any(stem == pat or stem.startswith(pat) for pat in only):
                continue
        render_one(f, out_dir, tex_dir, args.device)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
