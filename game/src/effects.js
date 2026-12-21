// effects.js — VFX / tech-art for THE CLOCKMAKER'S VAULT
// Particles (sparks, gold dust, unlock bursts), breathing lamp glow,
// floating dust motes in the moonlight, and the cinematic vignette.
// Everything is deterministic: a seeded PRNG drives every random-looking
// choice, so ?shot= screenshots are pixel-stable and never flicker.

const STAGE_W = 1280;
const STAGE_H = 480;

// ---------------------------------------------------------------------------
// Deterministic PRNG (mulberry32). Same seed -> same sequence, every load.
// ---------------------------------------------------------------------------
export function seededRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Small helper: hex/rgb colour + alpha -> rgba() string, cached per colour.
const rgbaCache = new Map();
function withAlpha(color, alpha) {
  let rgb = rgbaCache.get(color);
  if (!rgb) {
    const m = /^#([0-9a-f]{6})$/i.exec(color);
    if (m) {
      const n = parseInt(m[1], 16);
      rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    } else {
      rgb = [255, 210, 130]; // warm amber fallback
    }
    rgbaCache.set(color, rgb);
  }
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
}

// ---------------------------------------------------------------------------
// Effects — pooled particle system for unlock bursts, spark showers,
// gold-dust pickups and chain rattle glints.
//   const fx = new Effects();
//   fx.burst(x, y, '#ffd98a', 40);   // on unlock / pickup
//   fx.update(dt);                   // dt in seconds (ms > 5 also accepted)
//   fx.draw(ctx);
// ---------------------------------------------------------------------------
export class Effects {
  constructor(seed = 0xC10C4) {
    this.particles = [];
    this.rng = seededRng(seed);
    this.maxParticles = 420;
  }

  // Radial burst of sparks + slow gold dust. Colour is a #rrggbb string.
  burst(x, y, color = '#ffd98a', n = 32) {
    const count = Math.max(1, Math.min(n | 0, 140));
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const r = this.rng;
      const angle = r() * Math.PI * 2;
      const dust = r() < 0.38;                       // slow drifting gold dust
      const speed = dust ? 14 + r() * 42 : 70 + r() * 240;
      const life = dust ? 1.1 + r() * 1.1 : 0.45 + r() * 0.75;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (dust ? 26 : 58),
        life, maxLife: life,
        size: dust ? 1.1 + r() * 1.9 : 1.3 + r() * 2.4,
        color,
        dust,
        spin: (r() - 0.5) * 9,
        rot: r() * Math.PI,
        drag: dust ? 1.6 : 2.4,
        gravity: dust ? -14 : 340,                   // dust floats up, sparks fall
      });
    }
  }

  // A short horizontal shower (chain links, drawer scrape, gear teeth).
  sparkShower(x, y, color = '#ffc46b', n = 18, dir = 1) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const r = this.rng;
      const life = 0.3 + r() * 0.5;
      this.particles.push({
        x: x + (r() - 0.5) * 10, y: y + (r() - 0.5) * 8,
        vx: dir * (40 + r() * 190), vy: -30 - r() * 130,
        life, maxLife: life,
        size: 1 + r() * 1.8, color, dust: false,
        spin: (r() - 0.5) * 12, rot: r() * Math.PI,
        drag: 1.8, gravity: 520,
      });
    }
  }

  // Rising motes from an opened safe / drawer (warm interior light spill).
  glowRise(x, y, w = 90, color = '#ffe3a3', n = 22) {
    for (let i = 0; i < n; i++) {
      if (this.particles.length >= this.maxParticles) this.particles.shift();
      const r = this.rng;
      const life = 0.9 + r() * 1.2;
      this.particles.push({
        x: x + (r() - 0.5) * w, y: y + (r() - 0.5) * 16,
        vx: (r() - 0.5) * 18, vy: -22 - r() * 38,
        life, maxLife: life,
        size: 1.2 + r() * 2.2, color, dust: true,
        spin: (r() - 0.5) * 4, rot: r() * Math.PI,
        drag: 0.7, gravity: -8,
      });
    }
  }

  update(dt) {
    // Accept seconds (typical rAF delta) or milliseconds, clamp tab-switch jumps.
    let step = dt > 5 ? dt / 1000 : dt;
    if (!(step > 0)) step = 0;
    step = Math.min(step, 0.05);
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life -= step;
      if (p.life <= 0) { ps.splice(i, 1); continue; }
      const dragK = Math.exp(-p.drag * step);
      p.vx *= dragK;
      p.vy = p.vy * dragK + p.gravity * step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.rot += p.spin * step;
      if (p.y > 432 && !p.dust) { p.y = 432; p.vy *= -0.42; p.vx *= 0.7; } // floor bounce
    }
  }

  draw(ctx) {
    if (!this.particles.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const t = p.life / p.maxLife;                  // 1 -> 0
      const alpha = Math.min(1, t * 1.6) * (p.dust ? 0.75 : 0.95);
      const s = p.size * (p.dust ? 1 : 0.55 + 0.45 * t);
      // Soft halo
      const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, s * 4.2);
      halo.addColorStop(0, withAlpha(p.color, alpha * 0.55));
      halo.addColorStop(1, withAlpha(p.color, 0));
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(p.x, p.y, s * 4.2, 0, Math.PI * 2); ctx.fill();
      // Bright core; sparks stretch into a short streak along their velocity.
      ctx.fillStyle = withAlpha('#fff6dd', alpha);
      if (!p.dust && (Math.abs(p.vx) + Math.abs(p.vy)) > 90) {
        ctx.strokeStyle = withAlpha(p.color, alpha);
        ctx.lineWidth = Math.max(1, s * 0.9);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
        ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, s, 0, Math.PI * 2); ctx.fill();
      }
      // Four-point star glint on the largest dust motes.
      if (p.dust && s > 2.3) drawStarGlint(ctx, p.x, p.y, s * 3.4, p.rot, alpha * 0.8);
    }
    ctx.restore();
  }

  clear() { this.particles.length = 0; }
  get active() { return this.particles.length; }
}

// Four-point sparkle (key glint, padlock keyhole, gold dust).
export function drawStarGlint(ctx, x, y, r, rot = 0, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  grad.addColorStop(0, 'rgba(255,250,230,0.95)');
  grad.addColorStop(0.35, 'rgba(255,220,140,0.55)');
  grad.addColorStop(1, 'rgba(255,210,120,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const rad = i % 2 === 0 ? r : r * 0.16;
    const px = Math.cos(ang) * rad, py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Dust motes — pre-seeded once, drift on slow sine paths through the
// moonlight shaft and lamp glow. Pure function of tMs: shot mode (frozen
// tMs) renders the identical frame every time.
// ---------------------------------------------------------------------------
const MOTES = (() => {
  const r = seededRng(0xD057);
  const arr = [];
  for (let i = 0; i < 110; i++) {
    // Bias motes toward the window shaft (x 300..760) and lamp (x 820..980).
    const zone = r();
    const x = zone < 0.55 ? 290 + r() * 480 : zone < 0.8 ? 800 + r() * 200 : r() * STAGE_W;
    arr.push({
      x, y: 30 + r() * 380,
      r: 0.7 + r() * 1.7,
      phase: r() * Math.PI * 2,
      driftX: 6 + r() * 16, driftY: 4 + r() * 10,
      speed: 0.00012 + r() * 0.00028,
      twinkle: 0.5 + r() * 0.5,
    });
  }
  return arr;
})();

export function dustMotes(ctx, tMs = 0) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const m of MOTES) {
    const x = m.x + Math.sin(tMs * m.speed + m.phase) * m.driftX;
    const y = m.y + Math.cos(tMs * m.speed * 0.8 + m.phase * 1.7) * m.driftY
      + Math.sin(tMs * 0.00005 + m.phase) * 6;
    // Gentle breathing twinkle — slow enough to read as dust, not flicker.
    const a = 0.10 + 0.16 * m.twinkle * (0.5 + 0.5 * Math.sin(tMs * 0.0011 + m.phase * 3));
    const grad = ctx.createRadialGradient(x, y, 0, x, y, m.r * 3.4);
    grad.addColorStop(0, `rgba(255,236,190,${a.toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255,236,190,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(x, y, m.r * 3.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(255,246,220,${(a * 0.9).toFixed(3)})`;
    ctx.beginPath(); ctx.arc(x, y, m.r * 0.55, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Lamp glow — warm radial halo with a slow "breathing" radius/alpha.
// Amplitude is tiny (±3%) so screenshots stay calm and readable.
// ---------------------------------------------------------------------------
export function lampGlow(ctx, x, y, r = 150, tMs = 0, color = '#ffb85c') {
  const breathe = 1 + 0.03 * Math.sin(tMs * 0.0016) + 0.012 * Math.sin(tMs * 0.0047 + 1.3);
  const radius = r * breathe;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const grad = ctx.createRadialGradient(x, y, 0, x, y, radius);
  grad.addColorStop(0, withAlpha(color, 0.42));
  grad.addColorStop(0.28, withAlpha(color, 0.20));
  grad.addColorStop(0.62, withAlpha(color, 0.07));
  grad.addColorStop(1, withAlpha(color, 0));
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  // Hot core right at the bulb.
  const core = ctx.createRadialGradient(x, y, 0, x, y, radius * 0.16);
  core.addColorStop(0, 'rgba(255,244,210,0.85)');
  core.addColorStop(1, 'rgba(255,244,210,0)');
  ctx.fillStyle = core;
  ctx.beginPath(); ctx.arc(x, y, radius * 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// Cool moonlight pool (window shaft landing on the rug / floor).
export function moonGlow(ctx, x, y, rx = 220, ry = 46, alpha = 0.16) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  grad.addColorStop(0, `rgba(168,205,255,${alpha})`);
  grad.addColorStop(1, 'rgba(168,205,255,0)');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Vignette — deep-teal edge falloff that pulls the eye to the clock.
// Drawn last, over the room but under UI modals (caller's choice).
// ---------------------------------------------------------------------------
export function vignette(ctx, strength = 1) {
  ctx.save();
  const grad = ctx.createRadialGradient(
    STAGE_W / 2, STAGE_H * 0.44, STAGE_H * 0.42,
    STAGE_W / 2, STAGE_H * 0.5, STAGE_W * 0.62,
  );
  grad.addColorStop(0, 'rgba(2,10,14,0)');
  grad.addColorStop(0.62, `rgba(2,10,14,${0.16 * strength})`);
  grad.addColorStop(1, `rgba(1,6,10,${0.58 * strength})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE_W, STAGE_H);
  // Extra weight along the ceiling line so the chandelier glow pops.
  const top = ctx.createLinearGradient(0, 0, 0, 90);
  top.addColorStop(0, `rgba(1,8,12,${0.34 * strength})`);
  top.addColorStop(1, 'rgba(1,8,12,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, STAGE_W, 90);
  ctx.restore();
}
