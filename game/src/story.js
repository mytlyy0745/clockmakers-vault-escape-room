// story.js — Narrative design: every word the player reads in The Clockmaker's Vault.
//
// Fair-play clueing rule (see docs/design.md §5.4): the room shows the digits,
// the torn note supplies the meaning, and no string in this file ever states
// the safe code. The clock reads 7:42; the portrait plaque reads 7.42; the
// player is the one who joins them. Hints approach the answer and stop one
// step short, so the deduction always belongs to the player.
//
// Voice: literary but plain. Short sentences, concrete nouns, one image per
// paragraph. Every inspect text does two jobs — flavour and information.

export const STORY = {
  title: "The Clockmaker's Vault",
  subtitle: 'Three locks. One stopped hour. Escape before dawn.',

  // Shown line by line on the title / intro screen.
  intro: [
    'Midnight. The latch of Elias Vane\u2019s vault-room clicks shut behind you,',
    'and the key, as keys in stories about clockmakers tend to, is elsewhere.',
    '',
    'Vane kept his life\u2019s work in this room: his tools, his manuals,',
    'his strongbox, and every clock he ever loved. None of them is ticking.',
    '',
    'Three locks stand between you and the dawn \u2014 a drawer, a safe,',
    'and a chained door. Somewhere in this lamplit room, the old man',
    'left everything you need. He was precise that way.',
    '',
    'Look carefully. In this room, even the decorations are telling the time.',
  ],

  // Objective banner text, keyed by puzzle stage. The banner always names
  // the current lock; it updates on lock events, never on a timer.
  objectives: {
    start: 'Find a way out \u2014 search the room. Start with what looks disturbed.',
    drawerLocked: 'The desk drawer is padlocked. A small brass key must be somewhere.',
    drawerOpen: 'Read what the drawer kept. Then look at the room again.',
    safeLocked: 'The wall safe wants four digits. Vane would not choose them at random.',
    safeOpen: 'The safe gave up its secrets. The great clock is still silent, though.',
    panelLocked: 'Something is missing inside the clock. Open its panel and see.',
    gearMissing: 'An empty arbor waits inside the clock. It wants its gear back.',
    dialTurn: 'Turn the moon-phase dial until the mechanism remembers itself.',
    mechanismSolved: 'The pendulum swings again. Take what it was guarding.',
    grilleLocked: 'The door\u2019s inner grille first \u2014 silver before gold.',
    doorLocked: 'One chain, one golden key. Dawn is on the other side.',
    escaped: 'Out. And behind you, for the first time in years, ticking.',
  },

  // Inspect panels: title + body for every hotspot and every inventory item.
  // Hotspot ids match the contract rects; item ids match the inventory model.
  inspect: {
    // ---- Hotspots -------------------------------------------------------
    clock: {
      title: 'The Great Clock',
      body:
        'It dominates the wall the way an altar dominates a chapel, all dark ' +
        'oak and patient brass. Its hands have stopped at 7:42 \u2014 not broken, ' +
        'you would swear, but set there, the way one sets a place at a table ' +
        'for someone who will not be coming. Below the face, the pendulum ' +
        'hangs motionless, and a moon-phase dial sleeps behind glass, its ' +
        'painted moon a sliver short of where it ought to be.',
    },
    portrait: {
      title: 'The Wedding Portrait',
      body:
        'Elias Vane, younger than you have ever seen him, stands beside a ' +
        'woman with laughing eyes and a bouquet held like an afterthought. ' +
        'Miriam, by the inscription. They are turned slightly toward each ' +
        'other, as if the painter had interrupted something. Beneath the ' +
        'frame, a small gilt plaque carries four characters in careful ' +
        'numerals: 7.42. A date, perhaps. Or a time, wearing a date\u2019s clothes.',
    },
    safe: {
      title: 'The Wall Safe',
      body:
        'Iron, honest, and older than the building\u2019s wiring. Its door carries ' +
        'a brass keypad \u2014 four digits, no more, no fewer. Vane distrusted ' +
        'combinations he might forget, so he chose ones he could not: numbers ' +
        'that lived somewhere in the room, in plain sight, where only a ' +
        'person who understood him would think to read them.',
    },
    door: {
      title: 'The Vault Door',
      body:
        'Oak bound in iron, with a barred inner grille and a chain thick ' +
        'enough to anchor a small boat. Two locks, two keys, in a particular ' +
        'order \u2014 silver for the grille, gold for the chain, if the ' +
        'workmanship is any guide. Through the keyhole comes a thread of ' +
        'cold air and, very faintly, the smell of morning not yet arrived.',
    },
    bookshelf: {
      title: 'The Bookshelf',
      body:
        'Horological manuals, gear tables, three volumes on escapements, and ' +
        'a cookbook with a broken spine, well thumbed at the chapter on ' +
        'soups. In the margins, in pencil, Vane argues with the authors and ' +
        'usually wins. A metronome stands among the books, wound down to ' +
        'silence, keeping the same stopped time as everything else here.',
    },
    desk: {
      title: 'The Work Desk',
      body:
        'A bench more than a desk: oil stains in constellations, a loupe on a ' +
        'cord, tweezers laid out like surgical instruments. One drawer, and ' +
        'the drawer is padlocked in brass \u2014 a small, serious lock for ' +
        'small, serious things. Whatever Vane kept in there, he kept it from ' +
        'casual hands, which in this room means yours.',
    },
    drawer: {
      title: 'The Desk Drawer',
      body:
        'A shallow drawer smelling of cedar and machine oil. It held exactly ' +
        'what a careful man would leave for an emergency: a tool, and a ' +
        'sentence. The tool is in your pocket now. The sentence is the kind ' +
        'that rearranges a room.',
    },
    rug: {
      title: 'The Rug',
      body:
        'A deep red rug, worn pale along the path between desk and clock \u2014 ' +
        'ten thousand crossings, give or take. One corner lifts a little ' +
        'higher than the rest, as corners do when something small and flat ' +
        'has been slipped beneath them by a man who trusted hiding places ' +
        'more than he trusted pockets.',
    },
    plant: {
      title: 'The Plant',
      body:
        'A fern of considerable age and no particular ambition, thriving in ' +
        'the gloom on lamp-warmth and neglect. The soil is damp, recently ' +
        'watered, and entirely innocent of buried keys. Somewhere, you feel, ' +
        'Elias Vane is enjoying this. The fern, at least, is not judging you. ' +
        'Much.',
    },
    lamp: {
      title: 'The Desk Lamp',
      body:
        'A green-shaded banker\u2019s lamp, burning steady and low. Its pool of ' +
        'light falls across the desk, climbs the portrait\u2019s gilt frame, and ' +
        'just reaches the safe \u2014 as if Vane, arranging this room, had ' +
        'thought about where a person\u2019s eyes would need to go. He thought ' +
        'about everything. That is rather the problem.',
    },
    pendulum: {
      title: 'The Pendulum',
      body:
        'A brass bob on a slender rod, hanging plumb and still. Behind it, ' +
        'in the clock\u2019s dark throat, something glints on a hook \u2014 placed ' +
        'where only a swinging pendulum would clear the way to reach it. ' +
        'Vane\u2019s idea of a joke, or of a lock. With him, the two were ' +
        'often the same mechanism.',
    },
    grille: {
      title: 'The Inner Grille',
      body:
        'Iron bars set into the door itself, with a silver-toned lock at ' +
        'waist height. It is the first of the door\u2019s two courtesies: open ' +
        'the grille, then deal with the chain. Vane layered his locks the ' +
        'way he layered his clocks \u2014 nothing opens all at once, everything ' +
        'opens in order.',
    },

    // ---- Inventory items --------------------------------------------------
    'brass-key': {
      title: 'Brass Key',
      body:
        'Small, warm from the rug\u2019s underside, with a bow shaped like a ' +
        'gear tooth. It has the particular shine of a key that is used ' +
        'often and hidden always. Somewhere in this room is a small brass ' +
        'padlock that has been waiting for exactly this shape of patience.',
    },
    screwdriver: {
      title: 'Screwdriver',
      body:
        'A jeweller\u2019s screwdriver, perfectly balanced, its tip unworn. ' +
        'Vane\u2019s tools were extensions of his intentions: this one intends ' +
        'small screws, in brass, probably on the panel of something large ' +
        'and silent. You can almost hear the clock holding its breath.',
    },
    'torn-note': {
      title: 'Torn Note',
      body:
        'Half a page, torn along a fold, in Vane\u2019s upright hand:\n\n' +
        '\u201c\u2026and if the room should ever hold you past midnight, do not ' +
        'force anything. I built nothing here that force improves. Look at ' +
        'what I looked at. She always set the hands to our wedding hour, ' +
        'and I never had the heart to wind them past it. Everything I kept ' +
        'is kept by that hour. \u2014 E.V.\u201d\n\n' +
        'The rest of the page is missing. The room, presumably, is the rest ' +
        'of the page.',
    },
    'silver-key': {
      title: 'Silver Key',
      body:
        'Cool, bright, and heavier than it looks, with a bow like a crescent ' +
        'moon. It came out of the safe beside a gear, the way a sentence ' +
        'comes with its punctuation. Silver for the grille, you would ' +
        'guess. Vane liked his metals to mean things.',
    },
    'brass-gear': {
      title: 'Brass Gear',
      body:
        'A wheel of forty-two teeth \u2014 you count twice, because in this ' +
        'room numbers have begun to feel like messages. Its arbor hole is ' +
        'clean, its teeth unchipped. Somewhere a mechanism is missing ' +
        'exactly this piece, and has been politely incomplete for years.',
    },
    'golden-key': {
      title: 'Golden Key',
      body:
        'It hung behind the pendulum all this time, in the one place only a ' +
        'working clock would let you reach. Gold for the chain, gold for ' +
        'the last lock, gold for the hour it guarded. It is heavier than ' +
        'the silver key, and somehow warmer, as if the clock\u2019s resumed ' +
        'ticking had lent it a pulse.',
    },
  },

  // Hint ladder: three tiers per lock, nine hints total. Tier 1 reframes,
  // tier 2 points, tier 3 nearly states the action while leaving the final
  // step — including the keypad's leading zero — to the player. Hints are
  // scoped to the current lock and never spoil a later one.
  hints: [
    // Lock 1 — the desk drawer.
    {
      lock: 1, tier: 1, title: 'A nudge',
      text: 'The drawer is padlocked, so a key exists. Vane hid things the ' +
        'way he built clocks: close to hand, and under something.',
    },
    {
      lock: 1, tier: 2, title: 'A direction',
      text: 'Not the plant \u2014 everyone tries the plant. Look at the floor. ' +
        'One corner of the rug sits higher than the others, and brass ' +
        'catches lamplight even in the dark.',
    },
    {
      lock: 1, tier: 3, title: 'Nearly plainly',
      text: 'Lift the rug\u2019s lifted corner and take the brass key. Select it, ' +
        'then click the desk drawer\u2019s padlock. What is inside matters ' +
        'more than the tool \u2014 read it twice.',
    },
    // Lock 2 — the wall safe. These hints never state the code.
    {
      lock: 2, tier: 1, title: 'A nudge',
      text: 'Four digits, chosen by a man who distrusted numbers he might ' +
        'forget. What in this room has stopped \u2014 and at what, exactly?',
    },
    {
      lock: 2, tier: 2, title: 'A direction',
      text: 'Read the torn note again, then look up. The great clock and the ' +
        'portrait beside it are saying the same thing in two different ' +
        'punctuations. One of them is the wedding hour.',
    },
    {
      lock: 2, tier: 3, title: 'Nearly plainly',
      text: 'The hands, the gilt plaque, the note: three witnesses, one hour. ' +
        'The keypad wants four digits and the hour only gives you three \u2014 ' +
        'so the fourth digit is the one that stands in front, keeping the ' +
        'others in their places. You know the hour. Dress it for the keypad.',
    },
    // Lock 3 — the clock mechanism and the door.
    {
      lock: 3, tier: 1, title: 'A nudge',
      text: 'The safe gave you two things: a key for later, and a piece of ' +
        'the clock for now. The clock is incomplete on purpose. Make it whole.',
    },
    {
      lock: 3, tier: 2, title: 'A direction',
      text: 'Screwdriver to the clock\u2019s panel first, then the brass gear to ' +
        'the empty arbor. After that, the moon-phase dial: turn it slowly ' +
        'and listen \u2014 the mechanism will tell you when the moon is right.',
    },
    {
      lock: 3, tier: 3, title: 'Nearly plainly',
      text: 'Panel open, gear seated, dial turned until the painted moon sits ' +
        'full in its window and the pendulum swings. Take the golden key ' +
        'from behind it. Then silver key to the grille, golden key to the ' +
        'chain, and walk into the morning.',
    },
  ],

  // Standalone notes and documents, keyed for the inspect/reader UI.
  notes: {
    'torn-note': {
      title: 'Torn Note, in Vane\u2019s Hand',
      body:
        '\u2026and if the room should ever hold you past midnight, do not force ' +
        'anything. I built nothing here that force improves. Look at what I ' +
        'looked at. She always set the hands to our wedding hour, and I ' +
        'never had the heart to wind them past it. Everything I kept is ' +
        'kept by that hour. \u2014 E.V.',
    },
    'desk-margin': {
      title: 'Pencilled in a Margin',
      body:
        'Beside a diagram of an escapement, in pencil, in Vane\u2019s hand: ' +
        '\u201cA clock does not keep time. It keeps an appointment. Wind it ' +
        'kindly.\u201d',
    },
    'portrait-plaque': {
      title: 'The Gilt Plaque',
      body:
        'Four characters, engraved and gilded, polished by years of being ' +
        'looked at: 7.42. Everyone who enters this room sees it. Almost ' +
        'nobody reads it. That, you suspect, was rather the point.',
    },
  },

  // Ending screen: rank ladder on adjusted time
  // (elapsedSeconds + 45 per hint used; see docs/design.md §3).
  ending: {
    headline: 'The door opens on first light.',
    body:
      'Cold air, a street rinsed in grey and gold, and behind you the great ' +
      'clock ticking on past the hour it kept for so long \u2014 not betrayed, ' +
      'just finally allowed to continue. Some hours are kept not by ' +
      'stopping time, but by remembering exactly when it was kind.',
    ranks: [
      {
        rank: 'S', title: 'The Clockmaker\u2019s Equal', maxAdjustedSec: 240,
        text: 'You read the room the way Vane built it. He would have ' +
          'pretended not to be impressed, and failed.',
      },
      {
        rank: 'A', title: 'Keeper of the Hour', maxAdjustedSec: 360,
        text: 'A clean, observant escape. The wedding hour kept its secret ' +
          'almost as long as it deserved to.',
      },
      {
        rank: 'B', title: 'Apprentice of Vane', maxAdjustedSec: 540,
        text: 'Out with dignity, and with a story. The old man would call ' +
          'that a fair night\u2019s work.',
      },
      {
        rank: 'C', title: 'Guest of the Vault', maxAdjustedSec: 900,
        text: 'The room kept you a while, then let you go. It does that to ' +
          'people it likes.',
      },
      {
        rank: 'D', title: 'Dawn\u2019s Latecomer', maxAdjustedSec: Infinity,
        text: 'Dawn nearly had you. But nearly, in horology as in escape, ' +
          'is a kind of precision too.',
      },
    ],
  },
};

export default STORY;
