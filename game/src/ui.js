// ui.js — 程序组 (client / UI)
// Everything the player reads or presses that is not the room itself:
// objective banner, locks counter + timer, inventory bar with the
// Hint / Sound / Restart buttons, message toast, and the three modal
// panels (safe keypad, moon-phase dial, inspect). The keypad and dial
// panels are deliberately large — they are the close-up stars of the
// game, with fat keys, a legible display, ticked dial and gilt star.
//
// ui.js is pure presentation: main.js owns state and passes a `view`
// object with resolved text/numbers. Layout constants are exported so
// main.js hit-tests exactly what is drawn here.

import { drawItemIcon } from './room-art.js';
import { BAR, BAR_LABEL, slotRect, slotIconBox, ITEMS } from './inventory.js';
import { DIAL_TARGET_ANGLE, normalizeAngle } from './puzzles.js';

// ------------------------------------------------------------------ palette
const INK = '#f3e9d2';          // warm parchment text
const INK_DIM = '#b8ab8d';
const BRASS = '#d4af69';
const BRASS_HI = '#f0d48a';
const PANEL = 'rgba(16, 19, 28, 0.94)';
const PANEL_EDGE = 'rgba(212, 175, 105, 0.55)';
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';

// ------------------------------------------------------------------ helpers
export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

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

function panel(ctx, x, y, w, h, r = 14) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.65)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, r);
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  rr(ctx, x + 5, y + 5, w - 10, h - 10, r - 4);
  ctx.strokeStyle = 'rgba(212,175,105,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function rivets(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(212,175,105,0.75)';
  for (const [cx, cy] of [[x + 16, y + 16], [x + w - 16, y + 16],
                          [x + 16, y + h - 16], [x + w - 16, y + h - 16]]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 2.4, cy);
    ctx.lineTo(cx + 2.4, cy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPadlock(ctx, cx, cy, size, open) {
  const w = size * 0.78;
  const h = size * 0.62;
  const top = cy - h / 2 + size * 0.16;
  ctx.save();
  ctx.lineWidth = Math.max(2, size * 0.11);
  ctx.strokeStyle = open ? BRASS_HI : 'rgba(184,171,141,0.85)';
  ctx.beginPath();
  if (open) {
    ctx.arc(cx - w * 0.18, top, w * 0.34, Math.PI * 0.95, Math.PI * 2.05);
  } else {
    ctx.arc(cx, top, w * 0.34, Math.PI, Math.PI * 2);
  }
  ctx.stroke();
  rr(ctx, cx - w / 2, top, w, h, 3);
  ctx.fillStyle = open ? '#8a6a2f' : '#3a3f4d';
  ctx.fill();
  ctx.strokeStyle = open ? BRASS_HI : 'rgba(184,171,141,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, top + h * 0.42, size * 0.09, 0, Math.PI * 2);
  ctx.fillStyle = open ? '#ffe9b0' : '#14161d';
  ctx.fill();
  ctx.fillRect(cx - size * 0.035, top + h * 0.42, size * 0.07, h * 0.34);
  ctx.restore();
}

function drawButton(ctx, rect, label, opts = {}) {
  const { hover = false, primary = false, fontSize = 15 } = opts;
  ctx.save();
  rr(ctx, rect.x, rect.y, rect.w, rect.h, 9);
  const grad = ctx.createLinearGradient(rect.x, rect.y, rect.x, rect.y + rect.h);
  if (primary) {
    grad.addColorStop(0, hover ? '#e8c57a' : '#c9a254');
    grad.addColorStop(1, hover ? '#b98f3e' : '#96702c');
  } else {
    grad.addColorStop(0, hover ? '#39415a' : '#262c3d');
    grad.addColorStop(1, hover ? '#232839' : '#171b27');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = hover ? BRASS_HI : PANEL_EDGE;
  ctx.lineWidth = hover ? 1.8 : 1.2;
  ctx.stroke();
  ctx.fillStyle = primary ? '#241a08' : INK;
  ctx.font = `${primary ? '700 ' : '600 '}${fontSize}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 0.5);
  ctx.restore();
}

const inside = (x, y, r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

// ------------------------------------------------------------- HUD: banner
// view: { objective, locksOpened, nowMs }
export function drawHUD(ctx, state, view) {
  // Objective banner, top-left.
  ctx.save();
  ctx.font = `600 15px ${SANS}`;
  const lines = wrapLines(ctx, view.objective || '', 448).slice(0, 2);
  const bh = lines.length > 1 ? 60 : 44;
  panel(ctx, 14, 12, 500, bh, 10);
  ctx.fillStyle = BRASS;
  ctx.font = `700 10px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('O B J E C T I V E', 30, 30);
  ctx.fillStyle = INK;
  ctx.font = `600 15px ${SANS}`;
  lines.forEach((line, i) => ctx.fillText(line, 30, 50 + i * 19));
  ctx.restore();

  // Locks counter + timer, top-right: three padlocks fill as they open.
  ctx.save();
  const px = 996;
  panel(ctx, px, 12, 270, 44, 10);
  for (let i = 0; i < 3; i++) {
    drawPadlock(ctx, px + 30 + i * 34, 34, 24, i < view.locksOpened);
  }
  ctx.fillStyle = INK;
  ctx.font = `700 15px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${view.locksOpened}/3`, px + 126, 35);
  ctx.strokeStyle = 'rgba(212,175,105,0.35)';
  ctx.beginPath();
  ctx.moveTo(px + 166, 20);
  ctx.lineTo(px + 166, 48);
  ctx.stroke();
  ctx.fillStyle = BRASS_HI;
  ctx.font = `700 19px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.fillText(formatTime(state.timeSec), px + 218, 35);
  ctx.restore();
}

// ------------------------------------------------- inventory bar + buttons
export const BAR_BUTTONS = [
  { id: 'hint',    label: 'Hint (H)',    rect: { x: 990,  y: 436, w: 84, h: 40 } },
  { id: 'sound',   label: 'Sound (M)',   rect: { x: 1080, y: 436, w: 92, h: 40 } },
  { id: 'restart', label: 'Restart (R)', rect: { x: 1178, y: 436, w: 94, h: 40 } },
];

export function barButtonAt(x, y) {
  const b = BAR_BUTTONS.find((btn) => inside(x, y, btn.rect));
  return b ? b.id : null;
}

export function drawInventoryBar(ctx, state, view) {
  ctx.save();
  // Opaque bar over the room art's bar background: slots, icons, labels
  // and click targets stay in perfect register.
  const grad = ctx.createLinearGradient(0, BAR.y, 0, BAR.y + BAR.h);
  grad.addColorStop(0, '#1c2130');
  grad.addColorStop(1, '#0d1018');
  ctx.fillStyle = grad;
  ctx.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
  ctx.fillStyle = BRASS;
  ctx.fillRect(BAR.x, BAR.y, BAR.w, 1.5);

  ctx.fillStyle = INK_DIM;
  ctx.font = `700 10px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('S A T C H E L', BAR_LABEL.x, BAR.y + 17);
  ctx.fillStyle = 'rgba(184,171,141,0.75)';
  ctx.font = `11px ${SANS}`;
  ctx.fillText(state.selected ? 'now click a target' : 'click an item',
               BAR_LABEL.x, BAR.y + 34);

  for (let i = 0; i < 6; i++) {
    const r = slotRect(i);
    const id = state.inventory[i] || null;
    const selected = id && id === state.selected;
    const hover = view.hoverKey === `slot:${id}` && !!id;
    rr(ctx, r.x, r.y, r.w, r.h, 8);
    ctx.fillStyle = selected ? 'rgba(212,175,105,0.28)'
      : hover ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.045)';
    ctx.fill();
    ctx.strokeStyle = selected ? BRASS_HI
      : hover ? 'rgba(240,212,138,0.8)' : 'rgba(212,175,105,0.28)';
    ctx.lineWidth = selected ? 2.2 : 1.1;
    ctx.stroke();
    if (id) {
      const box = slotIconBox(i);
      drawItemIcon(ctx, id, box.cx, box.cy, box.size);
      ctx.fillStyle = selected ? '#ffe9b0' : INK;
      ctx.font = `${selected ? '700 ' : '600 '}13px ${SANS}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(ITEMS[id] ? ITEMS[id].short : id, r.x + 46, r.y + r.h / 2 + 0.5);
    } else {
      ctx.fillStyle = 'rgba(184,171,141,0.35)';
      ctx.font = `13px ${SERIF}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('\u00B7', r.x + r.w / 2, r.y + r.h / 2);
    }
  }

  for (const btn of BAR_BUTTONS) {
    const label = btn.id === 'sound' && state.muted ? 'Muted (M)' : btn.label;
    drawButton(ctx, btn.rect, label, {
      hover: view.hoverKey === `btn:${btn.id}`,
      fontSize: 13.5,
    });
  }
  ctx.restore();
}

// ------------------------------------------------------------------- toast
export function drawToast(ctx, state, view) {
  if (!state.message || view.nowMs >= state.messageUntil) return;
  const remaining = state.messageUntil - view.nowMs;
  const alpha = Math.min(1, remaining / 350);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `italic 600 16px ${SERIF}`;
  const lines = wrapLines(ctx, state.message, 800).slice(0, 2);
  const textW = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const w = Math.min(880, textW + 44);
  const h = lines.length > 1 ? 58 : 40;
  const x = 640 - w / 2;
  // Over a modal (keypad/dial) the toast rides at the top so it never
  // covers the keys or the dial the player is working.
  const y = view.toastAtTop ? 10 : BAR.y - h - 30;
  panel(ctx, x, y, w, h, 10);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((line, i) => {
    ctx.fillText(line, 640, y + h / 2 + (i - (lines.length - 1) / 2) * 20);
  });
  ctx.restore();
}

// -------------------------------------------------------------- hover label
export function drawHoverTag(ctx, view) {
  if (!view.hoverLabel || !view.mouse) return;
  ctx.save();
  ctx.font = `600 12.5px ${SANS}`;
  const w = ctx.measureText(view.hoverLabel).width + 20;
  let x = view.mouse.x + 16;
  let y = view.mouse.y + 18;
  x = Math.min(x, 1280 - w - 6);
  y = Math.min(y, BAR.y - 34);
  rr(ctx, x, y, w, 26, 7);
  ctx.fillStyle = 'rgba(10,12,18,0.88)';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(view.hoverLabel, x + w / 2, y + 13.5);
  ctx.restore();
}

// ------------------------------------------------------------- keypad modal
export const KEYPAD_PANEL = { x: 360, y: 36, w: 560, h: 396 };
const KEY_W = 110;
const KEY_H = 50;
const KEY_GAP = 10;
const KEY_X0 = 640 - (KEY_W * 3 + KEY_GAP * 2) / 2;
const KEY_Y0 = 174;
export const KEYPAD_KEYS = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9', 'CLR', '0', 'ENT',
].map((label, i) => ({
  label,
  rect: {
    x: KEY_X0 + (i % 3) * (KEY_W + KEY_GAP),
    y: KEY_Y0 + Math.floor(i / 3) * (KEY_H + KEY_GAP),
    w: KEY_W,
    h: KEY_H,
  },
}));
export const MODAL_CLOSE = { x: 0, y: 0, w: 38, h: 38 }; // placed per panel

function closeRect(panelRect) {
  return { x: panelRect.x + panelRect.w - 48, y: panelRect.y + 10, w: 38, h: 38 };
}

function drawClose(ctx, panelRect, hover) {
  const r = closeRect(panelRect);
  ctx.save();
  rr(ctx, r.x, r.y, r.w, r.h, 9);
  ctx.fillStyle = hover ? 'rgba(212,175,105,0.3)' : 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(r.x + 12, r.y + 12);
  ctx.lineTo(r.x + r.w - 12, r.y + r.h - 12);
  ctx.moveTo(r.x + r.w - 12, r.y + 12);
  ctx.lineTo(r.x + 12, r.y + r.h - 12);
  ctx.stroke();
  ctx.restore();
}

function drawKeypad(ctx, state, view) {
  const p = KEYPAD_PANEL;
  const shake = view.shakePx || 0;
  ctx.save();
  ctx.translate(shake, 0);
  panel(ctx, p.x, p.y, p.w, p.h, 16);
  rivets(ctx, p.x, p.y, p.w, p.h);

  ctx.textAlign = 'center';
  ctx.fillStyle = BRASS_HI;
  ctx.font = `700 27px ${SERIF}`;
  ctx.fillText('THE WALL SAFE', 640, p.y + 42);
  ctx.fillStyle = INK_DIM;
  ctx.font = `italic 14px ${SERIF}`;
  ctx.fillText('Four digits. The clockmaker never forgot them.', 640, p.y + 64);

  // Combination display: four brass-rimmed windows.
  const entry = state.keypadEntry || '';
  const winW = 74;
  const winGap = 12;
  const winX0 = 640 - (winW * 4 + winGap * 3) / 2;
  for (let i = 0; i < 4; i++) {
    const x = winX0 + i * (winW + winGap);
    rr(ctx, x, p.y + 78, winW, 52, 9);
    const filled = i < entry.length;
    const grad = ctx.createLinearGradient(x, p.y + 78, x, p.y + 130);
    grad.addColorStop(0, filled ? '#2c2413' : '#12151f');
    grad.addColorStop(1, filled ? '#1a1509' : '#0b0e15');
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = filled ? BRASS_HI : 'rgba(212,175,105,0.4)';
    ctx.lineWidth = filled ? 2 : 1.2;
    ctx.stroke();
    ctx.fillStyle = filled ? '#ffe9b0' : 'rgba(184,171,141,0.4)';
    ctx.font = `700 36px ${SERIF}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(filled ? entry[i] : '\u2013', x + winW / 2, p.y + 105);
  }
  ctx.textBaseline = 'alphabetic';

  // The pad itself: fat keys, thumb-friendly, screenshot-legible.
  for (const key of KEYPAD_KEYS) {
    const r = key.rect;
    const hover = view.hoverKey === `key:${key.label}`;
    const isClr = key.label === 'CLR';
    const isEnt = key.label === 'ENT';
    rr(ctx, r.x, r.y, r.w, r.h, 11);
    const grad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    if (isEnt) {
      grad.addColorStop(0, hover ? '#e8c57a' : '#c9a254');
      grad.addColorStop(1, hover ? '#b98f3e' : '#96702c');
    } else if (isClr) {
      grad.addColorStop(0, hover ? '#5a3542' : '#3d2731');
      grad.addColorStop(1, hover ? '#42242f' : '#2a1a21');
    } else {
      grad.addColorStop(0, hover ? '#424c68' : '#2b3247');
      grad.addColorStop(1, hover ? '#2b3247' : '#1a1f2e');
    }
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = hover ? BRASS_HI : 'rgba(212,175,105,0.45)';
    ctx.lineWidth = hover ? 2 : 1.2;
    ctx.stroke();
    ctx.fillStyle = isEnt ? '#241a08' : INK;
    ctx.font = isClr || isEnt ? `700 17px ${SANS}` : `700 30px ${SERIF}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(key.label, r.x + r.w / 2, r.y + r.h / 2 + 1);
  }
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = INK_DIM;
  ctx.font = `12.5px ${SANS}`;
  ctx.fillText('Type or tap the digits \u00B7 Enter to try \u00B7 Esc to step back',
               640, p.y + p.h - 14);
  drawClose(ctx, p, view.hoverKey === 'modal:close');
  ctx.restore();
}

// ---------------------------------------------------------------- dial modal
export const DIAL_PANEL = { x: 290, y: 36, w: 700, h: 396 };
export const DIAL_UI = { cx: 512, cy: 234, r: 164 };

/** Heading (degrees, canvas convention) of a point around the dial. */
export function dialAngleFromPoint(x, y) {
  return normalizeAngle(Math.atan2(y - DIAL_UI.cy, x - DIAL_UI.cx) * 180 / Math.PI);
}

export function pointOnDial(x, y) {
  const dx = x - DIAL_UI.cx;
  const dy = y - DIAL_UI.cy;
  return dx * dx + dy * dy <= (DIAL_UI.r + 14) ** 2;
}

function star(ctx, cx, cy, r, rot = -Math.PI / 2) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = rot + (i * Math.PI) / 5;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawDial(ctx, state, view) {
  const p = DIAL_PANEL;
  const { cx, cy, r } = DIAL_UI;
  const angle = normalizeAngle(state.dialAngle);
  const prox = view.dial ? view.dial.proximity : 0;
  const dist = view.dial ? view.dial.distance : 180;
  panel(ctx, p.x, p.y, p.w, p.h, 16);
  rivets(ctx, p.x, p.y, p.w, p.h);

  // --- the dial itself
  ctx.save();
  // outer brass ring
  let grad = ctx.createRadialGradient(cx - 50, cy - 60, 30, cx, cy, r);
  grad.addColorStop(0, '#4a3d22');
  grad.addColorStop(0.78, '#2e2716');
  grad.addColorStop(1, '#191408');
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 34, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(212,175,105,0.5)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // tick ring: every 15 degrees, long at quarters
  for (let deg = 0; deg < 360; deg += 15) {
    const a = (deg * Math.PI) / 180;
    const long = deg % 90 === 0;
    const r1 = r - (long ? 26 : 17);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * (r - 7), cy + Math.sin(a) * (r - 7));
    ctx.strokeStyle = long ? BRASS_HI : 'rgba(212,175,105,0.65)';
    ctx.lineWidth = long ? 2.6 : 1.6;
    ctx.stroke();
  }

  // fixed gilt star: the target the moon must meet. Its position is
  // computed here but it is painted AFTER the rotating inner disc below —
  // the disc (radius r-38) would otherwise cover a star centred at r-52.
  const ta = (DIAL_TARGET_ANGLE * Math.PI) / 180;
  const starX = cx + Math.cos(ta) * (r - 52);
  const starY = cy + Math.sin(ta) * (r - 52);

  // rotating inner disc: spokes, gear hub, crescent moon marker
  const a = (angle * Math.PI) / 180;
  grad = ctx.createRadialGradient(cx - 40, cy - 50, 20, cx, cy, r - 38);
  grad.addColorStop(0, '#232b42');
  grad.addColorStop(1, '#11151f');
  ctx.beginPath();
  ctx.arc(cx, cy, r - 38, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(184,171,141,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // The gilt star target, on top of the disc so it can never hide: a warm
  // halo that brightens as the moon nears, a dashed orbit ring, and a big
  // bright star with a pale core — unmistakable at screenshot size.
  const halo = ctx.createRadialGradient(starX, starY, 2, starX, starY, 52);
  halo.addColorStop(0, `rgba(255,233,176,${0.34 + 0.5 * prox})`);
  halo.addColorStop(1, 'rgba(255,233,176,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(starX, starY, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = `rgba(255,227,163,${0.55 + 0.45 * prox})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(starX, starY, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  star(ctx, starX, starY, 23);
  const starGrad = ctx.createRadialGradient(starX - 4, starY - 5, 2, starX, starY, 23);
  starGrad.addColorStop(0, '#fff6dd');
  starGrad.addColorStop(0.55, '#f6cf6e');
  starGrad.addColorStop(1, '#c9962e');
  ctx.fillStyle = starGrad;
  ctx.fill();
  ctx.strokeStyle = '#7a5714';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(starX, starY, 4.2, 0, Math.PI * 2);
  ctx.fillStyle = '#fffbe8';
  ctx.fill();

  ctx.strokeStyle = 'rgba(212,175,105,0.4)';
  ctx.lineWidth = 5;
  for (let k = 0; k < 4; k++) {
    const sa = a + (k * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(sa) * 30, cy + Math.sin(sa) * 30);
    ctx.lineTo(cx + Math.cos(sa) * (r - 46), cy + Math.sin(sa) * (r - 46));
    ctx.stroke();
  }
  // pointer arm to the moon
  ctx.strokeStyle = BRASS_HI;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * (r - 52), cy + Math.sin(a) * (r - 52));
  ctx.stroke();

  // crescent moon marker
  const moonX = cx + Math.cos(a) * (r - 52);
  const moonY = cy + Math.sin(a) * (r - 52);
  ctx.beginPath();
  ctx.arc(moonX, moonY, 21, 0, Math.PI * 2);
  ctx.fillStyle = prox > 0.85 ? '#fff3c4' : '#e9e2c8';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(moonX + Math.cos(a) * 11, moonY + Math.sin(a) * 11, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#171d2c';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(moonX, moonY, 21, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(240,212,138,0.8)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // gear hub
  ctx.fillStyle = '#8a6a2f';
  for (let k = 0; k < 12; k++) {
    const ga = a + (k * Math.PI) / 6;
    ctx.save();
    ctx.translate(cx + Math.cos(ga) * 27, cy + Math.sin(ga) * 27);
    ctx.rotate(ga);
    ctx.fillRect(-4, -6, 9, 12);
    ctx.restore();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 27, 0, Math.PI * 2);
  grad = ctx.createRadialGradient(cx - 8, cy - 10, 4, cx, cy, 27);
  grad.addColorStop(0, '#e8c57a');
  grad.addColorStop(1, '#96702c');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = '#5e4718';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#241a08';
  ctx.fill();
  ctx.restore();

  // --- right column: title, instructions, alignment meter
  const tx = 716;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.fillStyle = BRASS_HI;
  ctx.font = `700 25px ${SERIF}`;
  ctx.fillText('MOON-PHASE DIAL', tx, p.y + 58);
  ctx.fillStyle = INK;
  ctx.font = `15px ${SANS}`;
  const lines = wrapLines(ctx,
    'Turn the dial until the crescent moon meets the gilt star. ' +
    'When they touch, the mechanism seats and the pendulum gives up its key.',
    238);
  lines.forEach((line, i) => ctx.fillText(line, tx, p.y + 88 + i * 21));

  const meterY = p.y + 88 + lines.length * 21 + 22;
  ctx.fillStyle = INK_DIM;
  ctx.font = `700 10.5px ${SANS}`;
  ctx.fillText('A L I G N M E N T', tx, meterY);
  rr(ctx, tx, meterY + 10, 238, 16, 8);
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(212,175,105,0.4)';
  ctx.lineWidth = 1;
  ctx.stroke();
  if (prox > 0.01) {
    rr(ctx, tx + 2, meterY + 12, Math.max(12, 234 * prox), 12, 6);
    const mg = ctx.createLinearGradient(tx, 0, tx + 238, 0);
    mg.addColorStop(0, '#8a6a2f');
    mg.addColorStop(1, '#ffe9b0');
    ctx.fillStyle = mg;
    ctx.fill();
  }
  ctx.fillStyle = dist <= 7 ? '#ffe9b0' : INK;
  ctx.font = `italic 600 15px ${SERIF}`;
  const status = dist <= 7 ? 'Seated. Something clicks behind the pendulum\u2026'
    : dist <= 20 ? 'So close \u2014 the moon is kissing the star\u2019s light.'
    : dist <= 55 ? 'Warmer. The gears are listening.'
    : 'The moon is far from the star.';
  wrapLines(ctx, status, 238).forEach((line, i) =>
    ctx.fillText(line, tx, meterY + 52 + i * 20));

  ctx.fillStyle = INK_DIM;
  ctx.font = `12.5px ${SANS}`;
  ctx.fillText('Drag the dial \u00B7 scroll \u00B7 \u2190 \u2192 nudge (Shift = faster)',
               tx, p.y + p.h - 36);
  ctx.fillText('Esc to step back', tx, p.y + p.h - 16);
  ctx.restore();

  drawClose(ctx, p, view.hoverKey === 'modal:close');
}

// ------------------------------------------------------------ inspect modal
export const INSPECT_PANEL = { x: 330, y: 62, w: 620, h: 348 };
export const INSPECT_OK = { x: 545, y: 360, w: 190, h: 40 };

function drawInspect(ctx, state, view) {
  const p = INSPECT_PANEL;
  const info = view.inspect || { title: 'Examine', body: '', iconId: null };
  panel(ctx, p.x, p.y, p.w, p.h, 16);
  rivets(ctx, p.x, p.y, p.w, p.h);
  ctx.save();
  const hasIcon = !!info.iconId;
  const textX = hasIcon ? p.x + 176 : p.x + 44;
  const textW = hasIcon ? p.w - 220 : p.w - 88;
  if (hasIcon) {
    rr(ctx, p.x + 36, p.y + 44, 116, 116, 12);
    ctx.fillStyle = 'rgba(212,175,105,0.10)';
    ctx.fill();
    ctx.strokeStyle = PANEL_EDGE;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    drawItemIcon(ctx, info.iconId, p.x + 94, p.y + 102, 92);
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = BRASS_HI;
  ctx.font = `700 27px ${SERIF}`;
  ctx.fillText(info.title || 'Examine', textX, p.y + 62);
  ctx.strokeStyle = 'rgba(212,175,105,0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(textX, p.y + 78);
  ctx.lineTo(textX + Math.min(textW, 300), p.y + 78);
  ctx.stroke();
  ctx.fillStyle = INK;
  // Fit the whole body, never hard-truncate: long clue text shrinks its
  // type and leading to fit the panel instead of losing its last lines.
  // (Wrap once at full size to count lines, then re-wrap at the fitted
  // size — smaller type wraps to fewer, shorter lines, so it converges.)
  let fontSize = 16.5;
  let lines = [];
  for (let attempt = 0; attempt < 4; attempt++) {
    ctx.font = `${fontSize}px ${SANS}`;
    lines = wrapLines(ctx, info.body || '', textW);
    const lineH = fontSize * 1.5;
    if (110 + (lines.length - 1) * lineH <= 288 || fontSize <= 11.5) break;
    fontSize = Math.max(11.5, fontSize - 1.5);
  }
  ctx.font = `${fontSize}px ${SANS}`;
  const lineH = fontSize * 1.5;
  lines.forEach((line, i) => ctx.fillText(line, textX, p.y + 110 + i * lineH));
  ctx.restore();
  drawButton(ctx, INSPECT_OK, 'Step back (Esc)', {
    hover: view.hoverKey === 'modal:ok', fontSize: 14.5,
  });
  drawClose(ctx, p, view.hoverKey === 'modal:close');
}

// ------------------------------------------------------------ modal dispatch
export function drawModal(ctx, state, view) {
  ctx.save();
  ctx.fillStyle = 'rgba(4, 6, 10, 0.62)';
  ctx.fillRect(0, 0, 1280, BAR.y);
  ctx.restore();
  if (state.scene === 'keypad') drawKeypad(ctx, state, view);
  else if (state.scene === 'dial') drawDial(ctx, state, view);
  else if (state.scene === 'inspect') drawInspect(ctx, state, view);
}

const PANEL_BY_SCENE = { keypad: KEYPAD_PANEL, dial: DIAL_PANEL, inspect: INSPECT_PANEL };

/**
 * What a click inside a modal means:
 * { type:'key', label } | { type:'close' } | { type:'ok' } |
 * { type:'dial' } | { type:'inside' } | null (clicked the dim backdrop)
 */
export function modalHit(x, y, state) {
  const p = PANEL_BY_SCENE[state.scene];
  if (!p) return null;
  if (inside(x, y, closeRect(p))) return { type: 'close' };
  if (state.scene === 'keypad') {
    const key = KEYPAD_KEYS.find((k) => inside(x, y, k.rect));
    if (key) return { type: 'key', label: key.label };
  }
  if (state.scene === 'inspect' && inside(x, y, INSPECT_OK)) return { type: 'ok' };
  if (state.scene === 'dial' && pointOnDial(x, y)) return { type: 'dial' };
  if (inside(x, y, p)) return { type: 'inside' };
  return null;
}

/** Hover key for modal elements, mirroring modalHit. */
export function modalHoverKey(x, y, state) {
  const hit = modalHit(x, y, state);
  if (!hit) return null;
  if (hit.type === 'key') return `key:${hit.label}`;
  if (hit.type === 'close') return 'modal:close';
  if (hit.type === 'ok') return 'modal:ok';
  if (hit.type === 'dial') return 'modal:dial';
  return 'modal:inside';
}

// --------------------------------------------------------- title / escaped
export const TITLE_START = { x: 490, y: 342, w: 300, h: 58 };
export const TITLE_CONTINUE = { x: 515, y: 412, w: 250, h: 44 };
export const ESCAPED_AGAIN = { x: 490, y: 374, w: 300, h: 56 };

export function drawTitleButtons(ctx, view) {
  drawButton(ctx, TITLE_START, view.hasSave ? 'Begin anew' : 'Enter the vault', {
    hover: view.hoverKey === 'title:start', primary: true, fontSize: 20,
  });
  if (view.hasSave) {
    drawButton(ctx, TITLE_CONTINUE, 'Continue where you left off', {
      hover: view.hoverKey === 'title:continue', fontSize: 14.5,
    });
  }
  ctx.save();
  ctx.fillStyle = 'rgba(243,233,210,0.85)';
  ctx.font = `13px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('Click to explore \u00B7 select an item, then its target \u00B7 H hint \u00B7 M sound \u00B7 R restart',
               640, view.hasSave ? 330 : 424);
  ctx.restore();
}

export function titleHit(x, y, hasSave) {
  if (inside(x, y, TITLE_START)) return 'start';
  if (hasSave && inside(x, y, TITLE_CONTINUE)) return 'continue';
  return null;
}

/** Stats strip + play-again button over the escaped scene art. */
export function drawEscapedOverlay(ctx, state, view) {
  ctx.save();
  panel(ctx, 390, 286, 500, 72, 12);
  ctx.textAlign = 'center';
  ctx.fillStyle = BRASS_HI;
  ctx.font = `700 21px ${SERIF}`;
  ctx.fillText(view.rank || 'Out before dawn', 640, 316);
  ctx.fillStyle = INK;
  ctx.font = `14.5px ${SANS}`;
  const hints = state.hintsUsed === 1 ? '1 hint' : `${state.hintsUsed} hints`;
  ctx.fillText(`Escaped in ${formatTime(state.timeSec)} \u00B7 ${hints} used \u00B7 3 of 3 locks`,
               640, 342);
  ctx.restore();
  drawButton(ctx, ESCAPED_AGAIN, 'Play again', {
    hover: view.hoverKey === 'escaped:again', primary: true, fontSize: 19,
  });
}

export function escapedHit(x, y) {
  return inside(x, y, ESCAPED_AGAIN) ? 'again' : null;
}
