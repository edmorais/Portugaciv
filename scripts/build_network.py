"""Main roads, railway lines and rivers from OpenStreetMap, projected onto the hex world.

Downloads motorways, trunk roads, main/branch railway lines and the main rivers in Portugal from
the Overpass API (cached in cache/osm/), simplifies them and writes
data/network.json. Data © OpenStreetMap contributors, ODbL.

    python scripts/build_network.py [--refresh]
"""
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_world import ISLANDS, island_transform, mainland  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache" / "osm"
OUT = ROOT / "data"
OVERPASS = "https://overpass-api.de/api/interpreter"

QUERIES = {
    "roads": '''[out:json][timeout:300];
area["ISO3166-1"="PT"][admin_level=2]->.pt;
way["highway"~"^(motorway|trunk)$"](area.pt);
out tags geom;''',
    "rivers": '''[out:json][timeout:300];
area["ISO3166-1"="PT"][admin_level=2]->.pt;
way["waterway"="river"]["name"~"^Rio (Tejo|Douro|Guadiana|Mondego|Minho|Zêzere|Sado|Vouga|Lima|Cávado|Tâmega|Sorraia|Mira|Côa|Sabor|Tua|Ave|Paiva|Arade|Alva|Dão|Ocreza|Corgo|Távora)$"](area.pt);
out tags geom;''',
    "rail": '''[out:json][timeout:300];
area["ISO3166-1"="PT"][admin_level=2]->.pt;
way["railway"="rail"]["usage"~"^(main|branch)$"][!"service"](area.pt);
out tags geom;''',
}


def fetch(name, refresh):
    path = CACHE / f"{name}.json"
    if path.exists() and not refresh:
        return json.loads(path.read_text(encoding="utf-8"))
    CACHE.mkdir(parents=True, exist_ok=True)
    body = urllib.parse.urlencode({"data": QUERIES[name]}).encode()
    for t in range(4):
        try:
            req = urllib.request.Request(OVERPASS, data=body, headers={"User-Agent": "portugaciv-data-build"})
            raw = urllib.request.urlopen(req, timeout=400).read()
            path.write_bytes(raw)
            return json.loads(raw)
        except Exception as e:  # noqa: BLE001
            print("  retry", name, e)
            time.sleep(10 + 20 * t)
    raise SystemExit(f"Overpass query failed: {name}")


def simplify(pts, tol):
    """Douglas-Peucker on (x, y) points in km."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        ax, ay = pts[a]
        bx, by = pts[b]
        dx, dy = bx - ax, by - ay
        L = math.hypot(dx, dy) or 1e-9
        best, bi = 0, -1
        for i in range(a + 1, b):
            px, py = pts[i]
            d = abs(dy * px - dx * py + bx * ay - by * ax) / L
            if d > best:
                best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]


def projector():
    tfs = {n: island_transform(n)[0] for n in ISLANDS}

    def proj(lon, lat):
        if lon > -10:  # mainland
            return mainland(lon, lat)
        best = min(ISLANDS, key=lambda n: math.hypot((lon - ISLANDS[n][1]) * 90, (lat - ISLANDS[n][2]) * 111))
        return tfs[best](lon, lat)
    return proj


def main():
    refresh = "--refresh" in sys.argv
    proj = projector()
    out = {"motorway": [], "trunk": [], "rail": [], "river": []}
    for name in ("roads", "rail", "rivers"):
        d = fetch(name, refresh)
        n = 0
        for el in d.get("elements", []):
            geom = el.get("geometry")
            if not geom or len(geom) < 2:
                continue
            tags = el.get("tags", {})
            if name == "roads":
                kind = "motorway" if tags.get("highway") == "motorway" else "trunk"
            elif name == "rivers":
                kind = "river"
            else:
                kind = "rail"
            pts = simplify([proj(g["lon"], g["lat"]) for g in geom], 0.25)
            out[kind].append([round(v, 2) for p in pts for v in p])
            n += 1
        print(name, n, "ways")
    meta = {"source": "© OpenStreetMap contributors (ODbL)", "lines": {k: len(v) for k, v in out.items()}}
    OUT.mkdir(exist_ok=True)
    (OUT / "network.json").write_text(json.dumps({"meta": meta, **out}, separators=(",", ":")), encoding="utf-8")
    print("wrote", OUT / "network.json", (OUT / "network.json").stat().st_size // 1024, "KB", meta["lines"])


if __name__ == "__main__":
    main()
