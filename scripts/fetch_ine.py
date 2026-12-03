"""Download the INE (Statistics Portugal) series used by Portugaciv.

Each series is fetched one period at a time from the public JSON API and
cached in cache/ine/<code>.json. Re-run with --refresh to download again.

    python scripts/fetch_ine.py [--refresh] [CODE ...]
"""
import json
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "cache" / "ine"
API = "https://www.ine.pt/ine/json_indicador"

# code -> extra dimension filters (Dim1 = period is added per request)
SERIES = {
    # population
    "0014353": {"Dim3": "T"},                 # census population 1864-2021
    "0008273": {"Dim3": "T"},                 # annual estimates by age, 2011-2023 (NUTS 2013)
    "0012918": {"Dim3": "T"},                 # annual estimates by age, 2021-2025 (NUTS 2024)
    "0014164": {"Dim3": "T"},                 # census population by age, 1890-2021
    # ageing index
    "0014359": {},                            # census 1864-2021
    "0008258": {},                            # annual 2011-2023 (NUTS 2013)
    "0012909": {},                            # annual 2021-2025 (NUTS 2024)
    # education
    "0014380": {"Dim3": "T"},                 # population by education level, census 1940-2021
    "0014375": {"Dim3": "T"},                 # illiteracy rate, census 1878-2021
    # income
    "0009047": {},                            # average monthly earnings 2011-2022 (NUTS 2013)
    "0012656": {},                            # average monthly earnings 2021-2024 (NUTS 2024)
    "0008614": {},                            # purchasing power per capita 2004-2021 (NUTS 2013)
    "0014580": {},                            # purchasing power per capita 2023 (NUTS 2024)
    # GDP (NUTS III)
    "0014103": {},                            # GDP per capita, 1995-2024
    "0014131": {},                            # GDP, 1995-2024
    # housing (quarterly, municipal + parish)
    "0012234": {"Dim3": "H1"},                # median sale price EUR/m2, last 12 months
    # tourism
    "0009877": {"Dim3": "T"},                 # tourist nights (NUTS 2013)
    "0013214": {"Dim3": "T"},                 # tourist nights (NUTS 2024)
    # schooling (school years; 7A2025_3 = 2024/2025)
    "0009550": {"Dim3": "T"},                 # gross pre-school enrolment rate (NUTS 2013)
    "0012616": {"Dim3": "T"},                 # gross pre-school enrolment rate (NUTS 2024)
    "0009531": {"Dim3": "T"},                 # retention and dropout, basic education (NUTS 2013)
    "0012618": {"Dim3": "T", "Dim4": "T"},    # retention and dropout, basic education (NUTS 2024)
    "0009534": {"Dim3": "T"},                 # transition/completion, secondary (NUTS 2013)
    "0012635": {"Dim3": "T", "Dim4": "T"},    # transition/completion, secondary (NUTS 2024)
    # healthcare access (per 1000 residents)
    "0008356": {}, "0012837": {},             # doctors (NUTS 2013, 2024)
    "0008277": {}, "0012842": {},             # nurses, by place of work
    "0008340": {}, "0013202": {},             # pharmacies and mobile pharmacy posts
    "0009099": {}, "0012889": {},             # hospital beds
    # tourist visitors
    "0011141": {}, "0013312": {},             # guests per resident (NUTS 2013, 2024)
    "0008571": {}, "0013209": {},             # share of guests living abroad
    "0009880": {"Dim3": "T"}, "0013287": {"Dim3": "T"},  # average stay
    "0009881": {"Dim3": "T"}, "0013288": {"Dim3": "T"},  # net bed occupancy
    "0009876": {"Dim3": "T"}, "0013213": {"Dim3": "T"},  # guests
    "0013212": {},                            # guests by country of residence (all countries)
    # unemployment
    "0008866": {"Dim3": "T"},                 # unemployment rate, census 2011 (NUTS 2013)
    "0012328": {"Dim3": "T"},                 # unemployment rate, census 2021 (NUTS 2024)
    "0010278": {"Dim3": "T"},                 # unemployment-benefit recipients 2014-2022 (NUTS 2013)
    "0013383": {"Dim3": "T"},                 # unemployment-benefit recipients 2023- (NUTS 2024)
    # elections
    "0013194": {},                            # abstention, parliamentary elections 2002- (NUTS 2024)
    # resources (map icons): agricultural census 2019, jobs by sector, fishers by port
    "0010504": {"Dim3": ["1", "2", "5", "6", "7"], "Dim4": "T", "_periods": ["S7A2019"]},  # crop areas
    "0011114": {"Dim3": "T", "Dim4": "T"},                                    # cattle
    "0010471": {"Dim3": "T", "_periods": ["S7A2019"]},                        # sheep (livestock units)
    "0010481": {"Dim3": "T", "_periods": ["S7A2019"]},                        # pigs (livestock units)
    "0012931": {"Dim3": ["TOT", "C"], "_periods": ["S7A2024"]},               # jobs: total, manufacturing
    "0013014": {"Dim3": "T", "Dim4": "T", "_periods": ["S7A2023"]},           # registered fishers per port
    # prices
    "0014641": {"Dim3": "T"},                 # consumer price index, all items, base 2025 (annual, 1948-)
}


def get(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "portugaciv-data-fetch"})
            return json.loads(urllib.request.urlopen(req, timeout=120).read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            if i == tries - 1:
                raise
            print("   retry:", e)
            time.sleep(2 + 3 * i)


def periods(code):
    meta = get(f"{API}/pindicaMeta.jsp?varcd={code}&lang=PT")[0]
    out = []
    for c in meta["Dimensoes"]["Categoria_Dim"]:
        for v in c.values():
            for e in v:
                if e["dim_num"] == "1":
                    out.append((e["cat_id"], e["categ_dsg"]))
    return meta, out


def fetch(code, dims, refresh=False):
    path = CACHE / f"{code}.json"
    if path.exists() and not refresh:
        print(f"{code}: cached")
        return
    meta, pers = periods(code)
    dims = dict(dims)
    only = dims.pop("_periods", None)  # optional: fetch only these periods
    if only:
        pers = [(pid, label) for pid, label in pers if pid in only]
    print(f"{code}: {len(pers)} periods  {meta['IndicadorNome'][:90]}")
    # a dimension given as a list is fetched one category at a time
    combos = [{}]
    for k, v in dims.items():
        combos = [{**c, k: x} for c in combos for x in (v if isinstance(v, list) else [v])]
    data = {}
    for pid, label in pers:
        rows = []
        for combo in combos:
            q = "&".join(f"{k}={v}" for k, v in combo.items())
            url = f"{API}/pindica.jsp?op=2&varcd={code}&Dim1={pid}&lang=PT" + (f"&{q}" if q else "")
            d = get(url)[0]
            for blk in d.get("Dados", {}).values():
                for r in blk:
                    rows.append({k: r[k] for k in r if k in ("geocod", "geodsg", "valor", "dim_3", "dim_4")})
            time.sleep(0.15)
        data[pid] = {"label": label, "rows": rows}
    cats = {}
    for c in meta["Dimensoes"]["Categoria_Dim"]:
        for v in c.values():
            for e in v:
                if e["dim_num"] != "1":
                    cats.setdefault(e["dim_num"], {})[e["cat_id"]] = e["categ_dsg"]
    out = {
        "code": code,
        "name": meta["IndicadorNome"],
        "cats": {k: v for k, v in cats.items() if k != "2"},
        "unit": meta.get("UnidadeMedida"),
        "updated": meta.get("DataUltimaAtualizacao"),
        "data": data,
    }
    path.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    refresh = "--refresh" in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith("--")]  # optional list of codes
    for code, dims in SERIES.items():
        if only and code not in only:
            continue
        fetch(code, dims, refresh or bool(only))


if __name__ == "__main__":
    main()
