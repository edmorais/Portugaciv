// OKLCH -> sRGB, and the sequential / diverging ramps used by the lenses.
// Ramps are stepped for the dark map: low values sit close to the surface,
// high values are bright, so magnitude reads as light.

function oklchToRgb(L, C, h) {
  const hr = (h * Math.PI) / 180;
  const a = C * Math.cos(hr), b = C * Math.sin(hr);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  let r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  let g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  let bb = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const tf = (x) => {
    x = Math.max(0, Math.min(1, x));
    return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
  };
  return [tf(r), tf(g), tf(bb)].map((v) => Math.round(v * 255));
}

export function hex(rgb) {
  return "#" + rgb.map((v) => v.toString(16).padStart(2, "0")).join("");
}

const HUES = { blue: 255, gold: 85, green: 145, violet: 300, orange: 50, red: 22, aqua: 190 };

// n steps of one hue, dark -> light
export function sequential(hue, n = 7) {
  const h = HUES[hue] ?? 255;
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const L = 0.36 + 0.55 * t;
    const C = 0.06 + 0.11 * Math.sin(Math.PI * (0.25 + 0.6 * t)); // chroma peaks mid-ramp
    out.push(hex(oklchToRgb(L, C, h)));
  }
  return out;
}

// orange (below) <- grey midpoint -> blue (above), n odd
export function diverging(n = 7) {
  const k = (n - 1) / 2;
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = (i - k) / k; // -1..1
    if (d === 0) { out.push("#55544f"); continue; }
    const h = d < 0 ? HUES.orange : HUES.blue;
    const t = Math.abs(d);
    out.push(hex(oklchToRgb(0.5 + 0.28 * t, 0.05 + 0.11 * t, h)));
  }
  return out;
}

export function mix(c1, c2, t) {
  const p = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const a = p(c1), b = p(c2);
  return hex(a.map((v, i) => Math.round(v + (b[i] - v) * t)));
}

export function shade(c, f) {
  // f > 0 lightens towards white, f < 0 darkens towards black
  return f >= 0 ? mix(c, "#ffffff", f) : mix(c, "#000000", -f);
}
