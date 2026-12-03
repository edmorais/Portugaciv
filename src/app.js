import { STR } from "./i18n.js";
import { GROUPS, LENSES, PARTY } from "./lenses.js";
import { makeTiles, TILE, VARIANTS, makeResourceIcons, RESOURCES } from "./tiles.js";
import { sequential, diverging, mix, shade } from "./color.js";

// ---------------------------------------------------------------- state ----
const state = {
  lang: localStorage.getItem("pciv-lang") || ((navigator.language || "pt").startsWith("pt") ? "pt" : "en"),
  lens: "terrain",
  year: 2025,
  group: null, // lens group shown in the chip row
  sel: null, // {type:'region'|'muni', id}
  hover: null,
  playing: false,
  // terrain overlays: main roads and railway lines
  change: null, // {base: year} when the map shows change since a base year
  real: false, // euro lenses in 2025 prices instead of current prices
  net: Object.assign({ roads: true, rail: true, res: true }, JSON.parse(localStorage.getItem("pciv-net") || "{}")),
};
const cam = { x: 0, y: 0, s: 1 }; // world centre (km) and pixels per km

const CENSUS_SET = new Set([1864, 1878, 1890, 1900, 1911, 1920, 1930, 1940, 1950, 1960, 1970, 1981, 1991, 2001, 2011, 2021]);
const LAST_YEAR = 2025;
let ALL_YEARS = []; // every year any indicator has, for the terrain view
const lastLens = {}; // last lens used in each group

let W, S; // world.json, stats.json
let HEX, hexes, byKey, munis, regions;
let terrainColor, lensColor, classes;
const $ = (s) => document.querySelector(s);
const t = (k) => STR[state.lang][k];
const L = (o) => (o ? o[state.lang] ?? o.pt : "");
const year = () => state.year;
const lensDef = () => LENSES.find((l) => l.id === state.lens);
const lensById = (id) => LENSES.find((l) => l.id === id);
// the years the timeline offers: the ones where the current lens has data
function stops() {
  const lens = lensDef();
  return lens ? S.indicators[lens.ind].years.filter((y) => y <= LAST_YEAR) : ALL_YEARS;
}
const nearest = (arr, y) => arr.reduce((a, b) => {
  const da = Math.abs(a - y), db = Math.abs(b - y);
  return db < da || (db === da && b > a) ? b : a;
});
// move the year into the lens's range when it falls outside
function snapYear() {
  const st = stops();
  if (st.length && !st.includes(state.year)) state.year = nearest(st, state.year);
}
const schoolYear = (y) => `${y - 1}/${String(y).slice(2)}`;
const yearLabel = (y, lens = lensDef()) => (lens?.school ? schoolYear(y) : String(y));

// ------------------------------------------------------------- geometry ----
const SQ3 = Math.sqrt(3);
const NEIGH = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const NEIGH_ANG = [0, -60, -120, 180, 120, 60];
const hexXY = (q, r) => [HEX * SQ3 * (q + r / 2), HEX * 1.5 * r];
function pixelToHex(x, y) {
  const qf = ((SQ3 / 3) * x - y / 3) / HEX, rf = ((2 / 3) * y) / HEX, sf = -qf - rf;
  let q = Math.round(qf), r = Math.round(rf), s = Math.round(sf);
  const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
  return [q, r];
}
const CORNERS = [...Array(6)].map((_, k) => {
  const a = ((60 * k + 30) * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a)];
});
const corner = (deg) => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

// --------------------------------------------------------------- format ----
const nf = (d = 0) => new Intl.NumberFormat(state.lang === "pt" ? "pt-PT" : "en-GB",
  { minimumFractionDigits: d, maximumFractionDigits: d });
function compact(v) {
  if (v == null) return "—";
  const pt = state.lang === "pt";
  if (v >= 1e9) return nf(1).format(v / 1e9) + (pt ? " mil M" : "B");
  if (v >= 1e6) return nf(v >= 1e7 ? 0 : 1).format(v / 1e6) + (pt ? " M" : "M");
  if (v >= 1e4) return nf(0).format(v / 1e3) + (pt ? " mil" : "k");
  if (v >= 1e3) return nf(1).format(v / 1e3) + (pt ? " mil" : "k");
  return nf(0).format(v);
}
const eur = (v, d = 0) => (state.lang === "pt" ? nf(d).format(v) + " €" : "€" + nf(d).format(v));
function fmtLens(id, v) {
  if (v == null) return "—";
  if (id === "pop") return nf(v < 10 ? 1 : 0).format(v) + " " + t("perKm2");
  switch (lensById(id)?.fmt) {
    case "eur": return eur(v) + (id === "house" ? "/m²" : "");
    case "pct": return nf(1).format(v) + " %";
    case "int": return nf(0).format(v);
    case "d2": return nf(2).format(v);
    case "d1": return nf(v >= 100 ? 0 : 1).format(v);
  }
  return nf(1).format(v);
}

// ----------------------------------------------------------------- data ----
function series(ind, level, id) {
  const I = S.indicators[ind];
  return level === "pt" ? I.pt : I[level][id];
}
// value for a year, carried forward from an earlier year up to `gap` years
function valueAt(ind, level, id, y, gap = 0) {
  const I = S.indicators[ind];
  const arr = series(ind, level, id);
  if (!arr) return null;
  for (let i = I.years.length - 1; i >= 0; i--) {
    const yy = I.years[i];
    if (yy > y) continue;
    if (y - yy > gap) break;
    if (arr[i] != null) return { v: arr[i], y: yy };
  }
  return null;
}
// euros of year y in 2025 prices, with INE's consumer price index (2025 = 100)
let CPI = null;
function deflate(v, y) {
  if (!CPI) CPI = new Map(S.cpi.years.map((yy, i) => [yy, S.cpi.pt[i]]));
  const c = CPI.get(y);
  return c ? (v * 100) / c : v;
}
const isEur = (lens) => lens.fmt === "eur";
const useReal = (lens) => state.real && isEur(lens);
function areaOf(level, id) {
  if (level === "muni") return munis[id].area;
  if (level === "region") return regions[id].area;
  return totalArea;
}
let totalArea = 0;
// the value a lens shows for an entity
// the winning bloc of a place: {v: its share, party, second: {party, v}}
function winnerAt(level, id, y) {
  const blocs = S.blocs || [];
  let best = null, second = null;
  for (const b of blocs) {
    const r = valueAt(`vote_${b}`, level, id, y, 0);
    if (!r) continue;
    const cur = { v: r.v, y: r.y, party: b };
    if (!best || cur.v > best.v) { second = best; best = cur; } else if (!second || cur.v > second.v) second = cur;
  }
  return best && { ...best, second };
}
function lensValue(lens, level, id, y = year()) {
  if (lens.party) {
    if (level === "pt") return winnerAt("pt", null, y);
    return winnerAt(level, id, y);
  }
  if (lens.id === "pop") {
    const p = valueAt("pop", level, id, y, lens.gap);
    return p && { v: p.v / areaOf(level, id), y: p.y };
  }
  const fix = (r) => (useReal(lens) ? deflate(r.v * (lens.mult || 1), r.y) : r.v * (lens.mult || 1));
  if (lens.regionOnly && level === "muni") {
    const r = valueAt(lens.ind, "region", munis[id].nuts3, y, lens.gap);
    return r && { ...r, v: fix(r), fromRegion: true };
  }
  const r = valueAt(lens.ind, level, id, y, lens.gap);
  return r && { ...r, v: fix(r) };
}

// fixed class breaks per lens, from all years pooled, so colours compare over time
const breaksCache = {};
// Euro lenses grow with inflation, so their classes are set per year (relative
// comparison); rates and densities keep one scale across all years.
function breaks(lens) {
  if (lens.party) return { b: [], colors: [] };
  if (isChange()) return changeBreaks(lens);
  const perYear = lens.perYear && !useReal(lens);
  const sel = perYear ? lensValue(lens, "pt", null)?.y ?? year() : null;
  const key = lens.id + (perYear ? ":" + sel : "") + (useReal(lens) ? ":real" : "");
  if (breaksCache[key]) return breaksCache[key];
  const vals = [];
  const level = lens.regionOnly ? "region" : "muni";
  const ids = Object.keys(level === "muni" ? munis : regions);
  const I = S.indicators[lens.ind];
  for (const y of perYear ? [sel] : I.years) for (const id of ids) {
    const v = lensValue(lens, level, id, y);
    if (v && v.y === y) vals.push(v.v);
  }
  if (!vals.length) for (const y of I.years) for (const id of ids) {
    const v = lensValue(lens, level, id, y);
    if (v && v.y === y) vals.push(v.v);
  }
  vals.sort((a, b) => a - b);
  const q = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))];
  let b;
  if (lens.scale === "div") {
    const m = lens.mid;
    const lo = vals.filter((v) => v < m * 0.97), hi = vals.filter((v) => v > m * 1.03);
    b = [q(lo, 1 / 3), q(lo, 2 / 3), m * 0.97, m * 1.03, q(hi, 1 / 3), q(hi, 2 / 3)];
  } else {
    b = [1, 2, 3, 4, 5, 6].map((i) => q(vals, i / 7));
  }
  const colors = lens.scale === "div" ? diverging(7) : sequential(lens.hue, 7);
  return (breaksCache[key] = { b, colors });
}
function changeBreaks(lens) {
  const key = `chg:${lens.id}:${changeBase()}:${year()}${useReal(lens) ? ":real" : ""}`;
  if (breaksCache[key]) return breaksCache[key];
  const level = lens.regionOnly ? "region" : "muni";
  const vals = Object.keys(level === "muni" ? munis : regions)
    .map((id) => changeValue(lens, level, id)).filter(Boolean).map((c) => c.v).sort((a, b) => a - b);
  const quant = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(p * arr.length))];
  const neg = vals.filter((v) => v < 0).length / (vals.length || 1);
  // nearly everyone moved the same way: use all seven classes for that direction
  if (vals.length && (neg < 0.05 || neg > 0.95)) {
    const b = [1, 2, 3, 4, 5, 6].map((i) => quant(vals, i / 7));
    const colors = neg < 0.05 ? sequential("blue", 7) : sequential("orange", 7).reverse();
    return (breaksCache[key] = { b, colors });
  }
  const abs = vals.map(Math.abs).sort((a, b) => a - b);
  const q = (p) => (abs.length ? quant(abs, p) : 1) || 0.5;
  const t1 = q(0.2), t2 = Math.max(q(0.5), t1 * 1.5), t3 = Math.max(q(0.8), t2 * 1.5);
  return (breaksCache[key] = { b: [-t3, -t2, -t1, t1, t2, t3], colors: diverging(7) });
}
function classOf(lens, v) {
  const { b } = breaks(lens);
  let i = 0;
  while (i < b.length && v >= b[i]) i++;
  return i;
}

// ------------------------------------------------------------ change mode ----
// Change between a base year and the timeline year: percentage points for lenses
// that are already percentages, per cent change for everything else.
const isChange = () => !!(state.change && lensDef() && !lensDef().party && changeBase() != null);
const isRate = (lens) => lens.fmt === "pct";
function changeBase(y = year()) {
  const earlier = stops().filter((v) => v < y);
  if (!earlier.length) return null;
  const b = state.change?.base;
  return earlier.includes(b) ? b : nearest(earlier, b ?? earlier[0]);
}
function changeValue(lens, level, id, y = year()) {
  const b = changeBase(y);
  if (b == null) return null;
  const v1 = lensValue(lens, level, id, y), v0 = lensValue(lens, level, id, b);
  if (!v1 || !v0 || v0.y >= v1.y) return null;
  const d = isRate(lens) ? v1.v - v0.v : v0.v ? (v1.v / v0.v - 1) * 100 : null;
  return d == null ? null : { v: d, y: v1.y, y0: v0.y, fromRegion: v1.fromRegion, level: v1.v };
}
// what the map shows for a place: the value, or its change
const mapValue = (lens, level, id, y) => (isChange() ? changeValue(lens, level, id, y) : lensValue(lens, level, id, y));
function fmtChange(lens, v, unit = true) {
  const sign = v > 0.05 ? "+" : v < -0.05 ? "−" : "";
  const n = nf(Math.abs(v) >= 100 ? 0 : 1).format(Math.abs(v));
  return sign + n + (unit ? (isRate(lens) ? " p.p." : " %") : "");
}
const fmtMap = (lens, v) => (isChange() ? fmtChange(lens, v) : fmtLens(lens.id, v));
// format a value object for any lens (party lenses name the winner)
const partyName = (b) => PARTY[b]?.name || b;
function fmtPick(lens, val) {
  if (lens.party) return `${partyName(val.party)} ${nf(1).format(val.v)} %`;
  return fmtMap(lens, val.v);
}
// colour of a place under the winner lens: party colour, stronger for a wider lead
function partyColor(val) {
  const lead = val.second ? val.v - val.second.v : 25;
  return mix("#2a2c2e", PARTY[val.party]?.color || "#999999", 0.5 + 0.5 * Math.min(1, Math.max(0, lead / 20)));
}

// -------------------------------------------------------------- terrain ----
const TERRAIN = {
  ocean: "#16405a", shallow: "#25617a", grassland: "#6b9644", plains: "#b49c55",
  hills: "#8c8650", mountain: "#7d746a", coast: "#d6c58f", foreign: "#5a574b",
  town: "#b9ad93", city: "#a69d8f", metro: "#8c8b88",
};
function hash(i) {
  let x = (i + 1) * 2654435761;
  x ^= x >>> 13; x = Math.imul(x, 1274126177); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
// ------------------------------------------------------------- settlements --
// A hex's people in a given year = its share of the municipality (from 2023
// parish populations) x the municipality's population that year. Density
// thresholds then make it a town, a city or a metropolis. Municipal seats are
// always at least a town.
const URBAN = [0, 220, 1000, 4500]; // people per km²
let urbanYear = null;
function muniPopAt(m, y) {
  const v = valueAt("pop", "muni", m, y, 10);
  if (v) return v.v;
  // a municipality created later: scale its first count by its region's growth
  const I = S.indicators.pop, arr = I.muni[m];
  const fi = arr ? arr.findIndex((x) => x != null) : -1;
  if (fi < 0) return 0;
  const yf = I.years[fi];
  let a = 0, b = 0;
  for (const o of regions[munis[m].nuts3].munis) {
    if (o === m) continue;
    const p1 = valueAt("pop", "muni", o, y, 10), p0 = valueAt("pop", "muni", o, yf, 0);
    if (p1 && p0) { a += p1.v; b += p0.v; }
  }
  return b ? (arr[fi] * a) / b : arr[fi];
}
function computeUrban() {
  const y = year();
  if (urbanYear === y) return false;
  urbanYear = y;
  const mp = {};
  for (const id in munis) mp[id] = muniPopAt(id, y);
  for (const h of hexes) {
    if (!h.m) continue;
    const d = (h.sh * (mp[h.m] || 0)) / W.hexArea;
    let u = d >= URBAN[3] ? 3 : d >= URBAN[2] ? 2 : d >= URBAN[1] ? 1 : 0;
    if (!u && h.seat) u = 1;
    h.u = u;
  }
  return true;
}
const urbanColor = (u, c) => (u === 1 ? mix(c, "#b9ad93", 0.45) : u === 2 ? mix(c, "#a69d8f", 0.85) : "#8c8b88");

let natColor = null;
function buildTerrainColors() {
  if (!natColor) natColor = naturalColors();
  terrainColor = hexes.map((h, i) => (h.u ? urbanColor(h.u, natColor[i]) : natColor[i]));
}
// Land cover from DGT's COS 2023 (mainland). Islands keep the stylised terrain.
const LC = {
  farm: { c: "#c8b25a", pt: "Cultivo", en: "Farmland" },
  rice: { c: "#9cc07a", pt: "Arrozal", en: "Rice fields" },
  vineyard: { c: "#a2874a", pt: "Vinha", en: "Vineyards" },
  orchard: { c: "#86a855", pt: "Pomar", en: "Orchards" },
  olive: { c: "#9ea36a", pt: "Olival", en: "Olive groves" },
  pasture: { c: "#94b257", pt: "Pastagem", en: "Pasture" },
  montado: { c: "#b8a463", pt: "Montado", en: "Montado (cork/holm oak)" },
  eucalyptus: { c: "#6e9b4c", pt: "Eucaliptal", en: "Eucalyptus" },
  pine: { c: "#3e6a36", pt: "Pinhal", en: "Pine forest" },
  broadleaf: { c: "#557f3c", pt: "Folhosas", en: "Broadleaf forest" },
  scrub: { c: "#8d9660", pt: "Mato", en: "Scrub" },
  sand: { c: "#ddcb93", pt: "Areal", en: "Sand and dunes" },
  rock: { c: "#9b958b", pt: "Rocha", en: "Rock" },
  marsh: { c: "#6f9c8f", pt: "Zona húmida", en: "Wetland" },
  water: { c: "#2f7ba2", pt: "Albufeira", en: "Reservoir" },
};
function naturalColors() {
  return hexes.map((h, i) => {
    let c = TERRAIN[h.t];
    if (h.t === "foreign") {
      // unclaimed land beyond the border fades into fog with distance
      c = shade(c, (hash(i) - 0.5) * 0.06);
      const a = Math.max(0, 0.8 * (1 - h.e / 24));
      const [r, g, b] = [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
      return `rgba(${r},${g},${b},${a.toFixed(2)})`;
    }
    if (!h.m) return c;
    if (h.lc && LC[h.lc]) {
      c = LC[h.lc].c;
      if (h.t === "mountain") c = mix(c, TERRAIN.mountain, 0.5);
      else if (h.t === "hills") c = mix(c, TERRAIN.hills, 0.15);
    } else {
      if (h.f === 1) c = mix(c, "#3f6b2f", h.t === "plains" ? 0.45 : 0.55);
      if (h.f === 2) c = mix(c, "#7f8a43", 0.35);
    }
    const elevTint = Math.min(1, h.e / 1400);
    c = shade(c, 0.12 * elevTint - 0.04);
    return shade(c, (Math.round(hash(i) * 4) - 2) * 0.025);
  });
}

function buildLensColors() {
  layerVer++;
  if (computeUrban() || !terrainColor) { buildTerrainColors(); }
  const lens = lensDef();
  if (!lens) { lensColor = null; return; }
  const { colors } = breaks(lens);
  const muniCol = {};
  for (const id in munis) {
    const v = mapValue(lens, "muni", id);
    muniCol[id] = !v ? null : lens.party ? partyColor(v) : colors[classOf(lens, v.v)];
  }
  lensColor = hexes.map((h, i) => {
    if (!h.m) return terrainColor[i];
    const c = muniCol[h.m];
    return c ? mix(terrainColor[i], c, 0.84) : mix(terrainColor[i], "#2a2c2e", 0.75);
  });
}

// --------------------------------------------------------------- borders ----
let edges; // {region:[[x1,y1,x2,y2]...], muni:[...], coast:[...]}
function buildEdges() {
  edges = { region: [], muni: [], coast: [], border: [] };
  hexes.forEach((h) => {
    if (!h.m) return;
    NEIGH.forEach(([dq, dr], k) => {
      const n = hexes[byKey.get(h.q + dq + "," + (h.r + dr))];
      const a = corner(NEIGH_ANG[k] - 30), b = corner(NEIGH_ANG[k] + 30);
      const seg = [h.x + a[0] * HEX, h.y + a[1] * HEX, h.x + b[0] * HEX, h.y + b[1] * HEX];
      if (n && n.t === "foreign") edges.border.push(seg);
      else if (!n || !n.m) edges.coast.push(seg);
      else if (n.reg !== h.reg) { if (h.reg < n.reg) edges.region.push(seg); }
      else if (n.m !== h.m) { if (h.m < n.m) edges.muni.push(seg); }
    });
  });
}

// ------------------------------------------------------------------ init ----
async function init() {
  applyLang();
  // first paint needs only the world and the indicators; roads and railways follow,
  // and the panel's age groups and visitor origins load when a panel first opens
  [W, S] = await Promise.all([getJSON("data/world.json"), getJSON("data/stats.json")]);
  HEX = W.hex;
  munis = W.munis;
  regions = W.regions;
  hexes = W.hexes.map(([q, r, m, tt, f, e, c, sh, lc]) => {
    const [x, y] = hexXY(q, r);
    return { q, r, x, y, m, t: tt, f, e, c, sh: sh || 0, lc: lc || null, u: 0, reg: m ? munis[m].nuts3 : null };
  });
  byKey = new Map(hexes.map((h, i) => [h.q + "," + h.r, i]));
  for (const id in munis) {
    const i = munis[id].seat && byKey.get(munis[id].seat.join(","));
    if (i != null && hexes[i].m === id) hexes[i].seat = true;
  }
  ALL_YEARS = [...new Set(Object.values(S.indicators).flatMap((I) => I.years))].filter((y) => y <= LAST_YEAR).sort((a, b) => a - b);
  const popI = S.indicators.pop;
  const last = popI.years.length - 1;
  for (const id in regions) Object.assign(regions[id], { area: 0, munis: [] });
  for (const id in munis) {
    const m = munis[id];
    m.name = m.name.replace(/\s*\(R\.A\.[AM]\.\)$/, ""); // "Calheta (R.A.A.)" -> "Calheta"
    m.pop = popI.muni[id]?.[last] ?? 0;
    regions[m.nuts3].area += m.area;
    regions[m.nuts3].munis.push(id);
    totalArea += m.area;
  }
  for (const id in regions) {
    const r = regions[id];
    r.capital = r.munis.reduce((a, b) => (munis[a].pop >= munis[b].pop ? a : b));
    const i = byKey.get(munis[r.capital].seat.join(","));
    if (i != null) hexes[i].cap = true;
  }
  // extent
  const land = hexes.filter((h) => h.m);
  world.minx = Math.min(...land.map((h) => h.x)) - 20;
  world.maxx = Math.max(...land.map((h) => h.x)) + 20;
  world.miny = Math.min(...land.map((h) => h.y)) - 20;
  world.maxy = Math.max(...land.map((h) => h.y)) + 20;
  const main = land.filter((h) => +h.m.slice(0, 2) <= 18);
  world.main = {
    minx: Math.min(...main.map((h) => h.x)) - 8, maxx: Math.max(...main.map((h) => h.x)) + 8,
    miny: Math.min(...main.map((h) => h.y)) - 8, maxy: Math.max(...main.map((h) => h.y)) + 8,
  };
  insets = W.insets.map((ins) => {
    const pre = ins.id === "azores" ? "4" : "3";
    const hs = land.filter((h) => h.m.startsWith(pre));
    return {
      id: ins.id,
      minx: Math.min(...hs.map((h) => h.x)) - 9, maxx: Math.max(...hs.map((h) => h.x)) + 9,
      miny: Math.min(...hs.map((h) => h.y)) - 9, maxy: Math.max(...hs.map((h) => h.y)) + 9,
    };
  });

  buildTerrainColors();
  buildEdges();
  readHash();
  buildLensColors();
  buildUI();
  resize();
  if (!camFromHash) fitAll(false);
  $("#loading").classList.add("done");
  requestDraw();
  renderAll();
  getJSON("data/network.json").then((raw) => {
    NET = prepNetwork(raw);
    layerVer++;
    if (!lensDef()) renderLegend();
    requestDraw();
  }).catch(() => { /* roads and railways unavailable */ });
}
const getJSON = (url) => fetch(url, { cache: "no-cache" }).then((r) => {
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
});
// age groups and visitor origins, fetched once, the first time a panel needs them
let extras = null;
function loadExtras() {
  if (!extras) {
    extras = Promise.all([getJSON("data/ages.json"), getJSON("data/origins.json")]).then(([ages, origins]) => {
      S.ages = ages;
      S.origins = origins;
    });
    extras.then(() => { if (state.sel) renderPanel(); }).catch(() => { extras = null; });
  }
  return extras;
}
const world = {};
let insets = [];

// ----------------------------------------------------------------- canvas ----
const canvas = $("#map");
let ctx = canvas.getContext("2d");
let dpr = 1, vw = 0, vh = 0;
let userMoved = false; // once the user pans or zooms, resizing keeps their view
function resize() {
  dpr = window.devicePixelRatio || 1;
  vw = canvas.clientWidth; vh = canvas.clientHeight;
  canvas.width = Math.round(vw * dpr); canvas.height = Math.round(vh * dpr);
  if (hexes && vw > 0 && vh > 0) {
    if (!userMoved && !camFromHash) state.sel ? fitEntity(state.sel, false) : fitAll(false);
    buildMinimap();
  }
  requestDraw();
}
window.addEventListener("resize", resize);
new ResizeObserver(() => resize()).observe(document.body);

const toScreen = (x, y) => [(x - cam.x) * cam.s + vw / 2, (y - cam.y) * cam.s + vh / 2];
const toWorld = (sx, sy) => [(sx - vw / 2) / cam.s + cam.x, (sy - vh / 2) / cam.s + cam.y];

let drawQueued = false;
function requestDraw() {
  if (!drawQueued) { drawQueued = true; requestAnimationFrame(draw); }
}

let badgeRects = [];

// The static map (hexes, terrain art, borders) is drawn into an offscreen layer
// a bit larger than the viewport. Panning moves the bitmap; zooming scales it
// until the gesture settles, then it is redrawn sharp. Labels and highlights
// are drawn on top every frame.
const layer = { c: document.createElement("canvas"), s: 0, x: 0, y: 0, w: 0, h: 0, ver: -1 };
let layerVer = 0;
let zoomingUntil = 0, settleTimer = null;
const MARGIN = 0.3;
function renderLayer() {
  const w = Math.ceil(vw * (1 + 2 * MARGIN)), h = Math.ceil(vh * (1 + 2 * MARGIN));
  layer.c.width = Math.round(w * dpr); layer.c.height = Math.round(h * dpr);
  const saved = [ctx, vw, vh];
  ctx = layer.c.getContext("2d"); vw = w; vh = h;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawStatic();
  [ctx, vw, vh] = saved;
  Object.assign(layer, { s: cam.s, x: cam.x, y: cam.y, w, h, ver: layerVer });
}
function draw() {
  drawQueued = false;
  if (!hexes || vw <= 0 || vh <= 0) return;
  const now = performance.now();
  const interacting = now < zoomingUntil || !!anim;
  const place = () => {
    const k = cam.s / layer.s;
    return [k, (layer.x - cam.x) * cam.s + vw / 2 - (layer.w / 2) * k, (layer.y - cam.y) * cam.s + vh / 2 - (layer.h / 2) * k];
  };
  let [k, ax, ay] = place();
  const covers = ax <= 0.5 && ay <= 0.5 && ax + layer.w * k >= vw - 0.5 && ay + layer.h * k >= vh - 0.5;
  const scaled = Math.abs(k - 1) > 1e-3;
  if (layer.ver !== layerVer || !covers || (scaled && !interacting) || k > 2 || k < 0.5) {
    renderLayer();
    [k, ax, ay] = place();
  } else if (scaled) {
    clearTimeout(settleTimer);
    settleTimer = setTimeout(requestDraw, Math.max(20, zoomingUntil - now + 20));
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = TERRAIN.ocean;
  ctx.fillRect(0, 0, vw, vh);
  ctx.drawImage(layer.c, ax, ay, layer.w * k, layer.h * k);
  drawDynamic();
}

function drawStatic() {
  ctx.fillStyle = TERRAIN.ocean;
  ctx.fillRect(0, 0, vw, vh);
  const [x0, y0] = toWorld(-HEX * cam.s * 2, -HEX * cam.s * 2);
  const [x1, y1] = toWorld(vw + HEX * cam.s * 2, vh + HEX * cam.s * 2);
  const px = HEX * cam.s; // hex radius in px
  const cols = lensColor || terrainColor;

  // ocean texture: a faint radial gradient for depth
  const g = ctx.createRadialGradient(vw * 0.6, vh * 0.45, 50, vw * 0.6, vh * 0.45, Math.max(vw, vh));
  g.addColorStop(0, "rgba(40,110,140,0.25)"); g.addColorStop(1, "rgba(0,0,0,0.25)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, vw, vh);

  // fill hexes, batched by colour
  const paths = new Map();
  const R = px + 0.6;
  for (let i = 0; i < hexes.length; i++) {
    const h = hexes[i];
    if (h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1) continue;
    const c = cols[i];
    let p = paths.get(c);
    if (!p) { p = new Path2D(); paths.set(c, p); }
    const sx = h.x * cam.s + vw / 2 - cam.x * cam.s, sy = h.y * cam.s + vh / 2 - cam.y * cam.s;
    p.moveTo(sx + CORNERS[0][0] * R, sy + CORNERS[0][1] * R);
    for (let k = 1; k < 6; k++) p.lineTo(sx + CORNERS[k][0] * R, sy + CORNERS[k][1] * R);
    p.closePath();
  }
  for (const [c, p] of paths) { ctx.fillStyle = c; ctx.fill(p); }

  // hex grid lines on land when zoomed in
  if (px > 7) {
    const grid = new Path2D();
    for (const h of hexes) {
      if (!h.m || h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1) continue;
      const [sx, sy] = toScreen(h.x, h.y);
      grid.moveTo(sx + CORNERS[0][0] * px, sy + CORNERS[0][1] * px);
      for (let k = 1; k < 6; k++) grid.lineTo(sx + CORNERS[k][0] * px, sy + CORNERS[k][1] * px);
      grid.closePath();
    }
    ctx.strokeStyle = `rgba(0,0,0,${Math.min(0.22, (px - 7) * 0.02)})`;
    ctx.lineWidth = 1;
    ctx.stroke(grid);
  }

  if (px > 6.5) drawDecorations(x0, y0, x1, y1, px);
  drawRivers(x0, y0, x1, y1, px);
  if (!lensColor) drawNetwork(x0, y0, x1, y1, px);
  if (px > 4.5) drawTiles(x0, y0, x1, y1, px);
  if (!lensColor && state.net.res && px > 5) drawResources(x0, y0, x1, y1, px);

  // dim everything outside the selected region
  if (state.sel) {
    const reg = state.sel.type === "region" ? state.sel.id : munis[state.sel.id].nuts3;
    const dim = new Path2D();
    for (const h of hexes) {
      if (!h.m || h.reg === reg || h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1) continue;
      const [sx, sy] = toScreen(h.x, h.y);
      dim.moveTo(sx + CORNERS[0][0] * R, sy + CORNERS[0][1] * R);
      for (let k = 1; k < 6; k++) dim.lineTo(sx + CORNERS[k][0] * R, sy + CORNERS[k][1] * R);
      dim.closePath();
    }
    ctx.fillStyle = "rgba(8,14,22,0.42)";
    ctx.fill(dim);
  }

  // borders
  const seg = (list, filter) => {
    const p = new Path2D();
    for (const s of list) {
      if (s[0] < x0 || s[0] > x1 || s[1] < y0 || s[1] > y1) continue;
      const a = toScreen(s[0], s[1]), b = toScreen(s[2], s[3]);
      p.moveTo(a[0], a[1]); p.lineTo(b[0], b[1]);
    }
    return p;
  };
  ctx.lineCap = "round";
  const coast = seg(edges.coast);
  ctx.strokeStyle = "rgba(220,235,230,0.35)"; ctx.lineWidth = Math.max(1, px * 0.12);
  ctx.stroke(coast);
  if (px > 3.2) {
    ctx.setLineDash([Math.max(2, px * 0.35), Math.max(2, px * 0.3)]);
    ctx.strokeStyle = "rgba(255,248,225,0.42)"; ctx.lineWidth = 1;
    ctx.stroke(seg(edges.muni));
    ctx.setLineDash([]);
  }
  const natP = seg(edges.border);
  ctx.strokeStyle = "rgba(5,8,12,0.7)"; ctx.lineWidth = Math.max(3, px * 0.42);
  ctx.stroke(natP);
  ctx.strokeStyle = "#f1e7c9"; ctx.lineWidth = Math.max(1.4, px * 0.16);
  ctx.stroke(natP);
  const regP = seg(edges.region);
  ctx.strokeStyle = "rgba(10,12,16,0.55)"; ctx.lineWidth = Math.max(2.5, px * 0.34);
  ctx.stroke(regP);
  ctx.strokeStyle = "#e7c46a"; ctx.lineWidth = Math.max(1.2, px * 0.16);
  ctx.stroke(regP);

}

function drawDynamic() {
  const px = HEX * cam.s;
  if (state.sel) drawSelection(px);
  if (state.hover != null && hexes[state.hover]?.m) {
    const h = hexes[state.hover];
    const [sx, sy] = toScreen(h.x, h.y);
    ctx.beginPath();
    for (let k = 0; k < 6; k++) ctx.lineTo(sx + CORNERS[k][0] * px, sy + CORNERS[k][1] * px);
    ctx.closePath();
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2; ctx.stroke();
  }

  drawInsets();
  drawLabels(px);
  drawMinimapView();
}

function drawDecorations(x0, y0, x1, y1, px) {
  const lensOn = !!lensColor;
  const P = () => new Path2D();
  const mDark = P(), mLight = P(), snow = P(), hills = P(), tree1 = P(), tree2 = P(), cork = P(), furrow = P();
  // land-cover textures
  const D = { pine: P(), euca: P(), broad: P(), oak: P(), oliveDot: P(), vineRow: P(), orchard: P(), furrow2: P(),
    rice: P(), bush: P(), stone: P(), reed: P(), wave: P() };

  const s = cam.s, ox = vw / 2 - cam.x * s, oy = vh / 2 - cam.y * s;
  for (let i = 0; i < hexes.length; i++) {
    const h = hexes[i];
    if (!h.m || h.u || h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1) continue;
    const sx = h.x * s + ox, sy = h.y * s + oy;
    if (h.t === "mountain") {
      const w = px * 0.75, hh = px * 0.8;
      mDark.moveTo(sx - w, sy + hh * 0.45); mDark.lineTo(sx - w * 0.15, sy - hh * 0.6); mDark.lineTo(sx + w * 0.55, sy + hh * 0.45); mDark.closePath();
      mLight.moveTo(sx - w * 0.15, sy + hh * 0.45); mLight.lineTo(sx + w * 0.4, sy - hh * 0.25); mLight.lineTo(sx + w, sy + hh * 0.45); mLight.closePath();
      if (h.e > 1100) {
        snow.moveTo(sx - w * 0.15, sy - hh * 0.6); snow.lineTo(sx - w * 0.38, sy - hh * 0.22); snow.lineTo(sx + w * 0.07, sy - hh * 0.25); snow.closePath();
      }
    } else if (h.t === "hills") {
      const r1 = px * 0.32, r2 = px * 0.26;
      hills.moveTo(sx - px * 0.25 + r1 * Math.cos(Math.PI * 1.1), sy + px * 0.25 + r1 * Math.sin(Math.PI * 1.1));
      hills.arc(sx - px * 0.25, sy + px * 0.25, r1, Math.PI * 1.1, Math.PI * 1.9);
      hills.moveTo(sx + px * 0.3 + r2 * Math.cos(Math.PI * 1.1), sy + px * 0.05 + r2 * Math.sin(Math.PI * 1.1));
      hills.arc(sx + px * 0.3, sy + px * 0.05, r2, Math.PI * 1.1, Math.PI * 1.9);
    }
    if (h.lc) { if (h.t !== "mountain" || px > 14) landCoverDecor(D, h, i, sx, sy, px); }
    else if (h.f === 1 && h.t === "grassland" || h.f === 1 && (h.t === "hills" || h.t === "plains")) {
      const tw = px * 0.2;
      for (let k = 0; k < 3; k++) {
        const dx = (hash(i * 13 + k) - 0.5) * px * 1.1, dy = (hash(i * 17 + k) - 0.5) * px * 0.9;
        const t = k % 2 ? tree1 : tree2;
        t.moveTo(sx + dx, sy + dy - tw * 1.6); t.lineTo(sx + dx - tw, sy + dy + tw * 0.6); t.lineTo(sx + dx + tw, sy + dy + tw * 0.6); t.closePath();
      }
    } else if (h.f === 2) {
      for (let k = 0; k < 3; k++) {
        const dx = (hash(i * 19 + k) - 0.5) * px * 1.2, dy = (hash(i * 23 + k) - 0.5) * px;
        cork.moveTo(sx + dx + px * 0.13, sy + dy); cork.arc(sx + dx, sy + dy, px * 0.13, 0, 6.2832);
      }
    }

    if (!h.lc && h.t === "plains" && !h.f && px > 10 && hash(i * 7 + 3) < 0.35) {
      for (let k = -1; k <= 1; k++) { furrow.moveTo(sx - px * 0.4, sy + k * px * 0.25); furrow.lineTo(sx + px * 0.4, sy + k * px * 0.25); }
    }
  }
  ctx.save();
  ctx.globalAlpha = lensOn ? 0.35 : 1;
  ctx.fillStyle = "#5d554d"; ctx.fill(mDark);
  ctx.fillStyle = "#6d645b"; ctx.fill(mLight);
  ctx.fillStyle = "#f2f0ea"; ctx.fill(snow);
  ctx.strokeStyle = "rgba(60,52,30,0.45)"; ctx.lineWidth = Math.max(1, px * 0.09); ctx.stroke(hills);
  ctx.fillStyle = "#2f5524"; ctx.fill(tree1);
  ctx.fillStyle = "#264a1e"; ctx.fill(tree2);
  ctx.fillStyle = "#4b5a26"; ctx.fill(cork);
  ctx.strokeStyle = "rgba(120,95,40,0.35)"; ctx.lineWidth = 1; ctx.stroke(furrow);
  const lw = Math.max(1, px * 0.06);
  ctx.strokeStyle = "rgba(110,86,36,0.45)"; ctx.lineWidth = lw; ctx.stroke(D.furrow2);
  ctx.strokeStyle = "rgba(90,150,190,0.55)"; ctx.lineWidth = lw; ctx.stroke(D.rice);
  ctx.strokeStyle = "#5f7a2e"; ctx.lineWidth = Math.max(1, px * 0.08); ctx.stroke(D.vineRow);
  ctx.strokeStyle = "rgba(80,110,90,0.7)"; ctx.lineWidth = lw; ctx.stroke(D.reed);
  ctx.strokeStyle = "rgba(210,235,245,0.5)"; ctx.lineWidth = lw; ctx.stroke(D.wave);
  ctx.fillStyle = "#6f7a4a"; ctx.fill(D.oliveDot);
  ctx.fillStyle = "#4f7a34"; ctx.fill(D.orchard);
  ctx.fillStyle = "#6c7444"; ctx.fill(D.bush);
  ctx.fillStyle = "#7d776e"; ctx.fill(D.stone);
  ctx.fillStyle = "#5a6a2c"; ctx.fill(D.oak);
  ctx.fillStyle = "#2d4f26"; ctx.fill(D.broad);
  ctx.fillStyle = "#1f3f1c"; ctx.fill(D.pine);
  ctx.fillStyle = "#5c8a3e"; ctx.fill(D.euca);
  ctx.restore();
}

// one hex's land-cover texture, added to the batched paths in D
function landCoverDecor(D, h, i, sx, sy, px) {
  const rnd = (k) => hash(i * 31 + k);
  const at = (k, spread = 1.1) => [sx + (rnd(k) - 0.5) * px * spread, sy + (rnd(k + 50) - 0.5) * px * spread * 0.85];
  const circle = (p, x, y, r) => { p.moveTo(x + r, y); p.arc(x, y, r, 0, 6.2832); };
  switch (h.lc) {
    case "pine":
      for (let k = 0; k < 4; k++) {
        const [x, y] = at(k), w = px * 0.17;
        D.pine.moveTo(x, y - w * 2); D.pine.lineTo(x - w, y + w * 0.5); D.pine.lineTo(x + w, y + w * 0.5); D.pine.closePath();
      }
      break;
    case "eucalyptus":
      for (let k = 0; k < 4; k++) { const [x, y] = at(k); D.euca.moveTo(x + px * 0.08, y); D.euca.ellipse(x, y, px * 0.08, px * 0.22, 0, 0, 6.2832); }
      break;
    case "broadleaf":
      for (let k = 0; k < 3; k++) { const [x, y] = at(k); circle(D.broad, x, y, px * 0.17); }
      break;
    case "montado":
      for (let k = 0; k < 2; k++) { const [x, y] = at(k, 1.2); circle(D.oak, x, y, px * 0.14); }
      if (px > 10) for (let k = 2; k < 6; k++) { const [x, y] = at(k, 1.3); circle(D.bush, x, y, px * 0.03); }
      break;
    case "olive":
      for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) circle(D.oliveDot, sx + c * px * 0.32, sy + r * px * 0.28, px * 0.07);
      break;
    case "orchard":
      for (let r = -1; r <= 1; r += 2) for (let c = -1; c <= 1; c++) circle(D.orchard, sx + c * px * 0.3, sy + r * px * 0.2, px * 0.1);
      break;
    case "vineyard":
      for (let k = -2; k <= 2; k++) { D.vineRow.moveTo(sx - px * 0.45, sy + k * px * 0.17 + px * 0.08); D.vineRow.lineTo(sx + px * 0.45, sy + k * px * 0.17 - px * 0.08); }
      break;
    case "farm":
      if (px > 8) {
        const a = rnd(3) < 0.5 ? 0.12 : -0.12;
        for (let k = -2; k <= 2; k++) { D.furrow2.moveTo(sx - px * 0.45, sy + k * px * 0.18 - a * px); D.furrow2.lineTo(sx + px * 0.45, sy + k * px * 0.18 + a * px); }
      }
      break;
    case "rice":
      for (let k = -2; k <= 2; k++) { D.rice.moveTo(sx - px * 0.45, sy + k * px * 0.17); D.rice.lineTo(sx + px * 0.45, sy + k * px * 0.17); }
      break;
    case "scrub":
      if (px > 8) for (let k = 0; k < 5; k++) { const [x, y] = at(k, 1.2); circle(D.bush, x, y, px * 0.06); }
      break;
    case "rock":
      for (let k = 0; k < 4; k++) { const [x, y] = at(k); circle(D.stone, x, y, px * 0.07); }
      break;
    case "marsh":
      for (let k = 0; k < 4; k++) { const [x, y] = at(k); D.reed.moveTo(x, y); D.reed.lineTo(x - px * 0.05, y - px * 0.2); D.reed.moveTo(x, y); D.reed.lineTo(x + px * 0.06, y - px * 0.18); }
      break;
    case "water":
      for (let k = -1; k <= 1; k++) { D.wave.moveTo(sx - px * 0.3, sy + k * px * 0.25); D.wave.quadraticCurveTo(sx - px * 0.15, sy + k * px * 0.25 - px * 0.08, sx, sy + k * px * 0.25); D.wave.quadraticCurveTo(sx + px * 0.15, sy + k * px * 0.25 + px * 0.08, sx + px * 0.3, sy + k * px * 0.25); }
      break;
  }
}

let selSegs = { key: null, segs: [] };
// settlement tiles: pre-drawn sprites, stamped back to front (hexes are stored row by row)
let TILES = null;
function drawTiles(x0, y0, x1, y1, px) {
  if (!TILES) TILES = makeTiles(128);
  const R = TILES.R, k = px / R;
  const w = TILE.W * R * k, hh = TILE.H * R * k;
  const s = cam.s, ox = vw / 2 - cam.x * s, oy = vh / 2 - cam.y * s;
  ctx.save();
  ctx.globalAlpha = lensColor ? 0.38 : 1;
  ctx.imageSmoothingQuality = "high";
  for (let i = 0; i < hexes.length; i++) {
    const h = hexes[i];
    if (!h.u || h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1 + HEX * 2) continue;
    const sp = h.cap ? TILES.capitals[h.u] : TILES.sprites[h.u][Math.floor(hash(i * 41 + 7) * VARIANTS)];
    ctx.drawImage(sp, h.x * s + ox - R * k, h.y * s + oy - TILE.CY * R * k, w, hh);
  }
  ctx.restore();
}

// roads and railways (OpenStreetMap), only on the terrain view
let NET = null;
// OpenStreetMap gives today's network only: roads are shown from 2001, railways from 1890
const NET_FROM = { roads: 2001, rail: 1890 };
function prepNetwork(raw) {
  const out = { meta: raw.meta };
  for (const kind of ["motorway", "trunk", "rail", "river"]) {
    out[kind] = (raw[kind] || []).map((flat) => {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (let i = 0; i < flat.length; i += 2) {
        a = Math.min(a, flat[i]); c = Math.max(c, flat[i]);
        b = Math.min(b, flat[i + 1]); d = Math.max(d, flat[i + 1]);
      }
      return { pts: flat, box: [a, b, c, d] };
    });
  }
  return out;
}
function drawNetwork(x0, y0, x1, y1, px) {
  if (!NET) return;
  const s = cam.s, ox = vw / 2 - cam.x * s, oy = vh / 2 - cam.y * s;
  const path = (kind) => {
    const p = new Path2D();
    for (const l of NET[kind]) {
      const [a, b, c, d] = l.box;
      if (c < x0 || a > x1 || d < y0 || b > y1) continue;
      const f = l.pts;
      p.moveTo(f[0] * s + ox, f[1] * s + oy);
      for (let i = 2; i < f.length; i += 2) p.lineTo(f[i] * s + ox, f[i + 1] * s + oy);
    }
    return p;
  };
  ctx.save();
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const y = year();
  if (state.net.rail && y >= NET_FROM.rail) {
    const p = path("rail");
    ctx.strokeStyle = "rgba(30,26,22,0.85)"; ctx.lineWidth = Math.max(1.4, px * 0.1); ctx.stroke(p);
    if (px > 3) {
      ctx.setLineDash([Math.max(3, px * 0.3), Math.max(3, px * 0.3)]);
      ctx.strokeStyle = "#f2ede3"; ctx.lineWidth = Math.max(0.7, px * 0.045); ctx.stroke(p);
      ctx.setLineDash([]);
    }
  }
  if (state.net.roads && y >= NET_FROM.roads) {
    if (px > 3) {
      const tp = path("trunk");
      ctx.strokeStyle = "rgba(45,30,12,0.7)"; ctx.lineWidth = Math.max(1.6, px * 0.12); ctx.stroke(tp);
      ctx.strokeStyle = "#f1c75b"; ctx.lineWidth = Math.max(0.9, px * 0.065); ctx.stroke(tp);
    }
    const mp = path("motorway");
    ctx.strokeStyle = "rgba(50,18,8,0.85)"; ctx.lineWidth = Math.max(2, px * 0.17); ctx.stroke(mp);
    ctx.strokeStyle = "#e3683b"; ctx.lineWidth = Math.max(1.1, px * 0.095); ctx.stroke(mp);
  }
  ctx.restore();
}
function setReal(on) {
  state.real = on;
  buildLensColors();
  buildMinimap();
  renderAll();
  writeHash();
  requestDraw();
}
function setChange(on, base) {
  if (on) {
    const earlier = stops().filter((v) => v < year());
    if (!earlier.length) return;
    // default base: about ten years back, or the earliest year available
    const b = base ?? state.change?.base ?? nearest(earlier, year() - 10);
    state.change = { base: b };
  } else state.change = null;
  buildLensColors();
  buildMinimap();
  renderAll();
  writeHash();
  requestDraw();
}
function netPath(kind, x0, y0, x1, y1) {
  const s = cam.s, ox = vw / 2 - cam.x * s, oy = vh / 2 - cam.y * s;
  const p = new Path2D();
  for (const l of NET[kind] || []) {
    const [a, b, c, d] = l.box;
    if (c < x0 || a > x1 || d < y0 || b > y1) continue;
    const f = l.pts;
    p.moveTo(f[0] * s + ox, f[1] * s + oy);
    for (let i = 2; i < f.length; i += 2) p.lineTo(f[i] * s + ox, f[i + 1] * s + oy);
  }
  return p;
}
// rivers: on every view, fainter over data colours
function drawRivers(x0, y0, x1, y1, px) {
  if (!NET?.river?.length) return;
  const p = netPath("river", x0, y0, x1, y1);
  ctx.save();
  ctx.globalAlpha = lensColor ? 0.55 : 1;
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(20,50,72,0.75)"; ctx.lineWidth = Math.max(1.8, px * 0.2); ctx.stroke(p);
  ctx.strokeStyle = "#5da7d6"; ctx.lineWidth = Math.max(1, px * 0.12); ctx.stroke(p);
  ctx.restore();
}

// resources: one or two icons per municipality, on hexes near its centre (not the seat)
let RES_ICONS = null, resSpots = null;
function placeResources() {
  resSpots = [];
  const byMuni = {};
  hexes.forEach((h, i) => { if (h.m) (byMuni[h.m] ||= []).push(i); });
  for (const [m, list] of Object.entries(S.resources || {})) {
    const own = byMuni[m] || [];
    if (!own.length) continue;
    const cx = own.reduce((a, i) => a + hexes[i].x, 0) / own.length, cy = own.reduce((a, i) => a + hexes[i].y, 0) / own.length;
    const cand = own.filter((i) => !hexes[i].seat).sort((a, b) =>
      Math.hypot(hexes[a].x - cx, hexes[a].y - cy) - Math.hypot(hexes[b].x - cx, hexes[b].y - cy));
    const pool = cand.length ? cand : own;
    list.forEach((res, k) => {
      // the second icon goes on a hex that does not touch the first
      let i = pool[0];
      if (k > 0) i = pool.find((j) => j !== resSpots.at(-1).i && Math.hypot(hexes[j].x - hexes[resSpots.at(-1).i].x, hexes[j].y - hexes[resSpots.at(-1).i].y) > HEX * 2) ?? pool[Math.min(1, pool.length - 1)];
      if (i != null) resSpots.push({ i, res });
    });
  }
}
function drawResources(x0, y0, x1, y1, px) {
  if (!RES_ICONS) RES_ICONS = makeResourceIcons(48);
  if (!resSpots) placeResources();
  const s = cam.s, ox = vw / 2 - cam.x * s, oy = vh / 2 - cam.y * s;
  const d = Math.min(56, px * 0.95);
  ctx.save();
  ctx.imageSmoothingQuality = "high";
  for (const { i, res } of resSpots) {
    const h = hexes[i];
    if (h.x < x0 || h.x > x1 || h.y < y0 || h.y > y1) continue;
    // centred on open land, tucked into the lower corner of a settled hex
    const off = h.u ? px * 0.42 : 0;
    const sx = h.x * s + ox + off - d / 2, sy = h.y * s + oy + off * 0.6 - d / 2;
    if (RES_ICONS[res]) ctx.drawImage(RES_ICONS[res], sx, sy, d, d);
  }
  ctx.restore();
}

function setNet(key, on) {
  state.net[key] = on;
  localStorage.setItem("pciv-net", JSON.stringify(state.net));
  layerVer++;
  renderLegend();
  requestDraw();
}

function drawSelection(px) {
  const sel = state.sel;
  const key = sel.type + sel.id;
  if (selSegs.key !== key) {
    const inSel = (h) => (sel.type === "region" ? h.reg === sel.id : h.m === sel.id);
    const segs = [];
    for (const h of hexes) {
      if (!h.m || !inSel(h)) continue;
      NEIGH.forEach(([dq, dr], k) => {
        const n = hexes[byKey.get(h.q + dq + "," + (h.r + dr))];
        if (n && n.m && inSel(n)) return;
        const a = corner(NEIGH_ANG[k] - 30), b = corner(NEIGH_ANG[k] + 30);
        segs.push([h.x + a[0] * HEX, h.y + a[1] * HEX, h.x + b[0] * HEX, h.y + b[1] * HEX]);
      });
    }
    selSegs = { key, segs };
  }
  const p = new Path2D();
  for (const s of selSegs.segs) {
    const A = toScreen(s[0], s[1]), B = toScreen(s[2], s[3]);
    p.moveTo(A[0], A[1]); p.lineTo(B[0], B[1]);
  }
  ctx.save();
  ctx.shadowColor = "rgba(255,240,200,0.9)"; ctx.shadowBlur = 8;
  ctx.strokeStyle = "#fff6dc"; ctx.lineWidth = Math.max(2, px * 0.22);
  ctx.stroke(p);
  ctx.restore();
}

function drawInsets() {
  ctx.save();
  for (const ins of insets) {
    const [ax, ay] = toScreen(ins.minx, ins.miny), [bx, by] = toScreen(ins.maxx, ins.maxy);
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = "rgba(230,220,190,0.35)"; ctx.lineWidth = 1;
    roundRect(ax, ay, bx - ax, by - ay, 10); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = "600 11px var(--ui)";
    ctx.font = "600 11px Inter, system-ui, sans-serif";
    ctx.fillStyle = "rgba(235,228,205,0.7)";
    ctx.letterSpacing = "2px";
    ctx.fillText(t(ins.id).toUpperCase(), ax + 10, ay + 18);
    ctx.letterSpacing = "0px";
  }
  ctx.restore();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawLabels(px) {
  badgeRects = [];
  {
    const [sx, sy] = toScreen(150, -20);
    ctx.save();
    ctx.font = `600 ${Math.max(11, Math.min(20, px * 2.2))}px Georgia, 'Times New Roman', serif`;
    ctx.letterSpacing = "6px";
    ctx.fillStyle = "rgba(235,225,195,0.28)";
    ctx.textAlign = "center";
    ctx.fillText(t("spain").toUpperCase(), sx, sy);
    ctx.restore();
  }
  const placed = [];
  const lens = lensDef();
  const hit = (r) => placed.some((p) => r.x < p.x + p.w && r.x + r.w > p.x && r.y < p.y + p.h && r.y + r.h > p.y);

  // region badges, biggest first
  const regs = Object.keys(regions).sort((a, b) => munis[regions[b].capital].pop - munis[regions[a].capital].pop);
  const items = [];
  for (const id of regs) {
    const r = regions[id];
    const cap = munis[r.capital];
    const [sx, sy] = toScreen(...hexXY(...cap.seat));
    if (sx < -200 || sx > vw + 200 || sy < -50 || sy > vh + 50) continue;
    const p = valueAt("pop", "region", id, year(), 10);
    const lv = lens ? mapValue(lens, "region", id) : null;
    let boxCol = "#2b6f8c";
    if (lens && lv) boxCol = lens.party ? PARTY[lv.party]?.color || boxCol : breaks(lens).colors[classOf(lens, lv.v)];
    items.push({ id, sx, sy, name: r.name, value: p ? compact(p.v) : "—", boxCol, star: r.capital === "1106" });
  }
  ctx.textBaseline = "middle";
  for (const it of items) {
    ctx.font = "700 11px Inter, system-ui, sans-serif";
    const vwid = ctx.measureText(it.value).width + 12;
    ctx.font = "600 11.5px Georgia, 'Times New Roman', serif";
    const label = (it.star ? "★ " : "") + it.name.toUpperCase();
    ctx.letterSpacing = "0.6px";
    const nwid = ctx.measureText(label).width + 14;
    ctx.letterSpacing = "0px";
    const w = vwid + nwid, h = 20;
    const x = it.sx - w / 2, y = it.sy - h - px * 0.6 - 2;
    const rect = { x, y, w, h, id: it.id };
    const selected = state.sel && (state.sel.id === it.id || (state.sel.type === "muni" && munis[state.sel.id].nuts3 === it.id));
    if (hit(rect) && !selected) continue;
    placed.push(rect); badgeRects.push(rect);
    // shadow + body
    ctx.fillStyle = "rgba(0,0,0,0.45)"; roundRect(x + 1, y + 2, w, h, 5); ctx.fill();
    ctx.fillStyle = selected ? "#24384d" : "#152331"; roundRect(x, y, w, h, 5); ctx.fill();
    ctx.strokeStyle = selected ? "#fff1c9" : "#c9a95a"; ctx.lineWidth = 1; roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 5); ctx.stroke();
    ctx.fillStyle = it.boxCol; roundRect(x + 2, y + 2, vwid - 2, h - 4, 3.5); ctx.fill();
    ctx.fillStyle = luminance(it.boxCol) > 0.55 ? "#10161c" : "#f6f3ea";
    ctx.font = "700 11px Inter, system-ui, sans-serif";
    ctx.fillText(it.value, x + 7, y + h / 2 + 0.5);
    ctx.fillStyle = "#f3ead2";
    ctx.font = "600 11.5px Georgia, 'Times New Roman', serif";
    ctx.letterSpacing = "0.6px";
    ctx.fillText(label, x + vwid + 6, y + h / 2 + 0.5);
    ctx.letterSpacing = "0px";
    // pin
    ctx.fillStyle = "#e7c46a";
    ctx.beginPath(); ctx.moveTo(it.sx - 4, y + h); ctx.lineTo(it.sx + 4, y + h); ctx.lineTo(it.sx, y + h + 5); ctx.fill();
  }

  // municipality markers and names when zoomed in
  if (px > 5) {
    const list = Object.entries(munis).sort((a, b) => b[1].pop - a[1].pop);
    for (const [id, m] of list) {
      const [sx, sy] = toScreen(...hexXY(...m.seat));
      if (sx < -60 || sx > vw + 60 || sy < -30 || sy > vh + 30) continue;
      const isCap = regions[m.nuts3].capital === id;
      ctx.fillStyle = "#f6efd9"; ctx.strokeStyle = "#1a1f24"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx, sy, isCap ? 3.5 : 2.6, 0, 7); ctx.fill(); ctx.stroke();
      if (px < 9 && m.pop < 60000) continue;
      if (isCap) continue; // capital name is in the badge
      ctx.font = `600 ${px > 14 ? 12 : 10.5}px Inter, system-ui, sans-serif`;
      const w = ctx.measureText(m.name).width;
      const rect = { x: sx - w / 2 - 2, y: sy + 4, w: w + 4, h: 14 };
      if (hit(rect)) continue;
      placed.push(rect);
      ctx.lineWidth = 3; ctx.strokeStyle = "rgba(10,14,18,0.8)"; ctx.lineJoin = "round";
      ctx.strokeText(m.name, sx - w / 2, sy + 11);
      ctx.fillStyle = "#f4eedc"; ctx.fillText(m.name, sx - w / 2, sy + 11);
      if (lens && px > 13) {
        const v = mapValue(lens, "muni", id);
        if (v) {
          const s = fmtPick(lens, v);
          ctx.font = "500 10px Inter, system-ui, sans-serif";
          const w2 = ctx.measureText(s).width;
          ctx.strokeText(s, sx - w2 / 2, sy + 24); ctx.fillStyle = "#d9d2bd"; ctx.fillText(s, sx - w2 / 2, sy + 24);
        }
      }
    }
  }
}
function luminance(c) {
  const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}

// ---------------------------------------------------------------- minimap ----
const mini = $("#minimap");
const mctx = mini.getContext("2d");
let miniBase = null, miniScale = 1, miniOff = [0, 0];
function buildMinimap() {
  const w = mini.clientWidth, h = mini.clientHeight;
  if (!w || !h || !hexes) { miniBase = null; return; }
  const d = window.devicePixelRatio || 1;
  mini.width = w * d; mini.height = h * d;
  miniScale = Math.min(w / (world.maxx - world.minx), h / (world.maxy - world.miny));
  miniOff = [(w - (world.maxx - world.minx) * miniScale) / 2, (h - (world.maxy - world.miny) * miniScale) / 2];
  miniBase = document.createElement("canvas");
  miniBase.width = mini.width; miniBase.height = mini.height;
  const c = miniBase.getContext("2d");
  c.scale(d, d);
  c.fillStyle = "#0f2c40"; c.fillRect(0, 0, w, h);
  const cols = lensColor || terrainColor;
  const r = HEX * miniScale * 1.05;
  hexes.forEach((hh, i) => {
    if (!hh.m && hh.t !== "foreign") return;
    c.fillStyle = cols[i];
    const x = (hh.x - world.minx) * miniScale + miniOff[0], y = (hh.y - world.miny) * miniScale + miniOff[1];
    c.fillRect(x - r, y - r, r * 2, r * 2);
  });
}
function drawMinimapView() {
  if (!miniBase) return;
  const d = window.devicePixelRatio || 1;
  mctx.setTransform(1, 0, 0, 1, 0, 0);
  mctx.drawImage(miniBase, 0, 0);
  mctx.setTransform(d, 0, 0, d, 0, 0);
  const [ax, ay] = toWorld(0, 0), [bx, by] = toWorld(vw, vh);
  const f = (x, y) => [(x - world.minx) * miniScale + miniOff[0], (y - world.miny) * miniScale + miniOff[1]];
  const [x, y] = f(ax, ay), [x2, y2] = f(bx, by);
  mctx.strokeStyle = "#f5e3a8"; mctx.lineWidth = 1.5;
  mctx.strokeRect(x, y, x2 - x, y2 - y);
}
mini.addEventListener("pointerdown", (e) => {
  const r = mini.getBoundingClientRect();
  const x = (e.clientX - r.left - miniOff[0]) / miniScale + world.minx;
  const y = (e.clientY - r.top - miniOff[1]) / miniScale + world.miny;
  flyTo(x, y, cam.s);
});

// ---------------------------------------------------------------- camera ----
function fitAll(anim = true) {
  if (vw <= 0 || vh <= 0) return;
  // narrow screens frame the mainland; the islands are a pan away
  const narrow = vw < 700;
  const E = narrow ? world.main : world;
  const pad = narrow ? 12 : 40;
  const bottomUI = 150;
  const topUI = narrow ? 44 + 70 : 44; // phones: the legend strip sits under the top bar
  const panelW = state.sel && !narrow ? Math.min(400, vw * 0.4) : 0;
  const s = clampS(Math.max(0.05, Math.min((vw - panelW - pad * 2) / (E.maxx - E.minx), (vh - topUI - bottomUI - pad) / (E.maxy - E.miny))));
  const cx = (E.minx + E.maxx) / 2 + panelW / 2 / s, cy = (E.miny + E.maxy) / 2 + (bottomUI - topUI) / 2 / s;
  anim ? flyTo(cx, cy, s) : Object.assign(cam, { x: cx, y: cy, s });
  requestDraw();
}
function fitEntity(sel, animate = true) {
  if (vw <= 0 || vh <= 0) return;
  const hs = hexes.filter((h) => h.m && (sel.type === "region" ? h.reg === sel.id : h.m === sel.id));
  const xs = hs.map((h) => h.x), ys = hs.map((h) => h.y);
  const minx = Math.min(...xs) - HEX * 3, maxx = Math.max(...xs) + HEX * 3;
  const miny = Math.min(...ys) - HEX * 3, maxy = Math.max(...ys) + HEX * 3;
  // the panel is a side drawer on wide screens and a bottom sheet on narrow ones
  const narrow = vw < 700;
  const panelW = narrow ? 0 : Math.min(400, vw * 0.92);
  const panelH = narrow ? vh * 0.62 : 0;
  let s = Math.min((vw - panelW - (narrow ? 30 : 80)) / (maxx - minx), (vh - panelH - (narrow ? 70 : 200)) / (maxy - miny));
  s = Math.min(s, sel.type === "muni" ? 9 : 6);
  s = clampS(Math.max(s, animate ? cam.s * 0.6 : 0.4));
  const tx = (minx + maxx) / 2 + panelW / 2 / s;
  const ty = (miny + maxy) / 2 + (narrow ? (panelH - 44) / 2 : 20) / s;
  if (animate) flyTo(tx, ty, s); else Object.assign(cam, { x: tx, y: ty, s });
}
let anim = null;
function flyTo(x, y, s) {
  const from = { ...cam }, t0 = performance.now(), dur = 550;
  anim = (now) => {
    let k = Math.min(1, (now - t0) / dur);
    k = 1 - Math.pow(1 - k, 3);
    cam.x = from.x + (x - from.x) * k; cam.y = from.y + (y - from.y) * k;
    cam.s = Math.exp(Math.log(from.s) + (Math.log(s) - Math.log(from.s)) * k);
    draw();
    if (k < 1 && anim) requestAnimationFrame(anim); else { anim = null; writeHash(); requestDraw(); }
  };
  requestAnimationFrame(anim);
}
function zoomAt(f, sx = vw / 2, sy = vh / 2) {
  const [wx, wy] = toWorld(sx, sy);
  const s = clampS(cam.s * f);
  userMoved = true;
  zoomingUntil = performance.now() + 180;
  cam.x = wx - (sx - vw / 2) / s; cam.y = wy - (sy - vh / 2) / s; cam.s = s;
  requestDraw(); writeHashSoon();
}
const clampS = (s) => Math.max(0.4, Math.min(20, s));

// ----------------------------------------------------------- interaction ----
const pointers = new Map();
let drag = null, pinch = null;
canvas.addEventListener("pointerdown", (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  anim = null;
  if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: 0 };
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: cam.s };
    drag = null;
  }
});
canvas.addEventListener("pointermove", (e) => {
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const rect = canvas.getBoundingClientRect();
    zoomAt(pinch.s * (d / pinch.d) / cam.s, (a[0] + b[0]) / 2 - rect.left, (a[1] + b[1]) / 2 - rect.top);
    return;
  }
  if (drag) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.moved > 3) {
      cam.x = drag.cx - dx / cam.s; cam.y = drag.cy - dy / cam.s; userMoved = true;
      canvas.classList.add("dragging");
      hidePeek();
      hideTip(); requestDraw();
    }
    return;
  }
  hoverAt(e);
});
canvas.addEventListener("pointerup", (e) => {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  canvas.classList.remove("dragging");
  if (drag && drag.moved <= 3) (e.pointerType === "mouse" ? clickAt(e) : peekAt(e));
  else if (drag) writeHash();
  drag = null;
});
canvas.addEventListener("pointerleave", () => { state.hover = null; hideTip(); requestDraw(); });
canvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX - r.left, e.clientY - r.top);
}, { passive: false });
canvas.addEventListener("dblclick", (e) => {
  const r = canvas.getBoundingClientRect();
  const [wx, wy] = toWorld(e.clientX - r.left, e.clientY - r.top);
  flyTo(wx, wy, clampS(cam.s * 2));
});

function hexAtEvent(e) {
  const r = canvas.getBoundingClientRect();
  const [wx, wy] = toWorld(e.clientX - r.left, e.clientY - r.top);
  const i = byKey.get(pixelToHex(wx, wy).join(","));
  return i == null ? null : i;
}
function badgeAt(e) {
  const r = canvas.getBoundingClientRect();
  const x = e.clientX - r.left, y = e.clientY - r.top;
  return badgeRects.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h + 5);
}
function hoverAt(e) {
  const b = badgeAt(e);
  const i = hexAtEvent(e);
  const h = i != null ? hexes[i] : null;
  if (b) {
    state.hover = null;
    showTip(e, regionTip(b.id));
    canvas.style.cursor = "pointer";
  } else if (h && h.m) {
    state.hover = i;
    showTip(e, muniTip(h.m));
    canvas.style.cursor = "pointer";
  } else {
    state.hover = null; hideTip(); canvas.style.cursor = "";
  }
  requestDraw();
}
function clickAt(e) {
  const b = badgeAt(e);
  if (b) return select({ type: "region", id: b.id }, true);
  const i = hexAtEvent(e);
  const h = i != null ? hexes[i] : null;
  if (!h || !h.m) { if (state.sel) select(null); return; }
  // first click picks the region; clicking inside the selected region picks a municipality
  const curReg = state.sel && (state.sel.type === "region" ? state.sel.id : munis[state.sel.id].nuts3);
  if (curReg === h.reg || HEX * cam.s > 9) select({ type: "muni", id: h.m }, true);
  else select({ type: "region", id: h.reg }, true);
}

function tipValueLine(level, id) {
  const lens = lensDef();
  if (!lens) {
    const p = valueAt("pop", level, id, year(), 10);
    return p ? `${t("population")}: <b>${nf(0).format(p.v)}</b>${p.y !== year() ? ` <span class="muted">(${p.y})</span>` : ""}` : "";
  }
  if (isChange()) {
    const c = changeValue(lens, level, id);
    if (!c) return `${L(lens.name)}: <span class="muted">${t("noData")}</span>`;
    return `${L(lens.name)}, ${c.y0}–${c.y}: <b>${fmtChange(lens, c.v)}</b><br><span class="muted">${fmtLens(lens.id, c.level)} (${c.y})</span>`;
  }
  const v = lensValue(lens, level, id);
  if (!v) return `${L(lens.name)}: <span class="muted">${t("noData")}</span>`;
  if (lens.party) {
    return `${t("winner")} (${v.y}): <b style="color:${PARTY[v.party]?.color}">${partyName(v.party)}</b> ${nf(1).format(v.v)} %` +
      (v.second ? `<br><span class="muted">${partyName(v.second.party)} ${nf(1).format(v.second.v)} %</span>` : "");
  }
  return `${L(lens.name)}: <b>${fmtLens(lens.id, v.v)}</b>${v.y !== year() ? ` <span class="muted">(${v.y})</span>` : ""}${v.fromRegion ? ` <span class="muted">· ${t("regionValue")}</span>` : ""}`;
}
const muniTip = (id) => `<div class="tip-title">${munis[id].name}</div><div class="muted small">${regions[munis[id].nuts3].name}</div><div>${tipValueLine("muni", id)}</div>`;
const regionTip = (id) => `<div class="tip-title">${regions[id].name}</div><div class="muted small">${t("region")} · ${regions[id].munis.length} ${t("municipalities")}</div><div>${tipValueLine("region", id)}</div>`;
// Touch: a tap shows a small card (the hover tooltip's content) with a button for the full panel.
const peek = $("#peek");
function peekAt(e) {
  const b = badgeAt(e);
  const i = hexAtEvent(e);
  const h = i != null ? hexes[i] : null;
  let html, sel;
  if (b) { html = regionTip(b.id); sel = { type: "region", id: b.id }; state.hover = null; }
  else if (h && h.m) { html = muniTip(h.m); sel = { type: "muni", id: h.m }; state.hover = i; }
  else { hidePeek(); return; }
  peek.innerHTML = html + `<button class="peek-more">${t("details")} ›</button>`;
  peek.querySelector(".peek-more").addEventListener("click", () => { hidePeek(); select(sel, true); });
  peek.hidden = false;
  // above the finger when there is room, otherwise below; kept inside the screen
  const r = peek.getBoundingClientRect();
  let x = Math.min(Math.max(8, e.clientX - r.width / 2), innerWidth - r.width - 8);
  let y = e.clientY - r.height - 18;
  if (y < 56) y = e.clientY + 18;
  y = Math.min(y, innerHeight - r.height - 8);
  peek.style.transform = `translate(${x}px, ${y}px)`;
  requestDraw();
}
function hidePeek() {
  if (peek.hidden) return;
  peek.hidden = true;
  state.hover = null;
  requestDraw();
}

const tip = $("#tip");
function showTip(e, html) {
  tip.innerHTML = html;
  tip.hidden = false;
  const r = tip.getBoundingClientRect();
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 14;
  tip.style.transform = `translate(${x}px, ${y}px)`;
}
function hideTip() { tip.hidden = true; }

window.addEventListener("keydown", (e) => {
  if (e.target.matches("input")) { if (e.key === "Escape") e.target.blur(); return; }
  const step = 80 / cam.s;
  const k = e.key;
  if (k === "ArrowLeft") { cam.x -= step; requestDraw(); }
  else if (k === "ArrowRight") { cam.x += step; requestDraw(); }
  else if (k === "ArrowUp") { cam.y -= step; requestDraw(); }
  else if (k === "ArrowDown") { cam.y += step; requestDraw(); }
  else if (k === "+" || k === "=") zoomAt(1.4);
  else if (k === "-") zoomAt(1 / 1.4);
  else if (k === "Escape") { if (!$("#sheet").hidden) closeSheet(); else if (!$("#about").hidden) closeAbout(); else select(null); }
  else if (k === "[" || k === ",") stepYear(-1);
  else if (k === "]" || k === ".") stepYear(1);
  else if (k === " ") { e.preventDefault(); togglePlay(); }
  else if (k === "/") { e.preventDefault(); $("#search").focus(); }
  else if (/^[0-9]$/.test(k)) {
    // 0 = terrain; 1-5 = lens groups (pressing again cycles through the group)
    const n = +k;
    if (n === 0) setLens("terrain");
    else if (GROUPS[n - 1]) {
      const g = GROUPS[n - 1].id;
      const ls = LENSES.filter((l) => l.group === g);
      const cur = ls.findIndex((l) => l.id === state.lens);
      setLens(cur >= 0 ? ls[(cur + 1) % ls.length].id : lastLens[g] || ls[0].id);
    }
  }
});

// ------------------------------------------------------------ selection ----
function select(sel, fly = false) {
  state.sel = sel;
  layerVer++;
  renderPanel();
  if (sel && fly) fitEntity(sel);
  if (!sel) fitAll();
  writeHash();
  requestDraw();
}

// ----------------------------------------------------------------- lens ----
function setLens(id) {
  state.lens = id;
  const lens = lensDef();
  if (lens) { state.group = lens.group; lastLens[lens.group] = id; } else state.group = null;
  snapYear();
  buildLensColors();
  buildMinimap();
  renderAll();
  writeHash();
  requestDraw();
}
function stepYear(d) {
  const st = stops();
  const i = st.indexOf(state.year);
  setYear(st[Math.max(0, Math.min(st.length - 1, (i < 0 ? st.indexOf(nearest(st, state.year)) : i) + d))]);
}
function setYear(y) {
  if (y == null || y === state.year) return;
  state.year = y;
  if (!lensDef()) renderLegend();
  buildLensColors();
  buildMinimap();
  renderAll();
  writeHashSoon();
  requestDraw();
}
let playTimer = null;
function togglePlay() {
  state.playing = !state.playing;
  if (state.playing) {
    const st = stops();
    if (state.year === st.at(-1)) setYear(st[0]);
    playTimer = setInterval(() => {
      const s2 = stops();
      if (state.year >= s2.at(-1)) return togglePlay();
      stepYear(1);
    }, 650);
  } else clearInterval(playTimer);
  renderTimeline();
}

// ------------------------------------------------------------------- UI ----
function buildUI() {
  // lens bar
  const bar = $("#lensbar");
  bar.innerHTML = `<div class="groups"></div><div class="chips"></div>`;
  const groups = bar.querySelector(".groups");
  const mk = (cls, label, n, title, onClick, data) => {
    const b = document.createElement("button");
    b.className = cls;
    Object.assign(b.dataset, data);
    b.innerHTML = (n != null ? `<span class="key">${n}</span>` : "") + label;
    b.title = title;
    b.addEventListener("click", (e) => { onClick(e); if (e.detail) b.blur(); });
    return b;
  };
  groups.append(mk("lens-btn", t("terrain"), 0, t("terrain"), () => setLens("terrain"), { lens: "terrain" }));
  GROUPS.forEach((g, i) => groups.append(mk("lens-btn group-btn", L(g.name), i + 1, L(g.name), () => {
    const ls = LENSES.filter((l) => l.group === g.id);
    if (state.group === g.id && lensDef()?.group === g.id) return;
    setLens(lastLens[g.id] || ls[0].id);
  }, { group: g.id })));

  const slider = $("#year");
  if (!slider.dataset.ready) {
    slider.dataset.ready = 1;
    slider.addEventListener("input", () => setYear(stops()[+slider.value]));
  }
  if (!bar.dataset.ready) {
    bar.dataset.ready = 1;
    $("#play").addEventListener("click", togglePlay);
    $("#zin").addEventListener("click", () => zoomAt(1.5));
    $("#zout").addEventListener("click", () => zoomAt(1 / 1.5));
    $("#zfit").addEventListener("click", () => { select(null); });
    $("#saveimg").addEventListener("click", saveImage);
    $("#langbtn").addEventListener("click", () => {
      state.lang = state.lang === "pt" ? "en" : "pt";
      localStorage.setItem("pciv-lang", state.lang);
      applyLang(); buildUI(); renderAll(); requestDraw(); writeHash();
    });
    $("#aboutbtn").addEventListener("click", openAbout);
    $("#tablebtn").addEventListener("click", openTable);
    $("#sheet").addEventListener("click", (e) => { if (e.target.id === "sheet" || e.target.closest("#sheet .close")) closeSheet(); });
    $("#about").addEventListener("click", (e) => { if (e.target.id === "about" || e.target.closest(".close")) closeAbout(); });
  }
  setupSearch();
  buildMinimap();
}
function applyLang() {
  document.documentElement.lang = state.lang === "pt" ? "pt-PT" : "en";
  document.title = t("title");
  $("#langbtn").textContent = t("lang");
  $("#langbtn").title = t("langTitle");
  $("#search").placeholder = t("search");
  $("#loading .msg").textContent = t("loading");
  $("#zin").title = t("zoomIn"); $("#zout").title = t("zoomOut"); $("#zfit").title = t("reset");
  $("#saveimg").title = t("saveImage"); $("#saveimg").setAttribute("aria-label", t("saveImage"));
  $("#aboutbtn").title = t("about");
  $("#tablebtn").title = t("table");
  $("#tablebtn").setAttribute("aria-label", t("table"));
  $("#hint").textContent = t("hint");
  $("#installbtn").textContent = t("install");
  $("#installbtn").title = t("installTitle");
}
function openAbout() {
  $("#about .body").innerHTML = t("aboutHtml") + sourcesHtml();
  $("#about").hidden = false;
}
function closeAbout() { $("#about").hidden = true; }
function sourcesHtml() {
  const rows = Object.entries(S.sources).map(([c, s]) =>
    `<li><a href="https://www.ine.pt/xurl/indx/${c}" target="_blank" rel="noopener">${c}</a> — ${s.name.split(";")[0]} <span class="muted">(${s.updated})</span></li>`);
  return `<h3>${state.lang === "pt" ? "Séries do INE usadas" : "INE series used"}</h3><ul class="sources">${rows.join("")}</ul>`;
}

function renderAll() {
  hidePeek();
  renderTopbar();
  renderLensbar();
  renderTimeline();
  renderLegend();
  renderPanel();
}

const ICONS = {
  pop: '<path d="M8 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-5 7c0-3 2.2-5 5-5s5 2 5 5H3Z"/>',
  gdp: '<path d="M2 14h12v-1.5H2V14Zm1-3h2V7H3v4Zm4 0h2V4H7v7Zm4 0h2V2h-2v9Z"/>',
  gdppc: '<circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9.8 5.6a2.6 2.6 0 1 0 0 4.8M5 7.3h3.6M5 8.8h3.6" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  earn: '<path d="M2 5h12v8H2V5Zm4-2h4v2H6V3Zm2 4.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"/>',
  higher: '<path d="M8 2 1 5.5 8 9l5.5-2.8V10H15V5.5L8 2Zm-4 6.2V11c0 1.2 1.8 2.2 4 2.2s4-1 4-2.2V8.2L8 10.2 4 8.2Z"/>',
  ageing: '<path d="M4 2h8v1.5c0 2-1.6 3.2-2.6 4.5C10.4 9.3 12 10.5 12 12.5V14H4v-1.5c0-2 1.6-3.2 2.6-4.5C5.6 6.7 4 5.5 4 3.5V2Z"/>',
  house: '<path d="M8 2 1.5 7.5h2V14h3.5v-4h2v4h3.5V7.5h2L8 2Z"/>',
  nights: '<path d="M5 4V2.5h6V4h2.5v9.5h-11V4H5Zm1.5 0h3V3.5h-3V4Z"/>',
  doctors: '<path d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4V2Z"/>',
};
function renderTopbar() {
  const y = year();
  const r = (v) => (v && state.real ? { ...v, v: deflate(v.v, v.y) } : v); // euros in 2025 prices
  const items = [
    ["pop", t("population"), valueAt("pop", "pt", null, y, 10), (v) => compact(v)],
    ["gdp", state.lang === "pt" ? "PIB" : "GDP", r(valueAt("gdp", "pt", null, y, 1)), (v) => (state.lang === "pt" ? nf(1).format(v / 1000) + " mil M€" : "€" + nf(1).format(v / 1000) + "bn")],
    ["gdppc", L(lensById("gdppc").name), r(valueAt("gdppc", "pt", null, y, 1)), (v) => eur(v * 1000)],
    ["earn", L(lensById("earn").name), r(valueAt("earn", "pt", null, y, 1)), (v) => eur(v)],
    ["higher", L(lensById("higher").name), valueAt("higher", "pt", null, y, 10), (v) => nf(1).format(v) + " %"],
    ["ageing", L(lensById("ageing").name), valueAt("ageing", "pt", null, y, 10), (v) => nf(0).format(v)],
    ["doctors", L(lensById("doctors").name), valueAt("doctors", "pt", null, y, 1), (v) => nf(1).format(v) + "‰"],
    ["house", L(lensById("house").name), r(valueAt("house", "pt", null, y, 0)), (v) => eur(v) + "/m²"],
    ["nights", state.lang === "pt" ? "Hóspedes" : "Tourist guests", valueAt("guests", "pt", null, y, 0), (v) => compact(v)],
  ];
  $("#res").innerHTML = items.map(([k, label, val, f]) => `
    <div class="res ${val ? "" : "empty"}" title="${label}${val && val.y !== y ? ` (${val.y})` : ""}">
      <svg viewBox="0 0 16 16" class="ico ico-${k}" aria-hidden="true">${ICONS[k]}</svg>
      <span class="v">${val ? f(val.v) : "—"}</span>${val && val.y !== y ? `<span class="yr">${val.y}</span>` : ""}
      <span class="sr">${label}</span>
    </div>`).join("");
  $("#brand .name").textContent = t("country");
}
function renderLensbar() {
  const lens = lensDef();
  document.querySelectorAll("#lensbar .groups .lens-btn").forEach((b) =>
    b.classList.toggle("on", b.dataset.lens === state.lens || (!!lens && b.dataset.group === lens.group)));
  const chips = $("#lensbar .chips");
  const g = lens?.group;
  // the chip row keeps its height on the terrain view, so the bar never jumps under the pointer
  chips.innerHTML = g ? LENSES.filter((l) => l.group === g).map((l) =>
    `<button class="chip ${l.id === state.lens ? "on" : ""}" data-lens="${l.id}" title="${L(l.name)}" aria-pressed="${l.id === state.lens}">${L(l.tab)}</button>`).join("")
    : `<span class="hint">${t("pickTheme")}</span>`;
  chips.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => setLens(c.dataset.lens)));
  document.querySelectorAll("#lensbar .groups .lens-btn").forEach((b) => b.setAttribute("aria-pressed", b.classList.contains("on")));
}
function renderTimeline() {
  const y = year();
  const lens = lensDef();
  const st = stops();
  const slider = $("#year");
  slider.max = Math.max(0, st.length - 1);
  slider.value = Math.max(0, st.indexOf(y));
  slider.disabled = st.length < 2;
  $("#yearlabel").textContent = yearLabel(y);
  let note = "";
  if (lens?.school) note = state.lang === "pt" ? "Ano letivo" : "School year";
  else if (CENSUS_SET.has(y) && (!lens || lens.gap >= 10)) note = t("census") + " " + y;
  if (lens && st.length) note = (note ? note + " · " : "") + `${yearLabel(st[0])}–${yearLabel(st.at(-1))}`;
  $("#yearnote").textContent = note;
  $("#play").innerHTML = state.playing
    ? '<svg viewBox="0 0 16 16"><path d="M4 3h3v10H4zM9 3h3v10H9z"/></svg>'
    : '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></svg>';
  $("#play").title = state.playing ? t("pause") : t("play");
  // ticks: every stop, labelled at the ends and at round intervals
  const key = (lens?.id || "terrain") + state.lang;
  const ticks = $("#ticks");
  if (ticks.dataset.key !== key) {
    ticks.dataset.key = key;
    const n = st.length;
    const every = n > 40 ? 10 : n > 16 ? 5 : n > 8 ? 2 : 1;
    let lastLabel = -1e9;
    ticks.innerHTML = st.map((yy, i) => {
      const pos = n > 1 ? (i / (n - 1)) * 100 : 50;
      const isEnd = i === 0 || i === n - 1;
      const censusLens = !lens || lens.gap >= 10;
      const label = (isEnd || yy % every === 0 || (censusLens && CENSUS_SET.has(yy) && n <= 20)) && pos - lastLabel > 9 && (i === n - 1 || 100 - pos > 9);
      if (label) lastLabel = pos;
      return `<span class="tick ${CENSUS_SET.has(yy) ? "census" : ""}" style="left:${pos}%">${label || i === n - 1 ? yearLabel(yy) : ""}</span>`;
    }).join("");
  }
}
function tickFmt(lens, v) {
  if (lens.fmt === "eur") return v >= 10000 ? nf(0).format(v / 1000) + (state.lang === "pt" ? " mil" : "k") : nf(0).format(v);
  if (lens.fmt === "d2") return nf(2).format(v);
  return nf(v < 10 ? 1 : 0).format(v);
}
function renderLegend() {
  const lens = lensDef();
  const el = $("#legend");
  if (!lens) {
    el.innerHTML = `${legendHead(t("terrain"), "")}<div class="lg-terrain lg-extra lg-key">${[
      ...Object.values(LC).map((v) => [v.c, v]),
      [TERRAIN.mountain, { pt: "Montanha", en: "Mountains" }],
      [TERRAIN.town, { pt: "Vila", en: "Town" }], [TERRAIN.city, { pt: "Cidade", en: "City" }], [TERRAIN.metro, { pt: "Metrópole", en: "Metropolis" }],
    ].map(([c, n]) => `<span><i style="background:${c}"></i>${L(n)}</span>`).join("")}</div>
      <div class="lg-desc lg-extra">${t("urbanNote")} ${t("resNote")}</div>
      ${NET ? `<div class="lg-net">
        <button class="net-toggle" data-net="roads" aria-pressed="${state.net.roads}"><i class="sym road"></i>${t("roads")}</button>
        <button class="net-toggle" data-net="rail" aria-pressed="${state.net.rail}"><i class="sym rail"></i>${t("rail")}</button>
        <button class="net-toggle" data-net="res" aria-pressed="${state.net.res}"><img class="sym res" src="${resIconURL("vine")}" alt="">${t("resources")}</button>
      </div>
      <div class="lg-res lg-extra lg-key">${RESOURCES.map((r) => `<span><img src="${resIconURL(r)}" alt="">${t("res_" + r)}</span>`).join("")}
      </div><div class="lg-credit lg-extra">${t("netNote")} ${t("osmCredit")}</div>` : ""}`;
    el.querySelectorAll(".net-toggle").forEach((b) => b.addEventListener("click", () => setNet(b.dataset.net, !state.net[b.dataset.net])));
    wireLegend(el);
    return;
  }
  if (lens.party) {
    const seen = new Set();
    for (const id in munis) { const w = lensValue(lens, "muni", id); if (w) seen.add(w.party); }
    const yv = lensValue(lens, "pt", null)?.y ?? year();
    el.innerHTML = `${legendHead(L(lens.name), String(yv))}
      <div class="lg-parties">${(S.blocs || []).filter((b) => seen.has(b)).map((b) =>
        `<span><i style="background:${PARTY[b].color}"></i>${partyName(b)}</span>`).join("")}</div>
      <div class="lg-desc lg-extra">${L(lens.desc)}</div>`;
    wireLegend(el);
    return;
  }
  const { b, colors } = breaks(lens);
  const chg = isChange();
  const base = changeBase();
  const f = (v) => (chg ? fmtChange(lens, v, false) : tickFmt(lens, v));
  const earlier = stops().filter((v) => v < year());
  const unit = chg
    ? `${isRate(lens) ? t("pp") : "%"} · ${yearLabel(base)}–${yearLabel(year())}`
    : `${L(lens.unit)}${useReal(lens) ? ` · ${t("prices2025")}` : lens.perYear ? ` · ${lensValue(lens, "pt", null)?.y ?? year()}` : ""}`;
  el.innerHTML = `
    ${legendHead(L(lens.name), unit)}
    <div class="lg-mode" role="group">
      <button data-mode="level" aria-pressed="${!chg}">${t("values")}</button>
      <button data-mode="change" aria-pressed="${chg}" ${earlier.length ? "" : "disabled"}>${t("change")}</button>
      ${chg ? `<label class="lg-base">${t("since")} <select>${earlier.map((y) => `<option value="${y}" ${y === base ? "selected" : ""}>${yearLabel(y)}</option>`).join("")}</select></label>` : ""}
    </div>
    ${isEur(lens) ? `<div class="lg-mode lg-prices" role="group">
      <button data-real="0" aria-pressed="${!state.real}">${t("nominal")}</button>
      <button data-real="1" aria-pressed="${state.real}">${t("real")}</button>
    </div>` : ""}
    <div class="lg-ramp" role="img" aria-label="${L(lens.name)}: ${b.map(f).join(", ")}">${colors.map((c) => `<i style="background:${c}"></i>`).join("")}</div>
    <div class="lg-ticks" aria-hidden="true">${b.map((v) => `<span>${f(v)}</span>`).join("")}</div>
    ${chg && ["pop", "ageing"].includes(lens.id) && base < 2021 && year() >= 2021 ? `<div class="lg-warn">${t("breakTip")}</div>` : ""}
    <div class="lg-desc lg-extra">${chg ? t("changeNote") + " " : ""}${useReal(lens) ? t("realNote") + " " : ""}${L(lens.desc)}</div>`;
  el.querySelectorAll(".lg-mode button[data-mode]").forEach((btn) => btn.addEventListener("click", () => setChange(btn.dataset.mode === "change")));
  el.querySelectorAll(".lg-prices button").forEach((btn) => btn.addEventListener("click", () => setReal(btn.dataset.real === "1")));
  el.querySelector(".lg-base select")?.addEventListener("change", (e) => setChange(true, +e.target.value));
  wireLegend(el);
}
// On phones the legend is a compact strip (name, unit, ramp, breaks); the "i" button
// shows the description, the terrain key and the credits.
let legendOpen = false;
const resURLs = {};
function resIconURL(r) {
  if (!RES_ICONS) RES_ICONS = makeResourceIcons(48);
  return (resURLs[r] ||= RES_ICONS[r].toDataURL());
}
function legendHead(title, unit) {
  return `<div class="lg-title"><span class="lg-name">${title}${unit ? ` <span class="muted">· ${unit}</span>` : ""}</span>
    <button class="lg-more" aria-expanded="${legendOpen}" title="${t("legendMore")}" aria-label="${t("legendMore")}">i</button></div>`;
}
function wireLegend(el) {
  el.classList.toggle("open", legendOpen);
  el.classList.toggle("has-key", !!el.querySelector(".lg-key")); // keys fold away on every screen
  el.querySelector(".lg-more").addEventListener("click", () => {
    legendOpen = !legendOpen;
    el.classList.toggle("open", legendOpen);
    el.querySelector(".lg-more").setAttribute("aria-expanded", legendOpen);
  });
}

// ---------------------------------------------------------------- panel ----
function rankOf(lens, level, id, y = year()) {
  if (lens.party) return null;
  const ids = Object.keys(level === "muni" ? munis : regions);
  const vals = ids.map((i) => [i, lensValue(lens, level, i, y)]).filter(([, v]) => v);
  const me = vals.find(([i]) => i === id);
  if (!me) return null;
  const higher = vals.filter(([, v]) => v.v > me[1].v).length;
  return { rank: higher + 1, of: vals.length };
}
function popRank(level, id, y) {
  const ids = Object.keys(level === "muni" ? munis : regions);
  const vals = ids.map((i) => [i, valueAt("pop", level, i, y, 10)]).filter(([, v]) => v);
  const me = vals.find(([i]) => i === id);
  if (!me) return null;
  return { rank: vals.filter(([, v]) => v.v > me[1].v).length + 1, of: vals.length };
}

function renderPanel() {
  const panel = $("#panel");
  const sel = state.sel;
  if (!sel) { panel.classList.remove("open"); panel.innerHTML = ""; return; }
  panel.classList.add("open");
  const level = sel.type;
  const id = sel.id;
  const ent = level === "region" ? regions[id] : munis[id];
  const y = year();
  const pop = valueAt("pop", level, id, y, 10);
  // growth over roughly ten years
  let growth = "";
  if (pop) {
    const prev = valueAt("pop", level, id, pop.y - 10, 10);
    if (prev && prev.y < pop.y) {
      const g = (pop.v / prev.v - 1) * 100;
      growth = `<span class="${g >= 0 ? "up" : "down"}">${g >= 0 ? "▲" : "▼"} ${nf(1).format(Math.abs(g))} %</span> ${t("since")} ${prev.y}`;
      // INE's estimates switched to administrative sources in 2021
      if (prev.y < 2021 && pop.y >= 2021) growth += ` <span class="brk" title="${t("breakTip")}">${t("break")}</span>`;
    }
  }
  const pr = popRank(level, id, y);
  const capId = level === "region" ? ent.capital : null;
  const sub = level === "region"
    ? `${ent.munis.length} ${t("municipalities")} · ${t("capital")}: <a href="#" data-muni="${capId}">${munis[capId].name}</a>`
    : `<a href="#" data-region="${ent.nuts3}">${regions[ent.nuts3].name}</a>${regions[ent.nuts3].capital === id ? ` · ${t("capital")}` : ""}${id === "1106" ? ` · ★ ${t("nationalCapital")}` : ""}`;

  const card = (lens) => {
    const v = lensValue(lens, level, id);
    const rk = v ? rankOf(lens, lens.regionOnly && level === "muni" ? "region" : level, lens.regionOnly && level === "muni" ? ent.nuts3 : id) : null;
    return `<button class="card ${state.lens === lens.id ? "on" : ""}" data-lens="${lens.id}">
      <span class="c-name">${L(lens.tab || lens.name)}</span>
      <span class="c-val">${v ? (lens.party ? fmtPick(lens, v) : fmtLens(lens.id, v.v)) : `<span class="muted">${t("noData")}</span>`}</span>
      <span class="c-meta">${rk ? `#${rk.rank} ${t("rankOf")} ${rk.of}` : ""}${v && (v.y !== y || lens.school) ? ` · ${yearLabel(v.y, lens)}` : ""}${v?.fromRegion ? ` · ${t("regionValue")}` : ""}</span>
    </button>`;
  };
  const cards = GROUPS.map((g) => `<div class="c-group">${L(g.name)}</div>` + LENSES.filter((l) => l.group === g.id).map(card).join("")).join("");

  panel.innerHTML = `
    <button class="close" title="${t("close")}" aria-label="${t("close")}">✕</button>
    <div class="p-kind">${level === "region" ? t("region") : t("muni")}</div>
    <h1 class="p-name">${id === "1106" ? "★ " : ""}${ent.name}</h1>
    <button class="p-compare">${t("compare")} ›</button>
    <div class="p-sub">${sub}</div>
    <div class="hero">
      <div>
        <div class="h-label">${t("population")}${pop && pop.y !== y ? ` · ${pop.y}` : pop ? ` · ${pop.y}` : ""}</div>
        <div class="h-val">${pop ? nf(0).format(pop.v) : "—"}</div>
        <div class="h-growth">${growth}</div>
      </div>
      ${pr ? `<div class="rank-badge"><b>#${pr.rank}</b><span>${t("rankOf")} ${pr.of}</span></div>` : ""}
    </div>
    <div class="cards">${cards}</div>
    <section>
      <h3>${t("trend")} · ${L((lensDef() || LENSES[0]).name)}</h3>
      <div id="trend"></div>
    </section>
    <section>
      <h3>${t("generations")}</h3>
      <div id="ages"></div>
    </section>
    <section>
      <h3>${t("origins")}</h3>
      <div id="origins"></div>
    </section>
    ${level === "region" ? `<section><h3>${t("districts")}</h3><div id="mlist"></div></section>` : ""}
  `;
  panel.querySelector(".close").addEventListener("click", () => select(null));
  panel.querySelector(".p-compare").addEventListener("click", () => openCompare((level === "region" ? "r:" : "m:") + id));
  panel.querySelectorAll(".card").forEach((c) => c.addEventListener("click", () => setLens(c.dataset.lens)));
  panel.querySelectorAll("[data-muni]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); select({ type: "muni", id: a.dataset.muni }, true); }));
  panel.querySelectorAll("[data-region]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); select({ type: "region", id: a.dataset.region }, true); }));
  renderTrend(level, id);
  renderAges(level, id);
  renderOrigins(level, id);
  if (level === "region") renderMuniList(id);
}

function renderPartyTrend(level, id) {
  const el = $("#trend");
  const blocs = ["AD", "PS", "CH", "IL"].filter((b) => S.indicators[`vote_${b}`]);
  const series = blocs.map((b) => ({
    b, pts: S.indicators[`vote_${b}`].years.map((yy) => {
      const r = valueAt(`vote_${b}`, level, id, yy, 0);
      return r && r.y === yy ? [yy, r.v] : null;
    }).filter(Boolean),
  })).filter((s2) => s2.pts.length);
  if (!series.length) { el.innerHTML = `<div class="muted small">${t("noData")}</div>`; return; }
  const all = series.flatMap((s2) => s2.pts);
  const W_ = 330, H_ = 130, ml = 34, mr = 46, mt = 10, mb = 20;
  const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
  const y1 = Math.ceil(Math.max(...all.map((p) => p[1])) / 10) * 10;
  const X = (v) => ml + ((v - x0) / Math.max(1, x1 - x0)) * (W_ - ml - mr);
  const Y = (v) => mt + (1 - v / y1) * (H_ - mt - mb);
  const line = (p) => p.map((d, i) => `${i ? "L" : "M"}${X(d[0]).toFixed(1)},${Y(d[1]).toFixed(1)}`).join("");
  el.innerHTML = `<svg viewBox="0 0 ${W_} ${H_}" class="trend" role="img">
    ${[0, y1 / 2, y1].map((v) => `<line x1="${ml}" x2="${W_ - mr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${ml - 6}" y="${Y(v) + 3}" class="ax" text-anchor="end">${nf(0).format(v)}%</text>`).join("")}
    ${[...new Set(all.map((p) => p[0]))].map((yy) => `<text x="${X(yy)}" y="${H_ - 4}" class="ax" text-anchor="middle">${yy}</text>`).join("")}
    ${series.map((s2) => `<path d="${line(s2.pts)}" fill="none" stroke="${PARTY[s2.b].color}" stroke-width="2"/>` +
      s2.pts.map((d) => `<circle cx="${X(d[0])}" cy="${Y(d[1])}" r="3" fill="${PARTY[s2.b].color}" stroke="var(--panel)" stroke-width="2"/>`).join("") +
      `<text x="${X(s2.pts.at(-1)[0]) + 7}" y="${Y(s2.pts.at(-1)[1]) + 3}" class="ax" style="fill:var(--ink-2)">${partyName(s2.b)}</text>`).join("")}
  </svg>
  <div class="t-legend">${series.map((s2) => `<span><i class="sw-me" style="border-top-color:${PARTY[s2.b].color}"></i>${partyName(s2.b)}</span>`).join("")}</div>`;
}

function renderTrend(level, id) {
  const lens = lensDef() || LENSES[0];
  if (lens.party) return renderPartyTrend(level, id);
  const el = $("#trend");
  const I = S.indicators[lens.ind];
  const useLevel = lens.regionOnly && level === "muni" ? "region" : level;
  const useId = useLevel === "region" && level === "muni" ? munis[id].nuts3 : id;
  const isPop = lens.id === "pop";
  const pts = (lv, i) => I.years.map((yy) => {
    if (isPop) { const v = valueAt("pop", lv, i, yy, 0); return v && v.y === yy ? [yy, v.v] : null; }
    const v = lensValue(lens, lv, i, yy);
    return v && v.y === yy ? [yy, v.v] : null;
  }).filter(Boolean);
  const me = pts(useLevel, useId);
  // population counts are on a different scale from the national total: show one series
  const pt = isPop ? [] : pts("pt", null);
  if (!me.length) { el.innerHTML = `<div class="muted small">${t("noData")}</div>`; return; }
  const all = [...me, ...pt];
  const W_ = 330, H_ = 130, ml = 44, mr = 12, mt = 10, mb = 20;
  const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
  let y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
  if (y0 > 0 && y0 < (y1 - y0) * 1.2) y0 = 0;
  const pad = (y1 - y0) * 0.08 || 1; y1 += pad; if (y0 !== 0) y0 -= pad;
  const X = (v) => ml + ((v - x0) / Math.max(1, x1 - x0)) * (W_ - ml - mr);
  const Y = (v) => mt + (1 - (v - y0) / (y1 - y0)) * (H_ - mt - mb);
  const line = (p) => p.map((d, i) => `${i ? "L" : "M"}${X(d[0]).toFixed(1)},${Y(d[1]).toFixed(1)}`).join("");
  const ticks = [0, 0.5, 1].map((k) => y0 + (y1 - y0) * k);
  const fmt = (v) => (isPop ? compact(v) : fmtLens(lens.id, v).replace(" " + t("perKm2"), ""));
  const sy = year();
  const entName = useLevel === "region" && level === "muni" ? regions[useId].name : (level === "region" ? regions[id].name : munis[id].name);
  el.innerHTML = `
    <svg viewBox="0 0 ${W_} ${H_}" class="trend" role="img">
      ${ticks.map((v) => `<line x1="${ml}" x2="${W_ - mr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${ml - 6}" y="${Y(v) + 3}" class="ax" text-anchor="end">${fmt(v)}</text>`).join("")}
      <text x="${ml}" y="${H_ - 4}" class="ax">${x0}</text><text x="${W_ - mr}" y="${H_ - 4}" class="ax" text-anchor="end">${x1}</text>
      ${sy >= x0 && sy <= x1 ? `<line x1="${X(sy)}" x2="${X(sy)}" y1="${mt}" y2="${H_ - mb}" class="now"/>` : ""}
      ${pt.length ? `<path d="${line(pt)}" class="l-pt"/>` : ""}
      <path d="${line(me)}" class="l-me"/>
      ${me.length < 20 ? me.map((d) => `<circle cx="${X(d[0])}" cy="${Y(d[1])}" r="2.5" class="d-me"/>`).join("") : ""}
      <line class="xh" y1="${mt}" y2="${H_ - mb}" visibility="hidden"/>
      <rect x="${ml}" y="0" width="${W_ - ml - mr}" height="${H_}" fill="transparent" class="hit"/>
    </svg>
    <div class="t-legend"><span><i class="sw-me"></i>${entName}</span>${pt.length ? `<span><i class="sw-pt"></i>${t("portugal")}</span>` : ""}${isPop ? `<span class="muted">${t("population")}</span>` : ""}</div>`;
  const svg = el.querySelector("svg");
  const xh = svg.querySelector(".xh");
  svg.querySelector(".hit").addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W_;
    const near = me.reduce((a, b) => (Math.abs(X(b[0]) - vx) < Math.abs(X(a[0]) - vx) ? b : a));
    const p2 = pt.find((p) => p[0] === near[0]);
    xh.setAttribute("x1", X(near[0])); xh.setAttribute("x2", X(near[0])); xh.setAttribute("visibility", "visible");
    showTip(e, `<div class="tip-title">${near[0]}</div><div><i class="sw-me"></i> ${entName}: <b>${isPop ? nf(0).format(near[1]) : fmtLens(lens.id, near[1])}</b></div>${p2 ? `<div><i class="sw-pt"></i> ${t("portugal")}: <b>${fmtLens(lens.id, p2[1])}</b></div>` : ""}`);
  });
  svg.querySelector(".hit").addEventListener("pointerleave", () => { xh.setAttribute("visibility", "hidden"); hideTip(); });
  svg.querySelector(".hit").addEventListener("click", (e) => {
    const r = svg.getBoundingClientRect();
    const vx = ((e.clientX - r.left) / r.width) * W_;
    const near = me.reduce((a, b) => (Math.abs(X(b[0]) - vx) < Math.abs(X(a[0]) - vx) ? b : a));
    if (stops().includes(near[0])) setYear(near[0]);
  });
}

function renderAges(level, id) {
  const A = S.ages;
  if (!A) { $("#ages").innerHTML = `<div class="muted small">…</div>`; loadExtras(); return; }
  const arr = level === "pt" ? A.pt : A[level][id];
  const y = year();
  let idx = -1;
  for (let i = A.years.length - 1; i >= 0; i--) if (A.years[i] <= y && y - A.years[i] <= 10 && arr?.[i]) { idx = i; break; }
  const el = $("#ages");
  if (idx < 0) { el.innerHTML = `<div class="muted small">${t("noData")}</div>`; return; }
  const v = arr[idx], tot = v.reduce((a, b) => a + b, 0);
  const cols = ["#9ec5f4", "#6da7ec", "#3987e5", "#2a78d6", "#1c5cab", "#184f95"];
  const names = t("ages");
  el.innerHTML = `
    <div class="agebar">${v.map((n, i) => `<i style="flex:${n};background:${cols[i]}" title="${names[i]}: ${nf(1).format((n / tot) * 100)} %"></i>`).join("")}</div>
    <div class="agelab">${v.map((n, i) => `<span><b>${nf(0).format((n / tot) * 100)}%</b>${names[i]}</span>`).join("")}</div>
    <div class="muted small">${A.years[idx] <= 2001 ? t("census") : t("estimate")} · ${A.years[idx]}</div>`;
}

let regionNames = null;
function countryName(code) {
  try {
    if (!regionNames || regionNames.lang !== state.lang) {
      regionNames = new Intl.DisplayNames([state.lang === "pt" ? "pt-PT" : "en"], { type: "region" });
      regionNames.lang = state.lang;
    }
    if (/^[A-Z]{2}$/.test(code)) return regionNames.of(code);
  } catch (e) { /* fall back to INE's label */ }
  return S.origins.names[code] || code;
}
function renderOrigins(level, id) {
  const O = S.origins;
  if (!O) { $("#origins").innerHTML = `<div class="muted small">…</div>`; loadExtras(); return; }
  const el = $("#origins");
  const arr = O[level]?.[id];
  const y = year();
  let idx = -1;
  if (arr) for (let i = O.years.length - 1; i >= 0; i--) if (arr[i] && (O.years[i] <= y || idx < 0)) { idx = i; if (O.years[i] <= y) break; }
  if (idx < 0) { el.innerHTML = `<div class="muted small">${t("noData")}</div>`; return; }
  const oy = O.years[idx];
  const total = valueAt("guests", level, id, oy, 0)?.v;
  const list = arr[idx];
  const max = list[0][1];
  el.innerHTML = list.map(([c, v]) => `
    <div class="orow">
      <span class="o-name">${countryName(c)}</span>
      <span class="m-bar"><i style="width:${(v / max) * 100}%"></i></span>
      <span class="m-val">${compact(v)}${total ? ` <span class="muted">${nf(0).format((v / total) * 100)}%</span>` : ""}</span>
    </div>`).join("") + `<div class="muted small">${t("originsNote")} · ${oy}</div>`;
}

function renderMuniList(regId) {
  const lens = lensDef();
  const list = regions[regId].munis.map((m) => ({
    id: m, name: munis[m].name, pop: valueAt("pop", "muni", m, year(), 10)?.v ?? 0,
    lv: lens ? mapValue(lens, "muni", m) : null,
  })).sort((a, b) => b.pop - a.pop);
  const max = Math.max(...list.map((d) => d.pop));
  const cols = lens && !lens.regionOnly && !lens.party ? breaks(lens).colors : null;
  $("#mlist").innerHTML = list.map((d) => `
    <button class="mrow" data-muni="${d.id}">
      <span class="m-name">${d.name}</span>
      <span class="m-bar"><i style="width:${(d.pop / max) * 100}%;${lens?.party && d.lv ? `background:${PARTY[d.lv.party]?.color}` : cols && d.lv ? `background:${cols[classOf(lens, d.lv.v)]}` : ""}"></i></span>
      <span class="m-val">${lens && (isChange() || lens.id !== "pop") && !lens.regionOnly ? (d.lv ? fmtPick(lens, d.lv) : "—") : compact(d.pop)}</span>
    </button>`).join("");
  $("#mlist").querySelectorAll(".mrow").forEach((b) => b.addEventListener("click", () => select({ type: "muni", id: b.dataset.muni }, true)));
}

// --------------------------------------------------------------- search ----
const norm = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function setupSearch() {
  const inp = $("#search"), res = $("#results");
  if (inp.dataset.ready) return;
  inp.dataset.ready = 1;
  let items = [], active = 0;
  const show = () => {
    const q = norm(inp.value.trim());
    if (!q) { res.hidden = true; return; }
    const all = [
      ...Object.entries(regions).map(([id, r]) => ({ type: "region", id, name: r.name, sub: t("region") })),
      ...Object.entries(munis).map(([id, m]) => ({ type: "muni", id, name: m.name, sub: regions[m.nuts3].name })),
    ];
    items = all.map((it) => ({ ...it, k: norm(it.name).indexOf(q) })).filter((it) => it.k >= 0)
      .sort((a, b) => (a.k === 0) - (b.k === 0) ? (b.k === 0) - (a.k === 0) : a.name.localeCompare(b.name)).slice(0, 8);
    active = 0;
    res.innerHTML = items.map((it, i) => `<li class="${i === active ? "on" : ""}" data-i="${i}"><b>${it.name}</b><span>${it.sub}</span></li>`).join("");
    res.hidden = !items.length;
  };
  const go = (it) => { if (!it) return; inp.value = ""; res.hidden = true; inp.blur(); select({ type: it.type, id: it.id }, true); };
  inp.addEventListener("input", show);
  inp.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % Math.max(1, items.length);
      res.querySelectorAll("li").forEach((li, i) => li.classList.toggle("on", i === active));
    } else if (e.key === "Enter") go(items[active]);
  });
  res.addEventListener("pointerdown", (e) => { const li = e.target.closest("li"); if (li) go(items[+li.dataset.i]); });
  inp.addEventListener("blur", () => setTimeout(() => (res.hidden = true), 150));
}

// ----------------------------------------------------------------- hash ----
let camFromHash = false;
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get("lang") in STR) state.lang = p.get("lang");
  if (p.get("lens") && (p.get("lens") === "terrain" || LENSES.some((l) => l.id === p.get("lens")))) state.lens = p.get("lens");
  const y = +p.get("year");
  if (y >= 1864 && y <= LAST_YEAR) state.year = y;
  const chg = +p.get("chg");
  state.change = chg >= 1864 && chg <= LAST_YEAR ? { base: chg } : null;
  state.real = p.get("real") === "1";
  const sel = p.get("sel");
  if (sel) {
    const [k, id] = sel.split(":");
    if (k === "r" && regions[id]) state.sel = { type: "region", id };
    if (k === "m" && munis[id]) state.sel = { type: "muni", id };
  }
  const at = p.get("at");
  if (at) {
    const [x, yy, s] = at.split(",").map(Number);
    if ([x, yy, s].every(Number.isFinite)) { Object.assign(cam, { x, y: yy, s: clampS(s) }); camFromHash = true; }
  }
  const lens = lensDef();
  state.group = lens ? lens.group : null;
  if (lens) lastLens[lens.group] = lens.id;
  snapYear();
  applyLang();
}
function writeHash() {
  const p = new URLSearchParams();
  p.set("lens", state.lens);
  p.set("year", state.year);
  if (state.change) p.set("chg", changeBase() ?? state.change.base);
  if (state.real) p.set("real", 1);
  if (state.sel) p.set("sel", (state.sel.type === "region" ? "r:" : "m:") + state.sel.id);
  p.set("at", [cam.x.toFixed(1), cam.y.toFixed(1), cam.s.toFixed(2)].join(","));
  p.set("lang", state.lang);
  history.replaceState(null, "", "#" + p.toString());
}
let hashTimer;
function writeHashSoon() { clearTimeout(hashTimer); hashTimer = setTimeout(writeHash, 300); }
// a link with a new hash (pasted, or back/forward) re-reads the state
window.addEventListener("hashchange", () => {
  if (!hexes) return;
  const before = state.sel;
  camFromHash = false;
  state.sel = null;
  readHash();
  buildLensColors(); buildUI(); renderAll();
  if (!camFromHash) state.sel ? fitEntity(state.sel) : fitAll();
  requestDraw();
});

// ------------------------------------------------------------ save image ----
// The map as it is on screen, with a title above and the key and sources below.
function saveImage() {
  draw();
  const k = dpr, lens = lensDef();
  const head = 40 * k, foot = 64 * k;
  const out = document.createElement("canvas");
  out.width = canvas.width; out.height = canvas.height + head + foot;
  const c = out.getContext("2d");
  c.fillStyle = "#0b141c"; c.fillRect(0, 0, out.width, out.height);
  c.drawImage(canvas, 0, head);
  c.scale(k, k);
  const W2 = out.width / k, top = (canvas.height + head) / k;
  const ui = "Inter, 'Segoe UI', system-ui, sans-serif", serif = "Georgia, 'Times New Roman', serif";
  // title
  c.fillStyle = "#152331"; c.fillRect(0, 0, W2, 40);
  c.fillStyle = "#e7c46a"; c.font = `600 17px ${serif}`; c.textBaseline = "middle";
  c.fillText("★ Portugaciv", 14, 20);
  const what = lens
    ? `${L(lens.name)} · ${isChange() ? `${t("change")} ${yearLabel(changeBase())}–${yearLabel(year())}` : yearLabel(year())}${useReal(lens) ? ` · ${t("prices2025")}` : ""}`
    : `${t("terrain")} · ${year()}`;
  c.fillStyle = "#f1ead6"; c.font = `600 14px ${ui}`;
  c.fillText(what, 140, 20);
  // key
  c.fillStyle = "#101c28"; c.fillRect(0, top, W2, 64);
  c.font = `500 11px ${ui}`; c.textBaseline = "alphabetic";
  let x = 14;
  if (lens?.party) {
    const seen = new Set(Object.keys(munis).map((id) => lensValue(lens, "muni", id)?.party).filter(Boolean));
    for (const b of (S.blocs || []).filter((b2) => seen.has(b2))) {
      c.fillStyle = PARTY[b].color; c.fillRect(x, top + 16, 12, 12);
      c.fillStyle = "#c9c2ad"; c.fillText(partyName(b), x + 17, top + 26); x += c.measureText(partyName(b)).width + 34;
    }
  } else if (lens) {
    const { b, colors } = breaks(lens);
    const sw = 34;
    colors.forEach((col, i) => { c.fillStyle = col; c.fillRect(x + i * (sw + 2), top + 12, sw, 11); });
    c.fillStyle = "#c9c2ad"; c.textAlign = "center";
    b.forEach((v, i) => c.fillText(isChange() ? fmtChange(lens, v, false) : tickFmt(lens, v), x + (i + 1) * (sw + 2) - 1, top + 37));
    c.textAlign = "left";
    c.fillStyle = "#8f8a7b"; c.fillText(isChange() ? (isRate(lens) ? t("pp") : "%") : L(lens.unit), x, top + 54);
  } else {
    c.fillStyle = "#c9c2ad"; c.fillText(t("imgTerrain"), x, top + 26);
  }
  // sources, right-aligned
  const src = lens?.group === "pol" && lens.id !== "abst" ? t("srcMAI") : lens ? t("srcINE") : t("srcTerrain");
  c.textAlign = "right"; c.fillStyle = "#8f8a7b"; c.font = `500 10.5px ${ui}`;
  c.fillText(src, W2 - 14, top + 26);
  c.fillText("portugaciv · " + new Date().toISOString().slice(0, 10), W2 - 14, top + 44);
  out.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `portugaciv-${lens ? lens.id : "terreno"}-${year()}${isChange() ? "-chg" + changeBase() : ""}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(t("imageSaved"));
  }, "image/png");
}

// ---------------------------------------------------------- table, compare ----
function openSheet(html) {
  const el = $("#sheet");
  el.querySelector(".body").innerHTML = html;
  el.hidden = false;
  return el.querySelector(".body");
}
function closeSheet() { $("#sheet").hidden = true; }
const keyOf = (level, id) => (level === "region" ? "r:" : "m:") + id;
const entOf = (key) => {
  const [k, id] = key.split(":");
  return k === "r" ? { level: "region", id, ent: regions[id] } : { level: "muni", id, ent: munis[id] };
};

// Sortable table of every municipality (or region) for the current lens
const tableState = { level: "muni", sort: "value", dir: -1, q: "" };
function tableRows() {
  const lens = lensDef();
  const level = tableState.level;
  const ids = Object.keys(level === "muni" ? munis : regions);
  const rows = ids.map((id) => {
    const ent = level === "muni" ? munis[id] : regions[id];
    const pop = valueAt("pop", level, id, year(), 10)?.v ?? null;
    const val = lens ? mapValue(lens, level, id) : null;
    return { id, name: ent.name, region: level === "muni" ? regions[ent.nuts3].name : "", pop, val, num: lens ? val?.v ?? null : pop };
  });
  const ranked = rows.filter((r) => r.num != null).sort((a, b) => b.num - a.num);
  ranked.forEach((r, i) => (r.rank = i + 1));
  return rows;
}
function openTable() {
  const lens = lensDef();
  const rows = tableRows();
  const { sort, dir, q } = tableState;
  const key = { name: (r) => r.name, region: (r) => r.region + r.name, value: (r) => r.num ?? -Infinity, pop: (r) => r.pop ?? -Infinity, rank: (r) => r.rank ?? 1e9 }[sort];
  const qn = norm(q);
  const shown = rows.filter((r) => !qn || norm(r.name + " " + r.region).includes(qn))
    .sort((a, b) => { const x = key(a), y = key(b); return (typeof x === "string" ? x.localeCompare(y) : x - y) * dir; });
  const valName = lens ? `${L(lens.tab)}${isChange() ? ` (${t("change").toLowerCase()} ${yearLabel(changeBase())}–${yearLabel(year())})` : ` (${yearLabel(year())})`}` : t("population");
  const th = (k, label) => `<th><button data-sort="${k}" aria-sort="${sort === k ? (dir > 0 ? "ascending" : "descending") : "none"}">${label}${sort === k ? (dir > 0 ? " ▲" : " ▼") : ""}</button></th>`;
  const body = openSheet(`
    <h2>${t("table")} · ${lens ? L(lens.name) : t("population")}</h2>
    <div class="tb-tools">
      <div class="lg-mode" role="group">
        <button data-level="muni" aria-pressed="${tableState.level === "muni"}">${t("districts")}</button>
        <button data-level="region" aria-pressed="${tableState.level === "region"}">${t("regionsWord")}</button>
      </div>
      <input class="tb-q" type="search" placeholder="${t("filter")}" value="${q.replace(/"/g, "&quot;")}">
      <button class="tbtn tb-csv">CSV ↓</button>
    </div>
    <div class="tb-wrap"><table class="tb">
      <thead><tr>${th("rank", "#")}${th("name", t("name"))}${tableState.level === "muni" ? th("region", t("region")) : ""}${th("value", valName)}${lens ? th("pop", t("population")) : ""}</tr></thead>
      <tbody>${shown.map((r) => `<tr data-key="${keyOf(tableState.level, r.id)}" tabindex="0">
        <td class="n">${r.rank ?? "—"}</td><td>${r.name}</td>${tableState.level === "muni" ? `<td class="muted">${r.region}</td>` : ""}
        <td class="n">${lens ? (r.val ? fmtPick(lens, r.val) : "—") : compact(r.pop)}</td>${lens ? `<td class="n muted">${r.pop != null ? nf(0).format(r.pop) : "—"}</td>` : ""}
      </tr>`).join("")}</tbody>
    </table></div>
    <p class="muted small">${t("tableNote")}</p>`);
  body.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.sort;
    tableState.dir = tableState.sort === k ? -tableState.dir : k === "name" || k === "region" || k === "rank" ? 1 : -1;
    tableState.sort = k;
    openTable();
  }));
  body.querySelectorAll("[data-level]").forEach((b) => b.addEventListener("click", () => { tableState.level = b.dataset.level; openTable(); }));
  const qi = body.querySelector(".tb-q");
  qi.addEventListener("input", () => { tableState.q = qi.value; openTable(); const n = $("#sheet .tb-q"); n.focus(); n.setSelectionRange(n.value.length, n.value.length); });
  body.querySelectorAll("tbody tr").forEach((tr) => {
    const go = () => { closeSheet(); const e = entOf(tr.dataset.key); select({ type: e.level, id: e.id }, true); };
    tr.addEventListener("click", go);
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  });
  body.querySelector(".tb-csv").addEventListener("click", () => {
    const head = ["rank", "code", "name", ...(tableState.level === "muni" ? ["region"] : []), lens ? lens.id + (isChange() ? "_change" : "") : "population", ...(lens ? ["population"] : [])];
    const lines = [head.join(",")].concat(shown.map((r) => [r.rank ?? "", r.id, `"${r.name}"`, ...(tableState.level === "muni" ? [`"${r.region}"`] : []),
      lens ? (r.val ? (lens.party ? `${r.val.party} ${r.val.v}` : r.val.v) : "") : r.pop ?? "", ...(lens ? [r.pop ?? ""] : [])].join(",")));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    a.download = `portugaciv-${lens ? lens.id : "pop"}-${tableState.level}-${year()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
}

// Two places side by side, with Portugal for reference, on every lens
let compareState = null;
function placeOptions() {
  return [
    ...Object.entries(regions).map(([id, r]) => [keyOf("region", id), `${r.name} — ${t("region")}`]),
    ...Object.entries(munis).map(([id, m]) => [keyOf("muni", id), `${m.name} (${regions[m.nuts3].name})`]),
  ];
}
function openCompare(a) {
  const A = entOf(a);
  // default partner: the largest other place at the same level in the same region, or Lisbon
  let b = compareState?.b;
  if (!b || b === a) {
    if (A.level === "muni") {
      const peers = regions[A.ent.nuts3].munis.filter((m) => m !== A.id).sort((x, y) => munis[y].pop - munis[x].pop);
      b = keyOf("muni", peers[0] || (A.id === "1106" ? "1312" : "1106"));
    } else b = keyOf("region", A.id === "1A0" ? "11A" : "1A0");
  }
  compareState = { a, b };
  renderCompare();
}
function renderCompare() {
  const { a, b } = compareState;
  const A = entOf(a), B = entOf(b);
  const opts = placeOptions();
  const label = (k) => opts.find((o) => o[0] === k)?.[1] || k;
  const val = (lens, E) => (E ? lensValue(lens, E.level, E.id) : lensValue(lens, "pt", null));
  const cell = (lens, v, other) => {
    if (!v) return `<td class="n muted">—</td>`;
    const txt = lens.party ? fmtPick(lens, v) : fmtLens(lens.id, v.v);
    const win = !lens.party && other && v.v > other.v;
    return `<td class="n${win ? " hi" : ""}">${txt}${v.y !== year() ? ` <span class="muted small">${yearLabel(v.y, lens)}</span>` : ""}</td>`;
  };
  const popRow = (E) => valueAt("pop", E ? E.level : "pt", E ? E.id : null, year(), 10)?.v;
  const rows = GROUPS.map((g) => `<tr class="cg"><th colspan="4">${L(g.name)}</th></tr>` + LENSES.filter((l) => l.group === g.id).map((lens) => {
    const va = val(lens, A), vb = val(lens, B), vp = val(lens, null);
    return `<tr><th scope="row">${L(lens.tab)}</th>${cell(lens, va, vb)}${cell(lens, vb, va)}${cell(lens, vp, null)}</tr>`;
  }).join("")).join("");
  const body = openSheet(`
    <h2>${t("compare")}</h2>
    <datalist id="places">${opts.map(([, l]) => `<option value="${l}"></option>`).join("")}</datalist>
    <div class="cmp-pick">
      <input class="cmp-a" list="places" value="${label(a)}" aria-label="A">
      <span class="muted">vs</span>
      <input class="cmp-b" list="places" value="${label(b)}" aria-label="B">
    </div>
    <div class="tb-wrap"><table class="tb cmp">
      <thead><tr><th></th><th class="n">${A.ent.name}</th><th class="n">${B.ent.name}</th><th class="n">${t("portugal")}</th></tr></thead>
      <tbody>
        <tr><th scope="row">${t("population")}</th><td class="n">${nf(0).format(popRow(A) ?? 0)}</td><td class="n">${nf(0).format(popRow(B) ?? 0)}</td><td class="n">${nf(0).format(popRow(null) ?? 0)}</td></tr>
        ${rows}
      </tbody>
    </table></div>
    <p class="muted small">${t("compareNote")} ${yearLabel(year())}.</p>`);
  const pick = (inp, which) => inp.addEventListener("change", () => {
    const hit = opts.find(([, l]) => l === inp.value) || opts.find(([, l]) => norm(l).startsWith(norm(inp.value)));
    if (hit) { compareState[which] = hit[0]; renderCompare(); }
  });
  pick(body.querySelector(".cmp-a"), "a");
  pick(body.querySelector(".cmp-b"), "b");
}

// ------------------------------------------------------------------ PWA ----
let toastTimer;
function toast(msg, action, onAction) {
  const el = $("#toast");
  el.querySelector(".msg").textContent = msg;
  const btn = el.querySelector(".act");
  btn.hidden = !action;
  if (action) { btn.textContent = action; btn.onclick = () => { el.hidden = true; onAction(); }; }
  el.hidden = false;
  clearTimeout(toastTimer);
  if (!action) toastTimer = setTimeout(() => (el.hidden = true), 4000);
}
let installEvt = null;
function setupPwa() {
  const btn = $("#installbtn"); // its label is set in applyLang()
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; btn.hidden = false; });
  btn.addEventListener("click", async () => {
    if (!installEvt) return;
    installEvt.prompt();
    try { await installEvt.userChoice; } catch (e) { /* ignore */ }
    installEvt = null; btn.hidden = true;
  });
  window.addEventListener("appinstalled", () => { btn.hidden = true; toast(t("installed")); });
  // Offline support. On localhost it stays off unless the URL has ?sw, so edits show up at once.
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && (!local || location.search.includes("sw"))) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").catch(() => { /* offline support unavailable */ });
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (hadController) toast(t("updated"), t("reload"), () => location.reload());
    });
  }
}
setupPwa();

init().catch((e) => {
  console.error(e);
  $("#loading .msg").textContent = "Error: " + e.message;
});
