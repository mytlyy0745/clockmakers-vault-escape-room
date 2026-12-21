// main.js — 程序组 (client / engine / tools)
// Boot, game loop, state machine and input routing for
// The Clockmaker's Vault. This module owns the shared state shape from
// CONTRACT.md; every other module reads it.
//
//   scene: title -> room <-> keypad / dial / inspect -> escaped
//
// Puzzle logic lives in puzzles.js, the satchel in inventory.js, panels
// in ui.js, the room in room-art.js, particles in effects.js, sound in
// audio.js and prose in story.js. Deterministic ?shot=1..4 states freeze
// time and set an exact scene for screenshots.

import { drawRoom, drawTitle, drawEscaped } from './room-art.js';
import { Effects, dustMotes, vignette } from './effects.js';
import { createAudio } from './audio.js';
import { STORY } from './story.js';
import {
  PuzzleChain, KeypadLock, DialLock, canUseItem, freshFlags,
  hotspotAt, DIAL_TARGET_ANGLE, DIAL_START_ANGLE,
} from './puzzles.js';
import { Inventory, ITEMS, itemName, itemIdAt } from './inventory.js';
import {
  drawHUD, drawInventoryBar, drawToast, drawHoverTag, drawModal,
  drawTitleButtons, drawEscapedOverlay, barButtonAt, modalHit,
  modalHoverKey, titleHit, escapedHit, dialAngleFromPoint,
} from './ui.js';

// ---------------------------------------------------------------- constants
const STAGE_W = 1280;
const STAGE_H = 480;
const SAVE_KEY = 'clockmakers-vault-save-v1';
const MUTE_KEY = 'clockmakers-vault-muted';
const SHOT_T_MS = 4200; // frozen clock for ?shot= renders

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// ------------------------------------------------------------- fallback text
// story.js prose wins when present; these keep the game fully playable
// (and every clue readable) even if a string is missing there.
const FALLBACK_INSPECT = {
  clock: {
    title: 'The Great Clock',
    body: 'A cathedral of brass and walnut. Her hands stopped at 7:42 and never moved again \u2014 ' +
          'the pendulum hangs still, and below the face a moon-phase dial waits behind a screwed panel.',
  },
  'clock-panel': {
    title: 'The Open Clock',
    body: 'Panel off. Inside, the gear train has a gap exactly one brass gear wide, ' +
          'its empty axle polished bright by waiting.',
  },
  'clock-dial': {
    title: 'The Great Clock',
    body: 'The gear is seated and the moon-phase dial is live. Click the clock to turn it: ' +
          'the crescent moon must meet the gilt star.',
  },
  'clock-done': {
    title: 'The Great Clock',
    body: 'Moon and star aligned, she ticks once \u2014 a single, satisfied heartbeat \u2014 ' +
          'and rests. Behind the pendulum, the golden key\u2019s hook stands empty.',
  },
  portrait: {
    title: 'The Wedding Portrait',
    body: 'Elias and Miriam Vane, young and solemn in gilt. Beneath the frame a brass plaque ' +
          'is engraved with four figures everyone sees and nobody reads: 7.42.',
  },
  safe: {
    title: 'The Wall Safe',
    body: 'Iron, velvet-lined, and smug. No keyhole \u2014 only a keypad waiting for four digits.',
  },
  'safe-open': {
    title: 'The Wall Safe',
    body: 'Open. Velvet shelves, a smell of machine oil, and the neat absence of a silver key and a brass gear.',
  },
  door: {
    title: 'The Vault Door',
    body: 'Oak bound in iron. An inner grille guards a heavy chain and padlock. ' +
          'Silver before gold, the way Elias arranged everything.',
  },
  'door-grille': {
    title: 'The Vault Door',
    body: 'The grille swings free. Only the chain and its golden padlock remain between you and the dawn.',
  },
  desk: {
    title: 'The Writing Desk',
    body: 'Ledgers, a cold cup of tea, and a drawer wearing a brass padlock like a brooch.',
  },
  'desk-open': {
    title: 'The Open Drawer',
    body: 'A screwdriver\u2019s groove in the felt, a torn note\u2019s corner, and forty years of dust. ' +
          'You have taken everything that matters.',
  },
  rug: {
    title: 'The Persian Rug',
    body: 'Roses and geometry, worn thin by a lifetime of pacing. One corner never did lie flat.',
  },
  plant: {
    title: 'The Potted Fern',
    body: 'Impossibly green for a locked room. Elias watered it the way he wound clocks: daily, and by hand.',
  },
  lamp: {
    title: 'The Desk Lamp',
    body: 'A green glass shade, a warm pool of light. It makes the brass in this room look like sunrise.',
  },
  bookshelf: {
    title: 'The Bookshelf',
    body: 'Horology, almanacs, a wedding album with one photograph missing. ' +
          'Every spine is labelled in Elias\u2019s copperplate hand.',
  },
  'torn-note': {
    title: 'Torn Note',
    body: '\u201CShe always set the hands to our wedding hour. If I am ever locked out of my own heart, ' +
          'the room will remember for me.\u201D \u2014 E.V.',
  },
};

// ------------------------------------------------------------------- state
function freshState() {
  return {
    scene: 'title',
    inspectId: null,
    inventory: [],
    selected: null,
    flags: freshFlags(),
    keypadEntry: '',
    dialAngle: DIAL_START_ANGLE,
    timeSec: 0,
    hintsUsed: 0,
    message: '',
    messageUntil: 0,
    hoverId: null,
    muted: false,
  };
}

const state = freshState();
const inventory = new Inventory(state);
const chain = new PuzzleChain();
const keypad = new KeypadLock();
const dial = new DialLock();
const effects = new Effects();

let nowMs = 0;              // game clock; message expiry + shake live here
let shakeUntil = 0;
let pendingEscapeAt = 0;    // door opened; escaped scene follows shortly
let hintTiers = {};         // stageId -> highest hint rung already shown
let mouse = { x: -100, y: -100 };
let dialDrag = null;        // { grabOffset } while dragging the dial
let lastDialSfxAt = 0;
let audio = null;

const shotParam = new URLSearchParams(location.search).get('shot');
const shotMode = ['1', '2', '3', '4'].includes(shotParam);

// ------------------------------------------------------------------- audio
function ensureAudio() {
  if (shotMode) return;
  if (!audio) {
    try {
      audio = createAudio();
    } catch {
      audio = null;
      return;
    }
    if (audio && typeof audio.toggleMute === 'function'
        && !!audio.muted !== state.muted) {
      audio.toggleMute();
    }
  }
  if (audio) {
    if (typeof audio.resume === 'function') audio.resume();
    if (!state.muted && typeof audio.startMusic === 'function') audio.startMusic();
  }
}

function sfx(name) {
  if (!audio || state.muted || typeof audio.sfx !== 'function') return;
  try { audio.sfx(name); } catch { /* a silent vault is still a vault */ }
}

function setMuted(muted) {
  state.muted = muted;
  try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch { /* private mode */ }
  if (audio && typeof audio.toggleMute === 'function' && !!audio.muted !== muted) {
    audio.toggleMute();
  }
  if (audio && !muted && typeof audio.startMusic === 'function') audio.startMusic();
}

// -------------------------------------------------------------- text helpers
function say(text, seconds = 4.5) {
  state.message = text;
  state.messageUntil = nowMs + seconds * 1000;
}

// Puzzle stage -> story.js objective key (narrative owns the wording).
const STORY_OBJECTIVE_KEY = {
  'find-key': 'start',
  'open-drawer': 'drawerLocked',
  'safe-code': 'safeLocked',
  'clock-panel': 'panelLocked',
  'insert-gear': 'gearMissing',
  'align-dial': 'dialTurn',
  'open-grille': 'grilleLocked',
  'open-chain': 'doorLocked',
  'escaped': 'escaped',
};

function objectiveText() {
  const stage = chain.currentStage(state.flags);
  const objectives = STORY && STORY.objectives ? STORY.objectives : {};
  const fromStory = objectives[stage.id] || objectives[STORY_OBJECTIVE_KEY[stage.id]];
  return typeof fromStory === 'string' && fromStory ? fromStory : stage.objective;
}

// Dynamic inspect ids -> story.js inspect keys where narrative has prose.
const STORY_INSPECT_ALIAS = { 'desk-open': 'drawer', 'door-grille': 'grille' };

function inspectInfo(id) {
  const inspect = STORY && STORY.inspect ? STORY.inspect : {};
  const fromStory = inspect[id] || inspect[STORY_INSPECT_ALIAS[id]];
  if (fromStory && (fromStory.title || fromStory.body)) {
    return {
      title: fromStory.title || 'Examine',
      body: fromStory.body || '',
      iconId: ITEMS[id] ? id : null,
    };
  }
  const fb = FALLBACK_INSPECT[id];
  if (fb) return { ...fb, iconId: ITEMS[id] ? id : null };
  if (ITEMS[id]) {
    return { title: ITEMS[id].name, body: ITEMS[id].blurb, iconId: id };
  }
  return { title: 'Examine', body: 'Nothing here but dust and good intentions.', iconId: null };
}

function openInspect(id) {
  state.inspectId = id;
  state.scene = 'inspect';
  sfx('click');
}

function closeModal() {
  state.scene = 'room';
  state.inspectId = null;
  dialDrag = null;
}

function rankText() {
  // Adjusted time: elapsed + 45s per hint (story.js / design doc §3).
  const adjusted = state.timeSec + state.hintsUsed * 45;
  const ranks = STORY && STORY.ending ? STORY.ending.ranks : null;
  if (Array.isArray(ranks) && ranks.length) {
    const r = ranks.find((entry) => entry
      && (entry.maxAdjustedSec === null || entry.maxAdjustedSec === undefined
          || adjusted <= entry.maxAdjustedSec)) || ranks[ranks.length - 1];
    if (typeof r === 'string' && r) return r;
    if (r && r.title) return r.rank ? `Rank ${r.rank} \u2014 ${r.title}` : r.title;
    if (r && r.name) return r.name;
  }
  const tier = adjusted <= 240 ? 0 : adjusted <= 360 ? 1 : adjusted <= 540 ? 2 : 3;
  return ['Master Clockmaker', 'Vault Breaker', 'Dawn Walker', 'Out Before Dawn'][tier];
}

// -------------------------------------------------------------- persistence
function save() {
  if (shotMode || state.scene === 'title' || state.scene === 'escaped') return;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 1,
      inventory: state.inventory,
      selected: state.selected,
      flags: state.flags,
      dialAngle: state.dialAngle,
      timeSec: state.timeSec,
      hintsUsed: state.hintsUsed,
      hintTiers,
    }));
  } catch { /* storage unavailable; the run simply will not persist */ }
}

/**
 * Repair a parsed save into a state the game can actually finish from.
 * A semantically corrupt save (flag set but its item missing, item held
 * before it was earned, NaN timers) must never soft-lock the run: flags
 * imply their prerequisites, prerequisites imply the items they granted,
 * and unearned items are taken back. Returns null only for saves that
 * are not saves at all (wrong version, already escaped).
 */
function sanitizeSave(data) {
  if (!data || typeof data !== 'object' || data.v !== 1) return null;
  if (!data.flags || typeof data.flags !== 'object') return null;
  const flags = freshFlags();
  for (const key of Object.keys(flags)) flags[key] = data.flags[key] === true;
  if (flags.doorOpen) return null; // that run already escaped
  // Prerequisites: a later lock cannot be open while an earlier one is shut.
  if (flags.drawerOpen) flags.rugKey = true;
  if (flags.panelOpen) { flags.drawerOpen = true; flags.rugKey = true; }
  if (flags.gearIn) { flags.panelOpen = true; flags.safeOpen = true; flags.drawerOpen = true; flags.rugKey = true; }
  if (flags.dialSolved) { flags.gearIn = true; flags.panelOpen = true; flags.safeOpen = true; flags.drawerOpen = true; flags.rugKey = true; }
  if (flags.grilleOpen) flags.safeOpen = true;
  // Items: exactly what the flags have granted — re-grant anything a
  // corrupt save lost (the drawer/safe/dial will not hand it out twice),
  // and remove anything held before its moment.
  const earned = [];
  if (flags.rugKey) earned.push('brass-key');
  if (flags.drawerOpen) earned.push('screwdriver', 'torn-note');
  if (flags.safeOpen) earned.push('silver-key', 'brass-gear');
  if (flags.dialSolved) earned.push('golden-key');
  const inventoryIds = earned;
  const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : fallback);
  const hintTiers = {};
  if (data.hintTiers && typeof data.hintTiers === 'object') {
    for (const [stage, tier] of Object.entries(data.hintTiers)) {
      if (typeof tier === 'number' && Number.isFinite(tier)) {
        hintTiers[stage] = Math.max(0, Math.min(2, Math.floor(tier)));
      }
    }
  }
  return {
    v: 1,
    flags,
    inventory: inventoryIds,
    selected: inventoryIds.includes(data.selected) ? data.selected : null,
    dialAngle: flags.dialSolved ? DIAL_TARGET_ANGLE : num(data.dialAngle, DIAL_START_ANGLE) % 360,
    timeSec: num(data.timeSec, 0),
    hintsUsed: Math.floor(num(data.hintsUsed, 0)),
    hintTiers,
  };
}

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    return sanitizeSave(JSON.parse(raw));
  } catch {
    return null;
  }
}

function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

function applySave(data) {
  Object.assign(state, freshState(), { muted: state.muted });
  state.flags = { ...freshFlags(), ...data.flags };
  inventory.restore(data.inventory, data.selected);
  state.dialAngle = typeof data.dialAngle === 'number' ? data.dialAngle : DIAL_START_ANGLE;
  state.timeSec = data.timeSec || 0;
  state.hintsUsed = data.hintsUsed || 0;
  hintTiers = data.hintTiers || {};
  dial.setAngle(state.dialAngle);
  dial.solved = !!state.flags.dialSolved;
  keypad.reset();
  keypad.open = !!state.flags.safeOpen;
  state.keypadEntry = '';
  state.scene = 'room';
}

// -------------------------------------------------------------- run control
function startRun() {
  const muted = state.muted;
  Object.assign(state, freshState(), { muted, scene: 'room' });
  inventory.restore([], null);
  keypad.reset();
  dial.reset();
  hintTiers = {};
  pendingEscapeAt = 0;
  clearSave();
  say('Midnight. The vault door clicks shut behind you. Escape before dawn.', 5.5);
  save();
}

function continueRun() {
  const data = loadSave();
  if (!data) { startRun(); return; }
  applySave(data);
  say('The room remembers where you left off.', 4);
}

function escapeNow() {
  pendingEscapeAt = 0;
  state.scene = 'escaped';
  state.selected = null;
  clearSave();
  sfx('win');
}

// ------------------------------------------------------------------- hints
function giveHint() {
  if (state.scene === 'title' || state.scene === 'escaped') return;
  const stage = chain.currentStage(state.flags);
  const shown = hintTiers[stage.id];
  const tier = shown === undefined ? 0 : Math.min(shown + 1, stage.hints.length - 1);
  const hint = chain.hintFor(state.flags, tier);
  if (shown === undefined || tier > shown) {
    hintTiers[stage.id] = tier;
    state.hintsUsed += 1;
  }
  say(`Hint: ${hint.text}`, 8);
  sfx('hint');
  save();
}

// ------------------------------------------------------------- room actions
function pickup(id, x, y, message) {
  if (inventory.add(id)) {
    effects.burst(x, y, '#ffd98a', 26);
    sfx('pickup');
  }
  say(message, 5);
  save();
}

function wrongItem(itemId, hotspotId) {
  const verdict = canUseItem(itemId, hotspotId, state.flags);
  say(verdict.reason || 'That does not belong there.', 4);
  sfx('error');
}

function clickHotspot(id) {
  const f = state.flags;
  const selected = state.selected;

  switch (id) {
    case 'rug':
      if (!f.rugKey) {
        f.rugKey = true;
        pickup('brass-key', 478, 404,
          'Under the rug\u2019s lifted corner: a brass key, still warm. Lock one, meet your match.');
      } else {
        openInspect('rug');
      }
      return;

    case 'desk':
      if (f.drawerOpen) { openInspect('desk-open'); return; }
      if (selected === 'brass-key') {
        f.drawerOpen = true;
        inventory.deselect();
        inventory.addAll(['screwdriver', 'torn-note']);
        effects.burst(390, 325, '#ffd98a', 34);
        sfx('drawer');
        sfx('unlock');
        say('The padlock sighs open. Inside: a screwdriver and a torn note.', 5);
        save();
        openInspect('torn-note');
      } else if (selected) {
        wrongItem(selected, 'desk');
      } else {
        say('A brass padlock guards the drawer. It wants its key.', 4);
        sfx('click');
      }
      return;

    case 'safe':
      if (f.safeOpen) { openInspect('safe-open'); return; }
      if (selected) {
        say('No keyhole on this safe \u2014 only four digits will move it.', 4);
        sfx('error');
        return;
      }
      state.scene = 'keypad';
      sfx('click');
      return;

    case 'clock':
      if (selected === 'screwdriver' && !f.panelOpen) {
        f.panelOpen = true;
        inventory.deselect();
        effects.burst(640, 262, '#cfd8e6', 24);
        sfx('gear');
        say('Four screws, one panel, and a gear train with a gap in it.', 5);
        save();
        return;
      }
      if (selected === 'brass-gear') {
        if (!f.panelOpen) { wrongItem('brass-gear', 'clock'); return; }
        if (!f.gearIn) {
          f.gearIn = true;
          inventory.deselect();
          effects.burst(640, 262, '#ffd98a', 36);
          sfx('gear');
          say('The brass gear seats with a click. The moon-phase dial wakes.', 5);
          save();
          state.scene = 'dial';
          return;
        }
      }
      if (f.gearIn && !f.dialSolved) {
        inventory.deselect();
        state.scene = 'dial';
        sfx('click');
        return;
      }
      if (selected && ITEMS[selected].usableOn.length
          && !ITEMS[selected].usableOn.includes('clock')) {
        wrongItem(selected, 'clock');
        return;
      }
      openInspect(f.dialSolved ? 'clock-done' : f.panelOpen ? 'clock-panel' : 'clock');
      return;

    case 'door':
      if (selected === 'silver-key' && !f.grilleOpen) {
        f.grilleOpen = true;
        inventory.deselect();
        effects.burst(1195, 230, '#cfd8e6', 30);
        sfx('chain');
        sfx('unlock');
        say('Silver turns. The inner grille swings free \u2014 only the chain remains.', 5);
        save();
        return;
      }
      if (selected === 'golden-key') {
        if (!f.grilleOpen) { wrongItem('golden-key', 'door'); return; }
        if (!f.doorOpen) {
          f.doorOpen = true;
          inventory.deselect();
          effects.burst(1195, 230, '#ffe9b0', 60);
          sfx('chain');
          sfx('door');
          say('Gold turns. The chain falls, and dawn pours through the vault door\u2026', 5);
          pendingEscapeAt = nowMs + 1600;
          clearSave();
          return;
        }
      }
      if (selected) { wrongItem(selected, 'door'); return; }
      openInspect(f.grilleOpen ? 'door-grille' : 'door');
      return;

    default:
      // portrait, bookshelf, plant, lamp: pure examination (and clues)
      openInspect(id);
  }
}

function clickItem(id) {
  if (state.selected === id) {
    openInspect(id); // second click: examine it closely
    return;
  }
  inventory.select(id);
  sfx('click');
  say(`${itemName(id)} selected. Click where it belongs \u2014 or click it again to examine.`, 3.2);
  save();
}

function clickBarButton(id) {
  if (id === 'hint') giveHint();
  else if (id === 'sound') {
    setMuted(!state.muted);
    say(state.muted ? 'Sound off. The vault holds its breath.' : 'Sound on.', 2.5);
    if (!state.muted) sfx('click');
  } else if (id === 'restart') {
    startRun();
    sfx('click');
  }
}

// ------------------------------------------------------------ keypad actions
function syncKeypad() {
  state.keypadEntry = keypad.entry;
}

function keypadPress(label) {
  if (label === 'CLR') {
    keypad.clear();
    syncKeypad();
    sfx('keypad');
    return;
  }
  if (label === 'ENT') {
    if (keypad.entry.length < 4) {
      say('Four digits, no fewer. The safe is patient; dawn is not.', 3.5);
      sfx('error');
      return;
    }
    judgeKeypad(keypad.submit());
    return;
  }
  const result = keypad.press(label);
  syncKeypad();
  sfx('keypad');
  if (result.complete) judgeKeypad(result);
}

function judgeKeypad(result) {
  syncKeypad();
  if (result.solved) {
    state.flags.safeOpen = true;
    keypad.clear();
    syncKeypad();
    inventory.addAll(['silver-key', 'brass-gear']);
    closeModal();
    effects.burst(1025, 200, '#ffd98a', 44);
    sfx('unlock');
    say('0742. The wedding hour. Inside: a silver key and a brass gear.', 5.5);
    save();
  } else {
    shakeUntil = nowMs + 450;
    sfx('error');
    say(keypad.attempts >= 3
      ? 'The safe buzzes, unimpressed. Wedding hour\u2026 the clock, the portrait \u2014 read the room.'
      : 'A flat buzz. Wrong digits. The room knows the right ones.', 4.5);
  }
}

// -------------------------------------------------------------- dial actions
function setDialAngle(deg, { quiet = false } = {}) {
  dial.setAngle(deg);
  state.dialAngle = dial.angle;
  if (!quiet && nowMs - lastDialSfxAt > 70) {
    lastDialSfxAt = nowMs;
    sfx('dial');
  }
  if (dial.trySolve()) {
    state.dialAngle = dial.angle;
    state.flags.dialSolved = true;
    inventory.add('golden-key');
    dialDrag = null;
    closeModal();
    effects.burst(640, 270, '#ffe9b0', 56);
    sfx('gear');
    sfx('unlock');
    say('Moon meets star. Behind the pendulum, something golden drops into reach: the golden key.', 6);
    save();
  }
}

// -------------------------------------------------------------------- input
function toStageCoords(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (STAGE_W / rect.width),
    y: (event.clientY - rect.top) * (STAGE_H / rect.height),
  };
}

canvas.addEventListener('pointermove', (event) => {
  mouse = toStageCoords(event);
  if (dialDrag && state.scene === 'dial') {
    setDialAngle(dialAngleFromPoint(mouse.x, mouse.y) + dialDrag.grabOffset);
  }
});

canvas.addEventListener('pointerdown', (event) => {
  ensureAudio();
  canvas.focus({ preventScroll: true });
  const { x, y } = toStageCoords(event);
  mouse = { x, y };

  if (state.scene === 'title') {
    const hit = titleHit(x, y, !!loadSave());
    if (hit === 'start') { startRun(); sfx('click'); }
    else if (hit === 'continue') { continueRun(); sfx('click'); }
    return;
  }
  if (state.scene === 'escaped') {
    if (escapedHit(x, y) === 'again') { startRun(); sfx('click'); }
    return;
  }
  if (pendingEscapeAt) return; // dawn is arriving; let it

  if (state.scene === 'keypad' || state.scene === 'dial' || state.scene === 'inspect') {
    const hit = modalHit(x, y, state);
    if (!hit) { closeModal(); sfx('click'); return; } // backdrop click steps back
    if (hit.type === 'close' || hit.type === 'ok') { closeModal(); sfx('click'); }
    else if (hit.type === 'key') keypadPress(hit.label);
    else if (hit.type === 'dial') {
      dialDrag = { grabOffset: state.dialAngle - dialAngleFromPoint(x, y) };
      canvas.setPointerCapture(event.pointerId);
    }
    return;
  }

  // room scene: buttons, then satchel, then the room itself
  const btn = barButtonAt(x, y);
  if (btn) { clickBarButton(btn); return; }
  const itemId = itemIdAt(x, y, state.inventory);
  if (itemId) { clickItem(itemId); return; }
  if (y >= 432) return; // empty bar space
  const spot = hotspotAt(x, y);
  if (spot) clickHotspot(spot.id);
  else if (state.selected) {
    inventory.deselect();
    sfx('click');
    save();
  }
});

canvas.addEventListener('pointerup', () => { dialDrag = null; });
canvas.addEventListener('pointercancel', () => { dialDrag = null; });
canvas.addEventListener('pointerleave', () => { mouse = { x: -100, y: -100 }; });

canvas.addEventListener('wheel', (event) => {
  if (state.scene !== 'dial') return;
  event.preventDefault();
  ensureAudio();
  setDialAngle(state.dialAngle + (event.deltaY > 0 ? 2 : -2));
}, { passive: false });

window.addEventListener('keydown', (event) => {
  const key = event.key;
  ensureAudio();

  if (state.scene === 'title') {
    if (key === 'Enter' || key === ' ') { event.preventDefault(); startRun(); sfx('click'); }
    if (key === 'm' || key === 'M') setMuted(!state.muted);
    return;
  }
  if (state.scene === 'escaped') {
    if (key === 'Enter' || key === ' ' || key === 'r' || key === 'R') {
      event.preventDefault();
      startRun();
      sfx('click');
    }
    return;
  }

  if (key === 'h' || key === 'H') { giveHint(); return; }
  if (key === 'm' || key === 'M') { setMuted(!state.muted); return; }
  if (key === 'r' || key === 'R') { startRun(); sfx('click'); return; }

  if (key === 'Escape') {
    if (state.scene !== 'room') { closeModal(); sfx('click'); }
    else if (state.selected) { inventory.deselect(); save(); }
    return;
  }

  if (state.scene === 'keypad') {
    if (/^[0-9]$/.test(key)) keypadPress(key);
    else if (key === 'Backspace') { keypad.backspace(); syncKeypad(); sfx('keypad'); }
    else if (key === 'Enter') keypadPress('ENT');
    return;
  }

  if (state.scene === 'dial') {
    const step = event.shiftKey ? 5 : 1;
    if (key === 'ArrowRight' || key === 'ArrowUp') {
      event.preventDefault();
      setDialAngle(state.dialAngle + step);
    } else if (key === 'ArrowLeft' || key === 'ArrowDown') {
      event.preventDefault();
      setDialAngle(state.dialAngle - step);
    }
    return;
  }

  if (state.scene === 'inspect' && (key === 'Enter' || key === ' ')) {
    event.preventDefault();
    closeModal();
  }
});

window.addEventListener('beforeunload', save);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
});

// -------------------------------------------------------------------- hover
function computeHover() {
  const { x, y } = mouse;
  if (x < 0 || y < 0) return { key: null, label: null, cursor: 'default' };

  if (state.scene === 'title') {
    const hit = titleHit(x, y, !!loadSave());
    return hit
      ? { key: `title:${hit}`, label: null, cursor: 'pointer' }
      : { key: null, label: null, cursor: 'default' };
  }
  if (state.scene === 'escaped') {
    return escapedHit(x, y)
      ? { key: 'escaped:again', label: null, cursor: 'pointer' }
      : { key: null, label: null, cursor: 'default' };
  }
  if (state.scene !== 'room') {
    const key = modalHoverKey(x, y, state);
    return {
      key,
      label: null,
      cursor: key === 'modal:dial' ? 'grab' : key ? 'pointer' : 'default',
    };
  }

  const btn = barButtonAt(x, y);
  if (btn) return { key: `btn:${btn}`, label: null, cursor: 'pointer' };
  const itemId = itemIdAt(x, y, state.inventory);
  if (itemId) {
    return {
      key: `slot:${itemId}`,
      label: state.selected === itemId
        ? `${itemName(itemId)} \u2014 click to examine`
        : `Select ${itemName(itemId)}`,
      cursor: 'pointer',
    };
  }
  const spot = hotspotAt(x, y);
  if (spot) {
    return {
      key: `hotspot:${spot.id}`,
      label: state.selected
        ? `Use ${itemName(state.selected)} on ${spot.label.toLowerCase()}`
        : spot.label,
      cursor: 'pointer',
    };
  }
  return { key: null, label: null, cursor: 'default' };
}

// ------------------------------------------------------------------ scaling
let renderScale = 1;
function resize() {
  const fit = Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H);
  canvas.style.width = `${Math.floor(STAGE_W * fit)}px`;
  canvas.style.height = `${Math.floor(STAGE_H * fit)}px`;
  renderScale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = STAGE_W * renderScale;
  canvas.height = STAGE_H * renderScale;
}
window.addEventListener('resize', resize);
resize();

// --------------------------------------------------------------- shot states
// Deterministic scenes for screenshots: frozen clock, exact inventory,
// no save, no audio, no animation variance.
function applyShot(n) {
  Object.assign(state, freshState());
  hintTiers = {};
  pendingEscapeAt = 0;

  const early = () => {
    state.flags.rugKey = true;
    state.flags.drawerOpen = true;
    inventory.restore(['brass-key', 'screwdriver', 'torn-note'], null);
  };

  if (n === '1') {
    early();
    state.scene = 'room';
    state.timeSec = 74;
    say('The great clock stopped at 7:42. The portrait plaque reads 7.42.', 9999);
  } else if (n === '2') {
    early();
    state.scene = 'keypad';
    state.timeSec = 132;
    keypad.entry = '074';
    syncKeypad();
  } else if (n === '3') {
    early();
    state.flags.safeOpen = true;
    state.flags.panelOpen = true;
    state.flags.gearIn = true;
    inventory.restore(
      ['brass-key', 'screwdriver', 'torn-note', 'silver-key', 'brass-gear'], null);
    state.scene = 'dial';
    state.timeSec = 246;
    state.hintsUsed = 1;
    dial.setAngle(DIAL_TARGET_ANGLE - 30); // near-solved: moon closing on the gilt star
    state.dialAngle = dial.angle;
  } else if (n === '4') {
    state.flags = {
      rugKey: true, drawerOpen: true, safeOpen: true, panelOpen: true,
      gearIn: true, dialSolved: true, grilleOpen: true, doorOpen: true,
    };
    inventory.restore(
      ['brass-key', 'screwdriver', 'torn-note', 'silver-key', 'brass-gear', 'golden-key'],
      'golden-key');
    state.scene = 'room';
    state.timeSec = 318;
    state.hintsUsed = 2;
    dial.setAngle(DIAL_TARGET_ANGLE);
    state.dialAngle = dial.angle;
    say('Dawn light spills through the open vault door. Three locks, one wedding hour.', 9999);
  }
  state.messageUntil = SHOT_T_MS + 999999;
}

// -------------------------------------------------------------------- loop
let lastFrameAt = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dtMs = Math.min(100, now - lastFrameAt);
  lastFrameAt = now;

  const tMs = shotMode ? SHOT_T_MS : now;
  if (!shotMode) {
    nowMs += dtMs;
    if (state.scene === 'room' || state.scene === 'keypad'
        || state.scene === 'dial' || state.scene === 'inspect') {
      state.timeSec += dtMs / 1000;
    }
    effects.update(dtMs / 1000);
    if (pendingEscapeAt && nowMs >= pendingEscapeAt) escapeNow();
  } else {
    nowMs = SHOT_T_MS;
  }

  const hover = computeHover();
  state.hoverId = hover.key;
  canvas.style.cursor = dialDrag ? 'grabbing' : hover.cursor;

  const shakePx = nowMs < shakeUntil
    ? Math.sin((shakeUntil - nowMs) / 28) * 7 * ((shakeUntil - nowMs) / 450)
    : 0;

  const view = {
    nowMs,
    objective: objectiveText(),
    locksOpened: chain.locksOpened(state.flags),
    hoverKey: hover.key,
    hoverLabel: state.scene === 'room' ? hover.label : null,
    mouse,
    inspect: state.scene === 'inspect' ? inspectInfo(state.inspectId) : null,
    dial: { distance: dial.distance(), proximity: dial.proximity() },
    shakePx,
    hasSave: !!loadSave(),
    rank: rankText(),
    toastAtTop: state.scene !== 'room',
  };

  ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);

  if (state.scene === 'title') {
    drawTitle(ctx, tMs);
    drawTitleButtons(ctx, view);
    return;
  }
  if (state.scene === 'escaped') {
    drawEscaped(ctx, state, tMs);
    drawEscapedOverlay(ctx, state, view);
    return;
  }

  drawRoom(ctx, state, tMs);
  if (typeof dustMotes === 'function') dustMotes(ctx, tMs);
  effects.draw(ctx);
  if (typeof vignette === 'function') vignette(ctx);
  drawHUD(ctx, state, view);
  drawInventoryBar(ctx, state, view);
  if (state.scene !== 'room') drawModal(ctx, state, view);
  drawToast(ctx, state, view);
  drawHoverTag(ctx, view);
}

// --------------------------------------------------------------------- boot
try {
  state.muted = localStorage.getItem(MUTE_KEY) === '1';
} catch { /* storage unavailable */ }

if (shotMode) applyShot(shotParam);
requestAnimationFrame(frame);

// Small handle for QA tooling and curious clockmakers.
window.__vault = { state, inventory, chain, keypad, dial, version: 1 };
