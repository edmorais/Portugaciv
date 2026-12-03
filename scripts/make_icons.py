"""Draw the Portugaciv app icons: a flower of seven terrain hexes with a gold rim,
the capital (centre) marked with a star, on the app's navy.

Writes icons/favicon.svg and the PNG sizes the web manifest and iOS need.
Needs numpy only (PNGs are encoded with zlib).

    python scripts/make_icons.py
"""
import math
import struct
import zlib
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"

NAVY = "#0f1a24"
GOLD = "#e7c46a"
CAPITAL = "#f3ead2"
STAR = "#b8862a"
# neighbours clockwise from the top right: grass, plains, hills, forest, sea, meadow
RING = ["#6f9a45", "#c2a95c", "#8f8a52", "#4f7a35", "#2a6f8f", "#86ad55"]
SQ3 = math.sqrt(3)


def rgb(h):
    return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))


def hex_pts(cx, cy, r):
    return [(cx + r * math.cos(math.radians(60 * k + 30)), cy + r * math.sin(math.radians(60 * k + 30))) for k in range(6)]


def star_pts(cx, cy, r):
    pts = []
    for k in range(10):
        a = math.radians(-90 + 36 * k)
        rr = r if k % 2 == 0 else r * 0.42
        pts.append((cx + rr * math.cos(a), cy + rr * math.sin(a)))
    return pts


def layout(scale):
    """Shapes in unit coordinates (0..1). `scale` shrinks the drawing for maskable icons."""
    r = 0.15 * scale
    d = SQ3 * r
    shapes = []
    centres = [(0.5, 0.5)] + [(0.5 + d * math.cos(math.radians(-60 + 60 * k)), 0.5 + d * math.sin(math.radians(-60 + 60 * k))) for k in range(6)]
    for i, (cx, cy) in enumerate(centres):
        fill = CAPITAL if i == 0 else RING[i - 1]
        shapes.append((hex_pts(cx, cy, r * 0.95), GOLD))
        shapes.append((hex_pts(cx, cy, r * 0.83), fill))
    shapes.append((star_pts(0.5, 0.505, r * 0.55), STAR))
    return shapes


def rasterise(size, shapes, background, corner, ss=4):
    """Even-odd polygon fill with supersampling; returns an RGBA uint8 array."""
    n = size * ss
    ys, xs = np.mgrid[0:n, 0:n].astype(np.float32)
    xs = (xs + 0.5) / n
    ys = (ys + 0.5) / n
    img = np.zeros((n, n, 4), np.float32)
    if background:
        if corner > 0:  # rounded square
            c = corner
            dx = np.maximum(np.abs(xs - 0.5) - (0.5 - c), 0)
            dy = np.maximum(np.abs(ys - 0.5) - (0.5 - c), 0)
            inside = dx * dx + dy * dy <= c * c
        else:
            inside = np.ones((n, n), bool)
        img[inside] = (*rgb(background), 1.0)
    for pts, col in shapes:
        mask = np.zeros((n, n), bool)
        for i in range(len(pts)):
            (x1, y1), (x2, y2) = pts[i - 1], pts[i]
            if y1 == y2:
                continue
            cond = (ys >= min(y1, y2)) & (ys < max(y1, y2))
            xint = x1 + (ys - y1) * (x2 - x1) / (y2 - y1)
            mask ^= cond & (xs < xint)
        img[mask] = (*rgb(col), 1.0)
    img = img.reshape(size, ss, size, ss, 4).mean(axis=(1, 3))
    # transparent samples carry rgb 0, so the average is premultiplied: divide by alpha
    a = img[..., 3:4]
    img[..., :3] = np.where(a > 0, img[..., :3] / np.maximum(a, 1e-6), 0)
    return (np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)


def write_png(path, rgba):
    h, w, _ = rgba.shape
    raw = b"".join(b"\x00" + rgba[y].tobytes() for y in range(h))
    def chunk(t, data):
        c = struct.pack(">I", len(data)) + t + data
        return c + struct.pack(">I", zlib.crc32(t + data) & 0xFFFFFFFF)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def svg(shapes, corner):
    def pts(p):
        return " ".join(f"{x * 64:.2f},{y * 64:.2f}" for x, y in p)
    body = "".join(f'<polygon points="{pts(p)}" fill="{c}"/>' for p, c in shapes)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
            f'<rect width="64" height="64" rx="{corner * 64:.1f}" fill="{NAVY}"/>{body}</svg>\n')


def main():
    OUT.mkdir(exist_ok=True)
    full = layout(1.0)      # "any" icons: drawing fills the rounded tile
    safe = layout(0.78)     # maskable: keep the drawing inside the 80 % safe circle
    (OUT / "favicon.svg").write_text(svg(full, 0.22), encoding="utf-8")
    write_png(OUT / "favicon-32.png", rasterise(32, full, NAVY, 0.22))
    write_png(OUT / "icon-192.png", rasterise(192, full, NAVY, 0.22))
    write_png(OUT / "icon-512.png", rasterise(512, full, NAVY, 0.22))
    write_png(OUT / "maskable-192.png", rasterise(192, safe, NAVY, 0))
    write_png(OUT / "maskable-512.png", rasterise(512, safe, NAVY, 0))
    write_png(OUT / "apple-touch-icon.png", rasterise(180, layout(0.9), NAVY, 0))  # iOS rounds the corners itself
    for f in sorted(OUT.iterdir()):
        print(f.name, f.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
