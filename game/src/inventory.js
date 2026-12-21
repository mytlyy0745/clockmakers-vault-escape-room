// inventory.js — 程序组 (client / systems)
// The satchel: item catalogue, pickup / select / use model, and the
// inventory-bar slot layout shared by ui.js (drawing) and main.js
// (hit-testing), so what the player sees is exactly what they can click.
//
// The shared game state keeps inventory as a plain array of item ids
// (state.inventory) plus state.selected, per CONTRACT.md. The Inventory
// class is a thin, honest wrapper that mutates that state in place —
// room-art.js reads the same array to draw the bar background.

// ---------------------------------------------------------------- catalogue
// usableOn: room hotspot ids this item can be applied to. puzzles.js
// layers stage gating on top (e.g. the golden key needs the grille open
// before the chain will take it).
export const ITEMS = {
  'brass-key': {
    id: 'brass-key',
    name: 'Brass Key',
    short: 'Brass Key',
    usableOn: ['desk'],
    blurb: 'Small, warm from the rug. Its bow is stamped with a tiny clock face.',
  },
  'screwdriver': {
    id: 'screwdriver',
    name: 'Screwdriver',
    short: 'Screwdriver',
    usableOn: ['clock'],
    blurb: 'A clockmaker\u2019s screwdriver, handle worn smooth by forty years of panels.',
  },
  'torn-note': {
    id: 'torn-note',
    name: 'Torn Note',
    short: 'Torn Note',
    usableOn: [],
    blurb: '\u201CShe always set the hands to our wedding hour.\u201D \u2014 E.V.',
  },
  'silver-key': {
    id: 'silver-key',
    name: 'Silver Key',
    short: 'Silver Key',
    usableOn: ['door'],
    blurb: 'Cold and bright. It smells faintly of the safe\u2019s velvet lining.',
  },
  'brass-gear': {
    id: 'brass-gear',
    name: 'Brass Gear',
    short: 'Brass Gear',
    usableOn: ['clock'],
    blurb: 'Twenty-four teeth, one chipped. The great clock is missing exactly this.',
  },
  'golden-key': {
    id: 'golden-key',
    name: 'Golden Key',
    short: 'Golden Key',
    usableOn: ['door'],
    blurb: 'Heavy as a promise. This is the key the whole room was built to hide.',
  },
};

export const ITEM_ORDER = [
  'brass-key', 'screwdriver', 'torn-note',
  'silver-key', 'brass-gear', 'golden-key',
];

export function itemName(id) {
  return (ITEMS[id] && ITEMS[id].name) || id;
}

// ------------------------------------------------------------------- model
export class Inventory {
  /** Bind to the shared state object; all mutations land on it directly. */
  constructor(state) {
    this.state = state;
    if (!Array.isArray(state.inventory)) state.inventory = [];
    if (state.selected === undefined) state.selected = null;
  }

  list() { return this.state.inventory; }
  count() { return this.state.inventory.length; }
  has(id) { return this.state.inventory.includes(id); }
  selected() { return this.state.selected; }
  selectedItem() { return this.state.selected ? ITEMS[this.state.selected] : null; }

  /** Pick an item up. Returns true only the first time (no duplicates). */
  add(id) {
    if (!ITEMS[id] || this.has(id)) return false;
    this.state.inventory.push(id);
    return true;
  }

  addAll(ids) {
    return ids.filter((id) => this.add(id));
  }

  remove(id) {
    const i = this.state.inventory.indexOf(id);
    if (i < 0) return false;
    this.state.inventory.splice(i, 1);
    if (this.state.selected === id) this.state.selected = null;
    return true;
  }

  clear() {
    this.state.inventory.length = 0;
    this.state.selected = null;
  }

  restore(ids, selected = null) {
    this.state.inventory = [...new Set((ids || []).filter((id) => ITEMS[id]))];
    this.state.selected =
      selected && this.has(selected) ? selected : null;
  }

  /**
   * Click behaviour for a slot: select the item, or deselect if it was
   * already selected. Returns 'selected' | 'deselected' | null.
   */
  toggleSelect(id) {
    if (!this.has(id)) return null;
    if (this.state.selected === id) {
      this.state.selected = null;
      return 'deselected';
    }
    this.state.selected = id;
    return 'selected';
  }

  select(id) {
    if (this.has(id)) this.state.selected = id;
    return this.state.selected;
  }

  deselect() { this.state.selected = null; }

  /** Basic use check: is the selected item meant for this hotspot at all? */
  canUseSelectedOn(hotspotId) {
    const item = this.selectedItem();
    return !!item && item.usableOn.includes(hotspotId);
  }

  /** Is this specific item (selected or not) meant for this hotspot? */
  static usableOn(itemId, hotspotId) {
    const item = ITEMS[itemId];
    return !!item && item.usableOn.includes(hotspotId);
  }
}

// ------------------------------------------------------------- slot layout
// Inventory bar: y 432..480 across the full 1280 width (CONTRACT.md).
// Six fixed slots (one per item in the game) so the bar never reflows;
// empty slots render as dim outlines, which also teaches the player how
// much there is still to find. The right-hand strip is reserved for the
// Hint / Sound / Restart buttons drawn by ui.js.
export const BAR = { x: 0, y: 432, w: 1280, h: 48 };
export const SLOT_COUNT = 6;
export const SLOT = { w: 140, h: 40, gap: 6, x0: 112, y: 436 };
export const BAR_LABEL = { x: 14, y: 436, w: 90, h: 40 };

export function slotRect(index) {
  return {
    x: SLOT.x0 + index * (SLOT.w + SLOT.gap),
    y: SLOT.y,
    w: SLOT.w,
    h: SLOT.h,
  };
}

export function slotRects() {
  return Array.from({ length: SLOT_COUNT }, (_, i) => slotRect(i));
}

/** Icon box inside a slot (left), label text starts after it. */
export function slotIconBox(index) {
  const r = slotRect(index);
  return { cx: r.x + 22, cy: r.y + r.h / 2, size: 34 };
}

function inside(x, y, r) {
  return x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
}

/** Slot index under a point, or -1. */
export function slotIndexAt(x, y) {
  if (y < BAR.y) return -1;
  for (let i = 0; i < SLOT_COUNT; i++) {
    if (inside(x, y, slotRect(i))) return i;
  }
  return -1;
}

/** Item id under a point (only if that slot is filled), else null. */
export function itemIdAt(x, y, inventoryIds) {
  const i = slotIndexAt(x, y);
  if (i < 0) return null;
  return inventoryIds[i] || null;
}
