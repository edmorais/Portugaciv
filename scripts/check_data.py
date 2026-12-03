"""Sanity checks for the built data. Run after build_data.py; exits non-zero on errors.

    python scripts/check_data.py

Errors are things that are certainly wrong (missing municipalities, regions that do
not add up, values out of range, names that do not match their codes). Warnings are
things worth a look (sudden jumps between years).
"""
import json
import math
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
INE = ROOT / "cache" / "ine"

errors, warnings = [], []
err = errors.append
warn = warnings.append

world = json.loads((DATA / "world.json").read_text(encoding="utf-8"))
stats = json.loads((DATA / "stats.json").read_text(encoding="utf-8"))
MUNIS, REGIONS = world["munis"], world["regions"]
IND = stats["indicators"]

# value ranges per indicator: (min, max); None = no bound
RANGES = {
    "pop": (0, 3e6), "ageing": (5, 2000), "higher": (0, 100), "secplus": (0, 100), "illit": (0, 100),
    "earn": (200, 6000), "ppc": (20, 400), "gdppc": (1, 200), "gdp": (0, 1e6), "house": (50, 20000),
    "nights": (0, 3e8), "nightspc": (0, 1000), "preschool": (0, 400), "retention": (0, 60),
    "seccompl": (0, 100), "doctors": (0, 60), "nurses": (0, 80), "pharm": (0, 5), "beds": (0, 30),
    "guests": (0, 1e8), "guestspc": (0, 500), "foreign": (0, 100), "stay": (0.5, 20), "occupancy": (0, 100),
    "unemp": (0, 60), "benefits": (0, 30), "abst": (0, 100),
    **{f"vote_{b}": (0, 100) for b in ("AD", "PS", "CH", "IL", "L", "CDU", "BE", "PAN", "JPP")},
}


def norm(s):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\s*\(r\.a\.[am]\.\)$", "", s)
    return re.sub(r"[^a-z]+", " ", s).strip()


# --- world -----------------------------------------------------------------------
owned = {}
for h in world["hexes"]:
    if h[2]:
        owned[h[2]] = owned.get(h[2], 0) + 1
for m, info in MUNIS.items():
    if not owned.get(m):
        err(f"world: municipality {m} {info['name']} owns no hex")
    if info["nuts3"] not in REGIONS:
        err(f"world: municipality {m} has unknown region {info['nuts3']}")
if len(MUNIS) != 308 or len(REGIONS) != 26:
    err(f"world: expected 308 municipalities and 26 regions, got {len(MUNIS)} and {len(REGIONS)}")
shares = {}
for h in world["hexes"]:
    if h[2]:
        shares[h[2]] = shares.get(h[2], 0) + (h[7] if len(h) > 7 else 0)
for m, s in shares.items():
    if not 0.97 <= s <= 1.03:
        err(f"world: population shares of {m} {MUNIS[m]['name']} sum to {s:.3f}, not 1")

# --- every indicator ---------------------------------------------------------------
for key, I in IND.items():
    ys = I["years"]
    lo, hi = RANGES.get(key, (None, None))
    for level in ("muni", "region"):
        for k, arr in I[level].items():
            if len(arr) != len(ys):
                err(f"{key}: {level} {k} has {len(arr)} values for {len(ys)} years")
            for y, v in zip(ys, arr):
                if v is None:
                    continue
                if not math.isfinite(v):
                    err(f"{key}: {level} {k} {y} is not a number")
                elif (lo is not None and v < lo) or (hi is not None and v > hi):
                    err(f"{key}: {level} {k} {y} = {v} is outside {lo}..{hi}")
    if I["region"]:
        last = ys[-1]
        have = [r for r, arr in I["region"].items() if arr[-1] is not None]
        if len(have) < 26 and key not in ("gdp", "gdppc", "house"):
            warn(f"{key}: only {len(have)} of 26 regions have a value for {last}")

# --- population: completeness and sums -------------------------------------------------
P = IND["pop"]
for i, y in enumerate(P["years"]):
    vals = {m: a[i] for m, a in P["muni"].items() if a[i] is not None}
    if y >= 2011 and len(vals) != 308:
        err(f"pop {y}: {308 - len(vals)} municipalities without a value")
    for r in REGIONS:
        rs = sum(v for m, v in vals.items() if MUNIS[m]["nuts3"] == r)
        rv = P["region"].get(r, [None] * len(P["years"]))[i]
        if rv is not None and abs(rv - rs) > 1:
            err(f"pop {y}: region {r} = {rv:.0f} but its municipalities sum to {rs:.0f}")
    pt = P["pt"][i]
    if pt and len(vals) == 308 and abs(sum(vals.values()) / pt - 1) > 0.005:
        err(f"pop {y}: municipalities sum to {sum(vals.values()):.0f}, Portugal is {pt:.0f}")
# sudden jumps between consecutive annual estimates (the 2020->2021 method change is expected)
for m, arr in P["muni"].items():
    for i in range(1, len(P["years"])):
        y0, y1 = P["years"][i - 1], P["years"][i]
        a, b = arr[i - 1], arr[i]
        if a and b and y1 - y0 == 1 and y1 != 2021 and abs(b / a - 1) > 0.12:
            warn(f"pop: {MUNIS[m]['name']} changes {100 * (b / a - 1):+.0f}% from {y0} to {y1}")
# census decades: a municipality that changes 5x between censuses is probably mis-assigned
for m, arr in P["muni"].items():
    for i in range(1, len(P["years"])):
        a, b = arr[i - 1], arr[i]
        if a and b and P["years"][i] <= 2011 and (b / a > 5 or a / b > 5):
            err(f"pop: {MUNIS[m]['name']} goes from {a:.0f} to {b:.0f} ({P['years'][i - 1]}-{P['years'][i]})")

# --- labels in the cached INE series must match the codes we rely on ------------------
# Known INE label problems that the build handles on purpose:
KNOWN = {("1511", "setubal"), ("1512", "sesimbra"),  # labels swapped in the historical census series
         ("1420", "vila nova barquinha"), ("1313", "povoa do varzim"), ("0109", "feira")}
if INE.exists():
    for f in sorted(INE.glob("*.json")):
        d = json.loads(f.read_text(encoding="utf-8"))
        bad = set()
        for blk in d["data"].values():
            for r in blk["rows"]:
                g = r["geocod"]
                if len(g) in (5, 7) and g[-4:] in MUNIS:
                    a, b = norm(MUNIS[g[-4:]]["name"]), norm(r["geodsg"])
                    if a != b and (g[-4:], b) not in KNOWN:
                        bad.add((g, r["geodsg"], MUNIS[g[-4:]]["name"]))
        for g, got, want in sorted(bad)[:5]:
            err(f"labels: {d['code']} row {g} says '{got}' but the map calls {g[-4:]} '{want}'")
else:
    warn("labels: cache/ine not found, label check skipped")

# --- report ------------------------------------------------------------------------
for w in warnings[:40]:
    print("warning:", w)
if len(warnings) > 40:
    print(f"warning: ... and {len(warnings) - 40} more")
for e in errors[:60]:
    print("ERROR:", e)
print(f"\n{len(errors)} errors, {len(warnings)} warnings")
sys.exit(1 if errors else 0)
