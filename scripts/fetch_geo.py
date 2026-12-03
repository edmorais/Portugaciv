"""Download Eurostat GISCO boundaries and keep only what Portugaciv needs.

Writes cache/geo/pt_lau.geojson (Portuguese parishes), pt_nuts3.geojson and
es_nuts3.geojson (mainland Spain, drawn as neighbouring land). The source
files are large (about 130 MB and 28 MB) and are deleted after filtering.

    python scripts/fetch_geo.py
"""
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GEO = ROOT / "cache" / "geo"
BASE = "https://gisco-services.ec.europa.eu/distribution/v2"
LAU = f"{BASE}/lau/geojson/LAU_RG_01M_2023_4326.geojson"
NUTS = f"{BASE}/nuts/geojson/NUTS_RG_01M_2024_4326_LEVL_3.geojson"
ES_MAINLAND = ("ES1", "ES2", "ES3", "ES4", "ES6")


def download(url, path):
    print("downloading", url)
    req = urllib.request.Request(url, headers={"User-Agent": "portugaciv-data-fetch"})
    with urllib.request.urlopen(req, timeout=600) as r, open(path, "wb") as f:
        while chunk := r.read(1 << 20):
            f.write(chunk)


def save(features, name):
    out = GEO / name
    out.write_text(json.dumps({"type": "FeatureCollection", "features": features}), encoding="utf-8")
    print(f"wrote {out} ({len(features)} features)")


def main():
    GEO.mkdir(parents=True, exist_ok=True)
    tmp = GEO / "_download.geojson"

    download(LAU, tmp)
    lau = json.loads(tmp.read_text(encoding="utf-8"))
    save([f for f in lau["features"] if f["properties"]["CNTR_CODE"] == "PT"], "pt_lau.geojson")

    download(NUTS, tmp)
    nuts = json.loads(tmp.read_text(encoding="utf-8"))
    save([f for f in nuts["features"] if f["properties"]["CNTR_CODE"] == "PT"], "pt_nuts3.geojson")
    save([f for f in nuts["features"] if f["properties"]["CNTR_CODE"] == "ES"
          and f["properties"]["NUTS_ID"][:3] in ES_MAINLAND], "es_nuts3.geojson")
    tmp.unlink()


if __name__ == "__main__":
    main()
