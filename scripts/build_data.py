"""Turn the cached INE series into data/stats.json for the map.

Every indicator is stored per municipality (key: 4-digit DTMN code), per NUTS III
region (NUTS 2024 code) and for Portugal, as arrays aligned to that
indicator's own list of years.

Regional values come from INE's own regional rows when they exist. Older
series use NUTS 2013 codes, which are matched to NUTS 2024 by name. Where INE
has no regional row (for example Grande Lisboa before 2021), counts are summed
from municipalities and ratios are rebuilt from summed counts.

    python scripts/build_data.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INE = ROOT / "cache" / "ine"
OUT = ROOT / "data"

world = json.loads((OUT / "world.json").read_text(encoding="utf-8"))
MUNIS = world["munis"]
REGIONS = world["regions"]
NAME2REG = {v["name"]: k for k, v in REGIONS.items()}
NAME2REG["Alto Tâmega"] = "11B"  # renamed "Alto Tâmega e Barroso" in NUTS 2024


import re
import unicodedata


def norm(name):
    n = unicodedata.normalize("NFD", name).encode("ascii", "ignore").decode().lower()
    n = re.sub(r"\s*\(r\.a\.[am]\.\)$", "", n)
    return re.sub(r"[^a-z]+", " ", n).strip()


# old census spellings -> current names
ALIAS = {"vila nova barquinha": "vila nova da barquinha", "povoa do varzim": "povoa de varzim",
         "feira": "santa maria da feira"}
BY_NAME = {}
for _code, _m in MUNIS.items():
    BY_NAME.setdefault(norm(_m["name"]), []).append(_code)


def muni_of(g, name):
    """Current municipality code for an INE row.

    Codes that still exist are trusted: they are stable, while some labels are
    not (the historical census series swaps the names of Setúbal and Sesimbra,
    though its values follow the codes). Codes that no longer exist, such as
    the Setúbal district's municipalities before 1926, when they had Lisbon
    codes, are matched by name within the mainland, the Azores or Madeira
    (Calheta and Lagoa exist twice)."""
    code = g[-4:]
    if len(g) == 4:  # a few census series use the bare municipal code
        return g if g in MUNIS else None
    if len(g) not in (5, 7):
        return None
    if code in MUNIS:
        return code
    if len(g) == 7:
        return None
    n = ALIAS.get(norm(name), norm(name))
    area = {"1": lambda c: int(c[:2]) < 30, "2": lambda c: c[0] == "4", "3": lambda c: c[0] == "3"}[g[0]]
    cands = [c for c in BY_NAME.get(n, []) if area(c)]
    return cands[0] if len(cands) == 1 else None


def load(code):
    return json.loads((INE / f"{code}.json").read_text(encoding="utf-8"))


def num(r):
    v = r.get("valor")
    if v in (None, "", "x"):
        return None
    try:
        return float(v)
    except ValueError:
        return None


def year_of(pid, label):
    # S7A2021 -> 2021 ; S5A20234 (quarterly) -> (2023, 4)
    if pid.startswith("S7A"):
        return int(pid[3:7]), None
    if pid.startswith("S5A"):
        return int(pid[3:7]), int(pid[7])
    if pid.startswith("7A") and pid.endswith("_3"):  # school year 2024/2025 -> 2025
        return int(pid[2:6]), None
    raise ValueError(pid)


def rows(code, keep=lambda r: True):
    """Yield (year, quarter, row) for every row of a series."""
    d = load(code)
    for pid, blk in d["data"].items():
        y, q = year_of(pid, blk["label"])
        for r in blk["rows"]:
            if keep(r):
                yield y, q, r


def split(series, years=None, quarter_pick=False, dims=None):
    """Return {'muni':{dtmn:{y:v}}, 'region':{code:{y:v}}, 'pt':{y:v}}."""
    out = {"muni": {}, "region": {}, "pt": {}}
    best_q = {}
    for code in series:
        for y, q, r in rows(code):
            if years and y not in years:
                continue
            if dims and any(r.get(k) != v for k, v in dims.items()):
                continue
            v = num(r)
            if v is None:
                continue
            g = r["geocod"]
            if q is not None:  # keep the last available quarter of each year
                key = (g, y)
                if key in best_q and best_q[key] > q:
                    continue
                best_q[key] = q
            if g == "PT":
                out["pt"][y] = v
            elif len(g) in (4, 5, 7) and muni_of(g, r["geodsg"]):
                out["muni"].setdefault(muni_of(g, r["geodsg"]), {})[y] = v
            elif len(g) == 3:
                reg = g if g in REGIONS and REGIONS[g]["name"] == r["geodsg"] else NAME2REG.get(r["geodsg"])
                if reg:
                    out["region"].setdefault(reg, {})[y] = v
    return out


def merge(*parts):
    out = {"muni": {}, "region": {}, "pt": {}}
    for p in parts:  # later parts win
        for lvl in out:
            if lvl == "pt":
                out["pt"].update(p["pt"])
            else:
                for k, s in p[lvl].items():
                    out[lvl].setdefault(k, {}).update(s)
    return out


def sum_regions(ind, fill_only=True):
    """Fill region and national values by summing municipalities."""
    years = {y for s in ind["muni"].values() for y in s}
    for y in years:
        tot = {}
        for m, s in ind["muni"].items():
            if y in s:
                reg = MUNIS[m]["nuts3"]
                tot[reg] = tot.get(reg, 0) + s[y]
        for reg, v in tot.items():
            if not fill_only or y not in ind["region"].get(reg, {}):
                ind["region"].setdefault(reg, {})[y] = v
        if y not in ind["pt"]:
            ind["pt"][y] = sum(tot.values())


def ratio(num_ind, den_ind, k=100.0):
    out = {"muni": {}, "region": {}, "pt": {}}
    for lvl in ("muni", "region"):
        for key, s in num_ind[lvl].items():
            d = den_ind[lvl].get(key, {})
            for y, v in s.items():
                if d.get(y):
                    out[lvl].setdefault(key, {})[y] = v / d[y] * k
    for y, v in num_ind["pt"].items():
        if den_ind["pt"].get(y):
            out["pt"][y] = v / den_ind["pt"][y] * k
    return out


def weighted_regions(ind, weight):
    """Population-weighted mean of municipal values, for regions lacking a value."""
    years = {y for s in ind["muni"].values() for y in s}
    for y in years:
        acc = {}
        for m, s in ind["muni"].items():
            w = weight["muni"].get(m, {}).get(y)
            if y in s and w:
                a = acc.setdefault(MUNIS[m]["nuts3"], [0, 0])
                a[0] += s[y] * w
                a[1] += w
        for reg, (sv, sw) in acc.items():
            if y not in ind["region"].get(reg, {}):
                ind["region"].setdefault(reg, {})[y] = sv / sw


CENSUS = [1864, 1878, 1890, 1900, 1911, 1920, 1930, 1940, 1950, 1960, 1970, 1981, 1991, 2001, 2011, 2021]

# --- population and age structure -----------------------------------------
pop = merge(
    split(["0014353"], years=set(CENSUS) - {2011, 2021}, dims={"dim_3": "T"}),
    split(["0008273"], years=set(range(2011, 2021)), dims={"dim_3": "T", "dim_4": "T"}),
    split(["0012918"], dims={"dim_3": "T", "dim_4": "T"}),
)
sum_regions(pop, fill_only=False)  # regions always as sums of current municipalities

AGE_BANDS = [(0, 14), (15, 29), (30, 44), (45, 64), (65, 74), (75, 200)]
ANNUAL_AGE = {"11": 0, "12": 5, "21": 10, "22": 15, "31": 20, "32": 25, "41": 30, "42": 35, "51": 40,
              "52": 45, "61": 50, "62": 55, "71": 60, "72": 65, "81": 70, "82": 75, "91": 80, "92": 85}
CENSUS_AGE = {f"{i:02d}": 5 * i for i in range(16)}


def band(start):
    for i, (a, b) in enumerate(AGE_BANDS):
        if a <= start <= b:
            return i


ages = {"muni": {}, "region": {}, "pt": {}}


def add_ages(code, years, table):
    for y, _, r in rows(code):
        if y not in years or r.get("dim_3") != "T" or r.get("dim_4") not in table:
            continue
        v = num(r)
        g = r["geocod"]
        m = muni_of(g, r["geodsg"]) if len(g) in (5, 7) else None
        if v is None or not m:
            continue
        b = band(table[r["dim_4"]])
        for lvl, key in (("muni", m), ("region", MUNIS[m]["nuts3"]), ("pt", "PT")):
            arr = ages[lvl].setdefault(key, {}).setdefault(y, [0] * len(AGE_BANDS))
            arr[b] += v


add_ages("0014164", set(CENSUS) - {2011, 2021}, CENSUS_AGE)
add_ages("0008273", set(range(2011, 2021)), ANNUAL_AGE)
add_ages("0012918", set(range(2021, 2030)), ANNUAL_AGE)
ages["pt"] = ages["pt"].get("PT", {})

ageing = {"muni": {}, "region": {}, "pt": {}}
for lvl in ("muni", "region"):
    for key, s in ages[lvl].items():
        for y, a in s.items():
            if a[0]:
                ageing[lvl].setdefault(key, {})[y] = (a[4] + a[5]) / a[0] * 100
for y, a in ages["pt"].items():
    ageing["pt"][y] = (a[4] + a[5]) / a[0] * 100
# 1864 and 1878 have no age groups: use INE's published municipal index
old = split(["0014359"], years={1864, 1878})
for m, s in old["muni"].items():
    ageing["muni"].setdefault(m, {}).update(s)
ageing["pt"].update(old["pt"])

# --- education --------------------------------------------------------------
edu_sup = split(["0014380"], dims={"dim_3": "T", "dim_4": "3"})
edu_tot = split(["0014380"], dims={"dim_3": "T", "dim_4": "T"})
sum_regions(edu_sup, fill_only=False)
sum_regions(edu_tot, fill_only=False)
higher = ratio(edu_sup, edu_tot)

illit = split(["0014375"], dims={"dim_3": "T"})
# INE's historical illiteracy series has corrupt values (1920: Lisboa 640 %, Loulé 271 %,
# others far too low). Drop a value outside 0-100, or more than 40 points away from the
# average of the censuses on either side.
dropped = 0
for m, ser in illit["muni"].items():
    orig = {y: v for y, v in ser.items() if 0 <= v <= 100}  # neighbours to compare with
    ys = sorted(orig)
    for y in sorted(ser):
        v = ser[y]
        bad = y not in orig
        if not bad:
            i = ys.index(y)
            if 0 < i < len(ys) - 1:
                bad = abs(v - (orig[ys[i - 1]] + orig[ys[i + 1]]) / 2) > 40
        if bad:
            del ser[y]
            dropped += 1
print(f"illiteracy: dropped {dropped} implausible census values")
weighted_regions(illit, pop)

# --- income -------------------------------------------------------------------
earn = merge(split(["0009047"]), split(["0012656"]))
ppc = merge(split(["0008614"]), split(["0014580"]))
gdppc = split(["0014103"])
gdp = split(["0014131"])

# --- housing and tourism -------------------------------------------------------
house = split(["0012234"], quarter_pick=True, dims={"dim_3": "H1"})
for lvl in ("muni", "region"):  # drop the partial current year
    for s in house[lvl].values():
        s.pop(2026, None)
house["pt"].pop(2026, None)

nights = merge(split(["0009877"], years=set(range(2017, 2022)), dims={"dim_3": "T"}),
               split(["0013214"], dims={"dim_3": "T"}))
sum_regions(nights, fill_only=True)
nights_pc = ratio(nights, pop, k=1.0)


# --- schooling --------------------------------------------------------------------
edu_sec = split(["0014380"], dims={"dim_3": "T", "dim_4": "2"})
sum_regions(edu_sec, fill_only=False)
for lvl in ("muni", "region"):
    for k, ser in edu_sec[lvl].items():
        for y in ser:
            ser[y] += edu_sup[lvl].get(k, {}).get(y, 0)
for y in edu_sec["pt"]:
    edu_sec["pt"][y] += edu_sup["pt"].get(y, 0)
secplus = ratio(edu_sec, edu_tot)

preschool = merge(split(["0009550"], dims={"dim_3": "T"}), split(["0012616"], dims={"dim_3": "T"}))
retention = merge(split(["0009531"], dims={"dim_3": "T"}), split(["0012618"], dims={"dim_3": "T", "dim_4": "T"}))
seccompl = merge(split(["0009534"], dims={"dim_3": "T"}), split(["0012635"], dims={"dim_3": "T", "dim_4": "T"}))

# --- healthcare access (per 1000 residents) --------------------------------------------
doctors = merge(split(["0008356"]), split(["0012837"]))
nurses = merge(split(["0008277"]), split(["0012842"]))
pharm = merge(split(["0008340"]), split(["0013202"]))
beds = merge(split(["0009099"]), split(["0012889"]))

# rates without INE regional rows (mostly Grande Lisboa / Setúbal before 2021):
# population-weighted mean of the municipal rates
for ind in (preschool, retention, seccompl, doctors, nurses, pharm, beds):
    weighted_regions(ind, pop)

# --- tourist visitors -------------------------------------------------------------
guests = merge(split(["0009876"], years=set(range(2017, 2022)), dims={"dim_3": "T"}),
               split(["0013213"], dims={"dim_3": "T"}))
sum_regions(guests, fill_only=True)
guestspc = merge(split(["0011141"]), split(["0013312"]))
weighted_regions(guestspc, pop)
foreign = merge(split(["0008571"]), split(["0013209"]))
stay = merge(split(["0009880"], dims={"dim_3": "T"}), split(["0013287"], dims={"dim_3": "T"}))
occupancy = merge(split(["0009881"], dims={"dim_3": "T"}), split(["0013288"], dims={"dim_3": "T"}))
for ind in (foreign, stay, occupancy):  # guest-weighted where INE has no regional row
    weighted_regions(ind, guests)


def origins(code, top=8):
    """Guests by country of residence: the largest origins per place and year."""
    d = load(code)
    names = d.get("cats", {}).get("3", {})
    acc = {"muni": {}, "region": {}, "pt": {}}
    for y, _, r in rows(code):
        c = r.get("dim_3")
        v = num(r)
        if v is None or c in (None, "T", "E", "ZZ"):  # totals and "Outros"
            continue
        g = r["geocod"]
        if g == "PT":
            acc["pt"].setdefault(y, {})[c] = v
        elif len(g) == 7 and g[-4:] in MUNIS:
            acc["muni"].setdefault(g[-4:], {}).setdefault(y, {})[c] = v
        elif len(g) == 3 and g in REGIONS:
            acc["region"].setdefault(g, {}).setdefault(y, {})[c] = v
    ys = sorted({y for s in acc["muni"].values() for y in s})

    def arr(byyear):
        out = []
        for y in ys:
            m = byyear.get(y)
            out.append(None if not m else [[c, round(v)] for c, v in sorted(m.items(), key=lambda kv: -kv[1])[:top]])
        return out
    return {
        "years": ys,
        "names": names,
        "muni": {k: arr(v) for k, v in acc["muni"].items()},
        "region": {k: arr(v) for k, v in acc["region"].items()},
        "pt": arr(acc["pt"]),
    }


# --- unemployment -----------------------------------------------------------------
# official rate from the census (2011, 2021); INE's regional rows where they exist
unemp = merge(split(["0008866"], dims={"dim_3": "T"}), split(["0012328"], dims={"dim_3": "T"}))
weighted_regions(unemp, pop)
# unemployment-benefit recipients per 100 residents aged 15-64, every year since 2014
benef = merge(split(["0010278"], years=set(range(2014, 2023)), dims={"dim_3": "T"}),
              split(["0013383"], dims={"dim_3": "T"}))
sum_regions(benef, fill_only=False)
working = {"muni": {}, "region": {}, "pt": {}}
for lvl in ("muni", "region"):
    for k, byyear in ages[lvl].items():
        working[lvl][k] = {y: a[1] + a[2] + a[3] for y, a in byyear.items()}  # 15-29, 30-44, 45-64
working["pt"] = {y: a[1] + a[2] + a[3] for y, a in ages["pt"].items()}
benefits = ratio(benef, working)

# --- parliamentary elections (MAI results, cached by fetch_elections.py) -------------------
# Party labels change between elections (PSD alone in 2019/2022, the AD coalition later,
# regional coalitions in Madeira and the Azores), so votes are grouped into stable blocs.
ELEC = ROOT / "cache" / "elections"
BLOCS = ["AD", "PS", "CH", "IL", "L", "CDU", "BE", "PAN", "JPP"]
PREV = {2022: 2019, 2024: 2022, 2025: 2024}


def bloc_of(acronym):
    a = acronym.upper()
    if "PPD/PSD" in a:
        return "AD"
    return {"PS": "PS", "CH": "CH", "IL": "IL", "L": "L", "PCP-PEV": "CDU", "B.E.": "BE", "PAN": "PAN",
            "JPP": "JPP"}.get(acronym)


elec = {}  # (level, key) -> year -> {"cast": n, bloc: votes}
if ELEC.exists():
    for site in sorted(ELEC.iterdir()):
        y_cur = int(site.name[-4:])
        for f in site.glob("*.json"):
            d = json.loads(f.read_text(encoding="utf-8"))
            key = ("pt", "PT") if f.stem == "PT" else ("muni", f.stem)
            if key[0] == "muni" and key[1] not in MUNIS:
                continue
            for res, y in ((d.get("currentResults"), y_cur), (d.get("previousResults"), PREV.get(y_cur))):
                if not res or y is None or y in elec.get(key, {}):
                    continue  # a site's own results win over the next site's "previous"
                cast = res.get("numberVoters") or res.get("totalVoters")
                if not cast:
                    continue
                rec = {"cast": cast}
                for party in res.get("resultsParty", []):
                    b = bloc_of(party["acronym"])
                    if b:
                        rec[b] = rec.get(b, 0) + (party.get("votes") or 0)
                elec.setdefault(key, {})[y] = rec
    # regions: add up their municipalities
    for (lvl, m), byyear in list(elec.items()):
        if lvl != "muni":
            continue
        for y, rec in byyear.items():
            agg = elec.setdefault(("region", MUNIS[m]["nuts3"]), {}).setdefault(y, {"cast": 0})
            for k, v in rec.items():
                agg[k] = agg.get(k, 0) + v
vote = {b: {"muni": {}, "region": {}, "pt": {}} for b in BLOCS}
for (lvl, key), byyear in elec.items():
    for y, rec in byyear.items():
        for b in BLOCS:
            share = 100 * rec.get(b, 0) / rec["cast"]
            if lvl == "pt":
                vote[b]["pt"][y] = share
            else:
                vote[b][lvl].setdefault(key, {})[y] = share
print("elections:", sorted({y for v in elec.values() for y in v}), len([k for k in elec if k[0] == "muni"]), "municipalities")
abst = split(["0013194"])
weighted_regions(abst, pop)

# --- resources (map icons, like a strategy game's map resources) ---------------------------
# Each icon marks an activity that is unusually concentrated in a municipality: crop areas,
# livestock (agricultural census 2019), manufacturing jobs, tourist nights and fishers.
def latest(code, dims=None):
    out = {}
    d = split([code], dims=dims)
    for m, ser in d["muni"].items():
        out[m] = ser[max(ser)]
    return out


area_ha = {m: MUNIS[m]["area"] * 100 for m in MUNIS}
crops = {c: latest("0010504", {"dim_3": c, "dim_4": "T"}) for c in ("1", "2", "5", "6", "7")}
cattle = latest("0011114", {"dim_3": "T", "dim_4": "T"})
sheep = latest("0010471", {"dim_3": "T"})
pigs = latest("0010481", {"dim_3": "T"})
jobs = latest("0012931", {"dim_3": "TOT"})
factory = latest("0012931", {"dim_3": "C"})
# registered fishers per main port, named after its municipality (islands: main municipality)
PORT_MUNI = {"Ilha de São Miguel": "Ponta Delgada", "Ilha da Madeira": "Funchal", "Ilha Terceira": "Angra do Heroísmo",
             "Ilha do Pico": "Madalena", "Ilha do Faial": "Horta", "Ilha de São Jorge": "Velas",
             "Ilha Graciosa": "Santa Cruz da Graciosa", "Ilha de Santa Maria": "Vila do Porto",
             "Ilha das Flores": "Santa Cruz das Flores", "Ilha de Porto Santo": "Porto Santo",
             "Póvoa do Varzim": "Póvoa de Varzim", "Aveiro": "Ílhavo"}
fishers = {}
for y, _, r in rows("0013014"):
    if r.get("dim_3") != "T" or r.get("dim_4") != "T" or not r["geocod"][:1].isalpha():
        continue
    name = PORT_MUNI.get(r["geodsg"], r["geodsg"])
    hits = BY_NAME.get(norm(name), [])
    if hits and num(r):
        fishers[hits[0]] = fishers.get(hits[0], 0) + num(r)
nights_last = {m: ser[max(ser)] for m, ser in nights_pc["muni"].items() if ser}

RULES = [  # (resource, value per municipality, threshold)
    ("vine", lambda m: crops["7"].get(m, 0) / area_ha[m], 0.05),
    ("olive", lambda m: crops["6"].get(m, 0) / area_ha[m], 0.06),
    ("fruit", lambda m: crops["1"].get(m, 0) / area_ha[m], 0.015),
    ("citrus", lambda m: crops["2"].get(m, 0) / area_ha[m], 0.01),
    ("nuts", lambda m: crops["5"].get(m, 0) / area_ha[m], 0.04),
    ("cattle", lambda m: cattle.get(m, 0) / MUNIS[m]["area"], 40),
    ("sheep", lambda m: sheep.get(m, 0) / MUNIS[m]["area"], 6),
    ("pigs", lambda m: pigs.get(m, 0) / MUNIS[m]["area"], 20),
    ("industry", lambda m: factory.get(m, 0) / jobs[m] if jobs.get(m, 0) > 3000 else 0, 0.3),
    ("tourism", lambda m: nights_last.get(m, 0), 25),
    ("fishing", lambda m: fishers.get(m, 0), 250),
]
resources = {}
for m in MUNIS:
    scored = sorted(((rv(m) / th, name) for name, rv, th in RULES if area_ha[m] and rv(m) / th >= 1), reverse=True)
    if scored:
        resources[m] = [name for _, name in scored[:2]]
from collections import Counter as _C
print("resources:", len(resources), "municipalities", dict(_C(r for v in resources.values() for r in v)))

# --- write -------------------------------------------------------------------------
def pack(ind, digits=1):
    ys = sorted({y for lvl in ("muni", "region") for s in ind[lvl].values() for y in s} | set(ind["pt"]))

    def arr(s):
        return [None if y not in s else round(s[y], digits) for y in ys]
    return {
        "years": ys,
        "muni": {k: arr(s) for k, s in sorted(ind["muni"].items())},
        "region": {k: arr(s) for k, s in sorted(ind["region"].items())},
        "pt": arr(ind["pt"]),
    }


def pack_ages(a):
    ys = sorted({y for s in a["muni"].values() for y in s})

    def arr(s):
        return [None if y not in s else [round(v) for v in s[y]] for y in ys]
    return {"years": ys, "bands": AGE_BANDS[:-1] + [(75, None)],
            "muni": {k: arr(s) for k, s in a["muni"].items()},
            "region": {k: arr(s) for k, s in a["region"].items()},
            "pt": arr(a["pt"])}


# consumer price index (base 2025 = 100), to express euros in 2025 prices
cpi = {y: num(r) for y, _, r in rows("0014641") if r["geocod"] == "PT" and r.get("dim_3") == "T" and num(r)}

stats = {
    "cpi": {"years": sorted(cpi), "pt": [cpi[y] for y in sorted(cpi)]},
    "indicators": {
        "pop": pack(pop, 0),
        "ageing": pack(ageing, 1),
        "higher": pack(higher, 2),
        "illit": pack(illit, 2),
        "earn": pack(earn, 0),
        "ppc": pack(ppc, 1),
        "gdppc": pack(gdppc, 0),
        "gdp": pack(gdp, 0),
        "house": pack(house, 0),
        "nights": pack(nights, 0),
        "nightspc": pack(nights_pc, 2),
        "secplus": pack(secplus, 2),
        "preschool": pack(preschool, 1),
        "retention": pack(retention, 1),
        "seccompl": pack(seccompl, 1),
        "doctors": pack(doctors, 2),
        "nurses": pack(nurses, 2),
        "pharm": pack(pharm, 3),
        "beds": pack(beds, 2),
        "guests": pack(guests, 0),
        "guestspc": pack(guestspc, 2),
        "foreign": pack(foreign, 1),
        "stay": pack(stay, 2),
        "occupancy": pack(occupancy, 1),
        "unemp": pack(unemp, 1),
        "benefits": pack(benefits, 2),
        "abst": pack(abst, 1),
        **{f"vote_{b}": pack(vote[b], 2) for b in BLOCS if vote[b]["muni"]},
    },
    "blocs": [b for b in BLOCS if vote[b]["muni"]],
    "resources": resources,

    "sources": {k: {"name": load(c)["name"], "updated": load(c)["updated"]}
                for k, c in [("0014353", "0014353"), ("0008273", "0008273"), ("0012918", "0012918"),
                             ("0014164", "0014164"), ("0014359", "0014359"), ("0014380", "0014380"),
                             ("0014375", "0014375"), ("0009047", "0009047"), ("0012656", "0012656"),
                             ("0008614", "0008614"), ("0014580", "0014580"), ("0014103", "0014103"),
                             ("0014131", "0014131"), ("0012234", "0012234"), ("0009877", "0009877"),
                             ("0013214", "0013214"), ("0009550", "0009550"), ("0012616", "0012616"),
                             ("0009531", "0009531"), ("0012618", "0012618"), ("0009534", "0009534"),
                             ("0012635", "0012635"), ("0008356", "0008356"), ("0012837", "0012837"),
                             ("0008277", "0008277"), ("0012842", "0012842"), ("0008340", "0008340"),
                             ("0013202", "0013202"), ("0009099", "0009099"), ("0012889", "0012889"),
                             ("0011141", "0011141"), ("0013312", "0013312"), ("0008571", "0008571"),
                             ("0013209", "0013209"), ("0009880", "0009880"), ("0013287", "0013287"),
                             ("0009881", "0009881"), ("0013288", "0013288"), ("0009876", "0009876"),
                             ("0013213", "0013213"), ("0013212", "0013212"), ("0014641", "0014641"),
                             ("0008866", "0008866"), ("0012328", "0012328"), ("0010278", "0010278"),
                             ("0013383", "0013383"), ("0013194", "0013194")]},
}
(OUT / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
# only the side panel needs these, so the page loads them when a panel first opens
(OUT / "ages.json").write_text(json.dumps(pack_ages(ages), separators=(",", ":")), encoding="utf-8")
(OUT / "origins.json").write_text(json.dumps(origins("0013212"), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

for k, ind in stats["indicators"].items():
    ys = ind["years"]
    print(f"{k:9s} {ys[0]}-{ys[-1]} ({len(ys)} yrs)  munis={len(ind['muni'])} regions={len(ind['region'])} "
          f"PT last={ind['pt'][-1]}")
print("wrote", OUT / "stats.json", (OUT / "stats.json").stat().st_size // 1024, "KB")
