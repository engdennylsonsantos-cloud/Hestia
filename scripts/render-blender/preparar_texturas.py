#!/usr/bin/env python3
"""Prepara as texturas CC0 de apps/web/public/texturas-basicas (.webp -> .png) para o banco Hestia x Blender.

Também gera de forma determinística `Bricks051_NormalGL.png` e `Bricks051_Roughness.png`
a partir de `Bricks051.png` caso não existam na origem, garantindo mapas idênticos entre os
dois renderizadores (o decode interno do Hestia lê PNG/JPEG em sRGB ou linear).

Uso:
  python3 scripts/render-blender/preparar_texturas.py --src apps/web/public/texturas-basicas --out tests/render/out/blender-bench/textures
"""

from __future__ import annotations

import argparse
import math
import shutil
import struct
import subprocess
import sys
import zlib
from pathlib import Path

SETS_CC0 = ("Wood051", "Tiles074", "Bricks051")
SUFFIXES = ("", "_NormalGL", "_Roughness")


def _png_chunks(tag: bytes, payload: bytes) -> bytes:
    crc = zlib.crc32(tag + payload) & 0xFFFFFFFF
    return struct.pack(">I", len(payload)) + tag + payload + struct.pack(">I", crc)


def _read_png_rgb(path: Path) -> tuple[int, int, list[tuple[int, int, int]]]:
    try:
        from PIL import Image  # type: ignore

        with Image.open(path) as im:
            rgb = im.convert("RGB")
            w, h = rgb.size
            return w, h, list(rgb.getdata())
    except ImportError:
        pass

    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise RuntimeError(f"PNG inválido: {path}")
    pos = 8
    w = h = bit_depth = color_type = 0
    idats: list[bytes] = []
    while pos + 12 <= len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            w, h, bit_depth, color_type, *_ = struct.unpack(">IIBBBBB", chunk)
        elif ctype == b"IDAT":
            idats.append(chunk)
        elif ctype == b"IEND":
            break
    if bit_depth != 8 or color_type not in (0, 2, 6):
        raise RuntimeError(f"PNG não suportado no leitor fallback ({bit_depth}bpp, tipo={color_type}): {path}")
    bpp = {0: 1, 2: 3, 6: 4}[color_type]
    raw = zlib.decompress(b"".join(idats))
    stride = w * bpp
    prev = bytearray(stride)
    pixels: list[tuple[int, int, int]] = []
    for y in range(h):
        row_start = y * (stride + 1)
        filt = raw[row_start]
        row = bytearray(raw[row_start + 1 : row_start + 1 + stride])
        for i in range(stride):
            a = row[i - bpp] if i >= bpp else 0
            b = prev[i]
            c = prev[i - bpp] if i >= bpp else 0
            if filt == 1:
                row[i] = (row[i] + a) & 0xFF
            elif filt == 2:
                row[i] = (row[i] + b) & 0xFF
            elif filt == 3:
                row[i] = (row[i] + ((a + b) >> 1)) & 0xFF
            elif filt == 4:
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if (pa <= pb and pa <= pc) else (b if pb <= pc else c)
                row[i] = (row[i] + pr) & 0xFF
        prev = row
        for x in range(w):
            o = x * bpp
            if bpp == 1:
                pixels.append((row[o], row[o], row[o]))
            else:
                pixels.append((row[o], row[o + 1], row[o + 2]))
    return w, h, pixels


def _write_png_rgb(path: Path, width: int, height: int, pixels: list[tuple[int, int, int]]) -> None:
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        off = y * width
        for r, g, b in pixels[off : off + width]:
            raw.extend((r, g, b))
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    compressed = zlib.compress(bytes(raw), level=6)
    png_bytes = b"".join(
        [
            b"\x89PNG\r\n\x1a\n",
            _png_chunks(b"IHDR", ihdr),
            _png_chunks(b"IDAT", compressed),
            _png_chunks(b"IEND", b""),
        ]
    )
    path.write_bytes(png_bytes)


def convert_to_png(src: Path, dst: Path) -> None:
    if dst.exists() and dst.stat().st_mtime >= src.stat().st_mtime:
        return
    if src.suffix.lower() == ".png":
        shutil.copy2(src, dst)
        return
    try:
        from PIL import Image  # type: ignore

        with Image.open(src) as im:
            im.convert("RGBA" if "A" in im.mode else "RGB").save(dst, format="PNG")
            return
    except ImportError:
        pass

    for tool, args in [
        ("dwebp", ["dwebp", str(src), "-o", str(dst)]),
        ("ffmpeg", ["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), str(dst)]),
    ]:
        if shutil.which(tool):
            subprocess.run(args, check=True)
            return

    try:
        import bpy  # type: ignore

        img = bpy.data.images.load(str(src))
        img.filepath_raw = str(dst)
        img.file_format = "PNG"
        img.save()
        bpy.data.images.remove(img)
        return
    except ImportError:
        pass

    raise RuntimeError(
        f"Nenhum decodificador WEBP disponível para converter {src.name} (instale Pillow, ffmpeg ou dwebp)."
    )


def ensure_brick_relief_maps(out_dir: Path) -> None:
    """Se Bricks051 não tiver _NormalGL/_Roughness de catálogo, deriva mapas determinísticos em espaço OpenGL."""
    base_png = out_dir / "Bricks051.png"
    if not base_png.is_file():
        return
    normal_dst = out_dir / "Bricks051_NormalGL.png"
    rough_dst = out_dir / "Bricks051_Roughness.png"
    if normal_dst.is_file() and rough_dst.is_file():
        return

    w, h, pixels = _read_png_rgb(base_png)
    luma = [0.2126 * (r / 255.0) + 0.7152 * (g / 255.0) + 0.0722 * (b / 255.0) for (r, g, b) in pixels]

    def at(x: int, y: int) -> float:
        return luma[(y % h) * w + (x % w)]

    if not normal_dst.is_file():
        strength = 3.2
        norm_pixels: list[tuple[int, int, int]] = []
        for y in range(h):
            for x in range(w):
                tl, tc, tr = at(x - 1, y - 1), at(x, y - 1), at(x + 1, y - 1)
                ml, mr = at(x - 1, y), at(x + 1, y)
                bl, bc, br = at(x - 1, y + 1), at(x, y + 1), at(x + 1, y + 1)
                dx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)
                dy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr)
                # Convenção OpenGL: +Y aponta para cima (UV v crescente = linha y decrescente).
                nx = -dx * strength
                ny = dy * strength
                nz = 1.0
                inv_len = 1.0 / math.sqrt(nx * nx + ny * ny + nz * nz)
                r8 = max(0, min(255, int(round((nx * inv_len * 0.5 + 0.5) * 255.0))))
                g8 = max(0, min(255, int(round((ny * inv_len * 0.5 + 0.5) * 255.0))))
                b8 = max(0, min(255, int(round((nz * inv_len * 0.5 + 0.5) * 255.0))))
                norm_pixels.append((r8, g8, b8))
        _write_png_rgb(normal_dst, w, h, norm_pixels)

    if not rough_dst.is_file():
        rough_pixels: list[tuple[int, int, int]] = []
        for l_val in luma:
            # Argamassa clara e tijolo fosco em torno de 0,78..0,94
            v = int(round((0.76 + 0.18 * (1.0 - l_val)) * 255.0))
            v = max(0, min(255, v))
            rough_pixels.append((v, v, v))
        _write_png_rgb(rough_dst, w, h, rough_pixels)


def main() -> int:
    argv = sys.argv[1:]
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    parser = argparse.ArgumentParser(description="Converte texturas CC0 do catálogo para PNG (banco Hestia x Blender).")
    parser.add_argument("--src", default="apps/web/public/texturas-basicas", help="Pasta com .webp CC0 do catálogo")
    parser.add_argument("--out", required=True, help="Pasta de saída para os .png preparados")
    args = parser.parse_args(argv)

    src_dir = Path(args.src)
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    converted = 0
    for base in SETS_CC0:
        for suf in SUFFIXES:
            for ext in (".webp", ".png", ".jpg"):
                candidate = src_dir / f"{base}{suf}{ext}"
                if candidate.is_file():
                    dst = out_dir / f"{base}{suf}.png"
                    convert_to_png(candidate, dst)
                    converted += 1
                    print(f"[tex] {candidate.name} -> {dst.name}")
                    break

    ensure_brick_relief_maps(out_dir)
    print(f"[tex] {converted} arquivo(s) preparados em {out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
