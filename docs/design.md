# THE CLOCKMAKER'S VAULT — Full Design Document

> A one-room escape game about a stopped clock, a wedding portrait, and a code
> that was never hidden — only unread. Three locks, one frame, no filler.
> Canvas stage 1280×480, everything drawn in code, no external assets.

**Design team:** Lead Design · Systems Design · Balance Design · Level Design · Narrative Design.
This document is the single source of truth for intent; `CONTRACT.md` is the
single source of truth for module interfaces. Where the two disagree on an
interface, the contract wins; where they disagree on intent, this document wins.

---

## 1. Lead Design — Core Experience and Selling Points

### 1.1 The fantasy in one sentence

You wake locked inside master clockmaker Elias Vane's vault-room at midnight,
and the only way out is to read the room the way he read time: patiently,
exactly, and with love for the one hour he refused to let pass.

### 1.2 Core experience pillars

1. **The clue in plain sight.** The game's signature beat is not finding a
   hidden object — it is *noticing*. The great wall clock has stopped at
   **7:42**. Beside it hangs a wedding portrait whose gilt plaque reads
   **"7.42"**. Every player sees both within seconds; almost nobody connects
   them until the torn note ("She always set the hands to our wedding hour")
   teaches them how to look. The safe code `0742` is therefore never guessed
   and never brute-forced: it is *recognised*. That recognition — "it was
   there all along" — is the emotional product we are selling.
2. **One frame, total legibility.** The entire game is a single 1280×480
   room. No scrolling, no scene cuts, no "wrong room" wandering. Every lock,
   every clue, and every tool is visible from the first second. Difficulty
   comes from interpretation, never from navigation or pixel-hunting.
3. **A chain, not a checklist.** Each lock's reward is the next lock's key —
   literally and narratively: rug key → drawer → screwdriver + note → safe
   code → silver key + gear → clock mechanism → golden key → grille → door.
   The player always holds exactly the tool the next problem needs, so
   progress feels inevitable in hindsight and clever in the moment.
4. **Warmth inside a locked room.** This is not a horror escape. The room is
   lamplit, book-lined, and loved. The antagonist is not a villain; it is
   dawn, and a dead man's habit of keeping his treasures behind time itself.

### 1.3 Selling points (what a screenshot must prove)

- **Instant readability:** clock face with hands at 7:42, portrait plaque
  "7.42", three visibly different locks (brass padlock, keypad safe, chained
  vault door) — the whole puzzle is legible in one glance.
- **A fair, elegant central deduction** that rewards observation over
  inventory-juggling; the "aha" is portable and retellable.
- **Escalating lock variety:** key-and-padlock (search) → 4-digit keypad
  (deduction) → screwdriver + gear + moon-phase dial (manipulation). Three
  different verbs, three different satisfactions, ~5–10 minutes total.
- **Zero-asset craft:** every object, glow, particle, and note of music is
  generated in code — a deliberate constraint that makes the room feel
  hand-built, like Vane's clocks.

### 1.4 Audience and session shape

Casual-to-core puzzle players; first-time escape-room players must be able
to finish with hints, experienced players should finish hint-free in under
five minutes and immediately want a cleaner rank. One sitting, no save
scumming, replay value comes from the rank ladder (see §3), not from
branching content.

### 1.5 Non-goals

No combat, no jump scares, no timed fail state, no randomisation of the
code (the code *is* the story), no inventory combinations beyond
select-item-then-click-target, no second room. Restraint is the design.

---

## 2. Systems Design — Puzzle Chain, Inventory, Hints, Save

### 2.1 The three-lock puzzle chain (authoritative order)

| # | Lock | Gate | Reward | Verb taught |
|---|------|------|--------|-------------|
| 1 | Desk drawer, brass padlock | Brass key under the lifted rug corner (plant pot is the decoy that teaches searching) | Screwdriver + torn note | **Search** the room |
| — | *The deduction* | Clock stopped at 7:42 + portrait plaque "7.42" + note's "wedding hour" → code `0742` | Knowledge | **Notice** what is in plain sight |
| 2 | Wall safe, 4-digit keypad | Enter `0742` | Silver key + brass gear | **Deduce** and enter |
| 3 | Clock mechanism | Screwdriver opens panel → insert gear → rotate moon-phase dial to alignment → golden key released behind pendulum | Golden key | **Manipulate** a mechanism |
| — | Vault door | Silver key opens inner grille, golden key opens chain padlock | Dawn | **Apply** everything |

Design invariants:

- **No dead ends, no soft-locks.** Every item is consumed only by its one
  intended lock; wrong pairings produce a specific, characterful refusal
  message, never silence and never item loss.
- **Clue redundancy without dilution.** The code has three independent
  witnesses — clock hands, portrait plaque, torn note — any two of which
  suffice. A player who reads only the note and looks at the clock can
  solve it; a player who stares at the portrait can solve it; nobody needs
  a hint, but hints exist (§2.4).
- **The leading zero is part of the puzzle.** "7:42" must become `0742` on a
  4-digit keypad. This tiny formatting step is the final click of the
  deduction and is hinted, never auto-filled.
- **Order freedom where it is free.** The rug key, bookshelf, plant, lamp,
  portrait, and clock can be inspected in any order before Lock 1. The
  chain only hardens where causality demands it.

### 2.2 Inventory system

- Six items maximum, always visible in the bottom bar (y 432–480):
  `brass-key`, `screwdriver`, `torn-note`, `silver-key`, `brass-gear`,
  `golden-key`. Icons plus text labels — never icon-only, because a
  screenshot must explain itself.
- Interaction model: click item to select (highlighted slot), click target
  hotspot to use; click item again (or press Esc / click empty floor) to
  deselect. Clicking a hotspot with nothing selected inspects it. This
  two-click model is the entire control scheme besides H/M/R.
- The torn note is a *readable* inventory item: selecting and clicking it
  (or double-clicking) re-opens its full text at any time. Knowledge items
  are never consumed.
- Keys are not removed after use; they grey slightly and remain as trophies
  of opened locks, reinforcing the locks counter (top-right, three icons
  filling as locks open).

### 2.3 Objective and feedback systems

- **Objective banner (top-left)** always states the current stage goal in
  one line (see `STORY.objectives`). It updates on lock events, never on a
  timer, so it can be trusted absolutely.
- **Locks counter (top-right):** three lock glyphs — padlock, keypad, chain —
  that fill gold as each lock opens. Progress is countable at a glance.
- **Message line:** every interaction answers. Success, refusal, and flavour
  inspections all produce text; a silent click is a bug.
- **Modals:** keypad and moon-phase dial are centred modal panels over a
  dimmed room; inspect panels show title + body for any hotspot or item.
  The room remains visible behind modals so spatial context is never lost.

### 2.4 Hint system

- Press **H** (or the hint button) for the next hint in a **9-step ladder:
  three tiers per lock** (nudge → direction → near-answer), defined in
  `STORY.hints`. Hints are scoped to the *current* lock only; the ladder
  never spoils a later lock.
- Tier 1 reframes ("What in this room has stopped?"), Tier 2 points
  ("Compare the clock with the portrait beside it"), Tier 3 nearly states
  the action while leaving the final step — including the leading zero —
  to the player.
- Hints are unlimited and never block completion; their only cost is rank
  (§3.2). A stuck player finishing slowly beats a stuck player quitting.

### 2.5 Timer, save, and restart

- **Timer** starts on first room interaction (not on the title screen, so
  reading the intro is free) and stops when the door opens. It is a score
  input, not a fail state: dawn never actually arrives.
- **Save:** single-slot autosave of the shared state shape (scene,
  inventory, flags, time, hints used) to `localStorage` on every lock event
  and item pickup; restored on load with a "continue" affordance on the
  title screen. No manual save slots — a 10-minute game does not need them,
  and one slot keeps the rank honest.
- **Restart (R)** clears the save and resets to the title after a confirm
  state, for rank-chasers. **Mute (M)** toggles all audio. Both are shown
  in the HUD so no control is secret.

---

## 3. Balance Design — Timing, Hint Penalty, Ranks, Difficulty Curve

### 3.1 Target timings (playtest targets, first playthrough)

| Segment | Median target | What the time is spent on |
|---------|---------------|---------------------------|
| Orientation + rug key + drawer (Lock 1) | 60–90 s | Learning to search; first reward |
| The deduction + safe (Lock 2) | 90–150 s | Reading the note, looking up, the "aha", keypad entry |
| Mechanism: panel, gear, dial (Lock 3) | 120–180 s | Two-step tool use, dial alignment feel |
| Grille + chain + door | 30–45 s | Payoff, no new rules |
| **Total, hint-free** | **≈ 5–8 min** | Expert replay: under 3 min |

### 3.2 Scoring and hint penalty

Final score is time-based with a flat hint tax, chosen so that one hint
never ruins a run but hint-spamming cannot reach the top rank:

```
adjustedTime = elapsedSeconds + 45 × hintsUsed
```

- 45 s per hint ≈ the time a tier-1 nudge typically saves; tier-3 hints
  save more, which is fine — the tax is a nudge toward pride, not a wall.
- No penalty for wrong keypad entries beyond a brief error buzz and entry
  clear; brute force is self-punishing (10,000 codes) and the design
  trusts the clue.
- No penalty for inspections, refusals, or idle time beyond the clock
  itself. Curiosity is free; only answers cost.

### 3.3 Rank thresholds (on adjusted time)

| Rank | Title | Adjusted time | Intended meaning |
|------|-------|---------------|------------------|
| S | The Clockmaker's Equal | ≤ 240 s | Saw it all, needed nothing |
| A | Keeper of the Hour | ≤ 360 s | A clean, observant escape |
| B | Apprentice of Vane | ≤ 540 s | Finished with dignity |
| C | Guest of the Vault | ≤ 900 s | Out before dawn, just |
| D | Dawn's Latecomer | > 900 s | The room kept you — but let you go |

Thresholds are set from the segment targets: S requires near-expert routing
*and* zero-to-one hints; B is the expected first-clear rank; D is
unfailable — every finisher is ranked, nobody is graded "fail".

### 3.4 Difficulty curve

The curve is a **staircase of verbs, not of obscurity**:

1. **Lock 1 (easy, tactile):** the lifted rug corner glints; success teaches
   searching and rewards it within the first minute. The plant pot is a
   safe decoy that teaches "inspecting is free".
2. **Lock 2 (the peak, cognitive):** the deduction is the hardest moment in
   the game by design — it is the product. Everything before it is
   onboarding; everything after it is celebration. Hint tiers are deepest
   here in effect, because this is where players stall.
3. **Lock 3 (medium, manipulative):** more steps, but each step is
   signposted by the item in hand (screwdriver → panel screws; gear →
   empty arbor; dial → moon window). Difficulty is execution feel — dial
   snap tolerance generous (±6°), alignment shown by a soft chime and
   visual settle — never hidden information.
4. **Door (trivial, ceremonial):** two keys, two clicks, sunrise. The last
   interaction must feel like turning a key in a real lock, not solving.

Anti-frustration rules: no pixel-hunting (hotspots are whole objects), no
timed inputs, no fail state, every refusal message names what *would* work
in kind ("The padlock wants a small brass key" — after the player has seen
the padlock), and the objective banner always names the current lock.

---

## 4. Level Design — Single-Frame Room, Hotspots, Guidance

### 4.1 Layout philosophy

One frame, read left-to-right as a story: **bookshelf → desk → clock →
portrait → safe → door**, with rug, plant, and lamp as foreground dressing.
The eye's natural path is the puzzle path; the door — the goal — anchors
the far right, visible from second one, so desire is never abstract.

Stage: 1280×480 logical px, letterboxed, floor line y=400, inventory bar
y 432–480. Coordinates below are the contract rects; art draws objects
*at* these rects, systems hit-test *these* rects. No invisible hotspots.

### 4.2 Hotspot map

| Hotspot | Rect (x, y) | Role in chain | Guidance device |
|---------|-------------|---------------|-----------------|
| bookshelf | 30–250, 60–360 | Flavour + lore (Vane's manuals, a stopped metronome) | Warm wood, readable spines; teaches inspecting |
| plant | 20–110, 330–430 | Decoy search spot (damp soil, no key) | Foreground silhouette; safe failure |
| desk | 270–500, 250–390 | Lock 1: drawer padlock at 350–430, 300–350 | Brass padlock catches lamplight |
| rug | 430–850, 390–432 | Brass key under lifted left corner | Lifted corner + periodic glint |
| clock | 520–760, 30–300 | Clue (hands 7:42) + Lock 3 mechanism + dial | Largest object; centre-stage; pendulum still |
| portrait | 790–920, 55–215 | Clue: gilt plaque "7.42" | Gold plaque, faces turned toward clock |
| lamp | 860–950, 250–400 | Light source, mood, flicker | Glow pool draws eye to portrait/safe zone |
| safe | 950–1100, 120–280 | Lock 2: keypad on its door | Keypad digits visible before opening modal |
| door | 1130–1265, 60–400 | Finale: grille + chain padlock | Cold light at seams; chains read instantly |

### 4.3 Guidance without arrows

- **Light is the tutorial.** The lamp's glow pool covers portrait and safe;
  the rug key glints on a slow cycle; the padlock is the brightest brass in
  the room. Attention is steered by luminance, never by UI arrows.
- **Hover feedback:** cursor change + subtle outline + name label on every
  hotspot, so the room's vocabulary is discoverable by sweeping the mouse.
- **State changes are visible in the room, not just the HUD:** drawer slides
  open, safe door swings, clock panel lifts, pendulum resumes, chains fall.
  A screenshot at any moment shows exactly how far the player has come.
- **The clock's stillness is the loudest signal.** In a room of flickering
  lamplight and dust motes, the one motionless pendulum asks the question
  the whole game answers.

### 4.4 Screenshot states (design intent)

The four deterministic `?shot=` states are composed as a trailer in stills:
(1) early room, drawer open, three items — "a mystery in progress";
(2) keypad modal mid-entry `074` — "the deduction, one digit from done";
(3) moon-phase dial near alignment, five items — "the mechanism wakes";
(4) door open, dawn light, six items, all locks gold — "escape". Each shot
must show the clock/portrait clue pair or its payoff.

---

## 5. Narrative Design — Story, Voice, Fair-Play Clueing

### 5.1 Story synopsis

Elias Vane, master clockmaker, built his vault-room to keep his life's work
safe — and, after his wife Miriam's death, to keep one hour safe from time
itself. Every clock he owned stopped at **7:42**, the hour of their wedding,
because Miriam "always set the hands to our wedding hour" and he could not
bear to wind them past it. The player — a young horologist's apprentice
locked in by a faulty latch at midnight, or perhaps by Vane's last joke —
must escape before dawn by understanding, not defeating, the old man's
devotion: the safe code is the wedding hour, the mechanism wants its gear
back, and the golden key waits behind the pendulum, where only a working
clock can reach it. Escaping means restarting his time — and letting the
hour finally pass.

### 5.2 Characters (present only through objects)

- **Elias Vane** — never seen; known by his handwriting, his manuals, his
  stopped clocks. Precise, tender, dryly funny in margins.
- **Miriam Vane** — never seen; known by the portrait, the plaque, and one
  sentence in a torn note. The room is her memorial disguised as a vault.
- **The player** — unnamed apprentice; voice is observational, wry, never
  panicked. Fear is not the register; reverence plus mild embarrassment at
  being locked in is.

### 5.3 Tone and voice rules

- Literary but plain: short sentences, concrete nouns, one image per
  paragraph. No purple fog, no fake-antique "thee/thou".
- Every inspect text does two jobs: **flavour + information**. If a text
  teaches nothing, it must at least characterise; if it characterises
  nothing, it must teach. Ideally both.
- Humour is dry and rare (the plant's opinion of apprentices), never at the
  expense of the wedding-hour reveal.
- Numbers are sacred and consistent: 7:42, 7.42, 0742, midnight, dawn.
  No other digit strings appear anywhere in the room's text, so the code
  can never be confused with a decoy number.

### 5.4 Fair-play clueing (the 7:42 / 7.42 contract with the player)

1. The clock's hands and the portrait's plaque are visible from the first
   frame, at readable size, in the same eyeline — the clue is *presented*
   before it is *needed*.
2. The torn note supplies the *interpretation* ("our wedding hour") without
   supplying digits; the room supplies the digits without interpretation.
   Neither half alone is the answer; together they are unmistakable.
3. The plaque's "7.42" uses a dot, not a colon — close enough to rhyme with
   7:42, different enough that connecting them feels like insight, not
   copying. The leading zero for the keypad is the player's final,
   satisfying formatting step.
4. No text ever states the code. Hints approach it asymptotically and stop
   one step short. The player must be able to say "I worked it out" —
   because they did.

### 5.5 Ending

Dawn, a door standing open, and a clock ticking behind you for the first
time in years. The ending screen reports time, hints used, and rank
(§3.3), and closes on the story's thesis: some hours are kept not by
stopping time, but by remembering exactly when it was kind. Rank titles
are horological, never mocking — even the slowest escapee is "Dawn's
Latecomer", not a failure.

---

## Appendix — Cross-references

- Text content: `game/src/story.js` (`STORY` export) — all strings live
  there and nowhere else.
- Interfaces, hotspot rects, state shape, shot states: `CONTRACT.md`.
- Puzzle logic and hint ladder mechanics: `game/src/puzzles.js`.
- This document intentionally contains no code; it is the *why* behind
  every *what* in the modules above.
