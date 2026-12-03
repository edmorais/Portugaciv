// Pre-drawn settlement tiles in a 3/4 view: light from the upper left,
// shadows to the lower right. Each sprite is drawn once and then stamped on
// the map with drawImage, so detail costs nothing per frame.
//
// Sprite frame: width 2R, height 2.7R; the hex centre sits at (R, 1.7R).
// Buildings may rise above the hex, like tiles in a strategy game.

export const TILE = { W: 2, H: 2.7, CY: 1.7 };

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shadeHex(c, f) {
  const n = parseInt(c.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

const SQ3 = Math.sqrt(3);
// inside a pointy-top hex of radius r centred at the origin
const inHex = (x, y, r) => Math.abs(x) <= (SQ3 / 2) * r && Math.abs(y) + Math.abs(x) / SQ3 <= r;

function hexPath(c, cx, cy, r) {
  c.beginPath();
  for (let k = 0; k < 6; k++) {
    const a = ((60 * k + 30) * Math.PI) / 180;
    c.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  c.closePath();
}

// depth axis of the oblique view
const DX = 0.42, DY = -0.32;

function poly(c, pts, fill) {
  c.beginPath();
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
}

function shadow(c, x, y, w, d, h) {
  const dx = d * DX, dy = d * DY, sx = h * 0.55 + 2, sy = h * 0.2 + 1;
  c.save();
  c.globalAlpha = 0.28;
  poly(c, [[x - w / 2 + 2, y], [x + w / 2, y], [x + w / 2 + dx, y + dy], [x + w / 2 + dx + sx, y + dy + sy], [x + w / 2 + sx, y + sy], [x - w / 2 + sx * 0.6, y + sy]], "#1a140c");
  c.restore();
}

// a box: front face, right side, top
function box(c, x, y, w, d, h, col, topCol) {
  const dx = d * DX, dy = d * DY;
  poly(c, [[x + w / 2, y], [x + w / 2 + dx, y + dy], [x + w / 2 + dx, y + dy - h], [x + w / 2, y - h]], shadeHex(col, -0.28));
  poly(c, [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y - h], [x - w / 2, y - h]], col);
  if (topCol) poly(c, [[x - w / 2, y - h], [x + w / 2, y - h], [x + w / 2 + dx, y - h + dy], [x - w / 2 + dx, y - h + dy]], topCol);
}

// gable roof with the ridge parallel to the front
function gable(c, x, y, w, d, h, rh, roof) {
  const dx = d * DX, dy = d * DY;
  const top = y - h;
  // back slope (seen from above), side gable, front slope
  poly(c, [[x - w / 2 + dx / 2, top + dy / 2 - rh], [x + w / 2 + dx / 2, top + dy / 2 - rh], [x + w / 2 + dx, top + dy], [x - w / 2 + dx, top + dy]], shadeHex(roof, -0.25));
  poly(c, [[x + w / 2, top], [x + w / 2 + dx, top + dy], [x + w / 2 + dx / 2, top + dy / 2 - rh]], shadeHex(roof, -0.4));
  poly(c, [[x - w / 2 - 1, top + 0.5], [x + w / 2 + 1, top + 0.5], [x + w / 2 + dx / 2, top + dy / 2 - rh], [x - w / 2 + dx / 2, top + dy / 2 - rh]], roof);
  // ridge highlight
  c.strokeStyle = shadeHex(roof, 0.25);
  c.lineWidth = 1;
  c.beginPath(); c.moveTo(x - w / 2 + dx / 2, top + dy / 2 - rh); c.lineTo(x + w / 2 + dx / 2, top + dy / 2 - rh); c.stroke();
}

// pyramid roof on a square tower
function pyramid(c, x, y, w, d, h, rh, roof) {
  const dx = d * DX, dy = d * DY, top = y - h;
  const ax = x + dx / 2, ay = top + dy / 2 - rh;
  poly(c, [[x + w / 2, top], [x + w / 2 + dx, top + dy], [ax, ay]], shadeHex(roof, -0.35));
  poly(c, [[x - w / 2, top], [x + w / 2, top], [ax, ay]], roof);
}

function windows(c, x, y, w, h, rows, cols, col, rnd, lit = 0) {
  const mx = w * 0.14, my = h * 0.12;
  const cw = (w - 2 * mx) / cols, ch = (h - 2 * my) / rows;
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    c.fillStyle = lit && rnd() < lit ? "#f6e3a1" : col;
    c.fillRect(x - w / 2 + mx + k * cw + cw * 0.22, y - h + my + r * ch + ch * 0.2, cw * 0.56, ch * 0.55);
  }
}

function tree(c, x, y, s, rnd) {
  c.save();
  c.globalAlpha = 0.25;
  c.fillStyle = "#1a140c";
  c.beginPath(); c.ellipse(x + s * 0.6, y + s * 0.15, s * 1.0, s * 0.45, 0, 0, 7); c.fill();
  c.restore();
  c.fillStyle = "#5a4127"; c.fillRect(x - s * 0.12, y - s * 0.6, s * 0.24, s * 0.6);
  const g = ["#3f6b2c", "#4a7a33", "#365f27"][Math.floor(rnd() * 3)];
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y - s * 1.05, s * 0.75, 0, 7); c.fill();
  c.fillStyle = shadeHex(g, 0.25);
  c.beginPath(); c.arc(x - s * 0.25, y - s * 1.3, s * 0.35, 0, 7); c.fill();
}

const WALLS = ["#f5f0e5", "#efe4cf", "#f7f2ea", "#ebdcc2", "#f2e9d8"];
const ROOFS = ["#c4602f", "#b5532a", "#cf6d3a", "#ba5a33"];
const FACADES = ["#e8dfcf", "#dccfb9", "#d2c8b8", "#e6d6c0", "#cdbda4", "#efe7da"];

function house(c, x, y, R, rnd) {
  const w = R * (0.25 + 0.09 * rnd()), d = R * 0.2, h = R * (0.15 + 0.07 * rnd());
  const wall = WALLS[Math.floor(rnd() * WALLS.length)], roof = ROOFS[Math.floor(rnd() * ROOFS.length)];
  shadow(c, x, y, w, d, h + R * 0.06);
  box(c, x, y, w, d, h, wall);
  c.fillStyle = "#5b4a3b";
  c.fillRect(x - w * 0.08, y - h * 0.55, w * 0.16, h * 0.55); // door
  c.fillStyle = "#6f8aa0";
  c.fillRect(x - w * 0.36, y - h * 0.72, w * 0.14, h * 0.28);
  c.fillRect(x + w * 0.22, y - h * 0.72, w * 0.14, h * 0.28);
  gable(c, x, y, w, d, h, R * (0.09 + 0.03 * rnd()), roof);
  if (rnd() < 0.3) { // chimney
    const cx = x + w * 0.25, cy = y - h - R * 0.05;
    box(c, cx, cy + R * 0.02, R * 0.03, R * 0.03, R * 0.05, wall);
  }
}

function church(c, x, y, R, rnd, big = false) {
  const k = big ? 1.75 : 1.35;
  const w = R * 0.3 * k, d = R * 0.16 * k, h = R * 0.16 * k;
  shadow(c, x, y, w, d, h + R * 0.25 * k);
  box(c, x, y, w, d, h, "#f4efe6");
  c.fillStyle = "#6d5a48"; c.fillRect(x - w * 0.1, y - h * 0.6, w * 0.2, h * 0.6);
  c.fillStyle = "#7d97ab"; c.beginPath(); c.arc(x, y - h * 0.78, w * 0.07, 0, 7); c.fill();
  gable(c, x, y, w, d, h, R * 0.08 * k, "#b9592e");
  // bell tower on the left
  const tx = x - w / 2 + R * 0.05 * k, tw = R * 0.1 * k, th = R * 0.42 * k;
  box(c, tx, y + R * 0.01, tw, tw, th, "#f7f3ec");
  c.fillStyle = "#4a3e33"; c.fillRect(tx - tw * 0.2, y - th + th * 0.18, tw * 0.4, th * 0.16);
  pyramid(c, tx, y + R * 0.01, tw, tw, th, R * 0.12 * k, "#b04f2a");
  c.strokeStyle = "#e7c46a"; c.lineWidth = Math.max(1, R * 0.012);
  const ax = tx + tw * DX / 2, ay = y + R * 0.01 - th + tw * DY / 2 - R * 0.12 * k;
  c.beginPath(); c.moveTo(ax, ay); c.lineTo(ax, ay - R * 0.06); c.moveTo(ax - R * 0.02, ay - R * 0.04); c.lineTo(ax + R * 0.02, ay - R * 0.04); c.stroke();
}

function block(c, x, y, R, rnd, tall = 1) {
  const w = R * (0.27 + 0.09 * rnd()), d = R * 0.22, h = R * (0.24 + 0.28 * rnd()) * tall;
  const col = FACADES[Math.floor(rnd() * FACADES.length)];
  shadow(c, x, y, w, d, h);
  const tiled = rnd() < 0.35 && tall <= 1;
  box(c, x, y, w, d, h, col, tiled ? null : shadeHex(col, -0.12));
  windows(c, x, y, w, h, Math.max(2, Math.round(h / (R * 0.07))), 3, "#5f7488", rnd, 0.08);
  if (tiled) gable(c, x, y, w, d, h, R * 0.05, ROOFS[Math.floor(rnd() * ROOFS.length)]);
  else { // parapet line and a rooftop box
    c.strokeStyle = shadeHex(col, -0.35); c.lineWidth = 1;
    c.beginPath(); c.moveTo(x - w / 2, y - h + 0.5); c.lineTo(x + w / 2, y - h + 0.5); c.stroke();
    if (rnd() < 0.5) box(c, x + w * 0.1, y - h + d * DY * 0.4, w * 0.25, d * 0.3, R * 0.04, "#b9b2a6", "#cfc8bd");
  }
}

function tower(c, x, y, R, rnd, hk) {
  const w = R * (0.22 + 0.08 * rnd()), d = R * 0.2, h = R * hk;
  shadow(c, x, y, w, d, h * 0.6);
  const dx = d * DX, dy = d * DY;
  // side
  poly(c, [[x + w / 2, y], [x + w / 2 + dx, y + dy], [x + w / 2 + dx, y + dy - h], [x + w / 2, y - h]], "#4d667e");
  // glass front with a vertical gradient
  const g = c.createLinearGradient(0, y - h, 0, y);
  const tint = rnd();
  g.addColorStop(0, tint < 0.5 ? "#bcd3e4" : "#c9d7d0");
  g.addColorStop(1, tint < 0.5 ? "#5c7c98" : "#6b8478");
  poly(c, [[x - w / 2, y], [x + w / 2, y], [x + w / 2, y - h], [x - w / 2, y - h]], g);
  // floor bands and lit windows
  c.fillStyle = "rgba(255,255,255,0.22)";
  for (let yy = y - h + R * 0.05; yy < y - R * 0.02; yy += R * 0.055) c.fillRect(x - w / 2, yy, w, Math.max(1, R * 0.008));
  for (let i = 0; i < 9; i++) {
    if (rnd() < 0.5) continue;
    c.fillStyle = "#fbecb4";
    c.fillRect(x - w / 2 + w * (0.1 + 0.7 * rnd()), y - h + h * (0.1 + 0.8 * rnd()), w * 0.12, R * 0.018);
  }
  // reflection stripe
  c.fillStyle = "rgba(255,255,255,0.18)";
  poly(c, [[x - w * 0.3, y - h], [x - w * 0.12, y - h], [x - w * 0.32, y], [x - w * 0.5, y]], "rgba(255,255,255,0.16)");
  // roof
  poly(c, [[x - w / 2, y - h], [x + w / 2, y - h], [x + w / 2 + dx, y - h + dy], [x - w / 2 + dx, y - h + dy]], "#7f93a6");
  if (rnd() < 0.5) {
    c.strokeStyle = "#cfd6dc"; c.lineWidth = Math.max(1, R * 0.01);
    c.beginPath(); c.moveTo(x + dx / 2, y - h + dy / 2); c.lineTo(x + dx / 2, y - h + dy / 2 - R * 0.12); c.stroke();
  }
}

function castle(c, x, y, R, rnd) {
  const stone = "#c3b69c";
  // curtain wall with towers, set at the back of the hex
  const w = R * 0.62, h = R * 0.13, d = R * 0.07;
  shadow(c, x, y, w, d, h);
  box(c, x, y, w, d, h, stone, shadeHex(stone, 0.12));
  // crenellations
  c.fillStyle = shadeHex(stone, 0.05);
  for (let k = 0; k < 9; k++) c.fillRect(x - w / 2 + k * (w / 9) + w / 36, y - h - R * 0.03, w / 18, R * 0.03);
  for (const tx of [-w / 2, w / 2]) {
    box(c, x + tx, y + R * 0.01, R * 0.1, R * 0.1, R * 0.2, shadeHex(stone, -0.04), shadeHex(stone, 0.15));
  }
  // keep
  const kx = x + R * 0.04, ky = y - R * 0.04;
  box(c, kx, ky, R * 0.16, R * 0.14, R * 0.34, shadeHex(stone, 0.03), shadeHex(stone, 0.18));
  c.fillStyle = shadeHex(stone, 0.1);
  for (let k = 0; k < 4; k++) c.fillRect(kx - R * 0.08 + k * R * 0.045, ky - R * 0.37, R * 0.025, R * 0.03);
  c.fillStyle = "#4a3e33"; c.fillRect(kx - R * 0.02, ky - R * 0.24, R * 0.04, R * 0.07);
  // banner
  const px = kx + R * 0.05, py = ky - R * 0.37;
  c.strokeStyle = "#3a2f22"; c.lineWidth = Math.max(1, R * 0.012);
  c.beginPath(); c.moveTo(px, py); c.lineTo(px, py - R * 0.22); c.stroke();
  poly(c, [[px, py - R * 0.22], [px + R * 0.16, py - R * 0.19], [px + R * 0.12, py - R * 0.15], [px + R * 0.16, py - R * 0.11], [px, py - R * 0.12]], "#e7c46a");
  c.strokeStyle = "#8a6a26"; c.lineWidth = 1; c.stroke();
}

function plaza(c, x, y, R) {
  c.fillStyle = "#e3dccd";
  c.beginPath(); c.ellipse(x, y, R * 0.16, R * 0.09, 0, 0, 7); c.fill();
  c.strokeStyle = "rgba(90,80,60,0.35)"; c.lineWidth = 1; c.stroke();
  c.fillStyle = "#7fb2cf";
  c.beginPath(); c.ellipse(x, y, R * 0.05, R * 0.028, 0, 0, 7); c.fill();
}

// level: 1 town, 2 city, 3 metropolis
function drawTile(c, R, level, variant, capital) {
  const rnd = rng(level * 1000 + variant * 77 + (capital ? 5000 : 0) + 11);
  const cx = R, cy = TILE.CY * R;
  c.save();
  c.translate(cx, cy);

  // ground
  if (level >= 2) {
    hexPath(c, 0, 0, R * 0.96);
    c.fillStyle = level === 3 ? "#8e8d8a" : "#b7ad9c";
    c.fill();
    c.save();
    hexPath(c, 0, 0, R * 0.96);
    c.clip();
    // street grid
    c.strokeStyle = level === 3 ? "#6e6d6b" : "#9b917f";
    c.lineWidth = R * 0.05;
    for (const yy of [-0.42, 0.02, 0.46]) { c.beginPath(); c.moveTo(-R, yy * R); c.lineTo(R, (yy + 0.12) * R); c.stroke(); }
    for (const xx of [-0.35, 0.3]) { c.beginPath(); c.moveTo(xx * R, -R); c.lineTo((xx + 0.15) * R, R); c.stroke(); }
    c.restore();
  } else {
    // paths and kitchen gardens on the natural ground
    c.strokeStyle = "rgba(214,196,150,0.85)";
    c.lineWidth = R * 0.05;
    c.lineCap = "round";
    c.beginPath(); c.moveTo(-R * 0.75, R * 0.25); c.quadraticCurveTo(0, R * (0.1 + 0.2 * rnd()), R * 0.75, R * 0.15); c.stroke();
    c.beginPath(); c.moveTo(-R * 0.1, -R * 0.7); c.quadraticCurveTo(R * 0.05, 0, -R * 0.05, R * 0.75); c.stroke();
    for (let k = 0; k < 3; k++) {
      const gx = (rnd() - 0.5) * R * 1.0, gy = (rnd() - 0.2) * R * 0.9;
      if (!inHex(gx, gy, R * 0.8)) continue;
      c.fillStyle = ["#8fa860", "#a7a05a", "#7f9a52"][k];
      c.globalAlpha = 0.7;
      c.fillRect(gx - R * 0.1, gy - R * 0.05, R * 0.2, R * 0.1);
      c.globalAlpha = 1;
    }
  }

  // place items on a jittered grid, then draw back to front
  const items = [];
  const step = level === 1 ? 0.34 : level === 2 ? 0.33 : 0.31;
  const reach = level === 1 ? 0.7 : 0.78;
  let row = 0;
  for (let gy = -0.72; gy <= 0.8; gy += step * 0.8, row++) for (let gx = -0.8; gx <= 0.8; gx += step) {
    // alternate rows are offset by half a step, like a staggered street pattern
    const x = (gx + (row % 2 ? step / 2 : 0) + (rnd() - 0.5) * 0.08) * R, y = (gy + (rnd() - 0.5) * 0.06) * R;
    if (!inHex(x, y, R * reach)) continue;
    items.push({ x, y, r: rnd() });
  }
  // landmarks
  const lm = [];
  if (capital) lm.push({ kind: "castle", x: R * 0.3, y: R * 0.05 });
  if (level === 1 && (variant !== 1 || capital)) lm.push({ kind: "church", x: -R * 0.28 + variant * R * 0.15, y: capital ? R * 0.1 : -R * 0.12 });
  if (level === 2) {
    lm.push({ kind: "plaza", x: -R * 0.05, y: R * 0.12 });
    if (variant % 2 === 0) lm.push({ kind: "church", x: R * 0.3, y: -R * 0.25, big: true });
  }
  const near = (a, b, d) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.3) < d * R;
  const free = items.filter((it) => !lm.some((l) => near(it, l, l.kind === "castle" ? 0.5 : l.kind === "church" ? 0.34 : 0.26)));

  const all = [...lm];
  for (const it of free) {
    if (level === 1) {
      // a compact centre with gardens and trees at the edge
      const edge = Math.hypot(it.x, it.y) / R > 0.5;
      if (it.r < (edge ? 0.55 : 0.92)) all.push({ kind: "house", ...it });
      else if (it.r < 0.97 || edge) all.push({ kind: "tree", ...it });
    } else if (level === 2) {
      if (it.r < 0.78) all.push({ kind: "block", ...it });
      else all.push({ kind: "tree", ...it });
    } else {
      const d = Math.hypot(it.x, it.y) / R;
      if (d < 0.45 && it.r < 0.85) all.push({ kind: "tower", ...it, hk: 0.75 + 0.6 * (1 - d) * (0.6 + 0.4 * rnd()) });
      else if (it.r < 0.85) all.push({ kind: "block", ...it, tall: 1.3 });
      else all.push({ kind: "tree", ...it });
    }
  }
  all.sort((a, b) => a.y - b.y);
  for (const it of all) {
    switch (it.kind) {
      case "house": house(c, it.x, it.y, R, rnd); break;
      case "tree": tree(c, it.x, it.y, R * 0.095, rnd); break;
      case "block": block(c, it.x, it.y, R, rnd, it.tall || 1); break;
      case "tower": tower(c, it.x, it.y, R, rnd, it.hk); break;
      case "church": church(c, it.x, it.y, R, rnd, it.big); break;
      case "castle": castle(c, it.x, it.y, R, rnd); break;
      case "plaza": plaza(c, it.x, it.y, R); break;
    }
  }
  c.restore();
}

export const VARIANTS = 4;

// sprites[level][variant] and capitals[level]
export function makeTiles(R = 96) {
  const mk = (level, v, cap) => {
    const cv = document.createElement("canvas");
    cv.width = Math.ceil(TILE.W * R);
    cv.height = Math.ceil(TILE.H * R);
    drawTile(cv.getContext("2d"), R, level, v, cap);
    return cv;
  };
  const sprites = {}, capitals = {};
  for (const level of [1, 2, 3]) {
    sprites[level] = [...Array(VARIANTS)].map((_, v) => mk(level, v, false));
    capitals[level] = mk(level, 0, true);
  }
  return { R, sprites, capitals };
}

// ---------------------------------------------------------------- resources ----
// Round medallions with a pictogram, placed on the map like a strategy game's
// map resources. Each is drawn once at size 2R x 2R.
const RES_DRAW = {
  vine(c, R) {
    c.fillStyle = "#5b8a3a";
    c.beginPath(); c.ellipse(R * 0.18, -R * 0.42, R * 0.2, R * 0.12, -0.5, 0, 7); c.fill();
    c.strokeStyle = "#6b4a2a"; c.lineWidth = R * 0.06;
    c.beginPath(); c.moveTo(0, -R * 0.5); c.lineTo(0, -R * 0.3); c.stroke();
    const g = [[-0.18, -0.22], [0, -0.22], [0.18, -0.22], [-0.09, -0.04], [0.09, -0.04], [0, 0.14], [-0.18, 0.14], [0.18, 0.14], [-0.09, 0.32], [0.09, 0.32]];
    for (const [x, y] of g.slice(0, 9)) {
      c.fillStyle = "#6c2d8c"; c.beginPath(); c.arc(x * R, y * R, R * 0.12, 0, 7); c.fill();
      c.fillStyle = "rgba(255,255,255,.35)"; c.beginPath(); c.arc(x * R - R * 0.04, y * R - R * 0.04, R * 0.035, 0, 7); c.fill();
    }
  },
  olive(c, R) {
    c.strokeStyle = "#6b5a2a"; c.lineWidth = R * 0.05;
    c.beginPath(); c.moveTo(-R * 0.45, R * 0.4); c.quadraticCurveTo(0, 0, R * 0.42, -R * 0.42); c.stroke();
    for (const [x, y, a] of [[-0.2, 0.1, -0.9], [0.05, -0.05, 0.6], [0.2, -0.28, -0.7], [-0.05, 0.25, 0.5], [0.3, -0.05, 0.9]]) {
      c.fillStyle = "#8fa24a"; c.beginPath(); c.ellipse(x * R, y * R, R * 0.2, R * 0.07, a, 0, 7); c.fill();
    }
    for (const [x, y] of [[-0.05, -0.2], [0.15, 0.12]]) {
      c.fillStyle = "#2d3a1a"; c.beginPath(); c.ellipse(x * R, y * R, R * 0.09, R * 0.12, 0.3, 0, 7); c.fill();
    }
  },
  fruit(c, R) {
    c.fillStyle = "#d23c2c"; c.beginPath(); c.arc(-R * 0.13, R * 0.05, R * 0.3, 0, 7); c.arc(R * 0.13, R * 0.05, R * 0.3, 0, 7); c.fill();
    c.fillStyle = "rgba(255,255,255,.3)"; c.beginPath(); c.arc(-R * 0.2, -R * 0.05, R * 0.08, 0, 7); c.fill();
    c.strokeStyle = "#5a3a1a"; c.lineWidth = R * 0.06; c.beginPath(); c.moveTo(0, -R * 0.2); c.lineTo(R * 0.05, -R * 0.42); c.stroke();
    c.fillStyle = "#5b9a3a"; c.beginPath(); c.ellipse(R * 0.2, -R * 0.38, R * 0.15, R * 0.07, -0.4, 0, 7); c.fill();
  },
  citrus(c, R) {
    c.fillStyle = "#f29a1e"; c.beginPath(); c.arc(0, R * 0.06, R * 0.36, 0, 7); c.fill();
    c.fillStyle = "rgba(255,255,255,.3)"; c.beginPath(); c.arc(-R * 0.12, -R * 0.06, R * 0.09, 0, 7); c.fill();
    c.fillStyle = "#4f8f32"; c.beginPath(); c.ellipse(R * 0.12, -R * 0.33, R * 0.17, R * 0.08, -0.5, 0, 7); c.fill();
  },
  nuts(c, R) {
    c.fillStyle = "#8a5a2b"; c.beginPath(); c.moveTo(0, -R * 0.42); c.quadraticCurveTo(R * 0.42, 0, 0, R * 0.38); c.quadraticCurveTo(-R * 0.42, 0, 0, -R * 0.42); c.fill();
    c.fillStyle = "#c79a62"; c.beginPath(); c.ellipse(0, R * 0.2, R * 0.2, R * 0.1, 0, 0, 7); c.fill();
    c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = R * 0.04; c.beginPath(); c.moveTo(-R * 0.08, -R * 0.2); c.quadraticCurveTo(-R * 0.15, 0, -R * 0.06, R * 0.12); c.stroke();
  },
  cattle(c, R) {
    c.strokeStyle = "#e9e2d0"; c.lineWidth = R * 0.08; c.lineCap = "round";
    c.beginPath(); c.moveTo(-R * 0.22, -R * 0.2); c.quadraticCurveTo(-R * 0.45, -R * 0.3, -R * 0.4, -R * 0.48); c.stroke();
    c.beginPath(); c.moveTo(R * 0.22, -R * 0.2); c.quadraticCurveTo(R * 0.45, -R * 0.3, R * 0.4, -R * 0.48); c.stroke();
    c.fillStyle = "#7a5332"; c.beginPath(); c.ellipse(0, R * 0.02, R * 0.26, R * 0.32, 0, 0, 7); c.fill();
    c.fillStyle = "#e6c9a8"; c.beginPath(); c.ellipse(0, R * 0.24, R * 0.18, R * 0.12, 0, 0, 7); c.fill();
    c.fillStyle = "#1a120c"; for (const x of [-0.1, 0.1]) { c.beginPath(); c.arc(x * R, -R * 0.05, R * 0.04, 0, 7); c.fill(); }
  },
  sheep(c, R) {
    c.fillStyle = "#f2eee4";
    for (const [x, y] of [[-0.2, 0], [0, -0.1], [0.2, 0], [0.1, 0.15], [-0.1, 0.15], [0, 0.05]]) { c.beginPath(); c.arc(x * R, y * R, R * 0.17, 0, 7); c.fill(); }
    c.fillStyle = "#2a2622"; c.beginPath(); c.ellipse(-R * 0.36, -R * 0.06, R * 0.11, R * 0.14, -0.4, 0, 7); c.fill();
    c.fillRect(-R * 0.18, R * 0.25, R * 0.05, R * 0.18); c.fillRect(R * 0.12, R * 0.25, R * 0.05, R * 0.18);
  },
  pigs(c, R) {
    c.fillStyle = "#e89aa6"; c.beginPath(); c.arc(0, R * 0.02, R * 0.34, 0, 7); c.fill();
    c.beginPath(); c.moveTo(-R * 0.28, -R * 0.18); c.lineTo(-R * 0.18, -R * 0.42); c.lineTo(-R * 0.06, -R * 0.28); c.fill();
    c.beginPath(); c.moveTo(R * 0.28, -R * 0.18); c.lineTo(R * 0.18, -R * 0.42); c.lineTo(R * 0.06, -R * 0.28); c.fill();
    c.fillStyle = "#c86f7e"; c.beginPath(); c.ellipse(0, R * 0.12, R * 0.15, R * 0.1, 0, 0, 7); c.fill();
    c.fillStyle = "#5a2a32"; for (const x of [-0.05, 0.05]) { c.beginPath(); c.arc(x * R, R * 0.12, R * 0.03, 0, 7); c.fill(); }
    for (const x of [-0.13, 0.13]) { c.beginPath(); c.arc(x * R, -R * 0.08, R * 0.035, 0, 7); c.fill(); }
  },
  industry(c, R) {
    c.fillStyle = "#c7c2b6"; c.beginPath(); c.moveTo(-R * 0.42, R * 0.35); c.lineTo(-R * 0.42, -R * 0.05); c.lineTo(-R * 0.2, R * 0.08);
    c.lineTo(-R * 0.2, -R * 0.05); c.lineTo(R * 0.02, R * 0.08); c.lineTo(R * 0.02, -R * 0.05); c.lineTo(R * 0.24, R * 0.08); c.lineTo(R * 0.24, R * 0.35); c.fill();
    c.fillStyle = "#9b9588"; c.fillRect(R * 0.26, -R * 0.38, R * 0.14, R * 0.73);
    c.fillStyle = "rgba(220,220,220,.8)"; for (const [x, y, r] of [[0.36, -0.45, 0.07], [0.27, -0.52, 0.06], [0.18, -0.58, 0.05]]) { c.beginPath(); c.arc(x * R, y * R, r * R, 0, 7); c.fill(); }
    c.fillStyle = "#f6d77a"; for (const x of [-0.33, -0.1, 0.12]) c.fillRect(x * R, R * 0.17, R * 0.08, R * 0.08);
  },
  tourism(c, R) {
    c.fillStyle = "#e8cf8a"; c.beginPath(); c.ellipse(0, R * 0.34, R * 0.42, R * 0.1, 0, 0, 7); c.fill();
    c.strokeStyle = "#5a4a3a"; c.lineWidth = R * 0.05; c.beginPath(); c.moveTo(R * 0.02, -R * 0.2); c.lineTo(R * 0.08, R * 0.34); c.stroke();
    c.beginPath(); c.moveTo(-R * 0.38, -R * 0.12); c.quadraticCurveTo(0, -R * 0.55, R * 0.42, -R * 0.12); c.closePath();
    c.fillStyle = "#e04b3a"; c.fill();
    c.fillStyle = "#f7f1e4"; c.beginPath(); c.moveTo(-R * 0.1, -R * 0.4); c.lineTo(R * 0.12, -R * 0.42); c.lineTo(R * 0.08, -R * 0.12); c.lineTo(-R * 0.12, -R * 0.12); c.fill();
    c.fillStyle = "#f4c542"; c.beginPath(); c.arc(-R * 0.3, -R * 0.38, R * 0.08, 0, 7); c.fill();
  },
  fishing(c, R) {
    c.fillStyle = "#4f9bd1"; c.beginPath(); c.moveTo(-R * 0.4, 0); c.quadraticCurveTo(0, -R * 0.32, R * 0.25, 0); c.quadraticCurveTo(0, R * 0.32, -R * 0.4, 0); c.fill();
    c.beginPath(); c.moveTo(R * 0.2, 0); c.lineTo(R * 0.45, -R * 0.2); c.lineTo(R * 0.45, R * 0.2); c.fill();
    c.fillStyle = "rgba(255,255,255,.4)"; c.beginPath(); c.ellipse(-R * 0.08, -R * 0.06, R * 0.15, R * 0.05, -0.2, 0, 7); c.fill();
    c.fillStyle = "#10202c"; c.beginPath(); c.arc(-R * 0.25, -R * 0.03, R * 0.04, 0, 7); c.fill();
  },
};
export const RESOURCES = Object.keys(RES_DRAW);

export function makeResourceIcons(R = 48) {
  const out = {};
  for (const [name, draw] of Object.entries(RES_DRAW)) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 2 * R;
    const c = cv.getContext("2d");
    c.translate(R, R);
    // medallion: shadow, navy disc, gold rim
    c.fillStyle = "rgba(0,0,0,.35)"; c.beginPath(); c.arc(R * 0.06, R * 0.08, R * 0.9, 0, 7); c.fill();
    c.fillStyle = "#152331"; c.beginPath(); c.arc(0, 0, R * 0.9, 0, 7); c.fill();
    c.strokeStyle = "#e7c46a"; c.lineWidth = R * 0.1; c.beginPath(); c.arc(0, 0, R * 0.84, 0, 7); c.stroke();
    c.save(); c.scale(1.45, 1.45); draw(c, R); c.restore();
    out[name] = cv;
  }
  return out;
}
