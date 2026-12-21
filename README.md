# The Clockmaker's Vault

[![make.fun](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![rank](https://make.fun/badge/mytlyy0745/clockmakers-vault-escape-room/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![reward](https://make.fun/badge/mytlyy0745/clockmakers-vault-escape-room/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)

Entered in the make.fun bounty
[Best Escape Room Game](https://make.fun/bounty/best-escape-room-game-20261221-1600).

A single-room escape game in your browser. You are locked in master clockmaker
Elias Vane's vault-room at midnight, and the room itself is the puzzle: a great
clock stopped at 7:42, a wedding portrait with gilt numerals nobody reads, a
wall safe with a keypad, and a chained vault door.

## The three locks

1. **The desk drawer** — a brass padlock. Something glints under the rug.
2. **The wall safe** — a four-digit keypad. The clue is hidden in plain sight,
   twice over: the stopped clock and the portrait plaque agree.
3. **The vault door** — an inner grille and a chain with a golden padlock.
   The clock's mechanism, once its missing gear is restored and its moon dial
   aligned, gives up the golden key.

## How to play

Open `game/index.html` in a desktop browser (or serve the folder with any
static file server). Everything runs offline; there are no external assets —
the room is drawn in Canvas 2D and every sound is synthesized with WebAudio.

- **Mouse** — click objects to inspect, pick up and use items; click an
  inventory item to select it, then click where it belongs.
- **Keypad** — click the digits or type them; `Enter` confirms.
- **Moon dial** — drag, scroll, or use the arrow keys to align the moon.
- **H** — hint (each hint costs rank) · **M** — mute · **R** — restart ·
  **Esc** — close a panel.

Your progress, time and hints are saved in `localStorage`. Escape before dawn
and the game ranks your run from *Apprentice* to *Master Clockmaker*.

## Layout

- `game/` — the playable game: `index.html` plus ES modules under `game/src/`
  (room art, puzzle chain, inventory, UI panels, synthesized audio, story).
- `screenshots/` — real renders of the game at four stages of the escape.
- `docs/design.md` — the design document: systems, balance, level and story.
- `main.ts` — the entry program: copies `game/` and `screenshots/` to the
  output directory and writes a `dossier.json` summary of the game.

## License

MIT — see `LICENSE`.
