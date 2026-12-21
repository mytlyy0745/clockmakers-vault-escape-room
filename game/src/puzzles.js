// puzzles.js — 程序组 (systems / level design in code)
// The three-lock chain of The Clockmaker's Vault, as data + small honest
// lock classes:
//
//   LOCK 1  desk drawer padlock   -> brass key under the rug corner
//   LOCK 2  wall-safe keypad      -> code 0742, the wedding hour in plain
//                                    sight (stopped clock 7:42, portrait
//                                    plaque "7.42")
//   LOCK 3  clock mechanism       -> screwdriver opens the panel, brass
//                                    gear goes in, moon-phase dial aligns,
//                                    golden key drops behind the pendulum
//   DOOR    silver key opens the inner grille, golden key the chain.
//
// Everything here is pure logic: no canvas, no DOM, no audio. main.js
// owns the state and asks this module what the player should do next,
// whether an item fits a target, and how strong a hint to give.

import { ITEMS } from './inventory.js';

// ------------------------------------------------------------- constants
export const SAFE_CODE = '0742';        // the wedding hour, 7:42
export const KEYPAD_LENGTH = 4;

// Moon-phase dial: the rotating moon marker must meet the fixed gilt star
// at 318 degrees (i.e. -42, a quiet nod to 7:42). Tolerance is generous
// enough for a mouse drag, tight enough to feel like a mechanism seating.
export const DIAL_TARGET_ANGLE = 318;
export const DIAL_TOLERANCE = 7;        // degrees either side
export const DIAL_START_ANGLE = 196;    // far from solved, moon down-left

export const LOCK_COUNT = 3;

// ------------------------------------------------------------ angle maths
export function normalizeAngle(deg) {
  return ((deg % 360) + 360) % 360;
}

/** Smallest absolute distance between two headings, 0..180. */
export function angleDistance(a, b) {
  const d = Math.abs(normalizeAngle(a) - normalizeAngle(b)) % 360;
  return d > 180 ? 360 - d : d;
}

// --------------------------------------------------------------- KeypadLock
// LOCK 2: the wall safe. Feed digits; it reports when the entry is full
// and whether it opened. Wrong codes are the caller's to punish (buzz,
// shake) — the lock itself just clears and waits.
export class KeypadLock {
  constructor(code = SAFE_CODE, length = KEYPAD_LENGTH) {
    this.code = code;
    this.length = length;
    this.entry = '';
    this.attempts = 0;
    this.open = false;
  }

  /** Press one digit. Returns { entry, complete, solved, rejected }. */
  press(digit) {
    if (this.open || !/^[0-9]$/.test(String(digit))) {
      return { entry: this.entry, complete: false, solved: this.open, rejected: true };
    }
    if (this.entry.length >= this.length) {
      return { entry: this.entry, complete: true, solved: false, rejected: true };
    }
    this.entry += String(digit);
    if (this.entry.length < this.length) {
      return { entry: this.entry, complete: false, solved: false, rejected: false };
    }
    return this.submit();
  }

  /** Judge a full entry (also bound to the Enter key / ENT pad button). */
  submit() {
    if (this.entry.length < this.length) {
      return { entry: this.entry, complete: false, solved: false, rejected: true };
    }
    this.attempts += 1;
    const solved = this.entry === this.code;
    if (solved) this.open = true;
    const judged = this.entry;
    if (!solved) this.entry = '';
    return { entry: judged, complete: true, solved, rejected: false };
  }

  backspace() {
    this.entry = this.entry.slice(0, -1);
    return this.entry;
  }

  clear() {
    this.entry = '';
    return this.entry;
  }

  reset() {
    this.entry = '';
    this.attempts = 0;
    this.open = false;
  }
}

// ----------------------------------------------------------------- DialLock
// LOCK 3b: the moon-phase dial inside the great clock. Angle in degrees,
// 0 = pointing right, increasing clockwise (canvas convention).
export class DialLock {
  constructor(angle = DIAL_START_ANGLE,
              target = DIAL_TARGET_ANGLE,
              tolerance = DIAL_TOLERANCE) {
    this.angle = normalizeAngle(angle);
    this.target = normalizeAngle(target);
    this.tolerance = tolerance;
    this.solved = false;
  }

  setAngle(deg) {
    this.angle = normalizeAngle(deg);
    return this.angle;
  }

  rotateBy(delta) {
    return this.setAngle(this.angle + delta);
  }

  /** Degrees still to travel, 0 when seated. */
  distance() {
    return angleDistance(this.angle, this.target);
  }

  isAligned() {
    return this.distance() <= this.tolerance;
  }

  /** 0 = opposite the star, 1 = seated. Drives the alignment meter/glow. */
  proximity() {
    const d = this.distance();
    if (d <= this.tolerance) return 1;
    // Ease the last 60 degrees so the meter visibly wakes up near the star.
    return Math.max(0, 1 - d / 180) ** 1.6;
  }

  /** If aligned, snap exactly onto the star and latch solved. */
  trySolve() {
    if (!this.solved && this.isAligned()) {
      this.angle = this.target;
      this.solved = true;
      return true;
    }
    return false;
  }

  reset(angle = DIAL_START_ANGLE) {
    this.angle = normalizeAngle(angle);
    this.solved = false;
  }
}

// ------------------------------------------------------------- hotspot map
// Room-scene rectangles in 1280x480 logical px (CONTRACT.md). Order is
// hit-test priority: small/overlapping things first (plant in front of
// the bookshelf, desk before rug), big furniture last.
export const HOTSPOTS = [
  { id: 'plant',     x: 20,   y: 330, w: 90,  h: 100, label: 'Potted fern' },
  { id: 'desk',      x: 270,  y: 250, w: 230, h: 140, label: 'Writing desk' },
  { id: 'rug',       x: 430,  y: 390, w: 420, h: 42,  label: 'Persian rug' },
  { id: 'clock',     x: 520,  y: 30,  w: 240, h: 270, label: 'Great clock' },
  { id: 'portrait',  x: 790,  y: 55,  w: 130, h: 160, label: 'Wedding portrait' },
  { id: 'safe',      x: 950,  y: 120, w: 150, h: 160, label: 'Wall safe' },
  { id: 'door',      x: 1130, y: 60,  w: 135, h: 340, label: 'Vault door' },
  { id: 'lamp',      x: 860,  y: 250, w: 90,  h: 150, label: 'Desk lamp' },
  { id: 'bookshelf', x: 30,   y: 60,  w: 220, h: 300, label: 'Bookshelf' },
];

export function hotspotAt(x, y) {
  for (const h of HOTSPOTS) {
    if (x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h) return h;
  }
  return null;
}

export function hotspotById(id) {
  return HOTSPOTS.find((h) => h.id === id) || null;
}

// -------------------------------------------------------------- puzzle chain
// Each stage: the flag that completes it, the objective banner text, and
// a three-rung hint ladder (nudge -> direction -> outright answer).
// Hints are contextual to the current stage, never a global spoiler list.
export const STAGES = [
  {
    id: 'find-key', flag: 'rugKey', lock: 1,
    objective: 'Search the room. A clockmaker hides keys where feet forget.',
    hints: [
      'Elias Vane trusted habits, not hiding places. Where would a key wait, every single day?',
      'Look low. Something in this room has a corner that does not lie flat.',
      'Lift the lifted corner of the Persian rug \u2014 the brass key is under it.',
    ],
  },
  {
    id: 'open-drawer', flag: 'drawerOpen', lock: 1,
    objective: 'The desk drawer wears a brass padlock. You hold its key.',
    hints: [
      'A key is only half a sentence. Find the lock that finishes it.',
      'Select the brass key in your satchel, then click the desk drawer.',
      'Click the Brass Key below, then click the writing desk. Take what is inside.',
    ],
  },
  {
    id: 'safe-code', flag: 'safeOpen', lock: 2,
    objective: 'The wall safe wants four digits. The room already knows them.',
    hints: [
      'Read the torn note again. Then ask what time this room stopped at.',
      'The great clock and the wedding portrait are telling the same story. Look at both.',
      'The clock stopped at 7:42 and the portrait plaque reads 7.42. The code is 0742.',
    ],
  },
  {
    id: 'clock-panel', flag: 'panelOpen', lock: 3,
    objective: 'Something is missing inside the great clock. Open her up.',
    hints: [
      'The safe gave you a gear. Gears belong inside clocks \u2014 but the panel is screwed shut.',
      'Your screwdriver came from the drawer for a reason. Select it, then click the clock.',
      'Select the Screwdriver, then click the great clock to remove its panel.',
    ],
  },
  {
    id: 'insert-gear', flag: 'gearIn', lock: 3,
    objective: 'The open clock is missing one brass gear. You are carrying it.',
    hints: [
      'An open mechanism is an invitation. What in your satchel has teeth?',
      'Select the brass gear, then click the open clock panel.',
      'Click the Brass Gear below, then click the great clock to seat it.',
    ],
  },
  {
    id: 'align-dial', flag: 'dialSolved', lock: 3,
    objective: 'Turn the moon-phase dial until the moon meets the gilt star.',
    hints: [
      'The mechanism is whole again, but the moon is in the wrong sky.',
      'Click the clock to reach the dial. Drag it, scroll, or use the arrow keys.',
      'Drag the dial until the moon marker sits on the gilt star, up and to the right. It will seat with a click.',
    ],
  },
  {
    id: 'open-grille', flag: 'grilleOpen', lock: 3,
    objective: 'Two locks guard the door: an inner grille, then the chain.',
    hints: [
      'Silver before gold. The safe\u2019s key was never for the chain.',
      'Select the silver key, then click the vault door to open the inner grille.',
      'Click the Silver Key below, then click the vault door.',
    ],
  },
  {
    id: 'open-chain', flag: 'doorOpen', lock: 3,
    objective: 'Only the chain remains. The golden key was made for this.',
    hints: [
      'Everything in this room pointed at one key. You are holding it.',
      'Select the golden key, then click the vault door\u2019s chain padlock.',
      'Click the Golden Key below, then click the vault door. Walk into the dawn.',
    ],
  },
  {
    id: 'escaped', flag: null, lock: 3,
    objective: 'Dawn. You are out.',
    hints: ['You are already free.'],
  },
];

export class PuzzleChain {
  constructor(stages = STAGES) {
    this.stages = stages;
  }

  /** First incomplete stage for these flags (the player's current goal). */
  currentStage(flags) {
    for (const stage of this.stages) {
      if (stage.flag && !flags[stage.flag]) return stage;
    }
    return this.stages[this.stages.length - 1];
  }

  stageById(id) {
    return this.stages.find((s) => s.id === id) || null;
  }

  objectiveFor(flags) {
    return this.currentStage(flags).objective;
  }

  /**
   * The hint for the current stage at the given rung (0-based, clamped).
   * Returns { stageId, tier, text, isLast }.
   */
  hintFor(flags, tier = 0) {
    const stage = this.currentStage(flags);
    const clamped = Math.max(0, Math.min(tier, stage.hints.length - 1));
    return {
      stageId: stage.id,
      tier: clamped,
      text: stage.hints[clamped],
      isLast: clamped >= stage.hints.length - 1,
    };
  }

  /** How many of the three headline locks are open (HUD counter). */
  locksOpened(flags) {
    return (flags.drawerOpen ? 1 : 0)
         + (flags.safeOpen ? 1 : 0)
         + (flags.doorOpen ? 1 : 0);
  }

  isComplete(flags) {
    return !!flags.doorOpen;
  }
}

// ------------------------------------------------------------ item-on-target
// Stage-aware use rules. Returns { ok, reason } where reason is a player-
// facing sentence when the pairing is right-but-early or simply wrong.
export function canUseItem(itemId, hotspotId, flags) {
  const item = ITEMS[itemId];
  if (!item) return { ok: false, reason: 'You are not holding that.' };
  if (!item.usableOn.includes(hotspotId)) {
    return { ok: false, reason: `The ${item.name.toLowerCase()} does not belong there.` };
  }
  switch (itemId) {
    case 'brass-key':
      if (flags.drawerOpen) return { ok: false, reason: 'The drawer already stands open.' };
      return { ok: true };
    case 'screwdriver':
      if (flags.panelOpen) return { ok: false, reason: 'The clock panel is already off.' };
      return { ok: true };
    case 'brass-gear':
      if (!flags.panelOpen) {
        return { ok: false, reason: 'The gear needs an open clock. The panel screws say otherwise.' };
      }
      if (flags.gearIn) return { ok: false, reason: 'The gear already sits in the mechanism.' };
      return { ok: true };
    case 'silver-key':
      if (flags.grilleOpen) return { ok: false, reason: 'The inner grille already swings free.' };
      return { ok: true };
    case 'golden-key':
      if (!flags.grilleOpen) {
        return { ok: false, reason: 'The chain is behind the inner grille. Silver before gold.' };
      }
      if (flags.doorOpen) return { ok: false, reason: 'The door already stands open.' };
      return { ok: true };
    default:
      return { ok: true };
  }
}

/** Fresh flag set for a new run (shape fixed by CONTRACT.md). */
export function freshFlags() {
  return {
    rugKey: false,
    drawerOpen: false,
    safeOpen: false,
    panelOpen: false,
    gearIn: false,
    dialSolved: false,
    grilleOpen: false,
    doorOpen: false,
  };
}
