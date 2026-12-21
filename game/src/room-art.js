// room-art.js — Art direction & scene painting for THE CLOCKMAKER'S VAULT
// ---------------------------------------------------------------------------
// Roles: concept art (the midnight vault-room, deep teal / brass / warm
// amber), UI art (inventory bar, lock plaques, hover nameplates, title and
// escape screens), VFX hooks (glints, light spill) and tech-art (all
// procedural Canvas 2D, seeded detail, zero external assets).
// 3D / animation are realised as hand-drawn 2D shapes + program animation
// (swinging pendulum, breathing lamp, drifting dust) driven by tMs.
//
// Stage is exactly 1280x480. Every object is painted AT its contract
// hotspot rect so art and hit-testing always agree:
//   clock 520..760/30..300 · portrait 790..920/55..215 · safe 950..1100/120..280
//   door 1130..1265/60..400 · bookshelf 30..250/60..360 · desk 270..500/250..390
//   rug 430..850/390..432 · plant 20..110/330..430 · lamp 860..950/250..400
//   inventory bar y 432..480 · floor line y = 400
// ---------------------------------------------------------------------------
import { dustMotes, lampGlow, vignette, drawStarGlint, seededRng } from './effects.js';

export const STAGE_W = 1280;
export const STAGE_H = 480;
const FLOOR_Y = 400;
const BAR_Y = 432;

// Palette — deep teal night, aged brass, warm amber lamplight, moon silver.
const PAL = {
  wallTop: '#12333a', wallMid: '#0e2a30', wallLow: '#0a2026',
  panel: '#0d2b2e', panelEdge: '#1d4a4c', trim: '#2a5a58',
  woodDark: '#3a2417', wood: '#5a3a20', woodLight: '#7d552e', woodPale: '#9a6f3d',
  floorA: '#4a2f1a', floorB: '#3b2513', floorLine: '#241608',
  brass: '#c9962e', brassLight: '#f0c35c', brassPale: '#ffe3a3', brassDark: '#7a5714',
  amber: '#ffb85c', amberDeep: '#e07f2e',
  iron: '#2c3438', ironLight: '#4a565e', ironDark: '#161c1f',
  steel: '#3d4a4f', steelLight: '#64757c',
  cream: '#f3e5c3', paper: '#e8d9b0', ink: '#2a2118',
  moon: '#cfe4ff', red: '#8e2f2a', redBright: '#b8452f',
  green: '#3f6b4a', teal: '#1d5a5e',
};

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

// Contract hotspot rects (single source of truth for painting + hover).
export const HOTSPOTS = {
  bookshelf: { x: 30, y: 60, w: 220, h: 300, name: 'Bookshelf' },
  desk: { x: 270, y: 250, w: 230, h: 140, name: 'Clockmaker\u2019s Desk' },
  drawer: { x: 350, y: 300, w: 80, h: 50, name: 'Locked Drawer' },
  clock: { x: 520, y: 30, w: 240, h: 270, name: 'The Great Clock \u2014 7:42' },
  portrait: { x: 790, y: 55, w: 130, h: 160, name: 'Wedding Portrait' },
  safe: { x: 950, y: 120, w: 150, h: 160, name: 'Wall Safe' },
  door: { x: 1130, y: 60, w: 135, h: 340, name: 'Vault Door' },
  rug: { x: 430, y: 390, w: 420, h: 42, name: 'Persian Rug' },
  plant: { x: 20, y: 330, w: 90, h: 100, name: 'Potted Fern' },
  lamp: { x: 860, y: 250, w: 90, h: 150, name: 'Brass Lamp' },
};

const ITEM_LABELS = {
  'brass-key': 'BRASS KEY', 'screwdriver': 'SCREWDRIVER', 'torn-note': 'TORN NOTE',
  'silver-key': 'SILVER KEY', 'brass-gear': 'BRASS GEAR', 'golden-key': 'GOLDEN KEY',
};

// ---------------------------------------------------------------------------
// Small painting helpers (tech-art toolbox)
// ---------------------------------------------------------------------------
function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}
function fillRR(ctx, x, y, w, h, r, fill) { rr(ctx, x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }
function strokeRR(ctx, x, y, w, h, r, stroke, lw = 1.5) {
  rr(ctx, x, y, w, h, r); ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke();
}
function line(ctx, x1, y1, x2, y2, stroke, lw = 1.5) {
  ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
}
function circle(ctx, x, y, r, fill) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
}
function vGrad(ctx, y0, y1, stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}
function hGrad(ctx, x0, x1, stops) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  for (const [o, c] of stops) g.addColorStop(o, c);
  return g;
}
// Soft elliptical contact shadow under furniture.
function groundShadow(ctx, cx, cy, rx, ry, alpha = 0.42) {
  ctx.save();
  ctx.translate(cx, cy); ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, `rgba(0,0,0,${alpha})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
// Deterministic wood grain: seeded wavy strokes inside a rect (clipped).
function woodGrain(ctx, x, y, w, h, seed, alpha = 0.16, vertical = false) {
  const r = seededRng(seed);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.lineWidth = 1;
  const n = Math.max(4, Math.floor((vertical ? w : h) / 7));
  for (let i = 0; i < n; i++) {
    const p = r();
    ctx.strokeStyle = r() < 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,205,140,${alpha * 0.55})`;
    ctx.beginPath();
    if (vertical) {
      const gx = x + p * w;
      ctx.moveTo(gx, y - 4);
      ctx.bezierCurveTo(gx + (r() - 0.5) * 7, y + h * 0.33, gx + (r() - 0.5) * 7, y + h * 0.66, gx + (r() - 0.5) * 5, y + h + 4);
    } else {
      const gy = y + p * h;
      ctx.moveTo(x - 4, gy);
      ctx.bezierCurveTo(x + w * 0.33, gy + (r() - 0.5) * 6, x + w * 0.66, gy + (r() - 0.5) * 6, x + w + 4, gy + (r() - 0.5) * 4);
    }
    ctx.stroke();
  }
  ctx.restore();
}
// Brass material: vertical sheen gradient.
function brassGrad(ctx, y0, y1) {
  return vGrad(ctx, y0, y1, [[0, PAL.brassPale], [0.32, PAL.brassLight], [0.58, PAL.brass], [1, PAL.brassDark]]);
}
function ironGrad(ctx, x0, x1) {
  return hGrad(ctx, x0, x1, [[0, PAL.ironDark], [0.18, PAL.ironLight], [0.45, PAL.iron], [0.8, '#232b2f'], [1, PAL.ironDark]]);
}
// Rivet / screw head with a slot.
function rivet(ctx, x, y, r = 3, tone = PAL.steelLight) {
  circle(ctx, x, y, r, tone);
  circle(ctx, x - r * 0.3, y - r * 0.3, r * 0.42, 'rgba(255,255,255,0.5)');
  line(ctx, x - r * 0.7, y, x + r * 0.7, y + r * 0.25, 'rgba(0,0,0,0.55)', Math.max(1, r * 0.4));
}
// Gear with teeth, hub and spokes. Rotates when `rot` is driven by tMs.
export function drawGear(ctx, cx, cy, r, teeth, rot, fill, holeFill) {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.fillStyle = fill;
  ctx.beginPath();
  const inner = r * 0.82;
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const step = (Math.PI * 2) / teeth;
    const pts = [[a, inner], [a + step * 0.22, inner], [a + step * 0.34, r],
      [a + step * 0.58, r], [a + step * 0.7, inner]];
    for (const [ang, rad] of pts) {
      const px = Math.cos(ang) * rad, py = Math.sin(ang) * rad;
      if (i === 0 && ang === a) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(60,38,4,0.65)'; ctx.lineWidth = 1.2; ctx.stroke();
  circle(ctx, 0, 0, r * 0.62, fill);
  ctx.strokeStyle = 'rgba(60,38,4,0.5)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 5; i++) { // lightening holes between spokes
    const a = (i / 5) * Math.PI * 2 + 0.3;
    circle(ctx, Math.cos(a) * r * 0.4, Math.sin(a) * r * 0.4, r * 0.15, holeFill || 'rgba(20,12,2,0.85)');
  }
  circle(ctx, 0, 0, r * 0.17, PAL.brassDark);
  circle(ctx, 0, 0, r * 0.09, PAL.brassPale);
  ctx.restore();
}
// Padlock: shackle + body + glowing keyhole. The three locks share this
// silhouette so a screenshot reads "locked" instantly; size/tone vary.
function drawPadlock(ctx, cx, cy, s, tone, open = false, glow = true) {
  ctx.save();
  ctx.translate(cx, cy);
  const bw = s * 0.92, bh = s * 0.78;
  // Shackle (swings open around its left foot when unlocked)
  ctx.save();
  ctx.translate(-bw * 0.3, -bh * 0.32);
  if (open) ctx.rotate(-0.85);
  ctx.strokeStyle = '#9fb2ba'; ctx.lineWidth = s * 0.15; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(bw * 0.3, 0, bw * 0.3, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = s * 0.05;
  ctx.beginPath(); ctx.arc(bw * 0.3, -s * 0.03, bw * 0.3, Math.PI * 1.08, Math.PI * 1.62); ctx.stroke();
  ctx.restore();
  // Body
  const body = vGrad(ctx, -bh / 2, bh / 2, [[0, tone.light], [0.45, tone.mid], [1, tone.dark]]);
  fillRR(ctx, -bw / 2, -bh * 0.34, bw, bh, s * 0.14, body);
  strokeRR(ctx, -bw / 2, -bh * 0.34, bw, bh, s * 0.14, 'rgba(30,18,2,0.8)', 1.6);
  line(ctx, -bw / 2 + 3, -bh * 0.1, bw / 2 - 3, -bh * 0.1, 'rgba(255,240,200,0.35)', 1.4);
  rivet(ctx, -bw / 2 + s * 0.13, -bh * 0.2, s * 0.055, tone.dark);
  rivet(ctx, bw / 2 - s * 0.13, -bh * 0.2, s * 0.055, tone.dark);
  rivet(ctx, -bw / 2 + s * 0.13, bh * 0.3, s * 0.055, tone.dark);
  rivet(ctx, bw / 2 - s * 0.13, bh * 0.3, s * 0.055, tone.dark);
  // Keyhole — dark slot with an amber core that glows (invites the click).
  const ky = bh * 0.02;
  if (glow && !open) {
    const g = ctx.createRadialGradient(0, ky, 0, 0, ky, s * 0.42);
    g.addColorStop(0, 'rgba(255,190,90,0.75)');
    g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, ky, s * 0.42, 0, Math.PI * 2); ctx.fill();
  }
  circle(ctx, 0, ky - s * 0.05, s * 0.11, '#140d04');
  ctx.fillStyle = '#140d04';
  ctx.beginPath();
  ctx.moveTo(-s * 0.055, ky); ctx.lineTo(s * 0.055, ky);
  ctx.lineTo(s * 0.085, ky + s * 0.24); ctx.lineTo(-s * 0.085, ky + s * 0.24);
  ctx.closePath(); ctx.fill();
  circle(ctx, 0, ky - s * 0.05, s * 0.05, open ? '#8fe3a8' : PAL.amber);
  ctx.restore();
}
const LOCK_TONES = {
  brass: { light: '#ffe3a3', mid: '#d9a63c', dark: '#8a6414' },
  iron: { light: '#8fa3ab', mid: '#4a565e', dark: '#20272b' },
  gold: { light: '#fff0b8', mid: '#eec44a', dark: '#9a7410' },
};
// Small brass plaque with a lock number + name — the "three locks" read.
// Turns green-ticked once that lock is open.
function drawLockPlaque(ctx, cx, cy, num, label, open) {
  ctx.save();
  ctx.font = `700 11px ${SANS}`;
  const tw = ctx.measureText(label).width;
  const w = tw + 44, h = 19;
  const x = cx - w / 2, y = cy - h / 2;
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 5; ctx.shadowOffsetY = 2;
  fillRR(ctx, x, y, w, h, 5, vGrad(ctx, y, y + h, open
    ? [[0, '#2e5c3e'], [1, '#173d26']] : [[0, '#4a3410'], [1, '#2b1d07']]));
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  strokeRR(ctx, x, y, w, h, 5, open ? '#7fc98f' : PAL.brass, 1.4);
  circle(ctx, x + 13, cy, 8, open ? '#7fc98f' : brassGrad(ctx, cy - 8, cy + 8));
  ctx.fillStyle = open ? '#0e2a16' : '#2b1d07';
  ctx.font = `800 11px ${SANS}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(open ? '\u2713' : String(num), x + 13, cy + 0.5);
  ctx.fillStyle = open ? '#c9f0d2' : PAL.brassPale;
  ctx.font = `700 11px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 26, cy + 0.5);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Item icons (UI art) — centered at (x, y), fitted in an s x s box.
// Each key has its own metal and bow shape so the inventory reads at a glance.
// ---------------------------------------------------------------------------
function drawKeyIcon(ctx, x, y, s, tone, bowStyle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.5);
  const u = s / 40;
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2;
  // Bow (handle ring)
  ctx.lineWidth = 4.6 * u;
  ctx.strokeStyle = tone.mid;
  ctx.beginPath();
  if (bowStyle === 'clover') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      ctx.moveTo(-13 * u + Math.cos(a) * 5.4 * u + 5.4 * u, Math.sin(a) * 5.4 * u);
      ctx.arc(-13 * u + Math.cos(a) * 5.4 * u, Math.sin(a) * 5.4 * u, 5.4 * u, 0, Math.PI * 2);
    }
  } else if (bowStyle === 'heart') {
    ctx.moveTo(-13 * u, 6.5 * u);
    ctx.bezierCurveTo(-22 * u, -1 * u, -19 * u, -10 * u, -13 * u, -5.5 * u);
    ctx.bezierCurveTo(-7 * u, -10 * u, -4 * u, -1 * u, -13 * u, 6.5 * u);
  } else {
    ctx.arc(-13 * u, 0, 7.6 * u, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.lineWidth = 1.6 * u; ctx.strokeStyle = tone.light;
  ctx.beginPath(); ctx.arc(-13 * u, 0, (bowStyle === 'ring' ? 7.6 : 5.2) * u, Math.PI * 0.9, Math.PI * 1.55); ctx.stroke();
  // Collar + shaft
  fillRR(ctx, -6.4 * u, -3.4 * u, 3.6 * u, 6.8 * u, 1.4 * u, tone.dark);
  const shaft = vGrad(ctx, -2.4 * u, 2.4 * u, [[0, tone.light], [0.5, tone.mid], [1, tone.dark]]);
  fillRR(ctx, -4 * u, -2.3 * u, 21 * u, 4.6 * u, 2 * u, shaft);
  // Bit teeth
  ctx.fillStyle = tone.mid;
  ctx.fillRect(10.5 * u, 2 * u, 3.4 * u, 6.4 * u);
  ctx.fillRect(15.6 * u, 2 * u, 3.4 * u, 4.6 * u);
  ctx.strokeStyle = 'rgba(40,26,4,0.6)'; ctx.lineWidth = 1;
  ctx.strokeRect(10.5 * u, 2 * u, 3.4 * u, 6.4 * u);
  ctx.strokeRect(15.6 * u, 2 * u, 3.4 * u, 4.6 * u);
  ctx.restore();
}
function drawScrewdriverIcon(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(-0.62);
  const u = s / 40;
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2;
  // Amber translucent handle with grip ridges
  const handle = vGrad(ctx, -5.4 * u, 5.4 * u, [[0, '#ffb85c'], [0.45, '#d97c26'], [1, '#8a4a10']]);
  fillRR(ctx, -17 * u, -5.4 * u, 15 * u, 10.8 * u, 5 * u, handle);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  for (let i = 0; i < 4; i++) {
    line(ctx, (-14.5 + i * 3.4) * u, -4.4 * u, (-14.5 + i * 3.4) * u, 4.4 * u, 'rgba(90,45,5,0.55)', 1.6 * u);
  }
  fillRR(ctx, -2.6 * u, -3.6 * u, 3.4 * u, 7.2 * u, 1.2 * u, brassGrad(ctx, -3.6 * u, 3.6 * u));
  const shaft = vGrad(ctx, -1.8 * u, 1.8 * u, [[0, '#d7e2e6'], [0.5, '#8fa3ab'], [1, '#4a565e']]);
  fillRR(ctx, 0.6 * u, -1.8 * u, 15 * u, 3.6 * u, 1.4 * u, shaft);
  ctx.fillStyle = '#c8d6db'; // flathead tip
  ctx.beginPath();
  ctx.moveTo(15.4 * u, -2.5 * u); ctx.lineTo(19 * u, -1.1 * u);
  ctx.lineTo(19 * u, 1.1 * u); ctx.lineTo(15.4 * u, 2.5 * u);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
function drawTornNoteIcon(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(-0.09);
  const u = s / 40;
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2;
  const paper = vGrad(ctx, -14 * u, 14 * u, [[0, '#f6ead0'], [1, '#ddc491']]);
  ctx.fillStyle = paper;
  ctx.beginPath(); // torn lower-right edge
  ctx.moveTo(-11 * u, -14 * u); ctx.lineTo(11 * u, -14 * u); ctx.lineTo(11 * u, 4 * u);
  ctx.lineTo(7 * u, 8 * u); ctx.lineTo(9.5 * u, 11 * u); ctx.lineTo(4 * u, 12.5 * u);
  ctx.lineTo(5 * u, 14 * u); ctx.lineTo(-11 * u, 14 * u);
  ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(120,90,40,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  // Handwriting lines + the telltale "7:42"
  ctx.strokeStyle = 'rgba(58,44,28,0.75)'; ctx.lineWidth = 1.3 * u; ctx.lineCap = 'round';
  const rows = [[-8, -9.5, 6], [-8, -5.5, 8], [-8, -1.5, 4.5], [-8, 6.5, 5], [-8, 10, 2.5]];
  for (const [rx, ry, len] of rows) {
    ctx.beginPath();
    ctx.moveTo(rx * u, ry * u);
    ctx.bezierCurveTo((rx + len * 0.4) * u, (ry - 1.1) * u, (rx + len * 0.7) * u, (ry + 1) * u, (rx + len) * u, ry * u);
    ctx.stroke();
  }
  ctx.fillStyle = PAL.red;
  ctx.font = `700 ${7.5 * u}px ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('7:42', 1.5 * u, 2.6 * u);
  ctx.restore();
}
export function drawItemIcon(ctx, id, x, y, s) {
  switch (id) {
    case 'brass-key': drawKeyIcon(ctx, x, y, s, LOCK_TONES.brass, 'ring'); break;
    case 'silver-key': drawKeyIcon(ctx, x, y, s, { light: '#eef4f6', mid: '#b9c9cf', dark: '#6d7f86' }, 'clover'); break;
    case 'golden-key': drawKeyIcon(ctx, x, y, s, LOCK_TONES.gold, 'heart'); break;
    case 'screwdriver': drawScrewdriverIcon(ctx, x, y, s); break;
    case 'torn-note': drawTornNoteIcon(ctx, x, y, s); break;
    case 'brass-gear':
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 2;
      drawGear(ctx, x, y, s * 0.42, 10, 0.35, brassGrad(ctx, y - s * 0.42, y + s * 0.42), 'rgba(24,16,4,0.9)');
      ctx.restore();
      break;
    default: // unknown item: brass question medallion, never a blank
      circle(ctx, x, y, s * 0.36, brassGrad(ctx, y - s * 0.36, y + s * 0.36));
      ctx.fillStyle = '#2b1d07';
      ctx.font = `700 ${s * 0.5}px ${SERIF}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('?', x, y + 1);
  }
}

// ---------------------------------------------------------------------------
// Architecture — walls, wallpaper, wainscot, floor, window, chandelier
// ---------------------------------------------------------------------------
function drawWallpaper(ctx) {
  const wall = vGrad(ctx, 0, FLOOR_Y, [[0, PAL.wallTop], [0.55, PAL.wallMid], [1, PAL.wallLow]]);
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, STAGE_W, FLOOR_Y);
  // Damask diamond motif, staggered rows, very low contrast.
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 26, STAGE_W, 274); ctx.clip();
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 30; col++) {
      const cx = col * 46 + (row % 2 ? 23 : 0) + 8;
      const cy = 44 + row * 32;
      ctx.strokeStyle = 'rgba(120,190,185,0.075)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11); ctx.lineTo(cx + 8, cy); ctx.lineTo(cx, cy + 11); ctx.lineTo(cx - 8, cy);
      ctx.closePath(); ctx.stroke();
      circle(ctx, cx, cy, 1.7, 'rgba(201,150,46,0.13)');
      circle(ctx, cx, cy - 17, 1.1, 'rgba(120,190,185,0.09)');
      circle(ctx, cx, cy + 17, 1.1, 'rgba(120,190,185,0.09)');
    }
  }
  // Vertical wallpaper seams catching a hint of light.
  for (let x = 64; x < STAGE_W; x += 128) {
    line(ctx, x, 26, x, 300, 'rgba(0,0,0,0.20)', 1.4);
    line(ctx, x + 1.6, 26, x + 1.6, 300, 'rgba(160,220,210,0.045)', 1);
  }
  ctx.restore();
  // Crown moulding + picture rail.
  ctx.fillStyle = vGrad(ctx, 0, 26, [[0, '#081a1f'], [0.7, '#14383d'], [1, '#1d4a4c']]);
  ctx.fillRect(0, 0, STAGE_W, 24);
  line(ctx, 0, 24, STAGE_W, 24, PAL.brassDark, 2);
  line(ctx, 0, 27.5, STAGE_W, 27.5, 'rgba(240,195,92,0.35)', 1);
  for (let x = 10; x < STAGE_W; x += 26) { // dentil course
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x, 13, 12, 7);
    ctx.fillStyle = 'rgba(150,215,205,0.10)';
    ctx.fillRect(x, 13, 12, 1.6);
  }
}
function drawWainscot(ctx) {
  // Panelled lower wall, y 300..400, behind desk / lamp / plant.
  const y0 = 300;
  ctx.fillStyle = vGrad(ctx, y0, FLOOR_Y, [[0, '#11333a'], [1, '#0a2229']]);
  ctx.fillRect(0, y0, STAGE_W, FLOOR_Y - y0);
  ctx.fillStyle = vGrad(ctx, y0 - 6, y0 + 8, [[0, PAL.woodLight], [0.5, PAL.wood], [1, PAL.woodDark]]);
  ctx.fillRect(0, y0 - 6, STAGE_W, 11); // chair rail
  line(ctx, 0, y0 - 6, STAGE_W, y0 - 6, 'rgba(255,214,150,0.4)', 1.2);
  for (let i = 0; i < 9; i++) {
    const x = 26 + i * 140;
    strokeRR(ctx, x, y0 + 16, 112, 64, 4, 'rgba(0,0,0,0.5)', 3);
    strokeRR(ctx, x + 3, y0 + 19, 106, 58, 3, PAL.panelEdge, 1.6);
    fillRR(ctx, x + 9, y0 + 25, 94, 46, 3, 'rgba(0,0,0,0.16)');
    line(ctx, x + 9, y0 + 25, x + 103, y0 + 25, 'rgba(160,220,210,0.10)', 1.2);
  }
  // Skirting board.
  ctx.fillStyle = vGrad(ctx, 386, FLOOR_Y, [[0, '#1a3f42'], [1, '#081c20']]);
  ctx.fillRect(0, 386, STAGE_W, FLOOR_Y - 386);
  line(ctx, 0, 386, STAGE_W, 386, 'rgba(201,150,46,0.35)', 1.4);
}
function drawWoodFloor(ctx) {
  ctx.fillStyle = vGrad(ctx, FLOOR_Y, BAR_Y, [[0, '#54341c'], [0.4, PAL.floorA], [1, '#2c1a0b']]);
  ctx.fillRect(0, FLOOR_Y, STAGE_W, BAR_Y - FLOOR_Y);
  // Plank seams converging toward a vanishing point behind the clock.
  const vx = 640;
  for (let i = -9; i <= 9; i++) {
    const xTop = vx + i * 74;
    const xBot = vx + i * 118;
    line(ctx, xTop, FLOOR_Y, xBot, BAR_Y, 'rgba(16,8,2,0.65)', 1.8);
    line(ctx, xTop + 2, FLOOR_Y, xBot + 3, BAR_Y, 'rgba(255,205,140,0.07)', 1);
  }
  for (const [yy, a] of [[408, 0.35], [418, 0.45], [427, 0.55]]) {
    line(ctx, 0, yy, STAGE_W, yy, `rgba(16,8,2,${a})`, 1.4);
  }
  woodGrain(ctx, 0, FLOOR_Y, STAGE_W, BAR_Y - FLOOR_Y, 777, 0.10);
  // Warm reflection pool under the lamp, cool sheen under the window.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const warm = ctx.createRadialGradient(905, 414, 4, 905, 414, 190);
  warm.addColorStop(0, 'rgba(255,170,80,0.20)'); warm.addColorStop(1, 'rgba(255,170,80,0)');
  ctx.fillStyle = warm; ctx.fillRect(700, FLOOR_Y, 420, BAR_Y - FLOOR_Y);
  const cool = ctx.createRadialGradient(430, 416, 4, 430, 416, 240);
  cool.addColorStop(0, 'rgba(150,195,255,0.13)'); cool.addColorStop(1, 'rgba(150,195,255,0)');
  ctx.fillStyle = cool; ctx.fillRect(180, FLOOR_Y, 520, BAR_Y - FLOOR_Y);
  ctx.restore();
  line(ctx, 0, FLOOR_Y, STAGE_W, FLOOR_Y, 'rgba(0,0,0,0.7)', 2.4);
}
// Arched window above the desk: night sky, moon, rooftops, curtains,
// and the diagonal moonlight shaft that lands on the rug.
function drawMoonWindow(ctx, tMs) {
  const x = 282, y = 42, w = 196, h = 196;
  const cx = x + w / 2;
  groundShadow(ctx, cx, y + h + 14, w * 0.62, 10, 0.35);
  // Frame (arched top)
  const archPath = (inset) => {
    ctx.beginPath();
    ctx.moveTo(x + inset, y + h - inset);
    ctx.lineTo(x + inset, y + 58);
    ctx.arc(cx, y + 58, w / 2 - inset, Math.PI, 0);
    ctx.lineTo(x + w - inset, y + h - inset);
    ctx.closePath();
  };
  archPath(0);
  ctx.fillStyle = vGrad(ctx, y, y + h, [[0, PAL.woodLight], [1, PAL.woodDark]]);
  ctx.fill();
  archPath(9);
  const sky = vGrad(ctx, y, y + h, [[0, '#0a1a33'], [0.55, '#12294a'], [1, '#1d3a5c']]);
  ctx.fillStyle = sky; ctx.fill();
  ctx.save();
  archPath(9); ctx.clip();
  // Stars (seeded, twinkle is a slow sine — no flicker in shot mode).
  const r = seededRng(4242);
  for (let i = 0; i < 70; i++) {
    const sx = x + 12 + r() * (w - 24), sy = y + 8 + r() * (h - 60);
    const tw = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(tMs * 0.0012 + i * 1.7));
    circle(ctx, sx, sy, r() < 0.12 ? 1.7 : 1, `rgba(220,235,255,${tw.toFixed(2)})`);
  }
  // Moon with halo and maria.
  const mx = x + w - 52, my = y + 52;
  const halo = ctx.createRadialGradient(mx, my, 4, mx, my, 62);
  halo.addColorStop(0, 'rgba(190,220,255,0.5)'); halo.addColorStop(1, 'rgba(190,220,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath(); ctx.arc(mx, my, 62, 0, Math.PI * 2); ctx.fill();
  circle(ctx, mx, my, 21, '#eef4ff');
  circle(ctx, mx - 6, my - 4, 4.6, 'rgba(165,185,215,0.55)');
  circle(ctx, mx + 7, my + 6, 3.4, 'rgba(165,185,215,0.5)');
  circle(ctx, mx + 3, my - 10, 2.6, 'rgba(165,185,215,0.45)');
  circle(ctx, mx - 11, my + 8, 2.4, 'rgba(165,185,215,0.4)');
  // Distant rooftops + lit windows.
  ctx.fillStyle = '#0a1626';
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  const roofs = [[0, 150], [34, 150], [52, 132], [86, 132], [104, 146], [140, 146], [158, 128], [196, 128], [196, 196]];
  for (const [rx, ry] of roofs) ctx.lineTo(x + rx, y + ry);
  ctx.closePath(); ctx.fill();
  const r2 = seededRng(99);
  for (let i = 0; i < 16; i++) {
    const wx = x + 8 + r2() * (w - 20), wy = y + 148 + r2() * 38;
    ctx.fillStyle = r2() < 0.6 ? 'rgba(255,196,100,0.9)' : 'rgba(160,200,240,0.7)';
    ctx.fillRect(wx, wy, 3.4, 4.6);
  }
  // Glass sheen diagonal.
  ctx.fillStyle = 'rgba(190,225,255,0.07)';
  ctx.beginPath();
  ctx.moveTo(x + 30, y + h); ctx.lineTo(x + 96, y); ctx.lineTo(x + 128, y); ctx.lineTo(x + 74, y + h);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // Mullions
  ctx.strokeStyle = PAL.woodDark; ctx.lineWidth = 6;
  line(ctx, cx, y + 6, cx, y + h - 6, PAL.woodDark, 6);
  line(ctx, x + 10, y + 104, x + w - 10, y + 104, PAL.woodDark, 6);
  line(ctx, cx, y + 58, x + 22, y + 22, PAL.woodDark, 4.5);
  line(ctx, cx, y + 58, x + w - 22, y + 22, PAL.woodDark, 4.5);
  archPath(9); ctx.strokeStyle = 'rgba(255,214,150,0.28)'; ctx.lineWidth = 1.6; ctx.stroke();
  archPath(0); ctx.strokeStyle = 'rgba(20,10,2,0.85)'; ctx.lineWidth = 2.4; ctx.stroke();
  // Sill with a tiny pocket watch resting on it.
  fillRR(ctx, x - 8, y + h - 2, w + 16, 10, 3, vGrad(ctx, y + h, y + h + 10, [[0, PAL.woodLight], [1, PAL.woodDark]]));
  circle(ctx, x + 34, y + h - 9, 8, brassGrad(ctx, y + h - 17, y + h - 1));
  circle(ctx, x + 34, y + h - 9, 6, PAL.cream);
  line(ctx, x + 34, y + h - 9, x + 34, y + h - 13.5, PAL.ink, 1.4);
  line(ctx, x + 34, y + h - 9, x + 37.5, y + h - 7, PAL.ink, 1.4);
  // Heavy teal curtains with gold tiebacks.
  for (const side of [-1, 1]) {
    const ex = side < 0 ? x - 4 : x + w + 4;
    ctx.fillStyle = vGrad(ctx, y, y + h, [[0, '#17555a'], [0.6, '#0f3d42'], [1, '#0a2c30']]);
    ctx.beginPath();
    ctx.moveTo(ex, y - 6);
    ctx.bezierCurveTo(ex + side * 26, y + 40, ex + side * 6, y + 110, ex + side * 20, y + h + 8);
    ctx.lineTo(ex - side * 14, y + h + 8);
    ctx.bezierCurveTo(ex - side * 2, y + 110, ex - side * 16, y + 44, ex - side * 12, y - 6);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
    for (let i = 0; i < 3; i++) { // fold shading
      ctx.strokeStyle = i % 2 ? 'rgba(0,0,0,0.28)' : 'rgba(140,220,210,0.13)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(ex + side * (2 + i * 6), y + 2);
      ctx.bezierCurveTo(ex + side * (10 + i * 5), y + 70, ex + side * (2 + i * 5), y + 140, ex + side * (8 + i * 5), y + h + 4);
      ctx.stroke();
    }
    circle(ctx, ex + side * 8, y + 128, 4.5, brassGrad(ctx, y + 123, y + 133)); // tieback
  }
  line(ctx, x - 22, y - 10, x + w + 22, y - 10, PAL.brassDark, 4); // curtain rod
  circle(ctx, x - 26, y - 10, 6, brassGrad(ctx, y - 16, y - 4));
  circle(ctx, x + w + 26, y - 10, 6, brassGrad(ctx, y - 16, y - 4));
  // Moonlight shaft slanting down-right onto the rug.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const shaft = ctx.createLinearGradient(x + 40, y + 60, 760, 420);
  shaft.addColorStop(0, 'rgba(165,205,255,0.15)');
  shaft.addColorStop(1, 'rgba(165,205,255,0.015)');
  ctx.fillStyle = shaft;
  ctx.beginPath();
  ctx.moveTo(x + 26, y + 96); ctx.lineTo(x + w - 18, y + 60);
  ctx.lineTo(820, 424); ctx.lineTo(540, 428);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
// Brass chandelier above the safe: three candle flames, crystal drops.
function drawChandelier(ctx, tMs) {
  const cx = 1024, topY = 0;
  lampGlow(ctx, cx, 66, 168, tMs, '#ffb85c');
  line(ctx, cx, topY, cx, 34, PAL.brassDark, 3.4);
  for (let i = 0; i < 4; i++) circle(ctx, cx, 6 + i * 8, 2.6, PAL.brass); // chain links
  circle(ctx, cx, 40, 7, brassGrad(ctx, 33, 47));
  // Curved arms
  for (const dx of [-58, 0, 58]) {
    ctx.strokeStyle = PAL.brassDark; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, 52);
    ctx.bezierCurveTo(cx + dx * 0.55, 78, cx + dx * 0.92, 74, cx + dx, 56);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,227,163,0.5)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, 50.6);
    ctx.bezierCurveTo(cx + dx * 0.55, 76, cx + dx * 0.92, 72, cx + dx, 54.6);
    ctx.stroke();
    // Candle cup + candle + flame (slow sway, deterministic)
    const fx = cx + dx, fy = 56;
    ctx.fillStyle = brassGrad(ctx, fy - 2, fy + 7);
    ctx.beginPath();
    ctx.moveTo(fx - 9, fy); ctx.lineTo(fx + 9, fy); ctx.lineTo(fx + 4, fy + 7); ctx.lineTo(fx - 4, fy + 7);
    ctx.closePath(); ctx.fill();
    fillRR(ctx, fx - 3.4, fy - 17, 6.8, 17, 2, vGrad(ctx, fy - 17, fy, [[0, '#fdf3d8'], [1, '#e3cf9e']]));
    const sway = Math.sin(tMs * 0.0021 + dx) * 1.1;
    const flame = ctx.createRadialGradient(fx + sway, fy - 23, 0, fx + sway, fy - 23, 11);
    flame.addColorStop(0, 'rgba(255,246,210,0.95)');
    flame.addColorStop(0.4, 'rgba(255,190,90,0.75)');
    flame.addColorStop(1, 'rgba(255,150,50,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(fx + sway, fy - 33);
    ctx.bezierCurveTo(fx + 4.6, fy - 25, fx + 3.6, fy - 19, fx, fy - 17.4);
    ctx.bezierCurveTo(fx - 3.6, fy - 19, fx - 4.6, fy - 25, fx + sway, fy - 33);
    ctx.fill();
  }
  // Crystal drops strung between arms.
  const r = seededRng(5150);
  for (let i = 0; i < 15; i++) {
    const px = cx - 56 + i * 8;
    const py = 72 + Math.sin((i / 14) * Math.PI) * 13 + r() * 2;
    ctx.fillStyle = 'rgba(215,238,255,0.75)';
    ctx.beginPath();
    ctx.moveTo(px, py - 4); ctx.lineTo(px + 2.6, py + 1); ctx.lineTo(px, py + 5); ctx.lineTo(px - 2.6, py + 1);
    ctx.closePath(); ctx.fill();
  }
  circle(ctx, cx, 86, 5, brassGrad(ctx, 81, 91));
}

// ---------------------------------------------------------------------------
// Furniture & props (concept art, painted at contract hotspots)
// ---------------------------------------------------------------------------
const BOOK_COLORS = ['#7a2e26', '#274d5e', '#3f6b4a', '#8a6414', '#4a2f5e', '#93502a',
  '#1d5a5e', '#6b2737', '#556b2f', '#7d552e', '#2e4a7a', '#8e2f2a'];
function drawBookRow(ctx, x, shelfY, w, seed, maxH = 52) {
  const r = seededRng(seed);
  let bx = x;
  while (bx < x + w - 12) {
    if (r() < 0.07) { bx += 10 + r() * 14; continue; } // gap
    const bw = 11 + r() * 9;
    const bh = maxH * (0.78 + r() * 0.26);
    const col = BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)];
    const lean = r() < 0.08 ? (r() - 0.5) * 0.16 : 0;
    ctx.save();
    ctx.translate(bx + bw / 2, shelfY);
    ctx.rotate(lean);
    ctx.fillStyle = vGrad(ctx, -bh, 0, [[0, col], [1, 'rgba(0,0,0,0.45)']]);
    // (gradient overlay trick: base colour then shade)
    ctx.fillStyle = col;
    ctx.fillRect(-bw / 2, -bh, bw, bh);
    const shade = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    shade.addColorStop(0, 'rgba(255,255,255,0.16)');
    shade.addColorStop(0.35, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = shade;
    ctx.fillRect(-bw / 2, -bh, bw, bh);
    // Gilt spine bands + title patch
    ctx.fillStyle = 'rgba(240,195,92,0.85)';
    ctx.fillRect(-bw / 2 + 1.5, -bh + 5, bw - 3, 1.8);
    ctx.fillRect(-bw / 2 + 1.5, -bh + 9.5, bw - 3, 1.2);
    ctx.fillRect(-bw / 2 + 1.5, -8, bw - 3, 1.8);
    if (r() < 0.55) {
      ctx.fillStyle = 'rgba(243,229,195,0.88)';
      ctx.fillRect(-bw / 2 + 2.5, -bh + 15, bw - 5, 9);
      ctx.fillStyle = 'rgba(58,44,28,0.8)';
      ctx.fillRect(-bw / 2 + 4, -bh + 18, bw - 8, 1.3);
      ctx.fillRect(-bw / 2 + 4, -bh + 21.2, bw - 10, 1.3);
    }
    ctx.restore();
    bx += bw + 1.6;
  }
}
function drawGlobe(ctx, cx, cy, r) {
  ctx.save();
  groundShadow(ctx, cx, cy + r + 9, r * 0.95, 5, 0.4);
  // Stand
  ctx.fillStyle = PAL.woodDark;
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy + r + 9); ctx.lineTo(cx + r * 0.62, cy + r + 9);
  ctx.lineTo(cx + r * 0.3, cy + r * 0.72); ctx.lineTo(cx - r * 0.3, cy + r * 0.72);
  ctx.closePath(); ctx.fill();
  line(ctx, cx, cy + r * 0.72, cx, cy + r * 0.3, PAL.brassDark, 3.4);
  // Tilted sphere with meridian ring
  ctx.translate(cx, cy); ctx.rotate(-0.41);
  const ocean = ctx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.15, 0, 0, r);
  ocean.addColorStop(0, '#7fb3b0'); ocean.addColorStop(0.6, '#2e6b72'); ocean.addColorStop(1, '#143a42');
  circle(ctx, 0, 0, r, ocean);
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#c9a45c'; // parchment continents
  const blobs = [[-0.42, -0.3, 0.34, 0.26], [0.18, -0.42, 0.3, 0.2], [0.34, 0.12, 0.26, 0.34],
    [-0.2, 0.38, 0.3, 0.2], [0.62, -0.08, 0.16, 0.14]];
  for (const [bx, by, bw, bh] of blobs) {
    ctx.beginPath();
    ctx.ellipse(bx * r, by * r, bw * r, bh * r, bx, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(240,225,180,0.35)'; ctx.lineWidth = 1;
  for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) {
    ctx.beginPath(); ctx.ellipse(0, 0, Math.abs(k) * r + 2, r, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, k * r, r, r * 0.22, 0, 0, Math.PI); ctx.stroke();
  }
  const sheen = ctx.createRadialGradient(-r * 0.4, -r * 0.45, 0, -r * 0.4, -r * 0.45, r * 0.9);
  sheen.addColorStop(0, 'rgba(255,255,255,0.4)'); sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
  ctx.strokeStyle = PAL.brass; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.ellipse(0, 0, r + 4.5, r + 4.5, 0, Math.PI * 0.72, Math.PI * 2.28); ctx.stroke();
  circle(ctx, 0, -r - 4.5, 3, PAL.brassLight);
  ctx.restore();
}
function drawHourglass(ctx, cx, baseY, h = 46) {
  const w = h * 0.52;
  ctx.save();
  ctx.translate(cx, baseY);
  groundShadow(ctx, 0, 2, w * 0.7, 4, 0.4);
  for (const yy of [-h, -4]) { // caps
    fillRR(ctx, -w / 2, yy, w, 5, 2.4, vGrad(ctx, yy, yy + 5, [[0, PAL.woodLight], [1, PAL.woodDark]]));
  }
  for (const sx of [-1, 1]) line(ctx, sx * (w / 2 - 2.4), -h + 4, sx * (w / 2 - 2.4), -5, PAL.brassDark, 2.6);
  // Glass bulbs
  const glass = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
  glass.addColorStop(0, 'rgba(200,230,240,0.10)');
  glass.addColorStop(0.4, 'rgba(220,242,250,0.34)');
  glass.addColorStop(1, 'rgba(200,230,240,0.08)');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-w * 0.36, -h + 5);
  ctx.bezierCurveTo(-w * 0.38, -h * 0.66, -2.2, -h * 0.56, -2.2, -h * 0.5);
  ctx.bezierCurveTo(-2.2, -h * 0.44, -w * 0.38, -h * 0.34, -w * 0.36, -5);
  ctx.lineTo(w * 0.36, -5);
  ctx.bezierCurveTo(w * 0.38, -h * 0.34, 2.2, -h * 0.44, 2.2, -h * 0.5);
  ctx.bezierCurveTo(2.2, -h * 0.56, w * 0.38, -h * 0.66, w * 0.36, -h + 5);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(220,242,250,0.5)'; ctx.lineWidth = 1.1; ctx.stroke();
  // Sand: cone below, dwindling pile above, thin falling thread.
  ctx.fillStyle = '#e8c87a';
  ctx.beginPath();
  ctx.moveTo(-w * 0.3, -6); ctx.lineTo(0, -h * 0.3); ctx.lineTo(w * 0.3, -6);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-w * 0.26, -h * 0.62); ctx.lineTo(w * 0.26, -h * 0.62); ctx.lineTo(0, -h * 0.5);
  ctx.closePath(); ctx.fill();
  line(ctx, 0, -h * 0.5, 0, -h * 0.31, 'rgba(232,200,122,0.9)', 1.3);
  ctx.restore();
}
// Bookshelf 30..250 / 60..360 — packed shelves, globe, hourglass, ladder.
function drawBookshelf(ctx) {
  const x = 30, y = 60, w = 220, h = 300;
  groundShadow(ctx, x + w / 2, 404, w * 0.58, 12, 0.5);
  // Carcase
  ctx.fillStyle = vGrad(ctx, y, y + h, [[0, '#4c3018'], [1, '#2e1c0d']]);
  fillRR(ctx, x, y, w, h, 5, vGrad(ctx, y, y + h, [[0, '#4c3018'], [1, '#2e1c0d']]));
  woodGrain(ctx, x, y, w, h, 31, 0.13, true);
  // Cornice + plinth
  fillRR(ctx, x - 6, y - 8, w + 12, 16, 4, vGrad(ctx, y - 8, y + 8, [[0, PAL.woodLight], [1, PAL.woodDark]]));
  line(ctx, x - 6, y - 8, x + w + 6, y - 8, 'rgba(255,214,150,0.45)', 1.4);
  fillRR(ctx, x - 4, y + h - 14, w + 8, 18, 3, vGrad(ctx, y + h - 14, y + h + 4, [[0, PAL.wood], [1, PAL.woodDark]]));
  // Interior cavity
  const ix = x + 13, iw = w - 26;
  ctx.fillStyle = '#170e05';
  ctx.fillRect(ix, y + 12, iw, h - 30);
  const shelves = [y + 86, y + 158, y + 230, y + h - 18];
  // Shelf 1: globe + hourglass + a few tall atlases
  drawBookRow(ctx, ix + 4, shelves[0], 74, 101, 58);
  drawGlobe(ctx, ix + 122, shelves[0] - 38, 27);
  drawHourglass(ctx, ix + 172, shelves[0], 52);
  // Shelves 2–3: dense book rows (one with a horizontal stack + brass telescope)
  drawBookRow(ctx, ix + 4, shelves[1], iw - 8, 202, 56);
  drawBookRow(ctx, ix + 4, shelves[2], 118, 303, 54);
  let stackY = shelves[2];
  const stackCols = ['#6b2737', '#274d5e', '#8a6414'];
  for (let i = 0; i < 3; i++) {
    const bw = 62 - i * 7, bh = 11;
    stackY -= bh;
    fillRR(ctx, ix + 128 + i * 3, stackY, bw, bh, 2, stackCols[i]);
    ctx.fillStyle = 'rgba(243,229,195,0.9)';
    ctx.fillRect(ix + 128 + i * 3 + bw - 7, stackY + 2, 5, bh - 4);
    line(ctx, ix + 131 + i * 3, stackY + 3, ix + 128 + i * 3 + bw - 10, stackY + 3, 'rgba(240,195,92,0.8)', 1.4);
  }
  // Shelf 4: big ledgers + a small strongbox
  drawBookRow(ctx, ix + 4, shelves[3], 128, 404, 60);
  const sbx = ix + 142, sby = shelves[3] - 34;
  fillRR(ctx, sbx, sby, 44, 34, 3, ironGrad(ctx, sbx, sbx + 44));
  strokeRR(ctx, sbx, sby, 44, 34, 3, 'rgba(0,0,0,0.7)', 1.6);
  line(ctx, sbx, sby + 11, sbx + 44, sby + 11, 'rgba(0,0,0,0.6)', 2);
  fillRR(ctx, sbx + 17, sby + 8, 10, 12, 2, brassGrad(ctx, sby + 8, sby + 20));
  circle(ctx, sbx + 22, sby + 14, 2.4, '#140d04');
  // Shelf boards with lit front edges
  for (const sy of shelves) {
    ctx.fillStyle = vGrad(ctx, sy, sy + 8, [[0, PAL.woodLight], [1, PAL.woodDark]]);
    ctx.fillRect(ix - 3, sy, iw + 6, 8);
    line(ctx, ix - 3, sy, ix + iw + 3, sy, 'rgba(255,214,150,0.4)', 1.2);
  }
  // Side pilasters + brass corner brackets
  for (const px of [x + 2, x + w - 11]) {
    ctx.fillStyle = vGrad(ctx, y, y + h, [[0, '#5f3d1e'], [1, '#38220f']]);
    ctx.fillRect(px, y + 8, 9, h - 20);
    line(ctx, px + 4.5, y + 14, px + 4.5, y + h - 16, 'rgba(0,0,0,0.4)', 1.6);
  }
  // Rolling ladder leaning on the right side
  ctx.save();
  ctx.strokeStyle = PAL.wood; ctx.lineWidth = 5; ctx.lineCap = 'round';
  line(ctx, x + w - 26, y + 30, x + w + 16, 398, PAL.wood, 5.5);
  line(ctx, x + w - 52, y + 30, x + w - 10, 398, PAL.wood, 5.5);
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const ly = y + 58 + t * 308;
    line(ctx, x + w - 49 + t * 40, ly, x + w - 23 + t * 40, ly, PAL.woodLight, 4);
  }
  circle(ctx, x + w + 16, 402, 5.5, PAL.brassDark);
  circle(ctx, x + w - 10, 402, 5.5, PAL.brassDark);
  ctx.restore();
}
// Desk 270..500 / 250..390 with LOCK 1 drawer (350..430 / 300..350).
function drawDeskWithDrawerLock(ctx, state, tMs) {
  const open = !!state.flags.drawerOpen;
  groundShadow(ctx, 388, 404, 138, 13, 0.52);
  // Legs (turned profile hinted with collars)
  for (const lx of [284, 472]) {
    ctx.fillStyle = vGrad(ctx, 330, 400, [[0, PAL.wood], [1, PAL.woodDark]]);
    ctx.fillRect(lx, 328, 15, 72);
    fillRR(ctx, lx - 2, 342, 19, 7, 3, PAL.woodLight);
    fillRR(ctx, lx - 2, 380, 19, 7, 3, PAL.woodLight);
    line(ctx, lx + 2, 330, lx + 2, 398, 'rgba(255,214,150,0.25)', 1.6);
  }
  line(ctx, 291, 372, 479, 372, PAL.woodDark, 7); // stretcher
  // Kneehole back panel
  ctx.fillStyle = '#241407';
  ctx.fillRect(300, 356, 172, 40);
  // Desktop with bevelled front edge (slight perspective)
  ctx.fillStyle = vGrad(ctx, 252, 282, [[0, '#8a5f30'], [0.55, '#6b4520'], [1, '#4c3018']]);
  ctx.beginPath();
  ctx.moveTo(262, 274); ctx.lineTo(282, 252); ctx.lineTo(500, 252); ctx.lineTo(508, 274);
  ctx.lineTo(508, 288); ctx.lineTo(262, 288);
  ctx.closePath(); ctx.fill();
  woodGrain(ctx, 262, 252, 246, 34, 55, 0.15);
  line(ctx, 262, 274, 508, 274, 'rgba(255,220,160,0.5)', 1.6);
  line(ctx, 262, 288, 508, 288, 'rgba(0,0,0,0.65)', 2);
  // Leather writing inset
  fillRR(ctx, 316, 256, 150, 15, 3, vGrad(ctx, 256, 271, [[0, '#1d4a3e'], [1, '#12332a']]));
  strokeRR(ctx, 319, 258.5, 144, 10, 2, 'rgba(240,195,92,0.55)', 1);
  // Props: open ledger, inkwell + quill, stacked books, pocket watch, candle stub
  ctx.save();
  ctx.translate(392, 264); ctx.rotate(-0.03);
  ctx.fillStyle = '#e8d9b0';
  ctx.beginPath();
  ctx.moveTo(0, -7); ctx.quadraticCurveTo(-22, -10, -40, -6); ctx.lineTo(-40, 6);
  ctx.quadraticCurveTo(-20, 3, 0, 7); ctx.quadraticCurveTo(20, 3, 40, 6);
  ctx.lineTo(40, -6); ctx.quadraticCurveTo(22, -10, 0, -7);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(120,90,40,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  line(ctx, 0, -7, 0, 7, 'rgba(120,90,40,0.55)', 1.2);
  ctx.strokeStyle = 'rgba(58,44,28,0.65)'; ctx.lineWidth = 1.1;
  for (let i = 0; i < 3; i++) {
    line(ctx, -34, -3 + i * 3.6, -7, -4 + i * 3.6, 'rgba(58,44,28,0.6)', 1.1);
    line(ctx, 7, -4 + i * 3.6, 34, -3 + i * 3.6, 'rgba(58,44,28,0.6)', 1.1);
  }
  ctx.restore();
  // Inkwell + quill
  fillRR(ctx, 448, 258, 17, 13, 3, vGrad(ctx, 258, 271, [[0, '#2c3438'], [1, '#10161a']]));
  circle(ctx, 456.5, 259, 5.4, '#0a0f12');
  circle(ctx, 456.5, 259, 3.6, '#1d2f4a');
  ctx.strokeStyle = '#f3e5c3'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(457, 258); ctx.quadraticCurveTo(472, 240, 486, 234); ctx.stroke();
  ctx.fillStyle = 'rgba(243,229,195,0.92)';
  ctx.beginPath();
  ctx.moveTo(486, 234); ctx.quadraticCurveTo(472, 236, 464, 248);
  ctx.quadraticCurveTo(476, 246, 486, 234);
  ctx.fill();
  // Book stack left, pocket watch right
  let by = 272;
  for (const [bw, col] of [[54, '#6b2737'], [46, '#274d5e']]) {
    by -= 10;
    fillRR(ctx, 286, by, bw, 10, 2, col);
    ctx.fillStyle = 'rgba(243,229,195,0.9)';
    ctx.fillRect(286 + bw - 6, by + 2, 4.4, 6);
    line(ctx, 289, by + 2.6, 286 + bw - 9, by + 2.6, 'rgba(240,195,92,0.85)', 1.3);
  }
  circle(ctx, 486, 266, 9, brassGrad(ctx, 257, 275));
  circle(ctx, 486, 266, 7, PAL.cream);
  line(ctx, 486, 266, 486, 261, PAL.ink, 1.4);
  line(ctx, 486, 266, 490, 268.4, PAL.ink, 1.4);
  circle(ctx, 486, 254.5, 3, 'rgba(0,0,0,0)');
  ctx.strokeStyle = PAL.brass; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(486, 254.5, 3, 0, Math.PI * 2); ctx.stroke();
  // Drawer bank: two side drawers + the locked centre drawer.
  ctx.fillStyle = vGrad(ctx, 288, 358, [[0, '#54341c'], [1, '#38220f']]);
  ctx.fillRect(272, 288, 228, 70);
  woodGrain(ctx, 272, 288, 228, 70, 66, 0.12);
  const sideDrawer = (dx) => {
    fillRR(ctx, dx, 296, 62, 54, 3, vGrad(ctx, 296, 350, [[0, '#6b4520'], [1, '#4c3018']]));
    strokeRR(ctx, dx + 4, 300, 54, 46, 2, 'rgba(0,0,0,0.45)', 1.6);
    strokeRR(ctx, dx + 7, 303, 48, 40, 2, 'rgba(255,214,150,0.18)', 1.1);
    circle(ctx, dx + 31, 323, 5, brassGrad(ctx, 318, 328));
    circle(ctx, dx + 29.6, 321.6, 1.8, 'rgba(255,255,255,0.65)');
  };
  sideDrawer(280);
  sideDrawer(436);
  // Centre drawer — contract rect 350..430 / 300..350.
  if (!open) {
    fillRR(ctx, 350, 300, 80, 50, 3, vGrad(ctx, 300, 350, [[0, '#77502a'], [1, '#54341c']]));
    strokeRR(ctx, 354, 304, 72, 42, 2, 'rgba(0,0,0,0.5)', 1.8);
    strokeRR(ctx, 357.5, 307.5, 65, 35, 2, 'rgba(255,214,150,0.22)', 1.1);
    // Hasp plate + LOCK 1 brass padlock, dead centre and unmissable.
    fillRR(ctx, 382, 306, 16, 20, 2, brassGrad(ctx, 306, 326));
    rivet(ctx, 390, 310, 2.2, PAL.brassDark);
    drawPadlock(ctx, 390, 331, 34, LOCK_TONES.brass, false, true);
    drawStarGlint(ctx, 390, 333, 13 + Math.sin(tMs * 0.002) * 2, tMs * 0.0004, 0.55);
  } else {
    // Open: dark cavity, drawer box pulled toward the viewer, contents glow.
    ctx.fillStyle = '#140b04';
    ctx.fillRect(350, 300, 80, 50);
    const glow = ctx.createRadialGradient(390, 326, 2, 390, 326, 52);
    glow.addColorStop(0, 'rgba(255,205,120,0.5)'); glow.addColorStop(1, 'rgba(255,205,120,0)');
    ctx.fillStyle = glow; ctx.fillRect(336, 288, 108, 76);
    // Drawer sides in perspective + front panel dropped lower
    ctx.fillStyle = '#6b4520';
    ctx.beginPath();
    ctx.moveTo(352, 336); ctx.lineTo(340, 362); ctx.lineTo(340, 392); ctx.lineTo(352, 368);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(428, 336); ctx.lineTo(440, 362); ctx.lineTo(440, 392); ctx.lineTo(428, 368);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a5f30'; // drawer floor
    ctx.beginPath();
    ctx.moveTo(352, 336); ctx.lineTo(428, 336); ctx.lineTo(440, 362); ctx.lineTo(340, 362);
    ctx.closePath(); ctx.fill();
    woodGrain(ctx, 340, 336, 100, 26, 67, 0.14);
    // Contents: screwdriver + torn note still visible until taken (icons read clearly)
    drawItemIcon(ctx, 'screwdriver', 372, 348, 34);
    drawItemIcon(ctx, 'torn-note', 408, 348, 32);
    // Front panel
    fillRR(ctx, 340, 362, 100, 34, 3, vGrad(ctx, 362, 396, [[0, '#77502a'], [1, '#4c3018']]));
    strokeRR(ctx, 345, 366, 90, 26, 2, 'rgba(0,0,0,0.45)', 1.6);
    circle(ctx, 390, 379, 5, brassGrad(ctx, 374, 384));
    // Sprung padlock hanging from the hasp
    drawPadlock(ctx, 390, 318, 27, LOCK_TONES.brass, true, false);
  }
  drawLockPlaque(ctx, 390, open ? 412 : 366, 1, open ? 'DRAWER OPEN' : 'DRAWER', open);
}
// Potted fern 20..110 / 330..430 — terracotta pot, layered fronds.
function drawPottedFern(ctx, tMs) {
  groundShadow(ctx, 65, 428, 52, 9, 0.5);
  const sway = Math.sin(tMs * 0.0009) * 1.6;
  // Fronds behind the pot rim
  const frond = (ang, len, tone, width) => {
    const bx = 65, by = 372;
    const ex = bx + Math.cos(ang) * len + sway, ey = by + Math.sin(ang) * len;
    const mx = bx + Math.cos(ang) * len * 0.55, my = by + Math.sin(ang) * len * 0.72 - 14;
    ctx.strokeStyle = tone; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(mx, my, ex, ey); ctx.stroke();
    // Leaflets along the frond
    ctx.lineWidth = 1.7;
    for (let i = 1; i <= 6; i++) {
      const t = i / 7;
      const px = (1 - t) * (1 - t) * bx + 2 * (1 - t) * t * mx + t * t * ex;
      const py = (1 - t) * (1 - t) * by + 2 * (1 - t) * t * my + t * t * ey;
      const ll = (1 - t) * 13 + 3;
      line(ctx, px, py, px - ll * 0.8, py - ll * 0.45, tone, 1.7);
      line(ctx, px, py, px + ll * 0.8, py - ll * 0.45, tone, 1.7);
    }
  };
  const fronds = [
    [-2.75, 74, '#1e4d33', 3.4], [-2.35, 88, '#276544', 3.8], [-1.95, 96, '#2f7a4e', 4],
    [-1.57, 104, '#35915c', 4.2], [-1.2, 96, '#2f7a4e', 4], [-0.82, 86, '#276544', 3.8],
    [-0.42, 72, '#1e4d33', 3.4], [-1.75, 78, '#3fa468', 3.2], [-1.38, 82, '#3fa468', 3.2],
  ];
  for (const [a, l, c, w] of fronds) frond(a, l, c, w);
  // Terracotta pot with rim, saucer and painted band
  ctx.fillStyle = vGrad(ctx, 420, 432, [[0, '#8a4a30'], [1, '#5e2f1c']]);
  ctx.beginPath(); ctx.ellipse(65, 426, 40, 7, 0, 0, Math.PI * 2); ctx.fill();
  const pot = vGrad(ctx, 368, 426, [[0, '#b06a42'], [0.5, '#96522f'], [1, '#6e3a20']]);
  ctx.fillStyle = pot;
  ctx.beginPath();
  ctx.moveTo(33, 376); ctx.lineTo(97, 376); ctx.lineTo(88, 424); ctx.lineTo(42, 424);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.moveTo(78, 376); ctx.lineTo(97, 376); ctx.lineTo(88, 424); ctx.lineTo(72, 424);
  ctx.closePath(); ctx.fill();
  fillRR(ctx, 28, 364, 74, 15, 4, vGrad(ctx, 364, 379, [[0, '#c07a4e'], [1, '#8a4a2a']]));
  line(ctx, 28, 364, 102, 364, 'rgba(255,220,180,0.5)', 1.6);
  ctx.fillStyle = '#2a1a0e'; // soil
  ctx.beginPath(); ctx.ellipse(65, 366, 33, 5.4, 0, 0, Math.PI * 2); ctx.fill();
  // Painted diamond band
  ctx.strokeStyle = 'rgba(240,195,92,0.75)'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 5; i++) {
    const cx = 44 + i * 10.5, cy = 398;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 6); ctx.lineTo(cx + 4.4, cy); ctx.lineTo(cx, cy + 6); ctx.lineTo(cx - 4.4, cy);
    ctx.closePath(); ctx.stroke();
  }
  line(ctx, 37, 386, 93, 386, 'rgba(240,195,92,0.5)', 1.4);
  line(ctx, 40, 412, 90, 412, 'rgba(0,0,0,0.3)', 1.6);
}
// Persian rug 430..850 / 390..432 — perspective trapezoid, medallion,
// curled left corner hiding the brass key (glint until taken).
function drawPersianRug(ctx, state, tMs) {
  const keyThere = !state.flags.rugKey;
  ctx.save();
  // Trapezoid in floor perspective
  const rugPath = () => {
    ctx.beginPath();
    ctx.moveTo(462, 392); ctx.lineTo(820, 392); ctx.lineTo(856, 430); ctx.lineTo(428, 430);
    ctx.closePath();
  };
  groundShadow(ctx, 642, 430, 228, 9, 0.45);
  rugPath();
  ctx.fillStyle = vGrad(ctx, 392, 430, [[0, '#6e2430'], [0.55, '#7d2a34'], [1, '#571a24']]);
  ctx.fill();
  ctx.save();
  rugPath(); ctx.clip();
  // Border bands
  ctx.strokeStyle = '#c9962e'; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(470, 396); ctx.lineTo(812, 396); ctx.lineTo(844, 426); ctx.lineTo(440, 426);
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#1d4a4c'; ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(480, 399.5); ctx.lineTo(802, 399.5); ctx.lineTo(830, 422.5); ctx.lineTo(452, 422.5);
  ctx.closePath(); ctx.stroke();
  // Border diamonds
  ctx.fillStyle = 'rgba(240,195,92,0.9)';
  for (let i = 0; i < 13; i++) {
    const cx = 486 + i * 26.5;
    for (const cy of [397.5, 424.5]) {
      ctx.beginPath();
      ctx.moveTo(cx, cy - 3.4); ctx.lineTo(cx + 4.6, cy); ctx.lineTo(cx, cy + 3.4); ctx.lineTo(cx - 4.6, cy);
      ctx.closePath(); ctx.fill();
    }
  }
  // Central medallion (flattened by perspective)
  ctx.save();
  ctx.translate(642, 411); ctx.scale(1, 0.34);
  for (const [r, col, lw] of [[86, '#c9962e', 5], [70, '#1d4a4c', 9], [52, '#c9962e', 4], [34, '#8e2f2a', 10]]) {
    ctx.strokeStyle = col; ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(0, -r); ctx.lineTo(r * 1.5, 0); ctx.lineTo(0, r); ctx.lineTo(-r * 1.5, 0);
    ctx.closePath(); ctx.stroke();
  }
  circle(ctx, 0, 0, 15, '#c9962e');
  circle(ctx, 0, 0, 8, '#571a24');
  ctx.restore();
  // Field motifs
  const r = seededRng(2024);
  for (let i = 0; i < 42; i++) {
    const mx = 486 + r() * 312, my = 402 + r() * 18;
    if (Math.abs(mx - 642) < 108 && Math.abs(my - 411) < 9) continue;
    ctx.fillStyle = r() < 0.5 ? 'rgba(240,195,92,0.55)' : 'rgba(150,210,200,0.4)';
    ctx.beginPath();
    ctx.moveTo(mx, my - 3); ctx.lineTo(mx + 4, my); ctx.lineTo(mx, my + 3); ctx.lineTo(mx - 4, my);
    ctx.closePath(); ctx.fill();
  }
  // Worn sheen where feet pass + moonlight pool
  const sheen = ctx.createRadialGradient(620, 412, 8, 620, 412, 210);
  sheen.addColorStop(0, 'rgba(255,230,190,0.13)'); sheen.addColorStop(1, 'rgba(255,230,190,0)');
  ctx.fillStyle = sheen; ctx.fillRect(428, 390, 428, 42);
  ctx.restore();
  rugPath();
  ctx.strokeStyle = 'rgba(20,6,8,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  // Fringe on the near edge
  ctx.strokeStyle = 'rgba(232,217,176,0.75)'; ctx.lineWidth = 1.6;
  for (let x = 438; x <= 848; x += 9) line(ctx, x, 430, x - 2, 434.5, 'rgba(232,217,176,0.6)', 1.6);
  // Curled left corner — flipped triangle showing the pale backing.
  ctx.fillStyle = '#d9c49a';
  ctx.beginPath();
  ctx.moveTo(428, 430); ctx.lineTo(492, 430); ctx.lineTo(462, 398);
  ctx.quadraticCurveTo(440, 412, 428, 430);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,30,0.65)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = 'rgba(125,42,52,0.85)';
  ctx.beginPath();
  ctx.moveTo(462, 398); ctx.lineTo(492, 430); ctx.lineTo(474, 430);
  ctx.quadraticCurveTo(464, 414, 462, 398);
  ctx.closePath(); ctx.fill();
  line(ctx, 462, 398, 492, 430, 'rgba(0,0,0,0.35)', 2.2); // fold shadow line
  if (keyThere) {
    // The brass key peeking from under the curl, catching the moonlight.
    groundShadow(ctx, 470, 424, 26, 5, 0.5);
    drawItemIcon(ctx, 'brass-key', 470, 418, 40);
    const pulse = 0.65 + 0.35 * Math.sin(tMs * 0.003);
    drawStarGlint(ctx, 484, 406, 15 * pulse + 6, tMs * 0.0006, 0.9);
    drawStarGlint(ctx, 456, 426, 9, -tMs * 0.0005, 0.6);
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// THE GREAT CLOCK 520..760 / 30..300 — stopped at 7:42, the wedding hour.
// Face with Roman numerals, glass trunk, swinging pendulum, brass gears
// behind a side window, moon-phase dial, and the screwdriver panel that
// hides LOCK 3's mechanism (gear slot + golden key behind the pendulum).
// ---------------------------------------------------------------------------
function drawClockFace(ctx, cx, cy, r) {
  // Brass bezel
  circle(ctx, cx, cy, r + 7, brassGrad(ctx, cy - r - 7, cy + r + 7));
  circle(ctx, cx, cy, r + 3.5, PAL.brassDark);
  // Ivory dial with aged radial tone
  const dial = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.1, cx, cy, r);
  dial.addColorStop(0, '#fdf6e0'); dial.addColorStop(0.75, '#f3e5c3'); dial.addColorStop(1, '#ddc491');
  circle(ctx, cx, cy, r, dial);
  // Minute track
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const big = i % 5 === 0;
    const r1 = r - (big ? 9 : 5), r2 = r - 2.5;
    line(ctx, cx + Math.sin(a) * r1, cy - Math.cos(a) * r1,
      cx + Math.sin(a) * r2, cy - Math.cos(a) * r2,
      big ? '#3a2c14' : 'rgba(58,44,20,0.55)', big ? 2.4 : 1.2);
  }
  // Roman numerals (traditional IIII for 4)
  const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.fillStyle = '#2a2118';
  ctx.font = `700 ${Math.round(r * 0.21)}px ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const nx = cx + Math.sin(a) * (r - 21), ny = cy - Math.cos(a) * (r - 21);
    ctx.fillText(numerals[i], nx, ny + 1);
  }
  // Inner decorative ring + maker's signature
  ctx.strokeStyle = 'rgba(122,87,20,0.55)'; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(cx, cy, r - 34, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(90,64,24,0.9)';
  ctx.font = `italic 600 ${Math.round(r * 0.145)}px ${SERIF}`;
  ctx.fillText('E. Vane', cx, cy - r * 0.34);
  ctx.font = `600 ${Math.round(r * 0.105)}px ${SERIF}`;
  ctx.fillText('\u00b7 LONDON \u00b7', cx, cy + r * 0.4);
  // Hands stopped at 7:42 — minute hand on 42, hour hand 7 + 42/60.
  const hand = (deg, len, wdt, col) => {
    const a = (deg * Math.PI) / 180;
    const dx = Math.sin(a), dy = -Math.cos(a);
    const px = Math.cos(a), py = Math.sin(a);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(cx + dx * len, cy + dy * len);
    ctx.lineTo(cx + px * wdt + dx * len * 0.28, cy + py * wdt + dy * len * 0.28);
    ctx.lineTo(cx - dx * len * 0.2, cy - dy * len * 0.2);
    ctx.lineTo(cx - px * wdt + dx * len * 0.28, cy - py * wdt + dy * len * 0.28);
    ctx.closePath(); ctx.fill();
    circle(ctx, cx + dx * len * 0.62, cy + dy * len * 0.62, wdt * 0.78, col); // spade bulge
    circle(ctx, cx + dx * len * 0.62, cy + dy * len * 0.62, wdt * 0.42, '#f3e5c3');
  };
  ctx.save();
  ctx.shadowColor = 'rgba(40,26,4,0.45)'; ctx.shadowBlur = 3; ctx.shadowOffsetX = 2; ctx.shadowOffsetY = 3;
  hand(((7 + 42 / 60) / 12) * 360, r * 0.54, 4.8, '#1d2733'); // hour -> VII
  hand((42 / 60) * 360, r * 0.84, 3.1, '#1d2733');            // minute -> 42
  ctx.restore();
  circle(ctx, cx, cy, 6.4, brassGrad(ctx, cy - 6, cy + 6));
  circle(ctx, cx, cy, 2.6, PAL.brassDark);
  // Glass reflection sweep
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.9, cy + r * 0.4); ctx.lineTo(cx - r * 0.1, cy - r);
  ctx.lineTo(cx + r * 0.42, cy - r); ctx.lineTo(cx - r * 0.25, cy + r * 0.55);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
// Moon-phase dial under the face: rotating disc, solved = full moon aligned.
function drawMoonPhaseDial(ctx, cx, cy, r, state) {
  const solved = !!state.flags.dialSolved;
  const angle = solved ? 0 : ((state.dialAngle || 0) * Math.PI) / 180;
  circle(ctx, cx, cy, r + 4, brassGrad(ctx, cy - r - 4, cy + r + 4));
  const skyDisc = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
  skyDisc.addColorStop(0, '#1d3a5c'); skyDisc.addColorStop(1, '#0a1a33');
  circle(ctx, cx, cy, r, skyDisc);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const sr = seededRng(818);
  for (let i = 0; i < 26; i++) {
    circle(ctx, cx - r + sr() * r * 2, cy - r + sr() * r * 2, 0.9, 'rgba(220,235,255,0.75)');
  }
  // Moon rides the disc; at angle 0 it sits centred in the arch window.
  const mx = cx + Math.sin(angle) * r * 0.52;
  const my = cy - Math.cos(angle) * r * 0.34 - r * 0.12;
  if (solved) {
    const g = ctx.createRadialGradient(mx, my, 2, mx, my, r * 1.05);
    g.addColorStop(0, 'rgba(220,238,255,0.65)'); g.addColorStop(1, 'rgba(220,238,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(mx, my, r * 1.05, 0, Math.PI * 2); ctx.fill();
  }
  circle(ctx, mx, my, r * 0.34, '#eef4ff');
  circle(ctx, mx - r * 0.1, my - r * 0.07, r * 0.09, 'rgba(165,185,215,0.55)');
  circle(ctx, mx + r * 0.12, my + r * 0.1, r * 0.07, 'rgba(165,185,215,0.5)');
  // Horizon hills silhouette
  ctx.fillStyle = '#081426';
  ctx.beginPath();
  ctx.moveTo(cx - r, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.4, cy + r * 0.34, cx, cy + r * 0.58);
  ctx.quadraticCurveTo(cx + r * 0.45, cy + r * 0.3, cx + r, cy + r * 0.62);
  ctx.lineTo(cx + r, cy + r);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // Alignment marker at top — glows green when the moon is home.
  ctx.fillStyle = solved ? '#8fe3a8' : PAL.brassPale;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r - 9); ctx.lineTo(cx - 5, cy - r - 17); ctx.lineTo(cx + 5, cy - r - 17);
  ctx.closePath(); ctx.fill();
}
function drawGreatClock(ctx, state, tMs) {
  const f = state.flags;
  const cx = 640;
  groundShadow(ctx, cx, 404, 132, 13, 0.55);
  // Case silhouette: arched hood, waist, plinth. Hotspot 520..760/30..300
  // holds hood+trunk; the plinth continues to the floor like real furniture.
  const caseGrad = hGrad(ctx, 540, 740, [[0, '#38220f'], [0.16, '#5f3d1e'], [0.5, '#77502a'], [0.84, '#54341c'], [1, '#2e1c0d']]);
  ctx.fillStyle = caseGrad;
  ctx.beginPath();
  ctx.moveTo(548, 404);
  ctx.lineTo(548, 118);
  ctx.quadraticCurveTo(548, 38, cx, 32);
  ctx.quadraticCurveTo(732, 38, 732, 118);
  ctx.lineTo(732, 404);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(16,8,2,0.85)'; ctx.lineWidth = 2.4; ctx.stroke();
  woodGrain(ctx, 548, 40, 184, 360, 909, 0.11, true);
  // Hood arch moulding + finials
  ctx.strokeStyle = PAL.brassDark; ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(560, 118);
  ctx.quadraticCurveTo(560, 50, cx, 44);
  ctx.quadraticCurveTo(720, 50, 720, 118);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,227,163,0.4)'; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(564, 118);
  ctx.quadraticCurveTo(564, 55, cx, 49);
  ctx.quadraticCurveTo(716, 55, 716, 118);
  ctx.stroke();
  for (const fx of [560, 720]) {
    circle(ctx, fx, 44, 8, brassGrad(ctx, 36, 52));
    ctx.fillStyle = PAL.brassDark;
    ctx.fillRect(fx - 2.4, 50, 4.8, 12);
  }
  circle(ctx, cx, 30, 9.5, brassGrad(ctx, 20, 40));
  line(ctx, cx, 39, cx, 48, PAL.brassDark, 4);
  // Corner columns with capitals
  for (const colX of [556, 714]) {
    ctx.fillStyle = vGrad(ctx, 96, 392, [[0, '#8a5f30'], [0.5, '#6b4520'], [1, '#4c3018']]);
    fillRR(ctx, colX, 100, 13, 288, 5, vGrad(ctx, 100, 388, [[0, '#8a5f30'], [1, '#4c3018']]));
    fillRR(ctx, colX - 2.5, 96, 18, 11, 3, brassGrad(ctx, 96, 107));
    fillRR(ctx, colX - 2.5, 378, 18, 11, 3, brassGrad(ctx, 378, 389));
    line(ctx, colX + 3, 110, colX + 3, 376, 'rgba(255,220,160,0.35)', 1.8);
    line(ctx, colX + 9.5, 110, colX + 9.5, 376, 'rgba(0,0,0,0.4)', 1.8);
  }
  // Face
  drawClockFace(ctx, cx, 126, 76);
  // Engraved time plaque under the face — the clue, stated plainly.
  fillRR(ctx, cx - 37, 210, 74, 19, 4, vGrad(ctx, 210, 229, [[0, '#2b1d07'], [1, '#171003']]));
  strokeRR(ctx, cx - 37, 210, 74, 19, 4, PAL.brass, 1.3);
  ctx.fillStyle = PAL.brassPale;
  ctx.font = `700 14px ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('7 : 42', cx, 220);
  // Moon-phase dial, left of the plaque line, gear window right.
  drawMoonPhaseDial(ctx, 584, 256, 25, state);
  // Glass trunk door: pendulum, weights, gears, golden key when released.
  const tx = 622, ty = 238, tw = 96, th = 150;
  fillRR(ctx, tx - 6, ty - 6, tw + 12, th + 12, 6, vGrad(ctx, ty, ty + th, [[0, '#54341c'], [1, '#38220f']]));
  const trunkGrad = vGrad(ctx, ty, ty + th, [[0, '#1a1206'], [0.6, '#241806'], [1, '#120b03']]);
  fillRR(ctx, tx, ty, tw, th, 4, trunkGrad);
  ctx.save();
  rr(ctx, tx, ty, tw, th, 4); ctx.clip();
  // Back-board vertical stripes
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,205,140,0.045)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(tx + i * 16, ty, 16, th);
  }
  // Brass gears turning slowly behind the pendulum (visible through glass).
  const spin = f.dialSolved ? tMs * 0.00045 : tMs * 0.00006;
  drawGear(ctx, tx + 22, ty + 34, 21, 12, spin, brassGrad(ctx, ty + 13, ty + 55), '#1a1206');
  drawGear(ctx, tx + tw - 20, ty + 52, 16, 10, -spin * 1.35 + 0.4, brassGrad(ctx, ty + 36, ty + 68), '#1a1206');
  drawGear(ctx, tx + 26, ty + 76, 13, 9, -spin * 1.7, '#a87c28', '#1a1206');
  // Hanging weights on chains
  for (const wx of [tx + 14, tx + tw - 14]) {
    ctx.strokeStyle = 'rgba(201,150,46,0.75)'; ctx.lineWidth = 1.6;
    ctx.setLineDash([3.4, 2.6]);
    line(ctx, wx, ty, wx, ty + 66, 'rgba(201,150,46,0.75)', 1.6);
    ctx.setLineDash([]);
    fillRR(ctx, wx - 6.5, ty + 66, 13, 44, 6, vGrad(ctx, ty + 66, ty + 110, [[0, PAL.brassLight], [0.5, PAL.brass], [1, PAL.brassDark]]));
    line(ctx, wx - 3, ty + 70, wx - 3, ty + 106, 'rgba(255,240,200,0.55)', 2);
  }
  // Golden key revealed behind the pendulum once the dial is solved.
  if (f.dialSolved && !state.inventory.includes('golden-key')) {
    const g = ctx.createRadialGradient(cx + 30, ty + 108, 2, cx + 30, ty + 108, 40);
    g.addColorStop(0, 'rgba(255,215,110,0.55)'); g.addColorStop(1, 'rgba(255,215,110,0)');
    ctx.fillStyle = g; ctx.fillRect(cx - 14, ty + 64, 90, 88);
    drawItemIcon(ctx, 'golden-key', cx + 30, ty + 108, 44);
    drawStarGlint(ctx, cx + 44, ty + 92, 13, tMs * 0.0007, 0.9);
  }
  // Pendulum — swings wider once the mechanism is alive again.
  const amp = f.dialSolved ? 0.30 : 0.13;
  const swing = Math.sin(tMs * 0.0019) * amp;
  const px = cx + Math.sin(swing) * 118, py = ty + 8 + Math.cos(swing) * 118;
  line(ctx, cx, ty + 4, px, py, PAL.brass, 3.4);
  line(ctx, cx - 1.2, ty + 4, px - 1.2, py, 'rgba(255,240,200,0.5)', 1.2);
  const bob = ctx.createRadialGradient(px - 7, py - 7, 2, px, py, 21);
  bob.addColorStop(0, PAL.brassPale); bob.addColorStop(0.55, PAL.brassLight); bob.addColorStop(1, PAL.brassDark);
  circle(ctx, px, py, 20, bob);
  ctx.strokeStyle = 'rgba(60,38,4,0.7)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(px, py, 20, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(px, py, 13.5, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(122,87,20,0.65)'; ctx.stroke();
  ctx.fillStyle = 'rgba(90,64,24,0.9)';
  ctx.font = `700 13px ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('V', px, py + 0.5);
  // Glass reflection
  ctx.fillStyle = 'rgba(190,225,255,0.07)';
  ctx.beginPath();
  ctx.moveTo(tx + 8, ty + th); ctx.lineTo(tx + 44, ty); ctx.lineTo(tx + 62, ty); ctx.lineTo(tx + 30, ty + th);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  strokeRR(ctx, tx, ty, tw, th, 4, 'rgba(201,150,46,0.55)', 1.6);
  circle(ctx, tx + tw - 9, ty + th / 2, 4, brassGrad(ctx, ty + th / 2 - 4, ty + th / 2 + 4)); // trunk knob
  // Mechanism panel (left of trunk): closed = screwed plate; open = gear slot.
  const pnx = 556, pny = 292, pnw = 56, pnh = 96;
  if (!f.panelOpen) {
    fillRR(ctx, pnx, pny, pnw, pnh, 4, vGrad(ctx, pny, pny + pnh, [[0, '#6b4520'], [1, '#4c3018']]));
    strokeRR(ctx, pnx, pny, pnw, pnh, 4, 'rgba(0,0,0,0.6)', 1.8);
    strokeRR(ctx, pnx + 4, pny + 4, pnw - 8, pnh - 8, 3, 'rgba(255,214,150,0.2)', 1.1);
    for (const [sx, sy] of [[pnx + 8, pny + 8], [pnx + pnw - 8, pny + 8], [pnx + 8, pny + pnh - 8], [pnx + pnw - 8, pny + pnh - 8]]) {
      rivet(ctx, sx, sy, 3.6, '#c8d6db');
    }
    // Faint gear silhouette engraved on the plate — a promise of what's inside.
    ctx.save(); ctx.globalAlpha = 0.34;
    drawGear(ctx, pnx + pnw / 2, pny + 40, 17, 10, 0.3, PAL.brassDark, '#4c3018');
    ctx.restore();
    ctx.fillStyle = 'rgba(255,227,163,0.75)';
    ctx.font = `700 8.5px ${SANS}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('MECHANISM', pnx + pnw / 2, pny + 70);
    ctx.fillText('PANEL', pnx + pnw / 2, pny + 81);
  } else {
    // Open cavity with the gear train; empty slot pulses until gear inserted.
    fillRR(ctx, pnx, pny, pnw, pnh, 4, '#140b04');
    strokeRR(ctx, pnx, pny, pnw, pnh, 4, PAL.brassDark, 1.8);
    const gspin = f.gearIn ? tMs * 0.0006 : 0;
    drawGear(ctx, pnx + 17, pny + 24, 14, 10, gspin, brassGrad(ctx, pny + 10, pny + 38), '#140b04');
    drawGear(ctx, pnx + pnw - 15, pny + 74, 12, 9, -gspin * 1.3, '#a87c28', '#140b04');
    if (f.gearIn) {
      drawGear(ctx, pnx + pnw / 2, pny + 50, 19, 11, -gspin * 0.8 + 0.2,
        brassGrad(ctx, pny + 31, pny + 69), '#140b04');
      drawStarGlint(ctx, pnx + pnw / 2 + 13, pny + 36, 10, tMs * 0.0006, 0.75);
    } else {
      // Empty axle + dashed ghost of the missing gear.
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = `rgba(255,210,120,${0.55 + 0.3 * Math.sin(tMs * 0.003)})`;
      ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.arc(pnx + pnw / 2, pny + 50, 18, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
      circle(ctx, pnx + pnw / 2, pny + 50, 4.4, '#8fa3ab');
      circle(ctx, pnx + pnw / 2, pny + 50, 2, '#2c3438');
    }
    // Hinged door swung to the left.
    ctx.fillStyle = vGrad(ctx, pny, pny + pnh, [[0, '#77502a'], [1, '#54341c']]);
    ctx.beginPath();
    ctx.moveTo(pnx, pny); ctx.lineTo(pnx - 17, pny + 9);
    ctx.lineTo(pnx - 17, pny + pnh - 9); ctx.lineTo(pnx, pny + pnh);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.6; ctx.stroke();
    rivet(ctx, pnx - 10, pny + 16, 3, '#c8d6db');
    rivet(ctx, pnx - 10, pny + pnh - 16, 3, '#c8d6db');
  }
  // Plinth
  fillRR(ctx, 540, 390, 200, 15, 3, vGrad(ctx, 390, 405, [[0, PAL.woodLight], [1, PAL.woodDark]]));
  line(ctx, 540, 390, 740, 390, 'rgba(255,220,160,0.45)', 1.4);
}
// Wedding portrait 790..920 / 55..215 — gilt frame, the couple, and the
// "7.42" plaque in large gilt numerals (the clue in plain sight).
function drawWeddingPortrait(ctx, tMs) {
  const x = 790, y = 55, w = 130, h = 160;
  groundShadow(ctx, x + w / 2, y + h + 12, w * 0.56, 8, 0.35);
  // Ornate gilt frame: layered mouldings + corner rosettes
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
  fillRR(ctx, x, y, w, h, 5, vGrad(ctx, y, y + h, [[0, '#a87c28'], [0.5, '#7a5714'], [1, '#543c0c']]));
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  fillRR(ctx, x + 5, y + 5, w - 10, h - 10, 4, vGrad(ctx, y, y + h, [[0, PAL.brassLight], [1, PAL.brassDark]]));
  fillRR(ctx, x + 11, y + 11, w - 22, h - 22, 3, '#3a2c14');
  for (const [rx, ry] of [[x + 10, y + 10], [x + w - 10, y + 10], [x + 10, y + h - 10], [x + w - 10, y + h - 10]]) {
    circle(ctx, rx, ry, 6.4, brassGrad(ctx, ry - 6, ry + 6));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      circle(ctx, rx + Math.cos(a) * 3.6, ry + Math.sin(a) * 3.6, 1.7, PAL.brassDark);
    }
    circle(ctx, rx, ry, 1.9, PAL.brassPale);
  }
  // Canvas: sepia parlour backdrop, arched vignette
  const cx0 = x + 15, cy0 = y + 15, cw = w - 30, ch = h - 44;
  ctx.save();
  rr(ctx, cx0, cy0, cw, ch, 3); ctx.clip();
  const bg = ctx.createRadialGradient(cx0 + cw / 2, cy0 + ch * 0.36, 8, cx0 + cw / 2, cy0 + ch * 0.5, cw * 0.85);
  bg.addColorStop(0, '#8a6b42'); bg.addColorStop(0.6, '#5e4526'); bg.addColorStop(1, '#33240f');
  ctx.fillStyle = bg; ctx.fillRect(cx0, cy0, cw, ch);
  // Painted backdrop: column + drape hints
  ctx.fillStyle = 'rgba(255,230,180,0.10)';
  ctx.fillRect(cx0 + 8, cy0, 13, ch);
  ctx.fillStyle = 'rgba(110,36,48,0.55)';
  ctx.beginPath();
  ctx.moveTo(cx0 + cw, cy0); ctx.lineTo(cx0 + cw, cy0 + ch * 0.72);
  ctx.quadraticCurveTo(cx0 + cw - 20, cy0 + ch * 0.4, cx0 + cw - 26, cy0);
  ctx.closePath(); ctx.fill();
  const midX = cx0 + cw / 2, baseY = cy0 + ch;
  // Groom (left): dark suit, white shirt, bow tie, boutonnière
  ctx.fillStyle = '#23272e';
  ctx.beginPath();
  ctx.moveTo(midX - 34, baseY); ctx.lineTo(midX - 33, cy0 + 62);
  ctx.quadraticCurveTo(midX - 32, cy0 + 48, midX - 20, cy0 + 45);
  ctx.lineTo(midX - 4, cy0 + 45);
  ctx.quadraticCurveTo(midX + 4, cy0 + 50, midX + 3, cy0 + 64);
  ctx.lineTo(midX + 2, baseY);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f3e9d2'; // shirt V
  ctx.beginPath();
  ctx.moveTo(midX - 19, cy0 + 46); ctx.lineTo(midX - 6, cy0 + 46); ctx.lineTo(midX - 12.5, cy0 + 74);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#14181d'; // bow tie
  ctx.beginPath();
  ctx.moveTo(midX - 12.5, cy0 + 50); ctx.lineTo(midX - 20, cy0 + 45.5); ctx.lineTo(midX - 20, cy0 + 54.5);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(midX - 12.5, cy0 + 50); ctx.lineTo(midX - 5, cy0 + 45.5); ctx.lineTo(midX - 5, cy0 + 54.5);
  ctx.closePath(); ctx.fill();
  circle(ctx, midX - 25, cy0 + 60, 3.2, '#e8e2f0'); // boutonnière
  circle(ctx, midX - 25, cy0 + 60, 1.4, PAL.redBright);
  // Groom head
  circle(ctx, midX - 13, cy0 + 33, 12.5, '#e3b48e');
  ctx.fillStyle = '#3a2a1a'; // hair
  ctx.beginPath(); ctx.arc(midX - 13, cy0 + 30, 12.5, Math.PI * 0.98, Math.PI * 2.02); ctx.fill();
  ctx.fillRect(midX - 25.5, cy0 + 28, 4, 12);
  ctx.fillStyle = '#3a2a1a'; // moustache
  ctx.beginPath(); ctx.ellipse(midX - 13, cy0 + 40.5, 6.4, 2.2, 0, 0, Math.PI * 2); ctx.fill();
  circle(ctx, midX - 17.5, cy0 + 34, 1.5, '#241a10');
  circle(ctx, midX - 8.5, cy0 + 34, 1.5, '#241a10');
  ctx.strokeStyle = 'rgba(90,50,30,0.8)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(midX - 13, cy0 + 41, 4.6, Math.PI * 0.25, Math.PI * 0.75); ctx.stroke();
  // Bride (right): ivory gown, veil, bouquet, dark waved hair
  ctx.fillStyle = '#f6ecd8';
  ctx.beginPath();
  ctx.moveTo(midX + 38, baseY);
  ctx.quadraticCurveTo(midX + 30, cy0 + 76, midX + 21, cy0 + 58);
  ctx.quadraticCurveTo(midX + 17, cy0 + 47, midX + 9, cy0 + 46);
  ctx.quadraticCurveTo(midX + 2, cy0 + 52, midX + 3, cy0 + 70);
  ctx.quadraticCurveTo(midX + 4, cy0 + 96, midX + 2, baseY);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(190,160,110,0.45)'; // gown shading folds
  for (const fx of [12, 20, 28]) {
    ctx.beginPath();
    ctx.moveTo(midX + fx, cy0 + 72);
    ctx.quadraticCurveTo(midX + fx + 3, cy0 + 96, midX + fx + 6, baseY);
    ctx.lineTo(midX + fx + 10, baseY);
    ctx.quadraticCurveTo(midX + fx + 6, cy0 + 94, midX + fx + 4, cy0 + 72);
    ctx.closePath(); ctx.fill();
  }
  // Veil behind head
  ctx.fillStyle = 'rgba(250,244,228,0.55)';
  ctx.beginPath();
  ctx.moveTo(midX + 14, cy0 + 14);
  ctx.quadraticCurveTo(midX + 34, cy0 + 30, midX + 32, cy0 + 74);
  ctx.quadraticCurveTo(midX + 24, cy0 + 62, midX + 22, cy0 + 40);
  ctx.quadraticCurveTo(midX + 20, cy0 + 22, midX + 14, cy0 + 14);
  ctx.closePath(); ctx.fill();
  // Bride head + hair + circlet
  circle(ctx, midX + 14, cy0 + 33, 11.5, '#f0c39c');
  ctx.fillStyle = '#2e1e12';
  ctx.beginPath(); ctx.arc(midX + 14, cy0 + 29.5, 11.8, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
  ctx.beginPath(); ctx.ellipse(midX + 25, cy0 + 38, 4.2, 9, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = PAL.brassLight; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(midX + 14, cy0 + 30, 11.4, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
  circle(ctx, midX + 14, cy0 + 19.5, 2.4, '#eef4ff');
  circle(ctx, midX + 10, cy0 + 34, 1.4, '#241a10');
  circle(ctx, midX + 18, cy0 + 34, 1.4, '#241a10');
  ctx.strokeStyle = '#a04a3a'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(midX + 14, cy0 + 39.5, 4, Math.PI * 0.3, Math.PI * 0.7); ctx.stroke();
  circle(ctx, midX + 6.5, cy0 + 38, 2.8, 'rgba(220,130,110,0.4)');
  circle(ctx, midX + 21.5, cy0 + 38, 2.8, 'rgba(220,130,110,0.4)');
  // Bouquet held between them
  const bqX = midX + 1, bqY = cy0 + 84;
  ctx.fillStyle = '#2f6b44';
  ctx.beginPath(); ctx.ellipse(bqX, bqY + 5, 13, 9, 0, 0, Math.PI * 2); ctx.fill();
  const roses = [[-8, 0, '#c44a5a'], [0, -4, '#e8e2f0'], [8, 0, '#c44a5a'], [-4, 5, '#e88aa0'], [5, 5, '#f3e5c3'], [0, 2, '#b8452f']];
  for (const [ox, oy, col] of roses) {
    circle(ctx, bqX + ox, bqY + oy, 4.6, col);
    ctx.strokeStyle = 'rgba(90,30,40,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(bqX + ox, bqY + oy, 2.4, 0.4, Math.PI * 1.5); ctx.stroke();
  }
  // Joined hands under the bouquet
  circle(ctx, midX - 3, cy0 + 94, 4.6, '#e3b48e');
  circle(ctx, midX + 6, cy0 + 94, 4.4, '#f0c39c');
  // Modelling: painted light and shade so the couple reads as volume,
  // not flat cut-outs — warm key light from the left, shadow falling right.
  const shade = ctx.createLinearGradient(cx0, 0, cx0 + cw, 0);
  shade.addColorStop(0, 'rgba(255,232,190,0.14)');
  shade.addColorStop(0.45, 'rgba(255,232,190,0)');
  shade.addColorStop(1, 'rgba(24,14,4,0.34)');
  ctx.fillStyle = shade;
  ctx.fillRect(cx0, cy0, cw, ch);
  // Faces: lit cheek, shadowed jaw side, brow and nose shading
  for (const fx of [midX - 13, midX + 14]) {
    ctx.fillStyle = 'rgba(255,240,214,0.35)';
    ctx.beginPath(); ctx.ellipse(fx - 4, cy0 + 30, 5.5, 8, -0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(120,66,36,0.28)';
    ctx.beginPath(); ctx.ellipse(fx + 7.5, cy0 + 36, 4.5, 8.5, 0.25, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(90,50,30,0.65)'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(fx - 6.5, cy0 + 30.5); ctx.lineTo(fx - 2, cy0 + 29.8); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(fx + 2, cy0 + 29.8); ctx.lineTo(fx + 6.5, cy0 + 30.5); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,66,36,0.5)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(fx + 0.5, cy0 + 34); ctx.lineTo(fx - 0.8, cy0 + 38.5); ctx.stroke();
    // neck shadow under the chin
    ctx.fillStyle = 'rgba(110,58,32,0.35)';
    ctx.beginPath(); ctx.ellipse(fx, cy0 + 46.5, 6, 3, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Hair sheen
  ctx.strokeStyle = 'rgba(255,220,170,0.4)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(midX - 14, cy0 + 29, 10.5, Math.PI * 1.1, Math.PI * 1.55); ctx.stroke();
  ctx.beginPath(); ctx.arc(midX + 13, cy0 + 28.5, 10, Math.PI * 1.08, Math.PI * 1.5); ctx.stroke();
  // Suit: lapel edge light + chest shadow; gown: shadowed right fall
  ctx.strokeStyle = 'rgba(200,216,228,0.35)'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(midX - 20, cy0 + 47); ctx.lineTo(midX - 13, cy0 + 74); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.moveTo(midX - 8, cy0 + 52); ctx.lineTo(midX + 2, cy0 + 62); ctx.lineTo(midX + 2, baseY);
  ctx.lineTo(midX - 8, baseY); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(150,118,80,0.35)';
  ctx.beginPath();
  ctx.moveTo(midX + 30, cy0 + 70);
  ctx.quadraticCurveTo(midX + 36, cy0 + 96, midX + 38, baseY);
  ctx.lineTo(midX + 24, baseY);
  ctx.quadraticCurveTo(midX + 26, cy0 + 92, midX + 24, cy0 + 72);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,252,240,0.5)'; ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(midX + 6, cy0 + 54);
  ctx.quadraticCurveTo(midX + 4, cy0 + 84, midX + 5, baseY - 4);
  ctx.stroke();
  // Craquelure + varnish sheen
  const cr = seededRng(777);
  ctx.strokeStyle = 'rgba(40,26,10,0.16)'; ctx.lineWidth = 0.7;
  for (let i = 0; i < 22; i++) {
    const sx = cx0 + cr() * cw, sy = cy0 + cr() * ch;
    line(ctx, sx, sy, sx + (cr() - 0.5) * 26, sy + (cr() - 0.5) * 20, 'rgba(40,26,10,0.15)', 0.7);
  }
  ctx.fillStyle = 'rgba(255,240,210,0.08)';
  ctx.beginPath();
  ctx.moveTo(cx0, cy0 + ch); ctx.lineTo(cx0 + cw * 0.42, cy0); ctx.lineTo(cx0 + cw * 0.66, cy0); ctx.lineTo(cx0 + cw * 0.3, cy0 + ch);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  strokeRR(ctx, cx0, cy0, cw, ch, 3, 'rgba(20,12,2,0.8)', 1.6);
  // Gilt plaque — "7.42" big enough to read across the room. THE clue.
  const px = x + 22, py = y + h - 27, pw = w - 44, ph = 21;
  fillRR(ctx, px, py, pw, ph, 4, vGrad(ctx, py, py + ph, [[0, '#3a2a08'], [1, '#1d1403']]));
  strokeRR(ctx, px, py, pw, ph, 4, PAL.brassLight, 1.6);
  rivet(ctx, px + 7, py + ph / 2, 2, PAL.brass);
  rivet(ctx, px + pw - 7, py + ph / 2, 2, PAL.brass);
  ctx.save();
  ctx.shadowColor = 'rgba(255,205,100,0.65)';
  ctx.shadowBlur = 6 + Math.sin(tMs * 0.0016) * 2;
  ctx.fillStyle = PAL.brassPale;
  ctx.font = `700 17px ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('7.42', x + w / 2, py + ph / 2 + 0.5);
  ctx.restore();
  // Hanging wire hint
  line(ctx, x + 18, y, x + w / 2, y - 13, 'rgba(160,170,175,0.5)', 1.4);
  line(ctx, x + w - 18, y, x + w / 2, y - 13, 'rgba(160,170,175,0.5)', 1.4);
  circle(ctx, x + w / 2, y - 13, 3, PAL.brassDark);
}

// ---------------------------------------------------------------------------
// WALL SAFE 950..1100 / 120..280 — LOCK 2. Keypad grid + display are painted
// large and legible on the door; code 0742 (the wedding hour). Open state:
// door swung aside, warm interior, silver key + brass gear inside.
// ---------------------------------------------------------------------------
function drawWallSafeKeypad(ctx, x, y, w, h, state) {
  // Keypad plate
  fillRR(ctx, x, y, w, h, 6, vGrad(ctx, y, y + h, [[0, '#232b2f'], [1, '#12181b']]));
  strokeRR(ctx, x, y, w, h, 6, 'rgba(160,190,200,0.35)', 1.4);
  // Display showing the entry so far (or 0742 once open)
  const entry = state.flags.safeOpen ? '0742' : (state.keypadEntry || '');
  const disp = (entry + '____').slice(0, 4).split('').join(' ');
  fillRR(ctx, x + 7, y + 7, w - 14, 21, 3, vGrad(ctx, y + 7, y + 28, [[0, '#0d2b1a'], [1, '#071a0f']]));
  strokeRR(ctx, x + 7, y + 7, w - 14, 21, 3, 'rgba(120,255,170,0.35)', 1.1);
  ctx.save();
  ctx.shadowColor = 'rgba(110,255,165,0.8)'; ctx.shadowBlur = 7;
  ctx.fillStyle = '#8fe3a8';
  ctx.font = `700 15px "Courier New", monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(disp, x + w / 2, y + 18);
  ctx.restore();
  // Digit keys 1-9, *, 0, # — each key bevelled, digit crisp.
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
  const kw = (w - 20) / 3, kh = (h - 44) / 4;
  keys.forEach((k, i) => {
    const kx = x + 7 + (i % 3) * (kw + 3);
    const ky = y + 34 + Math.floor(i / 3) * (kh + 3);
    const pressed = entry.endsWith(k) && entry.length > 0;
    fillRR(ctx, kx, ky, kw, kh, 3.4, vGrad(ctx, ky, ky + kh, pressed
      ? [[0, '#5a6b62'], [1, '#33413a']] : [[0, '#4a565e'], [0.5, '#333e44'], [1, '#1d2529']]));
    strokeRR(ctx, kx, ky, kw, kh, 3.4, 'rgba(0,0,0,0.7)', 1.1);
    line(ctx, kx + 2.5, ky + 1.6, kx + kw - 2.5, ky + 1.6, 'rgba(255,255,255,0.35)', 1.2);
    ctx.fillStyle = pressed ? '#c9f0d2' : '#e8f0f2';
    ctx.font = `700 ${Math.round(kh * 0.62)}px ${SANS}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(k, kx + kw / 2, ky + kh / 2 + 0.5);
  });
}
function drawWallSafe(ctx, state, tMs) {
  const x = 950, y = 120, w = 150, h = 160;
  const open = !!state.flags.safeOpen;
  groundShadow(ctx, x + w / 2, y + h + 14, w * 0.6, 9, 0.4);
  // Wall recess shadow + steel carcase with depth on the right/bottom
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  fillRR(ctx, x + 7, y + 9, w, h, 8, 'rgba(0,0,0,0.5)');
  fillRR(ctx, x, y, w, h, 8, ironGrad(ctx, x, x + w));
  strokeRR(ctx, x, y, w, h, 8, 'rgba(0,0,0,0.85)', 2.4);
  // Brushed-steel streaks
  const r = seededRng(31337);
  ctx.save();
  rr(ctx, x, y, w, h, 8); ctx.clip();
  for (let i = 0; i < 46; i++) {
    const sx = x + r() * w;
    line(ctx, sx, y, sx, y + h, r() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.09)', 1);
  }
  ctx.restore();
  for (const [rx, ry] of [[x + 11, y + 11], [x + w - 11, y + 11], [x + 11, y + h - 11], [x + w - 11, y + h - 11]]) {
    rivet(ctx, rx, ry, 4, PAL.steelLight);
  }
  // Maker's plate
  fillRR(ctx, x + 34, y + 9, w - 68, 17, 3, brassGrad(ctx, y + 9, y + 26));
  ctx.fillStyle = '#2b1d07';
  ctx.font = `800 10px ${SANS}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('VANE \u00b7 No 742', x + w / 2, y + 18);
  if (!open) {
    // Door face inset
    fillRR(ctx, x + 12, y + 32, w - 24, h - 44, 6, vGrad(ctx, y + 32, y + h - 12, [[0, '#46545b'], [1, '#2a3439']]));
    strokeRR(ctx, x + 12, y + 32, w - 24, h - 44, 6, 'rgba(0,0,0,0.65)', 2);
    line(ctx, x + 14, y + 34, x + w - 14, y + 34, 'rgba(255,255,255,0.22)', 1.4);
    // Hinges left, locking bolts right
    for (const hy of [y + 52, y + h - 62]) {
      fillRR(ctx, x + 6, hy, 15, 24, 3, ironGrad(ctx, x + 6, x + 21));
      circle(ctx, x + 13.5, hy + 12, 3.4, PAL.steelLight);
    }
    for (const by of [y + 58, y + 92, y + 126]) {
      fillRR(ctx, x + w - 24, by, 13, 9, 3, vGrad(ctx, by, by + 9, [[0, '#aebec4'], [1, '#5a6a71']]));
    }
    // Spoked handle wheel (left of keypad)
    const hx = x + 44, hy = y + 92;
    ctx.strokeStyle = PAL.brassDark; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(hx, hy, 25, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = PAL.brass; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.arc(hx, hy, 25, Math.PI * 0.9, Math.PI * 1.7); ctx.stroke();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      line(ctx, hx, hy, hx + Math.cos(a) * 24, hy + Math.sin(a) * 24, PAL.brassDark, 4);
      circle(ctx, hx + Math.cos(a) * 25, hy + Math.sin(a) * 25, 4.4, brassGrad(ctx, hy - 29, hy + 29));
    }
    circle(ctx, hx, hy, 8, brassGrad(ctx, hy - 8, hy + 8));
    circle(ctx, hx, hy, 3.2, PAL.brassDark);
    // Keypad — big, right half of the door.
    drawWallSafeKeypad(ctx, x + 80, y + 40, 58, 104, state);
    // Status LED
    const ledPulse = 0.6 + 0.4 * Math.sin(tMs * 0.004);
    circle(ctx, x + 44, y + 44, 4, `rgba(255,90,70,${ledPulse.toFixed(2)})`);
    circle(ctx, x + 44, y + 44, 1.8, '#ffd9d2');
    ctx.fillStyle = 'rgba(232,240,242,0.75)';
    ctx.font = `700 8px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('LOCKED', x + 44, y + 57);
  } else {
    // Open cavity: warm interior, shelf, contents until taken.
    fillRR(ctx, x + 12, y + 32, w - 24, h - 44, 6, '#170f04');
    const glow = ctx.createRadialGradient(x + w / 2, y + 92, 4, x + w / 2, y + 92, 92);
    glow.addColorStop(0, 'rgba(255,205,120,0.5)'); glow.addColorStop(1, 'rgba(255,205,120,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y + 20, w, h - 30);
    strokeRR(ctx, x + 12, y + 32, w - 24, h - 44, 6, PAL.brassDark, 2);
    // Interior back panel + shelf + stacked banknotes / documents
    ctx.fillStyle = '#2a1c08';
    ctx.fillRect(x + 18, y + 38, w - 36, h - 56);
    line(ctx, x + 18, y + 104, x + w - 18, y + 104, PAL.woodLight, 5);
    for (let i = 0; i < 3; i++) {
      fillRR(ctx, x + 26, y + 90 - i * 5, 40, 5, 1.5, i % 2 ? '#cfe0c8' : '#e8d9b0');
    }
    fillRR(ctx, x + 26, y + 122, 46, 26, 2, '#e8d9b0'); // deed envelope
    line(ctx, x + 26, y + 122, x + 49, y + 136, 'rgba(120,90,40,0.7)', 1.4);
    line(ctx, x + 72, y + 122, x + 49, y + 136, 'rgba(120,90,40,0.7)', 1.4);
    circle(ctx, x + 49, y + 136, 4.4, PAL.red);
    if (!state.inventory.includes('silver-key')) {
      drawItemIcon(ctx, 'silver-key', x + 100, y + 84, 42);
      drawStarGlint(ctx, x + 114, y + 70, 11, tMs * 0.0006, 0.85);
    }
    if (!state.inventory.includes('brass-gear')) {
      drawItemIcon(ctx, 'brass-gear', x + 104, y + 130, 40);
    }
    // Door swung open to the left, keypad still readable on its face.
    ctx.save();
    ctx.translate(x + 12, y + 32);
    ctx.transform(0.5, 0.06, 0, 1, 0, 0);
    fillRR(ctx, -126, 0, 126, h - 44, 6, vGrad(ctx, 0, h - 44, [[0, '#46545b'], [1, '#2a3439']]));
    strokeRR(ctx, -126, 0, 126, h - 44, 6, 'rgba(0,0,0,0.7)', 2.4);
    drawWallSafeKeypad(ctx, -72, 8, 58, 104, state);
    circle(ctx, -96, 60, 22, 'rgba(0,0,0,0)');
    ctx.strokeStyle = PAL.brassDark; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(-96, 60, 22, 0, Math.PI * 2); ctx.stroke();
    circle(ctx, -96, 60, 7, brassGrad(ctx, 53, 67));
    ctx.restore();
    circle(ctx, x + 44, y + 44, 4, '#8fe3a8');
    ctx.fillStyle = 'rgba(201,240,210,0.9)';
    ctx.font = `700 8px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('OPEN', x + 44, y + 57);
  }
  drawLockPlaque(ctx, x + w / 2, y + h + 24, 2, open ? 'SAFE OPEN' : 'WALL SAFE', open);
}
// Brass desk lamp 860..950 / 250..400 on a side table — the warm heart
// of the right side of the room.
function drawBrassLamp(ctx, tMs) {
  const cx = 905;
  groundShadow(ctx, cx, 404, 58, 10, 0.5);
  // Side table
  fillRR(ctx, 862, 344, 88, 9, 3, vGrad(ctx, 344, 353, [[0, PAL.woodLight], [1, PAL.woodDark]]));
  line(ctx, 862, 344, 950, 344, 'rgba(255,220,160,0.45)', 1.4);
  for (const lx of [870, 932]) {
    ctx.fillStyle = vGrad(ctx, 353, 400, [[0, PAL.wood], [1, PAL.woodDark]]);
    ctx.fillRect(lx, 353, 10, 47);
    fillRR(ctx, lx - 1.5, 364, 13, 6, 2.5, PAL.woodLight);
  }
  line(ctx, 875, 384, 937, 384, PAL.woodDark, 6);
  // Books + spectacles on the table
  fillRR(ctx, 866, 334, 34, 10, 2, '#274d5e');
  ctx.fillStyle = 'rgba(243,229,195,0.9)';
  ctx.fillRect(894, 336, 4, 6);
  line(ctx, 869, 337, 892, 337, 'rgba(240,195,92,0.85)', 1.3);
  ctx.strokeStyle = 'rgba(220,235,245,0.8)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.arc(922, 340, 6, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(936, 340, 6, 0, Math.PI * 2); ctx.stroke();
  line(ctx, 928, 340, 930, 340, 'rgba(220,235,245,0.8)', 1.5);
  // Lamp base, stem, shade
  lampGlow(ctx, cx, 292, 176, tMs, '#ffb85c');
  ctx.fillStyle = brassGrad(ctx, 332, 346);
  ctx.beginPath(); ctx.ellipse(cx, 341, 24, 6.4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx, 336, 15, 5, 0, 0, Math.PI * 2); ctx.fill();
  line(ctx, cx, 336, cx, 300, PAL.brassDark, 5.4);
  line(ctx, cx - 1.6, 336, cx - 1.6, 302, 'rgba(255,240,200,0.55)', 1.6);
  circle(ctx, cx, 318, 5.4, brassGrad(ctx, 313, 323));
  // Pull chain
  ctx.strokeStyle = 'rgba(201,150,46,0.9)'; ctx.lineWidth = 1.6;
  ctx.setLineDash([2.6, 2.2]);
  line(ctx, cx + 26, 298, cx + 29, 326, 'rgba(201,150,46,0.9)', 1.6);
  ctx.setLineDash([]);
  circle(ctx, cx + 29.5, 330, 3.4, brassGrad(ctx, 327, 334));
  // Pleated amber shade (trapezoid, lit from inside)
  const shade = vGrad(ctx, 258, 302, [[0, '#e8933c'], [0.45, '#ffb85c'], [1, '#ffcf87']]);
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.moveTo(cx - 24, 258); ctx.lineTo(cx + 24, 258);
  ctx.lineTo(cx + 40, 302); ctx.lineTo(cx - 40, 302);
  ctx.closePath(); ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 24, 258); ctx.lineTo(cx + 24, 258);
  ctx.lineTo(cx + 40, 302); ctx.lineTo(cx - 40, 302);
  ctx.closePath(); ctx.clip();
  for (let i = -4; i <= 4; i++) { // pleats
    ctx.strokeStyle = i % 2 ? 'rgba(140,70,10,0.35)' : 'rgba(255,244,210,0.4)';
    ctx.lineWidth = 2.6;
    line(ctx, cx + i * 5.4, 258, cx + i * 9.2, 302, ctx.strokeStyle, 2.6);
  }
  const inner = ctx.createRadialGradient(cx, 292, 2, cx, 292, 46);
  inner.addColorStop(0, 'rgba(255,250,225,0.95)');
  inner.addColorStop(1, 'rgba(255,250,225,0)');
  ctx.fillStyle = inner;
  ctx.fillRect(cx - 42, 256, 84, 48);
  ctx.restore();
  ctx.strokeStyle = 'rgba(120,58,8,0.75)'; ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cx - 24, 258); ctx.lineTo(cx + 24, 258);
  ctx.lineTo(cx + 40, 302); ctx.lineTo(cx - 40, 302);
  ctx.closePath(); ctx.stroke();
  line(ctx, cx - 40, 302, cx + 40, 302, PAL.brassDark, 3); // shade rim
  circle(ctx, cx, 254, 4.4, brassGrad(ctx, 250, 259)); // finial
  // Light pool on table + wall wash
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pool = ctx.createRadialGradient(cx, 346, 2, cx, 346, 74);
  pool.addColorStop(0, 'rgba(255,190,100,0.4)'); pool.addColorStop(1, 'rgba(255,190,100,0)');
  ctx.fillStyle = pool;
  ctx.beginPath(); ctx.ellipse(cx, 346, 74, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
// ---------------------------------------------------------------------------
// VAULT DOOR 1130..1265 / 60..400 — LOCK 3. Riveted iron, inner grille,
// heavy chain + big padlock with glowing keyhole. States: grilleOpen
// (silver key), doorOpen (golden key — dawn light floods in).
// ---------------------------------------------------------------------------
function drawChainLink(ctx, x, y, ang, s) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.strokeStyle = '#39444a'; ctx.lineWidth = s * 0.34;
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.62, s * 0.38, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(210,228,235,0.55)'; ctx.lineWidth = s * 0.13;
  ctx.beginPath(); ctx.ellipse(0, -s * 0.05, s * 0.62, s * 0.38, 0, Math.PI * 1.05, Math.PI * 1.65); ctx.stroke();
  ctx.restore();
}
function drawVaultDoorChainLock(ctx, state, tMs) {
  const x = 1130, y = 60, w = 135, h = 340;
  const f = state.flags;
  const cx = x + w / 2;
  groundShadow(ctx, cx, 404, 82, 11, 0.55);
  // Stone/iron frame with arch
  ctx.fillStyle = vGrad(ctx, y, y + h, [[0, '#2e3a3e'], [1, '#171f22']]);
  ctx.beginPath();
  ctx.moveTo(x - 8, y + h);
  ctx.lineTo(x - 8, y + 52);
  ctx.quadraticCurveTo(x - 8, y - 8, cx, y - 10);
  ctx.quadraticCurveTo(x + w + 8, y - 8, x + w + 8, y + 52);
  ctx.lineTo(x + w + 8, y + h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 2.6; ctx.stroke();
  // Arch voussoir lines + keystone
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 1.6;
  for (let i = 0; i <= 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    line(ctx, cx + Math.cos(a) * 58, y + 44 + Math.sin(a) * 52,
      cx + Math.cos(a) * 76, y + 44 + Math.sin(a) * 62, 'rgba(0,0,0,0.45)', 1.6);
  }
  fillRR(ctx, cx - 11, y - 14, 22, 30, 3, vGrad(ctx, y - 14, y + 16, [[0, '#46545b'], [1, '#2a3439']]));
  ctx.fillStyle = PAL.brassPale;
  ctx.font = `700 15px ${SERIF}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('V', cx, y + 2);
  if (f.doorOpen) {
    // Open doorway: a real dawn outside, not a blank slab of light —
    // indigo-to-gold sky, low sun with halo, cloud bands, birds, two
    // depths of rooftop skyline with lit windows and a clock tower,
    // stone steps down, and deep jamb shadow so the opening has depth.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + 8, y + h); ctx.lineTo(x + 8, y + 56);
    ctx.quadraticCurveTo(x + 8, y + 8, cx, y + 6);
    ctx.quadraticCurveTo(x + w - 8, y + 8, x + w - 8, y + 56);
    ctx.lineTo(x + w - 8, y + h);
    ctx.closePath(); ctx.clip();
    const sky = vGrad(ctx, y, y + h, [
      [0, '#2c3e63'], [0.34, '#7d6a8a'], [0.58, '#e59a63'],
      [0.78, '#ffc978'], [1, '#ffe9b0'],
    ]);
    ctx.fillStyle = sky;
    ctx.fillRect(x, y, w, h);
    // Sun low over the rooftops, halo first
    const sunX = cx - 26, sunY = y + 138;
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 86);
    halo.addColorStop(0, 'rgba(255,246,214,0.95)');
    halo.addColorStop(0.35, 'rgba(255,214,140,0.55)');
    halo.addColorStop(1, 'rgba(255,190,100,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(x, y, w, h);
    circle(ctx, sunX, sunY, 21, '#fff8e2');
    circle(ctx, sunX, sunY, 16, '#fffdf4');
    // Cloud bands catching first light
    for (const [cyOff, cw2, alpha] of [[64, 92, 0.34], [98, 70, 0.28], [196, 104, 0.2]]) {
      ctx.fillStyle = `rgba(255,205,160,${alpha})`;
      ctx.beginPath();
      ctx.ellipse(cx - 6, y + cyOff, cw2 / 2, 7, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 16, y + cyOff - 6, cw2 / 3, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(70,58,96,${alpha * 0.55})`;
      ctx.beginPath();
      ctx.ellipse(cx - 4, y + cyOff + 6, cw2 / 2.2, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Birds heading out over the roofs
    ctx.strokeStyle = 'rgba(38,34,58,0.85)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (const [bx, by, s] of [[x + 34, y + 84, 7], [x + 54, y + 70, 5.5], [x + 96, y + 96, 6]]) {
      ctx.beginPath();
      ctx.moveTo(bx - s, by);
      ctx.quadraticCurveTo(bx - s / 2, by - s * 0.7, bx, by);
      ctx.quadraticCurveTo(bx + s / 2, by - s * 0.7, bx + s, by);
      ctx.stroke();
    }
    // Far skyline (pale, hazy) with a clock tower
    ctx.fillStyle = 'rgba(104,78,96,0.75)';
    ctx.beginPath();
    ctx.moveTo(x + 8, y + h - 96);
    ctx.lineTo(x + 8, y + h - 150); ctx.lineTo(x + 30, y + h - 150);
    ctx.lineTo(x + 40, y + h - 168); ctx.lineTo(x + 52, y + h - 150);
    ctx.lineTo(x + 74, y + h - 150); ctx.lineTo(x + 74, y + h - 186);
    ctx.lineTo(x + 82, y + h - 204); ctx.lineTo(x + 90, y + h - 186);
    ctx.lineTo(x + 90, y + h - 142); ctx.lineTo(x + w - 8, y + h - 142);
    ctx.lineTo(x + w - 8, y + h - 96);
    ctx.closePath(); ctx.fill();
    circle(ctx, x + 82, y + h - 176, 5.5, 'rgba(255,240,200,0.9)'); // tower clock
    // Near rooftops (dark) — chimneys, gables, a few lit windows
    ctx.fillStyle = '#3a2c33';
    ctx.beginPath();
    ctx.moveTo(x + 8, y + h);
    ctx.lineTo(x + 8, y + h - 104); ctx.lineTo(x + 26, y + h - 124);
    ctx.lineTo(x + 48, y + h - 104); ctx.lineTo(x + 48, y + h - 88);
    ctx.lineTo(x + 84, y + h - 88); ctx.lineTo(x + 100, y + h - 110);
    ctx.lineTo(x + w - 8, y + h - 92); ctx.lineTo(x + w - 8, y + h);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(x + 34, y + h - 138, 9, 22); // chimney
    ctx.fillRect(x + 104, y + h - 122, 8, 18);
    ctx.fillStyle = 'rgba(255,214,140,0.95)';
    for (const [wx, wy] of [[x + 20, y + h - 82], [x + 58, y + h - 70], [x + 92, y + h - 78], [x + 112, y + h - 62]]) {
      ctx.fillRect(wx, wy, 6, 8);
    }
    // Stone steps down from the threshold, catching the light
    for (let i = 0; i < 3; i++) {
      const sy = y + h - 42 + i * 14;
      ctx.fillStyle = ['#6b5540', '#7d6450', '#8f7460'][i];
      ctx.beginPath();
      ctx.moveTo(x + 14 - i * 5, sy);
      ctx.lineTo(x + w - 14 + i * 5, sy);
      ctx.lineTo(x + w - 8 + i * 5, sy + 13);
      ctx.lineTo(x + 8 - i * 5, sy + 13);
      ctx.closePath(); ctx.fill();
      line(ctx, x + 14 - i * 5, sy, x + w - 14 + i * 5, sy, 'rgba(255,233,176,0.65)', 1.6);
    }
    // Jamb shadow: dark inner edges give the opening its depth
    const jambL = ctx.createLinearGradient(x + 8, 0, x + 34, 0);
    jambL.addColorStop(0, 'rgba(16,12,20,0.72)');
    jambL.addColorStop(1, 'rgba(16,12,20,0)');
    ctx.fillStyle = jambL;
    ctx.fillRect(x + 8, y, 26, h);
    const jambT = ctx.createLinearGradient(0, y + 6, 0, y + 52);
    jambT.addColorStop(0, 'rgba(16,12,20,0.6)');
    jambT.addColorStop(1, 'rgba(16,12,20,0)');
    ctx.fillStyle = jambT;
    ctx.fillRect(x, y, w, 52);
    ctx.restore();
    // Arch rim light where dawn catches the stone
    ctx.strokeStyle = 'rgba(255,220,150,0.75)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(x + 8, y + h - 6); ctx.lineTo(x + 8, y + 56);
    ctx.quadraticCurveTo(x + 8, y + 8, cx, y + 6);
    ctx.quadraticCurveTo(x + w - 8, y + 8, x + w - 8, y + 56);
    ctx.stroke();
    // Light spill across the floor toward the rug
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const spill = ctx.createLinearGradient(x, 0, 760, 0);
    spill.addColorStop(0, 'rgba(255,220,150,0.5)');
    spill.addColorStop(1, 'rgba(255,220,150,0)');
    ctx.fillStyle = spill;
    ctx.beginPath();
    ctx.moveTo(x + 10, y + h - 130); ctx.lineTo(x + 10, y + h);
    ctx.lineTo(740, 432); ctx.lineTo(860, 392);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    // Swung door slab at the right jamb (foreshortened, straps + rivets
    // catching the dawn), chain fallen.
    ctx.save();
    ctx.translate(x + w - 10, y + 40);
    ctx.transform(0.34, 0.035, 0, 1, 0, 0);
    fillRR(ctx, 0, 0, 118, h - 40, 6, ironGrad(ctx, 0, 118));
    strokeRR(ctx, 0, 0, 118, h - 40, 6, 'rgba(0,0,0,0.85)', 2.6);
    for (const sy of [86, 178, 262]) {
      ctx.fillStyle = vGrad(ctx, sy, sy + 17, [[0, '#4a565e'], [1, '#232b2f']]);
      ctx.fillRect(4, sy, 110, 17);
      line(ctx, 4, sy, 114, sy, 'rgba(255,227,163,0.4)', 1.6);
      for (let i = 0; i < 5; i++) rivet(ctx, 16 + i * 23, sy + 8.5, 3.4, PAL.steelLight);
    }
    line(ctx, 6, 6, 6, h - 46, 'rgba(255,227,163,0.55)', 2.4); // dawn edge
    for (let i = 0; i < 5; i++) rivet(ctx, 14, 26 + i * 62, 4, PAL.steelLight);
    ctx.restore();
    // Fallen chain + open padlock on the floor
    for (let i = 0; i < 7; i++) {
      drawChainLink(ctx, x - 6 + i * 15, 416 + Math.sin(i * 1.4) * 3, i * 0.7, 11);
    }
    drawPadlock(ctx, x + 104, 410, 32, LOCK_TONES.gold, true, false);
    drawLockPlaque(ctx, cx, y + h - 18, 3, 'VAULT OPEN', true);
    return;
  }
  // Closed iron door slab
  const slab = ironGrad(ctx, x + 6, x + w - 6);
  ctx.fillStyle = slab;
  ctx.beginPath();
  ctx.moveTo(x + 8, y + h); ctx.lineTo(x + 8, y + 56);
  ctx.quadraticCurveTo(x + 8, y + 8, cx, y + 6);
  ctx.quadraticCurveTo(x + w - 8, y + 8, x + w - 8, y + 56);
  ctx.lineTo(x + w - 8, y + h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 2.2; ctx.stroke();
  // Vertical plate seams + horizontal straps with rivets
  for (const sx of [x + 42, cx, x + w - 42]) {
    line(ctx, sx, y + 30, sx, y + h - 6, 'rgba(0,0,0,0.4)', 2);
    line(ctx, sx + 2, y + 30, sx + 2, y + h - 6, 'rgba(210,228,235,0.10)', 1.2);
  }
  for (const sy of [y + 150, y + 238, y + 318]) {
    ctx.fillStyle = vGrad(ctx, sy, sy + 17, [[0, '#39444a'], [1, '#1d2529']]);
    ctx.fillRect(x + 10, sy, w - 20, 17);
    line(ctx, x + 10, sy, x + w - 10, sy, 'rgba(210,228,235,0.22)', 1.4);
    for (let i = 0; i < 6; i++) rivet(ctx, x + 22 + i * 19, sy + 8.5, 3.2, PAL.steelLight);
  }
  // Perimeter rivets
  for (let i = 0; i < 7; i++) {
    rivet(ctx, x + 17, y + 66 + i * 44, 3.6, PAL.steelLight);
    rivet(ctx, x + w - 17, y + 66 + i * 44, 3.6, PAL.steelLight);
  }
  // Hinges (right side)
  for (const hy of [y + 96, y + 206, y + 296]) {
    fillRR(ctx, x + w - 26, hy, 26, 20, 3, ironGrad(ctx, x + w - 26, x + w));
    circle(ctx, x + w - 4, hy + 10, 4.4, PAL.steelLight);
  }
  // Inner grille window (upper) — silver key opens it.
  const gx = cx - 34, gy = y + 52, gw = 68, gh = 82;
  fillRR(ctx, gx - 5, gy - 5, gw + 10, gh + 10, 6, '#141b1e');
  const grilleGlow = ctx.createRadialGradient(cx, gy + gh / 2, 4, cx, gy + gh / 2, 58);
  grilleGlow.addColorStop(0, f.grilleOpen ? 'rgba(255,227,163,0.5)' : 'rgba(120,170,220,0.30)');
  grilleGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grilleGlow;
  ctx.fillRect(gx, gy, gw, gh);
  ctx.fillStyle = f.grilleOpen ? '#3a2c14' : '#0d1620';
  ctx.fillRect(gx, gy, gw, gh);
  if (!f.grilleOpen) {
    // Bars: verticals + horizontals, moonlit edges
    for (let i = 0; i < 5; i++) {
      const bx = gx + 8 + i * 13;
      fillRR(ctx, bx - 2.6, gy + 2, 5.2, gh - 4, 2.4, vGrad(ctx, gy, gy + gh, [[0, '#5a6a71'], [1, '#232b2f']]));
      line(ctx, bx - 1.4, gy + 4, bx - 1.4, gy + gh - 4, 'rgba(210,228,235,0.5)', 1.3);
    }
    for (const by of [gy + 24, gy + 54]) {
      fillRR(ctx, gx + 2, by - 2.6, gw - 4, 5.2, 2.4, hGrad(ctx, gx, gx + gw, [[0, '#232b2f'], [0.5, '#5a6a71'], [1, '#232b2f']]));
    }
    // Small silver lock plate on the grille
    fillRR(ctx, cx - 9, gy + gh - 16, 18, 14, 3, vGrad(ctx, gy + gh - 16, gy + gh - 2, [[0, '#d7e2e6'], [1, '#7d8f96']]));
    circle(ctx, cx, gy + gh - 10.5, 2.8, '#140d04');
    ctx.fillStyle = '#140d04';
    ctx.fillRect(cx - 1.2, gy + gh - 10.5, 2.4, 5);
  } else {
    // Grille swung inward: bars foreshortened at the left, warm dark beyond.
    ctx.fillStyle = 'rgba(255,205,120,0.16)';
    ctx.fillRect(gx, gy, gw, gh);
    for (let i = 0; i < 4; i++) {
      const bx = gx + 4 + i * 5;
      fillRR(ctx, bx - 2, gy + 3 + i * 2, 4, gh - 6 - i * 4, 2, '#39444a');
    }
    ctx.fillStyle = 'rgba(201,240,210,0.9)';
    ctx.font = `700 8.5px ${SANS}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('GRILLE OPEN', cx + 8, gy + gh - 10);
  }
  strokeRR(ctx, gx - 5, gy - 5, gw + 10, gh + 10, 6, PAL.brassDark, 2);
  // Ring handle
  ctx.strokeStyle = PAL.brassDark; ctx.lineWidth = 4.6;
  ctx.beginPath(); ctx.arc(x + 34, y + 196, 15, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,227,163,0.55)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x + 34, y + 196, 15, Math.PI * 0.95, Math.PI * 1.6); ctx.stroke();
  circle(ctx, x + 34, y + 180, 5.4, brassGrad(ctx, y + 175, y + 186));
  // Heavy chain slung diagonally across the door, sagging to the padlock.
  const chainFrom = { x: x + 14, y: y + 168 };
  const chainTo = { x: x + w - 14, y: y + 196 };
  const lockX = cx + 16, lockY = y + 228;
  const sagPoint = (t) => {
    // Quadratic bezier through the padlock point.
    const mx = lockX, my = lockY - 16;
    const px = (1 - t) * (1 - t) * chainFrom.x + 2 * (1 - t) * t * mx + t * t * chainTo.x;
    const py = (1 - t) * (1 - t) * chainFrom.y + 2 * (1 - t) * t * my + t * t * chainTo.y;
    return { x: px, y: py };
  };
  // Anchor plates
  for (const p of [chainFrom, chainTo]) {
    fillRR(ctx, p.x - 9, p.y - 11, 18, 22, 3, ironGrad(ctx, p.x - 9, p.x + 9));
    rivet(ctx, p.x, p.y - 6, 2.6, PAL.steelLight);
    rivet(ctx, p.x, p.y + 6, 2.6, PAL.steelLight);
  }
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const p = sagPoint(t);
    const q = sagPoint(Math.min(1, t + 0.02));
    drawChainLink(ctx, p.x, p.y, Math.atan2(q.y - p.y, q.x - p.x) + (i % 2 ? 0.5 : 0), 13.5);
  }
  // Second slack loop hanging below the padlock.
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    const px = lockX - 26 + t * 52;
    const py = lockY + 16 + Math.sin(t * Math.PI) * 17;
    drawChainLink(ctx, px, py, (t - 0.5) * 1.1 + (i % 2 ? 0.5 : 0), 12);
  }
  // THE big padlock — gold, glowing keyhole, impossible to miss.
  const lockGlow = ctx.createRadialGradient(lockX, lockY, 4, lockX, lockY, 62);
  lockGlow.addColorStop(0, 'rgba(255,195,90,0.42)');
  lockGlow.addColorStop(1, 'rgba(255,195,90,0)');
  ctx.fillStyle = lockGlow;
  ctx.beginPath(); ctx.arc(lockX, lockY, 62, 0, Math.PI * 2); ctx.fill();
  drawPadlock(ctx, lockX, lockY, 56, LOCK_TONES.gold, false, true);
  drawStarGlint(ctx, lockX, lockY + 3, 17 + Math.sin(tMs * 0.0024) * 2.6, tMs * 0.0005, 0.8);
  drawLockPlaque(ctx, cx, y + h - 18, 3, 'VAULT DOOR', false);
}

// ---------------------------------------------------------------------------
// Inventory bar (UI art) — y 432..480. Six slots, icon + English label each,
// dashed empty slots, selected item ringed in gold, lock pips on the right.
// ---------------------------------------------------------------------------
function drawInventoryBar(ctx, state) {
  const y = BAR_Y, h = STAGE_H - BAR_Y;
  ctx.fillStyle = vGrad(ctx, y, y + h, [[0, '#1a2e33'], [0.14, '#122227'], [1, '#08161a']]);
  ctx.fillRect(0, y, STAGE_W, h);
  line(ctx, 0, y, STAGE_W, y, PAL.brass, 2.2);
  line(ctx, 0, y + 3, STAGE_W, y + 3, 'rgba(255,227,163,0.22)', 1);
  // Rivets along the brass rule
  for (let x = 18; x < STAGE_W; x += 64) rivet(ctx, x, y + 1, 2, PAL.brassDark);
  // Label block
  ctx.fillStyle = PAL.brassPale;
  ctx.font = `800 12px ${SANS}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('INVENTORY', 22, y + 17);
  ctx.fillStyle = 'rgba(200,225,220,0.62)';
  ctx.font = `600 9.5px ${SANS}`;
  ctx.fillText('click item, then target', 22, y + 33);
  // Slots
  const slots = 6, slotW = 132, slotH = 38, gap = 9;
  const startX = 168, slotY = y + 6;
  for (let i = 0; i < slots; i++) {
    const sx = startX + i * (slotW + gap);
    const id = state.inventory[i];
    const selected = id && state.selected === id;
    if (id) {
      fillRR(ctx, sx, slotY, slotW, slotH, 7, vGrad(ctx, slotY, slotY + slotH,
        selected ? [[0, '#4a3a14'], [1, '#2b1f08']] : [[0, '#22383e'], [1, '#14262b']]));
      if (selected) {
        ctx.save();
        ctx.shadowColor = 'rgba(255,205,100,0.85)'; ctx.shadowBlur = 12;
        strokeRR(ctx, sx, slotY, slotW, slotH, 7, PAL.brassLight, 2.4);
        ctx.restore();
      } else {
        strokeRR(ctx, sx, slotY, slotW, slotH, 7, 'rgba(201,150,46,0.65)', 1.5);
      }
      drawItemIcon(ctx, id, sx + 24, slotY + slotH / 2, 34);
      ctx.fillStyle = selected ? PAL.brassPale : '#e8f0f2';
      ctx.font = `800 11.5px ${SANS}`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(ITEM_LABELS[id] || id.toUpperCase(), sx + 46, slotY + slotH / 2 + 0.5);
      if (selected) {
        ctx.fillStyle = PAL.brassLight;
        ctx.font = `700 8px ${SANS}`;
        ctx.fillText('SELECTED', sx + 46, slotY + slotH - 7);
      }
    } else {
      fillRR(ctx, sx, slotY, slotW, slotH, 7, 'rgba(255,255,255,0.025)');
      ctx.save();
      ctx.setLineDash([5, 4]);
      strokeRR(ctx, sx, slotY, slotW, slotH, 7, 'rgba(170,205,200,0.34)', 1.4);
      ctx.restore();
      ctx.fillStyle = 'rgba(170,205,200,0.30)';
      ctx.font = `600 9.5px ${SANS}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('empty', sx + slotW / 2, slotY + slotH / 2);
    }
  }
  // Lock progress pips (mirrors the three plaques in the room)
  const locks = [
    { open: !!state.flags.drawerOpen, label: '1' },
    { open: !!state.flags.safeOpen, label: '2' },
    { open: !!state.flags.doorOpen, label: '3' },
  ];
  const pipX = startX + slots * (slotW + gap) + 16;
  ctx.fillStyle = 'rgba(200,225,220,0.62)';
  ctx.font = `700 9px ${SANS}`;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('LOCKS', pipX, y + 13);
  locks.forEach((lock, i) => {
    const px = pipX + 8 + i * 30, py = y + 31;
    circle(ctx, px, py, 10.5, lock.open ? '#2e5c3e' : '#2b1d07');
    ctx.strokeStyle = lock.open ? '#7fc98f' : PAL.brass;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(px, py, 10.5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = lock.open ? '#c9f0d2' : PAL.brassPale;
    ctx.font = `800 11px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(lock.open ? '\u2713' : lock.label, px, py + 0.5);
  });
}
// Hover highlight: warm outline + nameplate above the hotspot.
function drawHoverHighlight(ctx, state, tMs) {
  const spot = state.hoverId && HOTSPOTS[state.hoverId];
  if (!spot) return;
  const pad = 5;
  const x = spot.x - pad, y = spot.y - pad, w = spot.w + pad * 2, h = spot.h + pad * 2;
  ctx.save();
  const pulse = 0.72 + 0.28 * Math.sin(tMs * 0.005);
  ctx.shadowColor = `rgba(255,205,100,${0.75 * pulse})`;
  ctx.shadowBlur = 16;
  strokeRR(ctx, x, y, w, h, 10, `rgba(255,220,140,${0.95 * pulse})`, 2.6);
  ctx.shadowBlur = 0;
  strokeRR(ctx, x + 3, y + 3, w - 6, h - 6, 8, 'rgba(255,240,200,0.35)', 1.1);
  // Corner ticks
  ctx.strokeStyle = PAL.brassPale; ctx.lineWidth = 3; ctx.lineCap = 'round';
  const tick = 15;
  for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * tick, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * tick);
    ctx.stroke();
  }
  // Nameplate (clamped inside the stage, above the object when possible)
  ctx.font = `700 13px ${SANS}`;
  const tw = ctx.measureText(spot.name).width;
  const pw = tw + 26, ph = 24;
  let px = Math.max(8, Math.min(STAGE_W - pw - 8, spot.x + spot.w / 2 - pw / 2));
  let py = spot.y - ph - 13;
  if (py < 6) py = spot.y + spot.h + 11;
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
  fillRR(ctx, px, py, pw, ph, 6, vGrad(ctx, py, py + ph, [[0, '#2b2110'], [1, '#171003']]));
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  strokeRR(ctx, px, py, pw, ph, 6, PAL.brass, 1.5);
  circle(ctx, px + 12, py + ph / 2, 3, PAL.brassLight);
  ctx.fillStyle = PAL.brassPale;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(spot.name, px + 21, py + ph / 2 + 0.5);
  ctx.restore();
}
// ---------------------------------------------------------------------------
// drawRoom — the full midnight vault-room in one 1280x480 frame.
// Paint order: architecture -> furniture -> hero objects -> light -> dust
// -> vignette -> inventory bar -> hover. Flags drive every state change.
// ---------------------------------------------------------------------------
export function drawRoom(ctx, state, tMs = 0) {
  const s = state || {};
  s.flags = s.flags || {};
  s.inventory = s.inventory || [];
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, STAGE_W, STAGE_H); ctx.clip();
  drawWallpaper(ctx);
  drawMoonWindow(ctx, tMs);
  drawWainscot(ctx);
  drawWoodFloor(ctx);
  drawPersianRug(ctx, s, tMs);
  drawBookshelf(ctx);
  drawPottedFern(ctx, tMs);
  drawDeskWithDrawerLock(ctx, s, tMs);
  drawGreatClock(ctx, s, tMs);
  drawWeddingPortrait(ctx, tMs);
  drawBrassLamp(ctx, tMs);
  drawWallSafe(ctx, s, tMs);
  drawChandelier(ctx, tMs);
  drawVaultDoorChainLock(ctx, s, tMs);
  // Ambient warm wash from lamp + chandelier over the right half.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const wash = ctx.createRadialGradient(950, 240, 30, 950, 240, 430);
  wash.addColorStop(0, 'rgba(255,175,85,0.10)');
  wash.addColorStop(1, 'rgba(255,175,85,0)');
  ctx.fillStyle = wash;
  ctx.fillRect(500, 0, 780, BAR_Y);
  ctx.restore();
  dustMotes(ctx, tMs);
  vignette(ctx, 1);
  drawInventoryBar(ctx, s);
  drawHoverHighlight(ctx, s, tMs);
  ctx.restore();
}
// ---------------------------------------------------------------------------
// Title screen — the room itself, dimmed, behind a serif title block.
// ---------------------------------------------------------------------------
function drawOrnamentRule(ctx, cx, y, halfW) {
  const grad = ctx.createLinearGradient(cx - halfW, 0, cx + halfW, 0);
  grad.addColorStop(0, 'rgba(201,150,46,0)');
  grad.addColorStop(0.5, 'rgba(240,195,92,0.95)');
  grad.addColorStop(1, 'rgba(201,150,46,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - halfW, y - 1, halfW * 2, 2);
  ctx.save();
  ctx.translate(cx, y); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = PAL.brassLight;
  ctx.fillRect(-5, -5, 10, 10);
  ctx.fillStyle = '#2b1d07';
  ctx.fillRect(-2.4, -2.4, 4.8, 4.8);
  ctx.restore();
  circle(ctx, cx - halfW * 0.55, y, 2.6, PAL.brass);
  circle(ctx, cx + halfW * 0.55, y, 2.6, PAL.brass);
}
export function drawTitle(ctx, tMs = 0) {
  const demo = {
    scene: 'title', inventory: [], selected: null, hoverId: null,
    flags: {}, keypadEntry: '', dialAngle: 40, timeSec: 0, hintsUsed: 0,
  };
  drawRoom(ctx, demo, tMs);
  ctx.save();
  // Cinematic dim, heavier at the edges, warm pool behind the title.
  const dim = ctx.createRadialGradient(640, 218, 90, 640, 240, 760);
  dim.addColorStop(0, 'rgba(4,14,18,0.52)');
  dim.addColorStop(0.62, 'rgba(4,14,18,0.74)');
  dim.addColorStop(1, 'rgba(2,8,11,0.92)');
  ctx.fillStyle = dim;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  ctx.fillStyle = 'rgba(3,10,13,0.9)';
  ctx.fillRect(0, BAR_Y, STAGE_W, STAGE_H - BAR_Y);
  line(ctx, 0, BAR_Y, STAGE_W, BAR_Y, 'rgba(201,150,46,0.6)', 1.6);
  lampGlow(ctx, 640, 205, 330, tMs, '#e8a34c');
  const cx = 640;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,227,163,0.88)';
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText('A  M I D N I G H T  E S C A P E  I N  T H R E E  L O C K S', cx, 104);
  drawOrnamentRule(ctx, cx, 128, 300);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 5;
  const titleGrad = vGrad(ctx, 138, 218, [[0, '#fff3d0'], [0.5, '#f0c35c'], [1, '#b9822a']]);
  ctx.fillStyle = titleGrad;
  ctx.font = `700 64px ${SERIF}`;
  ctx.fillText('THE CLOCKMAKER\u2019S', cx, 168);
  ctx.font = `700 78px ${SERIF}`;
  ctx.fillText('V A U L T', cx, 232);
  ctx.restore();
  drawOrnamentRule(ctx, cx, 280, 300);
  ctx.fillStyle = '#e8f0f2';
  ctx.font = `italic 600 17px ${SERIF}`;
  ctx.fillText('Locked in Elias Vane\u2019s vault-room at midnight. Escape before dawn.', cx, 308);
  ctx.fillStyle = 'rgba(200,225,220,0.82)';
  ctx.font = `600 13.5px ${SANS}`;
  ctx.fillText('The great clock stopped at 7:42. The portrait remembers why.', cx, 334);
  // Three lock medallions
  const medallions = [
    { n: '1', label: 'DRAWER' }, { n: '2', label: 'WALL SAFE' }, { n: '3', label: 'VAULT DOOR' },
  ];
  medallions.forEach((m, i) => {
    const mx = cx + (i - 1) * 168, my = 382;
    circle(ctx, mx, my, 21, 'rgba(23,16,3,0.82)');
    ctx.strokeStyle = PAL.brass; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.arc(mx, my, 21, 0, Math.PI * 2); ctx.stroke();
    drawPadlock(ctx, mx, my + 2, 25, i === 2 ? LOCK_TONES.gold : LOCK_TONES.brass, false, false);
    ctx.fillStyle = PAL.brassPale;
    ctx.font = `800 10.5px ${SANS}`;
    ctx.fillText(`${m.n} \u00b7 ${m.label}`, mx, my + 34);
  });
  // Begin prompt (gentle pulse) + controls line
  const pulse = 0.72 + 0.28 * Math.sin(tMs * 0.0028);
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#fff3d0';
  ctx.font = `800 16px ${SANS}`;
  ctx.fillText('\u25b6  CLICK TO BEGIN', cx, 442);
  ctx.restore();
  ctx.fillStyle = 'rgba(200,225,220,0.6)';
  ctx.font = `600 11px ${SANS}`;
  ctx.fillText('H  hint      M  sound      R  restart', cx, 464);
  ctx.restore();
}
// ---------------------------------------------------------------------------
// Escape screen — dawn through the open vault door, run statistics, rank.
// ---------------------------------------------------------------------------
function formatTime(sec) {
  const total = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(total / 60), s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
function escapeRank(state) {
  const t = state.timeSec || 0, h = state.hintsUsed || 0;
  if (t <= 240 && h === 0) return { title: 'MASTER CLOCKMAKER', note: 'Flawless. Elias himself could not have done better.' };
  if (t <= 420 && h <= 2) return { title: 'JOURNEYMAN OF THE VAULT', note: 'Swift hands, sharp eyes \u2014 the wedding hour gave up its secret.' };
  if (t <= 720) return { title: 'APPRENTICE, PROMISING', note: 'Out before dawn, with the gears still turning behind you.' };
  return { title: 'ESCAPED AT FIRST LIGHT', note: 'The sun found you free \u2014 that is what matters.' };
}
export function drawEscaped(ctx, state, tMs = 0) {
  const s = state || {};
  const roomState = {
    ...s,
    inventory: s.inventory || [],
    flags: { ...(s.flags || {}), drawerOpen: true, safeOpen: true, panelOpen: true, gearIn: true, dialSolved: true, grilleOpen: true, doorOpen: true },
    hoverId: null,
  };
  drawRoom(ctx, roomState, tMs);
  ctx.save();
  // Dawn wash over the whole frame
  const dawn = ctx.createLinearGradient(0, 0, STAGE_W, STAGE_H);
  dawn.addColorStop(0, 'rgba(20,40,60,0.42)');
  dawn.addColorStop(0.62, 'rgba(90,60,30,0.30)');
  dawn.addColorStop(1, 'rgba(255,190,90,0.34)');
  ctx.fillStyle = dawn;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  lampGlow(ctx, 640, 210, 360, tMs, '#ffc46b');
  // Central parchment-dark panel
  const pw = 640, ph = 356, px = 640 - pw / 2, py = 52;
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
  fillRR(ctx, px, py, pw, ph, 14, vGrad(ctx, py, py + ph, [[0, 'rgba(26,36,38,0.96)'], [1, 'rgba(12,22,24,0.97)']]));
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  strokeRR(ctx, px, py, pw, ph, 14, PAL.brass, 2.2);
  strokeRR(ctx, px + 7, py + 7, pw - 14, ph - 14, 10, 'rgba(240,195,92,0.35)', 1.1);
  for (const [rx, ry] of [[px + 18, py + 18], [px + pw - 18, py + 18], [px + 18, py + ph - 18], [px + pw - 18, py + ph - 18]]) {
    circle(ctx, rx, ry, 5, brassGrad(ctx, ry - 5, ry + 5));
  }
  const cx = 640;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,227,163,0.9)';
  ctx.font = `700 13px ${SANS}`;
  ctx.fillText('T H E   V A U L T   I S   O P E N', cx, py + 42);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 4;
  ctx.fillStyle = vGrad(ctx, py + 56, py + 122, [[0, '#fff6dd'], [0.55, '#f0c35c'], [1, '#c9962e']]);
  ctx.font = `700 58px ${SERIF}`;
  ctx.fillText('YOU ESCAPED', cx, py + 92);
  ctx.restore();
  drawOrnamentRule(ctx, cx, py + 132, 240);
  const rank = escapeRank(s);
  ctx.fillStyle = '#e8f0f2';
  ctx.font = `italic 600 16px ${SERIF}`;
  ctx.fillText('Dawn breaks over the rooftops. The clock ticks on without you.', cx, py + 156);
  ctx.fillStyle = PAL.brassPale;
  ctx.font = `800 19px ${SANS}`;
  ctx.fillText(rank.title, cx, py + 188);
  ctx.fillStyle = 'rgba(200,225,220,0.85)';
  ctx.font = `600 13px ${SANS}`;
  ctx.fillText(rank.note, cx, py + 212);
  // Stat blocks: time / hints / locks
  const stats = [
    { label: 'ESCAPE TIME', value: formatTime(s.timeSec) },
    { label: 'HINTS USED', value: String(s.hintsUsed || 0) },
    { label: 'LOCKS OPENED', value: '3 / 3' },
  ];
  stats.forEach((stat, i) => {
    const bx = cx + (i - 1) * 178, by = py + 252;
    fillRR(ctx, bx - 76, by - 30, 152, 60, 9, 'rgba(255,255,255,0.045)');
    strokeRR(ctx, bx - 76, by - 30, 152, 60, 9, 'rgba(201,150,46,0.55)', 1.4);
    ctx.fillStyle = '#fff3d0';
    ctx.font = `700 27px ${SERIF}`;
    ctx.fillText(stat.value, bx, by - 7);
    ctx.fillStyle = 'rgba(200,225,220,0.7)';
    ctx.font = `700 10px ${SANS}`;
    ctx.fillText(stat.label, bx, by + 17);
  });
  // Keepsakes row: every item carried out
  const items = s.inventory || [];
  if (items.length) {
    const startX = cx - ((items.length - 1) * 52) / 2;
    items.forEach((id, i) => {
      const ix = startX + i * 52, iy = py + 312;
      circle(ctx, ix, iy, 21, 'rgba(23,16,3,0.75)');
      ctx.strokeStyle = 'rgba(201,150,46,0.7)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(ix, iy, 21, 0, Math.PI * 2); ctx.stroke();
      drawItemIcon(ctx, id, ix, iy, 32);
    });
  }
  const pulse = 0.72 + 0.28 * Math.sin(tMs * 0.0028);
  ctx.save();
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#fff3d0';
  ctx.font = `800 15px ${SANS}`;
  ctx.fillText('\u25b6  CLICK TO PLAY AGAIN', cx, py + ph + 17);
  ctx.restore();
  ctx.restore();
}
