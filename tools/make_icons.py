#!/usr/bin/env python3
"""Génère les icônes PNG de l'extension (fichiers sources outils, non livrés)."""
import zlib
import struct
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "icons")
os.makedirs(OUT, exist_ok=True)

INDIGO = (0x43, 0x38, 0xCA, 0xFF)   # indigo-600
INDIGO_DARK = (0x37, 0x30, 0xA3, 0xFF)
WHITE = (0xFF, 0xFF, 0xFF, 0xFF)
CREAM = (0xFE, 0xF3, 0xC7, 0xFF)

def chunk(ctype, data):
    crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)

def png_header(w, h):
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)

def iend():
    return chunk(b"IEND", b"")

def encode_scanlines(rows):
    """rows: list of lists of (r,g,b,a). Returns IDAT data."""
    raw = bytearray()
    for row in rows:
        raw.append(0)  # filter none
        for r, g, b, a in row:
            raw.extend((r, g, b, a))
    return zlib.compress(bytes(raw), 6)

def rounded_rect(rows, w, h, radius, color):
    cx, cy = w / 2, h / 2
    for y in range(h):
        for x in range(w):
            # distance au centre, coins arrondis approximés
            dx = abs(x - cx)
            dy = abs(y - cy)
            if dx > cx - radius and dy > cy - radius:
                # coin : cercle
                d = ((dx - (cx - radius)) ** 2 + (dy - (cy - radius)) ** 2) ** 0.5
                if d > radius:
                    continue
            rows[y][x] = color

def circle_stroke(rows, w, h, cx, cy, r, color, thickness=2):
    for y in range(h):
        for x in range(w):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if r - thickness / 2 <= d <= r + thickness / 2:
                rows[y][x] = color

def line(rows, w, h, x0, y0, x1, y1, color, thickness=2):
    steps = int(max(abs(x1 - x0), abs(y1 - y0))) or 1
    for i in range(steps + 1):
        t = i / steps
        x = int(x0 + (x1 - x0) * t)
        y = int(y0 + (y1 - y0) * t)
        for dy in range(-thickness // 2, thickness // 2 + 1):
            for dx in range(-thickness // 2, thickness // 2 + 1):
                nx, ny = x + dx, y + dy
                if 0 <= nx < w and 0 <= ny < h:
                    rows[ny][nx] = color

def save_png(path, w, h, draw):
    rows = [[(0, 0, 0, 0) for _ in range(w)] for _ in range(h)]
    draw(rows, w, h)
    idat = encode_scanlines(rows)
    data = png_header(w, h) + chunk(b"IDAT", idat) + iend()
    with open(path, "wb") as f:
        f.write(data)

def draw_icon(rows, w, h, accent=CREAM):
    rounded_rect(rows, w, h, w * 0.22, INDIGO)
    # cercle de la loupe
    cx = w * 0.42
    cy = h * 0.52
    r = w * 0.20
    circle_stroke(rows, w, h, cx, cy, r, accent, thickness=max(2, w // 24))
    # manche de la loupe
    line(rows, w, h,
         cx + r * 0.72, cy + r * 0.72,
         cx + r * 1.55, cy + r * 1.55, accent, thickness=max(2, w // 20))
    # petit reflet en haut à gauche
    for y in range(h):
        for x in range(w):
            d = ((x - w * 0.30) ** 2 + (y - h * 0.30) ** 2) ** 0.5
            if d < w * 0.09:
                r0, g0, b0, a0 = rows[y][x]
                rows[y][x] = (min(255, r0 + 40), min(255, g0 + 40), min(255, b0 + 40), a0)

for size in (16, 32, 48, 128):
    save_png(os.path.join(OUT, f"icon{size}.png"), size, size, draw_icon)
    print("OK", os.path.join(OUT, f"icon{size}.png"))
