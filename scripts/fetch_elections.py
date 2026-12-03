"""Download parliamentary election results per municipality from the official
results site of the Ministry of Internal Affairs (eleicoes.mai.gov.pt).

Each site's results file also carries the previous election, so the 2022 site
gives 2019 too. Files are cached in cache/elections/<site>/<code>.json
(code = municipal DTMN code, or PT for the national total).

    python scripts/fetch_elections.py [--refresh]
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache" / "elections"
BASE = "https://www.eleicoes.mai.gov.pt/{site}/assets/static/territory-results/territory-results-LOCAL-{key}-AR.json"
SITES = ["legislativas2022", "legislativas2024", "legislativas2025"]


def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "portugaciv-data-fetch"})
            return urllib.request.urlopen(req, timeout=60).read()
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            print("   retry:", e)
            time.sleep(2 + 3 * i)


def main():
    refresh = "--refresh" in sys.argv
    munis = json.loads((ROOT / "data" / "world.json").read_text(encoding="utf-8"))["munis"]
    targets = [("PT", "500000")] + [(m, m + "00") for m in sorted(munis)]
    for site in SITES:
        out = CACHE / site
        out.mkdir(parents=True, exist_ok=True)
        n = 0
        for code, key in targets:
            path = out / f"{code}.json"
            if path.exists() and not refresh:
                continue
            path.write_bytes(get(BASE.format(site=site, key=key)))
            n += 1
            time.sleep(0.1)
        print(f"{site}: {n} downloaded, {len(targets) - n} cached")


if __name__ == "__main__":
    main()
