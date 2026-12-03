"""Build the hex world: which municipality owns each hex, and its terrain.

Inputs  (cache/):  geo/pt_lau.geojson   parishes (GISCO LAU 2023)
                   ine/0012918.json     municipality list with NUTS 2024 codes
Output  (data/):   world.json

Elevation comes from the Open-Meteo elevation API (Copernicus DEM 90 m),
sampled at each land hex and cached in cache/elevation.json.

    python scripts/build_world.py
"""
import json
import math
import random
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache"
OUT = ROOT / "data"

HEX = 2.6  # hex circumradius in km (pointy-top); ~17.6 km2 per hex
LAT0, LON0 = 39.6, -8.0
KX = 111.32 * math.cos(math.radians(LAT0))
KY = 110.57

# Island placement. Each island keeps its true shape and scale, but the
# distances between islands are compressed so the archipelagos fit beside
# the mainland like map insets.
ISLANDS = {
    # name: (district code, real centre lon, lat)
    "Corvo": ("49", -31.11, 39.70),
    "Flores": ("48", -31.20, 39.44),
    "Faial": ("47", -28.70, 38.58),
    "Pico": ("46", -28.32, 38.45),
    "São Jorge": ("45", -28.05, 38.65),
    "Graciosa": ("44", -28.01, 39.05),
    "Terceira": ("43", -27.21, 38.72),
    "São Miguel": ("42", -25.47, 37.78),
    "Santa Maria": ("41", -25.10, 36.97),
    "Madeira": ("31", -16.96, 32.75),
    "Porto Santo": ("32", -16.33, 33.07),
}
GROUPS = {
    # district prefix: (real group centre lon, lat, world target x, y in km)
    "4": (-28.0, 38.6, -360.0, -130.0),  # Azores, north-west of the mainland
    "3": (-16.8, 32.85, -250.0, 215.0),  # Madeira, south-west
}


def compress(v, keep=60.0, f=0.35):
    a = abs(v)
    return v if a < keep else math.copysign(keep + (a - keep) * f, v)


def island_transform(name):
    dist, lon, lat = ISLANDS[name]
    glon, glat, tx, ty = GROUPS[dist[0]]
    gk = 111.32 * math.cos(math.radians(glat))
    ox = compress((lon - glon) * gk)
    oy = compress((glat - lat) * KY)
    k = 111.32 * math.cos(math.radians(lat))
    cx, cy = tx + ox, ty + oy  # world position of the island centre
    return lambda lo, la: (cx + (lo - lon) * k, cy + (lat - la) * KY), (lon, lat, k, cx, cy)


def mainland(lo, la):
    return (lo - LON0) * KX, (LAT0 - la) * KY


def world_to_lonlat(x, y, tf):
    if tf is None:
        return LON0 + x / KX, LAT0 - y / KY
    lon, lat, k, cx, cy = tf
    return lon + (x - cx) / k, lat - (y - cy) / KY


def point_in_ring(x, y, ring):
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def ring_area(ring):
    s = 0.0
    for i in range(len(ring)):
        x1, y1 = ring[i - 1]
        x2, y2 = ring[i]
        s += x1 * y2 - x2 * y1
    return abs(s) / 2


def centroid(ring):
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return sum(xs) / len(xs), sum(ys) / len(ys)


def load_parts():
    """Every polygon part of every parish, projected to world km."""
    lau = json.loads((CACHE / "geo" / "pt_lau.geojson").read_text(encoding="utf-8"))
    tfs = {n: island_transform(n) for n in ISLANDS}
    parts = []
    parishes = {}
    for f in lau["features"]:
        pid = f["properties"]["LAU_ID"]
        dt = pid[:2]
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        for poly in polys:
            outer = poly[0]
            lo, la = centroid(outer)
            tf_meta = None
            if int(dt) >= 30:  # islands: nearest island centre within 60 km
                best, bd = None, 1e9
                for n, (d, ilon, ilat) in ISLANDS.items():
                    dd = math.hypot((lo - ilon) * 90, (la - ilat) * 111)
                    if dd < bd:
                        best, bd = n, dd
                if bd > 60:  # Selvagens and other far rocks: leave out
                    continue
                proj, tf_meta = tfs[best]
            else:
                proj = mainland
            rings = [[proj(p[0], p[1]) for p in r] for r in poly]
            xs = [p[0] for p in rings[0]]
            ys = [p[1] for p in rings[0]]
            parts.append({
                "pid": pid, "rings": rings, "tf": tf_meta,
                "bbox": (min(xs), min(ys), max(xs), max(ys)),
            })
            a = ring_area(rings[0]) - sum(ring_area(r) for r in rings[1:])
            p = parishes.setdefault(pid, {"area": 0.0, "pop": f["properties"].get("POP_2023") or 0,
                                          "name": f["properties"]["LAU_NAME"], "c": None, "ca": 0})
            p["area"] += a
            if a > p["ca"]:
                p["ca"] = a
                p["c"] = centroid(rings[0])
                p["tf"] = tf_meta
    return parts, parishes


def hex_center(q, r):
    return HEX * math.sqrt(3) * (q + r / 2), HEX * 1.5 * r


def pixel_to_hex(x, y):
    q = (math.sqrt(3) / 3 * x - y / 3) / HEX
    r = (2 / 3 * y) / HEX
    # cube round
    xq, zr = q, r
    yq = -xq - zr
    rx, ry, rz = round(xq), round(yq), round(zr)
    dx, dy, dz = abs(rx - xq), abs(ry - yq), abs(rz - zr)
    if dx > dy and dx > dz:
        rx = -ry - rz
    elif dy > dz:
        ry = -rx - rz
    else:
        rz = -rx - ry
    return rx, rz


NEIGH = [(1, 0), (1, -1), (0, -1), (-1, 0), (-1, 1), (0, 1)]


TILE_Z = 9
TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"


def decode_png_rgb(raw):
    """Minimal PNG decoder for 8-bit RGB/RGBA, non-interlaced (terrarium tiles)."""
    import struct
    import zlib
    assert raw[:8] == b"\x89PNG\r\n\x1a\n"
    pos, idat, w = 8, b"", 0
    while pos < len(raw):
        ln, typ = struct.unpack(">I4s", raw[pos:pos + 8])
        body = raw[pos + 8:pos + 8 + ln]
        if typ == b"IHDR":
            w, h, depth, ctype = struct.unpack(">IIBB", body[:10])
            assert depth == 8 and ctype in (2, 6) and body[12] == 0
            bpp = 3 if ctype == 2 else 4
        elif typ == b"IDAT":
            idat += body
        pos += 12 + ln
    data = zlib.decompress(idat)
    stride = w * bpp
    out = bytearray(h * stride)
    prev = bytearray(stride)
    i = 0
    for y in range(h):
        ft = data[i]
        line = bytearray(data[i + 1:i + 1 + stride])
        i += 1 + stride
        if ft == 1:
            for x in range(bpp, stride):
                line[x] = (line[x] + line[x - bpp]) & 255
        elif ft == 2:
            for x in range(stride):
                line[x] = (line[x] + prev[x]) & 255
        elif ft == 3:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                line[x] = (line[x] + ((a + prev[x]) >> 1)) & 255
        elif ft == 4:
            for x in range(stride):
                a = line[x - bpp] if x >= bpp else 0
                b = prev[x]
                c = prev[x - bpp] if x >= bpp else 0
                p = a + b - c
                pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
                pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c)
                line[x] = (line[x] + pr) & 255
        out[y * stride:(y + 1) * stride] = line
        prev = line
    return w, h, bpp, out


_tiles = {}


def tile(x, y):
    key = (x, y)
    if key not in _tiles:
        path = CACHE / "terrain" / f"{TILE_Z}_{x}_{y}.png"
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            url = TILE_URL.format(z=TILE_Z, x=x, y=y)
            for t in range(4):
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": "portugaciv-data-build"})
                    path.write_bytes(urllib.request.urlopen(req, timeout=60).read())
                    break
                except Exception as e:  # noqa: BLE001
                    print("  retry", url, e)
                    time.sleep(2 + 3 * t)
            else:
                raise SystemExit("terrain tile download failed")
        _tiles[key] = decode_png_rgb(path.read_bytes())
    return _tiles[key]


def elevation(lon, lat):
    n = 2 ** TILE_Z
    fx = (lon + 180) / 360 * n
    lr = math.radians(lat)
    fy = (1 - math.log(math.tan(lr) + 1 / math.cos(lr)) / math.pi) / 2 * n
    tx, ty = int(fx), int(fy)
    w, h, bpp, px = tile(tx, ty)
    x = min(w - 1, int((fx - tx) * w))
    y = min(h - 1, int((fy - ty) * h))
    i = (y * w + x) * bpp
    return px[i] * 256 + px[i + 1] + px[i + 2] / 256 - 32768


# --- land cover: DGT's Carta de Ocupação do Solo (COS) 2023, mainland only -------------------
# The WMS renders each of COS's 93 classes in its own flat colour (anti-aliasing off), so a
# pixel's colour gives its class. Tiles of 1 x 1 degree at 0.004 degrees per pixel are cached.
COS_LAYER = "COS-S2:cos2023v1-s2"
COS_WMS = ("https://geo2.dgterritorio.gov.pt/geoserver/ows?service=WMS&version=1.1.1&request=GetMap"
           "&layers={layer}&styles=&srs=EPSG:4326&bbox={x0},{y0},{x1},{y1}&width={n}&height={n}"
           "&format=image/png&transparent=true&format_options=antialias:none")
COS_LEGEND = ("https://geo2.dgterritorio.gov.pt/geoserver/ows?service=WMS&version=1.1.0&request=GetLegendGraphic"
              "&layer={layer}&format=application/json")
COS_RES = 0.004
COS_N = 250  # pixels per 1-degree tile


def cos_group(code):
    """COS level-4 code -> the map's land-cover group."""
    if code.startswith("1."):
        return "urban"
    if code == "2.1.1.2":
        return "rice"
    if code == "2.2.1.1":
        return "vineyard"
    if code == "2.2.2.1":
        return "orchard"
    if code == "2.2.3.1":
        return "olive"
    if code.startswith("2."):
        return "farm"
    if code.startswith("3."):
        return "pasture"
    if code.startswith("4."):
        return "montado"  # cork and holm oak (and other) agro-forestry
    if code in ("5.1.1.6", "5.1.1.7"):
        return "eucalyptus"  # eucalyptus and acacias
    if code.startswith("5.1.2"):
        return "pine"
    if code.startswith("5."):
        return "broadleaf"
    if code in ("6.1.1.1", "7.1.3.1"):
        return "scrub"
    if code.startswith("7.1.1"):
        return "sand"
    if code.startswith("7."):
        return "rock"
    if code.startswith("8.") or code in ("9.2.1.1", "9.3.1.1", "9.3.2.1", "9.3.3.1"):
        return "marsh"
    if code == "9.3.4.1":
        return None  # ocean
    if code.startswith("9."):
        return "water"
    return None


def cos_palette():
    path = CACHE / "landcover" / "cos2023_legend.json"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        req = urllib.request.Request(COS_LEGEND.format(layer=COS_LAYER), headers={"User-Agent": "portugaciv-data-build"})
        path.write_bytes(urllib.request.urlopen(req, timeout=120).read())
    legend = json.loads(path.read_bytes().decode("latin-1"))
    pal = {}
    for rule in legend["Legend"][0]["rules"]:
        fill = rule["symbolizers"][0].get("Polygon", {}).get("fill")
        code = (rule.get("title") or "").split(" ")[0]
        if fill:
            pal[tuple(int(fill[i:i + 2], 16) for i in (1, 3, 5))] = cos_group(code)
    return pal


_cos_tiles = {}


def cos_tile(ix, iy):
    """1 x 1 degree tile whose south-west corner is (ix, iy) in whole degrees."""
    key = (ix, iy)
    if key not in _cos_tiles:
        path = CACHE / "landcover" / f"cos2023_{ix}_{iy}.png"
        if not path.exists():
            url = COS_WMS.format(layer=COS_LAYER, x0=ix, y0=iy, x1=ix + 1, y1=iy + 1, n=COS_N)
            for t in range(4):
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": "portugaciv-data-build"})
                    path.write_bytes(urllib.request.urlopen(req, timeout=180).read())
                    break
                except Exception as e:  # noqa: BLE001
                    print("  retry", url, e)
                    time.sleep(3 + 5 * t)
            else:
                raise SystemExit("land-cover download failed")
            time.sleep(0.3)
        _cos_tiles[key] = decode_png_rgb(path.read_bytes())
    return _cos_tiles[key]


def cos_group_at(lon, lat, pal):
    ix, iy = math.floor(lon), math.floor(lat)
    w, h, bpp, px = cos_tile(ix, iy)
    x = min(w - 1, int((lon - ix) * w))
    y = min(h - 1, int((iy + 1 - lat) * h))
    i = (y * w + x) * bpp
    if bpp == 4 and px[i + 3] < 128:
        return None
    return pal.get((px[i], px[i + 1], px[i + 2]))


def land_cover(land):
    """Dominant COS group per mainland hex (islands keep the stylised terrain)."""
    pal = cos_palette()
    step = 0.75  # km between samples
    offs = [(dx * step, dy * step) for dx in range(-3, 4) for dy in range(-3, 4)
            if math.hypot(dx * step, dy * step) <= HEX * 0.9]
    counts_all = {}
    for h in land:
        if h["tf"] is not None:  # Azores and Madeira: no COS
            continue
        votes = {}
        for dx, dy in offs:
            lon, lat = world_to_lonlat(h["x"] + dx, h["y"] + dy, None)
            g = cos_group_at(lon, lat, pal)
            if g:
                votes[g] = votes.get(g, 0) + 1
        total = sum(votes.values())
        if not total:
            continue
        if votes.get("water", 0) / total > 0.45:
            lc = "water"
        else:
            rest = {g: n for g, n in votes.items() if g not in ("urban", "water")}
            lc = max(rest, key=rest.get) if rest else "farm"
        h["lc"] = lc
        counts_all[lc] = counts_all.get(lc, 0) + 1
    print("land cover:", dict(sorted(counts_all.items(), key=lambda kv: -kv[1])))


def fetch_elevations(points):
    print(f"elevation: {len(points)} points from terrarium tiles z{TILE_Z}")
    return [elevation(lo, la) for lo, la in points]


def main():
    ine = json.loads((CACHE / "ine" / "0012918.json").read_text(encoding="utf-8"))
    last = sorted(ine["data"])[-1]
    munis, regions = {}, {}
    for row in ine["data"][last]["rows"]:
        g = row["geocod"]
        if len(g) == 7:
            munis[g[3:]] = {"name": row["geodsg"], "nuts3": g[:3]}
        elif len(g) == 3:
            regions[g] = {"name": row["geodsg"]}
    print(len(munis), "municipalities", len(regions), "regions")

    parts, parishes = load_parts()
    print(len(parts), "polygon parts", len(parishes), "parishes")

    # bucket parts by hex-ish grid cell for quick lookup
    minx = min(p["bbox"][0] for p in parts) - 25
    maxx = max(p["bbox"][2] for p in parts) + 25
    miny = min(p["bbox"][1] for p in parts) - 25
    maxy = max(p["bbox"][3] for p in parts) + 25

    maxx += 140  # room for a strip of Spain east of the border
    w = HEX * math.sqrt(3)
    hexes = {}
    for r in range(math.floor(miny / (1.5 * HEX)) - 1, math.ceil(maxy / (1.5 * HEX)) + 2):
        for q in range(math.floor(minx / w - r / 2) - 1, math.ceil(maxx / w - r / 2) + 2):
            x, y = hex_center(q, r)
            if minx <= x <= maxx and miny <= y <= maxy:
                hexes[(q, r)] = {"q": q, "r": r, "x": x, "y": y, "pid": None, "tf": None}

    cell = 20.0
    grid = {}
    for i, p in enumerate(parts):
        b = p["bbox"]
        for gx in range(int(b[0] // cell), int(b[2] // cell) + 1):
            for gy in range(int(b[1] // cell), int(b[3] // cell) + 1):
                grid.setdefault((gx, gy), []).append(i)

    def locate(x, y):
        for i in grid.get((int(x // cell), int(y // cell)), []):
            p = parts[i]
            b = p["bbox"]
            if b[0] <= x <= b[2] and b[1] <= y <= b[3] and point_in_ring(x, y, p["rings"][0]):
                if not any(point_in_ring(x, y, h) for h in p["rings"][1:]):
                    return p
        return None

    for h in hexes.values():
        p = locate(h["x"], h["y"])
        if p:
            h["pid"], h["tf"] = p["pid"], p["tf"]

    # Spain: neighbouring land, drawn as unclaimed territory
    es = json.loads((CACHE / "geo" / "es_nuts3.geojson").read_text(encoding="utf-8"))
    es_parts = []
    for f in es["features"]:
        g = f["geometry"]
        for poly in (g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]):
            ring = [mainland(pt[0], pt[1]) for pt in poly[0]]
            xs = [q[0] for q in ring]
            ys = [q[1] for q in ring]
            es_parts.append((ring, (min(xs), min(ys), max(xs), max(ys))))
    for h in hexes.values():
        if h["pid"] is None and h["x"] > -200:
            for ring, b in es_parts:
                if b[0] <= h["x"] <= b[2] and b[1] <= h["y"] <= b[3] and point_in_ring(h["x"], h["y"], ring):
                    h["foreign"] = True
                    break

    # coastal rescue: a hex whose centre is at sea but most of whose area is
    # land is still land (sample 6 inner points)
    for h in hexes.values():
        if h["pid"] or h.get("foreign"):
            continue
        votes = {}
        for k in range(6):
            a = math.radians(60 * k + 30)
            p = locate(h["x"] + 0.6 * HEX * math.cos(a), h["y"] + 0.6 * HEX * math.sin(a))
            if p:
                votes.setdefault(p["pid"], [0, p])[0] += 1
        if votes:
            pid, (n, p) = max(votes.items(), key=lambda kv: kv[1][0])
            if n >= 4:
                h["pid"], h["tf"] = pid, p["tf"]

    # every municipality gets at least one hex: give it the hex under its
    # most populous parish
    owner = lambda h: h["pid"][:4] if h["pid"] else None  # noqa: E731
    count = {}
    for h in hexes.values():
        if owner(h):
            count[owner(h)] = count.get(owner(h), 0) + 1
    seat = {}
    for pid, p in parishes.items():
        m = pid[:4]
        if m not in seat or p["pop"] > parishes[seat[m]]["pop"]:
            seat[m] = pid
    missing = [m for m in munis if count.get(m, 0) == 0]
    print("municipalities with no hex:", len(missing))
    for m in sorted(missing, key=lambda m: parishes[seat[m]]["area"]):
        cx, cy = parishes[seat[m]]["c"]
        hq = pixel_to_hex(cx, cy)
        cand = [hq] + [(hq[0] + dq, hq[1] + dr) for dq, dr in NEIGH]
        for c in cand:
            h = hexes.get(c)
            if h and (not owner(h) or count.get(owner(h), 0) > 1) and owner(h) not in missing:
                if owner(h):
                    count[owner(h)] -= 1
                h["pid"], h["tf"] = seat[m], parishes[seat[m]].get("tf")
                count[m] = 1
                break
        else:
            print("  could not place", m, munis[m]["name"])

    land = [h for h in hexes.values() if h["pid"] and h["pid"][:4] in munis]
    for h in hexes.values():
        if h["pid"] and h["pid"][:4] not in munis:
            print("unknown municipality code", h["pid"])
            h["pid"] = None
    print(len(land), "land hexes")

    # elevation: centre plus three inner points, keep mean and max
    pts = []
    for h in land:
        pts.append(world_to_lonlat(h["x"], h["y"], h["tf"]))
        for k in range(3):
            a = math.radians(120 * k + 90)
            pts.append(world_to_lonlat(h["x"] + 1.4 * math.cos(a), h["y"] + 1.4 * math.sin(a), h["tf"]))
    el = fetch_elevations(pts)
    for i, h in enumerate(land):
        e = [max(0.0, v or 0.0) for v in el[i * 4:i * 4 + 4]]
        h["elev"] = sum(e) / 4
        h["emax"] = max(e)

    # terrain
    rnd = random.Random(7)
    # population per hex: a parish smaller than two hexes counts at its centroid;
    # a larger one spreads its people evenly over the hexes it owns
    hex_area = 1.5 * math.sqrt(3) * HEX ** 2
    hexpop = {}
    owned = {}
    for h in land:
        owned.setdefault(h["pid"], []).append((h["q"], h["r"]))
    muni_hexes = {}
    for h in land:
        muni_hexes.setdefault(h["pid"][:4], []).append(h)
    for pid, p in parishes.items():
        if p["area"] < 2 * hex_area or pid not in owned:
            # count a small parish at its centroid, but only on a hex of its own
            # municipality (the centroid hex may belong to a neighbour)
            m = pid[:4]
            k = pixel_to_hex(*p["c"])
            if k not in hexes or not hexes[k]["pid"] or hexes[k]["pid"][:4] != m:
                cand = muni_hexes.get(m)
                if not cand:
                    continue
                cx, cy = p["c"]
                best = min(cand, key=lambda h: (h["x"] - cx) ** 2 + (h["y"] - cy) ** 2)
                k = (best["q"], best["r"])
            hexpop[k] = hexpop.get(k, 0) + p["pop"]
        else:
            share = p["pop"] / len(owned[pid])  # spread evenly, so the parish total is kept
            for k in owned[pid]:
                hexpop[k] = hexpop.get(k, 0) + share
    # each hex's share of its municipality's people (2023 parish populations);
    # the map multiplies it by the municipality's population in any year
    munipop = {}
    for pid, p in parishes.items():
        munipop[pid[:4]] = munipop.get(pid[:4], 0) + p["pop"]
    for h in land:
        k = (h["q"], h["r"])
        mp = munipop.get(h["pid"][:4]) or 1
        h["share"] = hexpop.get(k, 0) / mp
    for h in land:
        nb = [hexes.get((h["q"] + dq, h["r"] + dr)) for dq, dr in NEIGH]
        h["coast"] = any(n is None or not n["pid"] for n in nb)
        relief = max([abs(h["elev"] - n["elev"]) for n in nb if n and n.get("elev") is not None] + [0])
        lon, lat = world_to_lonlat(h["x"], h["y"], h["tf"])
        m = h["pid"][:4]
        reg = munis[m]["nuts3"]
        e, emax = h["elev"], h["emax"]
        # natural terrain only: towns and cities are drawn by the map for each year
        if emax > 1350 or e > 1000:
            t = "mountain"
        elif e > 520 or (e > 380 and relief > 160):
            t = "hills"
        elif reg[:2] in ("1C",) or reg in ("150", "1D3", "1B0"):
            t = "plains"  # Alentejo, Algarve, Lezíria, Setúbal: dry plains
        elif reg in ("11E", "11D", "11B", "195"):
            t = "plains" if rnd.random() < 0.55 else "grassland"
        else:
            t = "grassland"
        if t == "plains" and h["coast"] and e < 40 and reg in ("150", "1C1", "1B0"):
            t = "coast"
        # forest overlay
        fprob = {"192": .55, "193": .6, "194": .45, "195": .55, "196": .45, "1D2": .55,
                 "191": .35, "111": .45, "11B": .4, "11E": .3, "119": .35, "112": .35,
                 "11C": .45, "11D": .2, "1D1": .2, "300": .4, "200": .25}.get(reg, .12)
        forest = t in ("grassland", "hills", "plains") and rnd.random() < fprob
        if reg[:2] == "1C" and t == "plains" and rnd.random() < 0.35:
            forest = "montado"  # cork and holm oak savanna
        h["t"] = t
        h["f"] = forest

    # ocean depth: distance to land (in hexes), capped
    for h in hexes.values():  # a rescued coastal hex is Portuguese, not Spanish
        if h["pid"]:
            h.pop("foreign", None)
    # distance of foreign hexes from Portuguese land, for the fog
    fdist = {k: 0 for k, h in hexes.items() if h["pid"]}
    frontier = list(fdist)
    d = 0
    while frontier:
        d += 1
        nxt = []
        for (q, r) in frontier:
            for dq, dr in NEIGH:
                k = (q + dq, r + dr)
                if k in hexes and k not in fdist and hexes[k].get("foreign"):
                    fdist[k] = d
                    nxt.append(k)
        frontier = nxt
    dist = {k: 0 for k, h in hexes.items() if h["pid"] or h.get("foreign")}
    frontier = list(dist)
    d = 0
    while frontier and d < 6:
        d += 1
        nxt = []
        for (q, r) in frontier:
            for dq, dr in NEIGH:
                k = (q + dq, r + dr)
                if k in hexes and k not in dist:
                    dist[k] = d
                    nxt.append(k)
        frontier = nxt

    # municipality and region meta
    for m, info in munis.items():
        sp = seat.get(m)
        info["seat"] = None
        if sp:
            cx, cy = parishes[sp]["c"]
            hq = pixel_to_hex(cx, cy)
            hq_owner = hexes.get(hq)
            if not hq_owner or owner(hq_owner) != m:
                own = [h for h in land if owner(h) == m]
                if own:
                    best = min(own, key=lambda h: (h["x"] - cx) ** 2 + (h["y"] - cy) ** 2)
                    hq = (best["q"], best["r"])
            info["seat"] = list(hq)
        info["area"] = round(sum(p["area"] for pid, p in parishes.items() if pid[:4] == m), 1)
        info["hexes"] = sum(1 for h in land if owner(h) == m)

    land_cover(land)

    out_hex = []
    for k, h in hexes.items():
        if h["pid"]:
            out_hex.append([h["q"], h["r"], h["pid"][:4], h["t"], 1 if h["f"] is True else (2 if h["f"] else 0),
                            round(h["elev"]), 1 if h["coast"] else 0, round(h["share"], 6), h.get("lc")])
        elif h.get("foreign"):
            out_hex.append([h["q"], h["r"], None, "foreign", 0, fdist.get(k, 40), 0])
        elif dist.get(k, 99) <= 5:
            out_hex.append([h["q"], h["r"], None, "ocean" if dist[k] > 2 else "shallow", 0, 0, 0])

    insets = []
    for dist_prefix, (glon, glat, tx, ty) in GROUPS.items():
        insets.append({"id": "azores" if dist_prefix == "4" else "madeira", "x": tx, "y": ty})

    world = {
        "hex": HEX,
        "fields": ["q", "r", "muni", "terrain", "forest", "elev", "coast", "share", "landcover"],
        "hexArea": round(hex_area, 3),
        "hexes": out_hex,
        "munis": munis,
        "regions": regions,
        "insets": insets,
    }
    OUT.mkdir(exist_ok=True)
    (OUT / "world.json").write_text(json.dumps(world, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    from collections import Counter
    print(Counter(h["t"] for h in land))
    print("wrote", OUT / "world.json", len(out_hex), "hexes")


def seat_muni_of(h, seat):
    return h["pid"][:4] if seat.get(h["pid"][:4]) == h["pid"] else None


if __name__ == "__main__":
    main()
