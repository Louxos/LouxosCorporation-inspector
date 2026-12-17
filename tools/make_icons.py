#!/usr/bin/env python3
"""Génère les icônes PNG professionnelles de l'extension (symboles minimalistes, DA LouxosLab)."""
import zlib
import struct
import os

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets", "icons")
os.makedirs(OUT, exist_ok=True)

INDIGO = (0x43, 0x38, 0xCA, 0xFF)   # LouxosLab indigo
INDIGO_DARK = (0x37, 0x30, 0xA3, 0xFF)
WHITE = (0xFF, 0xFF, 0xFF, 0xFF)

def chunk(ctype, data):
    crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)

def png_header(w, h):
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)

def iend():
    return chunk(b"IEND", b"")

def encode_scanlines(rows):
    raw = bytearray()
    for row in rows:
        raw.append(0)
        for r, g, b, a in row:
            raw.extend((r, g, b, a))
    return zlib.compress(bytes(raw), 6)

def rounded_rect(rows, w, h, radius, color):
    cx, cy = w / 2, h / 2
    for y in range(h):
        for x in range(w):
            dx = abs(x - cx)
            dy = abs(y - cy)
            if dx > cx - radius and dy > cy - radius:
                d = ((dx - (cx - radius)) ** 2 + (dy - (cy - radius)) ** 2) ** 0.5
                if d > radius:
                    continue
            rows[y][x] = color

def circle(rows, w, h, cx, cy, r, color):
    for y in range(h):
        for x in range(w):
            if ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 <= r:
                rows[y][x] = color

def circle_stroke(rows, w, h, cx, cy, r, color, thickness):
    for y in range(h):
        for x in range(w):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if r - thickness / 2 <= d <= r + thickness / 2:
                rows[y][x] = color

def rect(rows, w, h, x, y, wdt, hgt, color):
    for yy in range(y, min(y + hgt, h)):
        for xx in range(x, min(x + wdt, w)):
            rows[yy][xx] = color

def save_png(path, w, h, draw):
    rows = [[(0, 0, 0, 0) for _ in range(w)] for _ in range(h)]
    draw(rows, w, h)
    idat = encode_scanlines(rows)
    data = png_header(w, h) + chunk(b"IDAT", idat) + iend()
    with open(path, "wb") as f:
        f.write(data)

def draw_icon(rows, w, h):
    # Fond indigo arrondi
    rounded_rect(rows, w, h, w * 0.22, INDIGO)
    cx = w / 2
    cy = h / 2
    r = w * 0.30
    # Cercle de loupe blanc
    circle_stroke(rows, w, h, cx, cy, r, WHITE, max(2, w // 18))
    # Manche de loupe
    for t in range(0, 101):
        x = cx + r * 0.72 + (r * 0.83) * t / 100
        y = cy + r * 0.72 + (r * 0.83) * t / 100
        for dy in range(-max(1, w // 26), max(1, w // 26) + 1):
            for dx in range(-max(1, w // 26), max(1, w // 26) + 1):
                nx, ny = int(x + dx), int(y + dy)
                if 0 <= nx < w and 0 <= ny < h:
                    rows[ny][nx] = WHITE
    # Lettre L minimaliste en bas à gauche de la loupe
    lx = cx - r * 0.55
    ly = cy - r * 0.55
    lw = max(2, w // 14)
    lh = max(4, h // 7)
    rect(rows, w, h, int(lx), int(ly), lw, lh, WHITE)        # tige verticale
    rect(rows, w, h, int(lx), int(ly + lh - lw), lh, lw, WHITE)  # barre horizontale

for size in (16, 32, 48, 128):
    save_png(os.path.join(OUT, f"icon{size}.png"), size, size, draw_icon)
    print("OK", os.path.join(OUT, f"icon{size}.png"))
