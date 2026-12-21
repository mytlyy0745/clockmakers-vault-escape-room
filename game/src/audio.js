// ============================================================================
// THE CLOCKMAKER'S VAULT — audio.js
// ----------------------------------------------------------------------------
// Every sound in the vault is synthesized live with the Web Audio API.
// There are no audio files, no network requests and no samples: the double
// bass is a pair of oscillators, the piano is a decaying harmonic stack,
// the chains are filtered noise, and the bells are inharmonic partials.
//
// Public contract (see CONTRACT.md):
//   createAudio() -> { resume(), toggleMute(), muted, sfx(name),
//                      startMusic(), stopMusic() }
//   sfx names: click, pickup, unlock, error, keypad, dial, gear, door,
//              win, hint, drawer, chain
//
// Architecture, top to bottom:
//   1. Composition data — the clockmaker's 8-bar midnight loop.
//   2. Small synthesis primitives (tones, filtered noise, metallic strikes).
//   3. ClockworkMusicBox — a lookahead scheduler that plays the loop:
//      bowed-bass line, sparse piano, a tick every second, a distant bell.
//   4. EscapeRoomAudioSystem — owns the AudioContext, the master bus,
//      mute state, and one synthesizer method per sound effect.
//   5. createAudio() — the small facade the rest of the game talks to.
//
// Safety rules honoured throughout:
//   - The AudioContext is created lazily and only resumed from resume(),
//     sfx() or startMusic(), so browser autoplay policies never throw.
//   - Every public method is idempotent and safe to call repeatedly, in
//     any order, before or after the context is unlocked.
//   - Unknown sfx names are ignored; a missing AudioContext (old browser,
//     headless test) degrades to a silent no-op instead of an exception.
// ============================================================================

// ---------------------------------------------------------------------------
// 1. Composition data — a slow A-minor loop for a locked room at midnight.
//    Tempo is exactly 60 BPM so one beat == one second: the clock's tick
//    and the music share a pulse, and the player can feel time passing.
// ---------------------------------------------------------------------------

const CLOCK_TEMPO_BPM = 60;
const STEPS_PER_BAR = 16; // sixteenth-note grid, 4/4
const SECONDS_PER_STEP = 60 / CLOCK_TEMPO_BPM / 4; // 0.25 s
const LOOKAHEAD_INTERVAL_MS = 25; // how often the scheduler wakes up
const SCHEDULE_AHEAD_SECONDS = 0.14; // how far ahead it writes notes

const MASTER_VOLUME = 0.9;
const MUSIC_BUS_VOLUME = 0.55; // music stays under the sound effects
const SFX_BUS_VOLUME = 0.95;

// Eight bars: Am – Am – F – E – Dm – Am – F – E, resolving back to Am.
// `piano` entries are [stepInBar, midiNote, velocity] and deliberately
// sparse — a few notes, then silence for the ticking to fill.
// `bell` is the midi note of a distant tower bell, or null for no bell.
const CLOCKMAKERS_MIDNIGHT_PROGRESSION = [
  { chordName: 'Am', bassRoot: 33, padChord: [57, 60, 64], bell: 45,
    piano: [[0, 76, 0.50], [6, 72, 0.40], [11, 69, 0.36]] },
  { chordName: 'Am', bassRoot: 33, padChord: [57, 60, 64], bell: null,
    piano: [[4, 71, 0.34], [10, 76, 0.42]] },
  { chordName: 'F', bassRoot: 29, padChord: [53, 57, 60], bell: null,
    piano: [[0, 69, 0.44], [7, 65, 0.36], [12, 72, 0.40]] },
  { chordName: 'E', bassRoot: 40, padChord: [52, 56, 59], bell: null,
    piano: [[6, 68, 0.38], [11, 71, 0.34]] },
  { chordName: 'Dm', bassRoot: 38, padChord: [50, 53, 57], bell: 43,
    piano: [[0, 74, 0.46], [7, 69, 0.38], [12, 65, 0.34]] },
  { chordName: 'Am', bassRoot: 33, padChord: [57, 60, 64], bell: null,
    piano: [[4, 72, 0.36], [10, 69, 0.40]] },
  { chordName: 'F', bassRoot: 29, padChord: [53, 57, 60], bell: null,
    piano: [[0, 77, 0.42], [8, 72, 0.36]] },
  { chordName: 'E', bassRoot: 40, padChord: [52, 56, 59], bell: null,
    piano: [[6, 68, 0.40], [13, 76, 0.30]] },
];
const TOTAL_LOOP_STEPS = CLOCKMAKERS_MIDNIGHT_PROGRESSION.length * STEPS_PER_BAR;

// Real keypad DTMF pairs, cycled per press so consecutive digits sound
// like different keys instead of one repeated beep.
const SAFE_KEYPAD_DTMF_PAIRS = [
  [697, 1209], [697, 1336], [770, 1209], [770, 1477],
  [852, 1336], [852, 1209], [941, 1336], [697, 1477],
];

// ---------------------------------------------------------------------------
// 2. Small helpers and synthesis primitives
// ---------------------------------------------------------------------------

function midiToFrequency(midiNote) {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

// Deterministic pseudo-random generator: the noise buffer and the chain
// rattle get the same texture on every load, so the game always sounds
// like itself (and screenshot/shot states stay reproducible).
function createSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextSeededRandom() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// One shared two-second white-noise buffer. Every scrape, rattle, slide
// and tick in the game is this buffer heard through a different filter.
function createSynthesizedNoiseBuffer(audioContext) {
  const durationSeconds = 2;
  const frameCount = Math.floor(audioContext.sampleRate * durationSeconds);
  const buffer = audioContext.createBuffer(1, frameCount, audioContext.sampleRate);
  const channel = buffer.getChannelData(0);
  const random = createSeededRandom(0xC10C4); // "clock", naturally
  let lastSample = 0;
  for (let i = 0; i < frameCount; i += 1) {
    const white = random() * 2 - 1;
    // A whisper of one-pole smoothing takes the digital fizz off the top
    // so filtered noise reads as wood, metal and air rather than static.
    lastSample = lastSample * 0.18 + white * 0.82;
    channel[i] = lastSample;
  }
  return buffer;
}

// Attack/decay gain envelope: fast linear attack, exponential decay to
// silence. Exponential ramps cannot target zero, hence the 0.0001 floor.
function applyPercussiveEnvelope(gainNode, startTime, peakGain, attackSeconds, durationSeconds) {
  const gain = gainNode.gain;
  const safePeak = Math.max(peakGain, 0.0002);
  gain.setValueAtTime(0.0001, startTime);
  gain.linearRampToValueAtTime(safePeak, startTime + Math.max(attackSeconds, 0.001));
  gain.exponentialRampToValueAtTime(0.0001, startTime + Math.max(durationSeconds, attackSeconds + 0.01));
}

// ---------------------------------------------------------------------------
// 3. ClockworkMusicBox — the looping background score.
//    A classic lookahead scheduler: a 25 ms timer writes every note that
//    falls inside the next 140 ms onto the audio clock, so timing stays
//    sample-accurate even if the main thread stutters on a frame.
// ---------------------------------------------------------------------------

class ClockworkMusicBox {
  constructor(audioSystem) {
    this.audioSystem = audioSystem;
    this.isPlaying = false;
    this.schedulerTimerId = null;
    this.currentStep = 0;
    this.nextStepTime = 0;
  }

  start() {
    const context = this.audioSystem.audioContext;
    if (this.isPlaying || !context || context.state !== 'running') return false;
    this.isPlaying = true;
    this.currentStep = 0;
    this.nextStepTime = context.currentTime + 0.06;
    this.runLookaheadScheduler();
    this.schedulerTimerId = setInterval(() => this.runLookaheadScheduler(), LOOKAHEAD_INTERVAL_MS);
    return true;
  }

  stop() {
    if (this.schedulerTimerId !== null) {
      clearInterval(this.schedulerTimerId);
      this.schedulerTimerId = null;
    }
    this.isPlaying = false;
    return true;
  }

  runLookaheadScheduler() {
    const context = this.audioSystem.audioContext;
    if (!this.isPlaying || !context) return;
    // If the tab slept and the playhead fell far behind, jump to "now"
    // instead of machine-gunning every missed note at once.
    if (this.nextStepTime < context.currentTime - 0.25) {
      this.nextStepTime = context.currentTime + 0.05;
    }
    while (this.nextStepTime < context.currentTime + SCHEDULE_AHEAD_SECONDS) {
      this.scheduleStep(this.currentStep, this.nextStepTime);
      this.currentStep = (this.currentStep + 1) % TOTAL_LOOP_STEPS;
      this.nextStepTime += SECONDS_PER_STEP;
    }
  }

  scheduleStep(step, startTime) {
    const barIndex = Math.floor(step / STEPS_PER_BAR);
    const stepInBar = step % STEPS_PER_BAR;
    const bar = CLOCKMAKERS_MIDNIGHT_PROGRESSION[barIndex];

    // The great clock: one tick per beat, one beat per second.
    if (stepInBar % 4 === 0) {
      this.scheduleClockTickTock(step / 4, startTime);
    }

    // Bowed-bass line: root on beat 1, fifth on beat 3, a walking
    // octave approach on the last beat to pull into the next bar.
    if (stepInBar === 0) {
      this.scheduleDoubleBassNote(bar.bassRoot, startTime, 1.9, 1.0);
      this.scheduleCelloPadChord(bar.padChord, startTime);
      if (bar.bell !== null) this.scheduleDistantBellToll(bar.bell, startTime);
    } else if (stepInBar === 8) {
      this.scheduleDoubleBassNote(bar.bassRoot + 7, startTime, 1.4, 0.72);
    } else if (stepInBar === 12) {
      this.scheduleDoubleBassNote(bar.bassRoot + 12, startTime, 0.9, 0.5);
    }

    // Sparse piano: only the notes written in the progression table.
    for (const [pianoStep, midiNote, velocity] of bar.piano) {
      if (pianoStep === stepInBar) {
        this.scheduleSparsePianoNote(midiNote, startTime, velocity);
      }
    }
  }

  // Double bass, suggested rather than imitated: a sine fundamental for
  // weight, a quiet triangle octave so small speakers still hear pitch,
  // and a breath of low-passed bow noise at the attack.
  scheduleDoubleBassNote(midiNote, startTime, durationSeconds, velocity) {
    const system = this.audioSystem;
    const frequency = midiToFrequency(midiNote);
    system.playTone({
      destination: system.musicBus, type: 'sine', frequency,
      startTime, durationSeconds, peakGain: 0.16 * velocity, attackSeconds: 0.03,
    });
    system.playTone({
      destination: system.musicBus, type: 'triangle', frequency: frequency * 2,
      startTime, durationSeconds: durationSeconds * 0.8,
      peakGain: 0.045 * velocity, attackSeconds: 0.04,
    });
    system.playFilteredNoise({
      destination: system.musicBus, startTime, durationSeconds: 0.18,
      peakGain: 0.012 * velocity, filterType: 'lowpass', frequency: 420, q: 0.6,
    });
  }

  // A piano note in a quiet room: fundamental plus two decaying harmonics
  // and a soft hammer thock. Long decay, low volume — mostly air.
  scheduleSparsePianoNote(midiNote, startTime, velocity) {
    const system = this.audioSystem;
    const frequency = midiToFrequency(midiNote);
    const peak = 0.075 * clamp01(velocity);
    system.playTone({
      destination: system.musicBus, type: 'triangle', frequency,
      startTime, durationSeconds: 2.4, peakGain: peak, attackSeconds: 0.004,
    });
    system.playTone({
      destination: system.musicBus, type: 'sine', frequency: frequency * 2,
      startTime, durationSeconds: 1.4, peakGain: peak * 0.38, attackSeconds: 0.003,
    });
    system.playTone({
      destination: system.musicBus, type: 'sine', frequency: frequency * 3,
      startTime, durationSeconds: 0.7, peakGain: peak * 0.14, attackSeconds: 0.002,
    });
    system.playFilteredNoise({
      destination: system.musicBus, startTime, durationSeconds: 0.035,
      peakGain: peak * 0.35, filterType: 'bandpass', frequency: frequency * 4, q: 1.1,
    });
  }

  // Barely-there string pad under each bar: detuned sines, slow attack,
  // so the harmony is felt more than heard.
  scheduleCelloPadChord(midiNotes, startTime) {
    const system = this.audioSystem;
    for (const midiNote of midiNotes) {
      const frequency = midiToFrequency(midiNote);
      for (const detuneCents of [-5, 5]) {
        system.playTone({
          destination: system.musicBus, type: 'sine', frequency,
          detuneCents, startTime, durationSeconds: 4.1,
          peakGain: 0.0075, attackSeconds: 0.9,
        });
      }
    }
  }

  // Tick, tock: alternating pitch and brightness, like a real escapement.
  // Quiet enough to sit under thought, present enough to count seconds by.
  scheduleClockTickTock(beatIndex, startTime) {
    const system = this.audioSystem;
    const isTick = Math.floor(beatIndex) % 2 === 0;
    system.playFilteredNoise({
      destination: system.musicBus, startTime, durationSeconds: 0.03,
      peakGain: isTick ? 0.030 : 0.024,
      filterType: 'highpass', frequency: isTick ? 3200 : 2400, q: 0.7,
    });
    system.playTone({
      destination: system.musicBus, type: 'sine',
      frequency: isTick ? 2150 : 1720,
      startTime, durationSeconds: 0.045, peakGain: 0.010, attackSeconds: 0.001,
    });
  }

  // A tower bell somewhere beyond the vault walls, twice per loop.
  // Inharmonic partials through a low-pass filter sell the distance.
  scheduleDistantBellToll(midiNote, startTime) {
    this.audioSystem.playBellStrike({
      destination: this.audioSystem.musicBus,
      fundamental: midiToFrequency(midiNote),
      startTime, peakGain: 0.05, durationSeconds: 5.5, muffleHz: 1400,
    });
  }
}

// ---------------------------------------------------------------------------
// 4. EscapeRoomAudioSystem — context, buses, mute, and every sound effect.
// ---------------------------------------------------------------------------

class EscapeRoomAudioSystem {
  constructor() {
    this.audioContext = null;
    this.masterGain = null;
    this.musicBus = null;
    this.sfxBus = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.musicWanted = false; // startMusic() may precede the unlock gesture
    this.musicBox = new ClockworkMusicBox(this);
    this.keypadPressCount = 0;
    this.dialDetentCount = 0;

    // One synthesizer per contract name. Arrow functions keep `this`
    // bound so the dispatch table can be handed around safely.
    this.sfxSynthesizers = {
      click: (t) => this.synthesizeUiClick(t),
      pickup: (t) => this.synthesizePickupSparkle(t),
      unlock: (t) => this.synthesizePadlockUnlock(t),
      error: (t) => this.synthesizeSafeErrorBuzz(t),
      keypad: (t) => this.synthesizeSafeKeypadBeep(t),
      dial: (t) => this.synthesizeDialDetentClick(t),
      gear: (t) => this.synthesizeGearRatchetEngage(t),
      door: (t) => this.synthesizeVaultDoorOpening(t),
      win: (t) => this.synthesizeVictoryBellArpeggio(t),
      hint: (t) => this.synthesizeHintMusicBoxChime(t),
      drawer: (t) => this.synthesizeWoodenDrawerSlide(t),
      chain: (t) => this.synthesizeChainRattle(t, 1),
    };
  }

  // -- Context lifecycle ----------------------------------------------------

  ensureAudioContext() {
    if (this.audioContext) return this.audioContext;
    const AudioContextConstructor =
      globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioContextConstructor) return null;
    try {
      this.audioContext = new AudioContextConstructor();
    } catch (error) {
      this.audioContext = null;
      return null;
    }
    this.buildMasterSignalChain();
    this.noiseBuffer = createSynthesizedNoiseBuffer(this.audioContext);
    return this.audioContext;
  }

  // music bus + sfx bus -> master gain (mute lives here) -> gentle
  // compressor -> speakers. The compressor keeps a door slam and a bell
  // arpeggio from ever clipping over the quiet score.
  buildMasterSignalChain() {
    const context = this.audioContext;
    const compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -18;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.24;
    compressor.connect(context.destination);

    this.masterGain = context.createGain();
    this.masterGain.gain.value = this.muted ? 0 : MASTER_VOLUME;
    this.masterGain.connect(compressor);

    this.musicBus = context.createGain();
    this.musicBus.gain.value = MUSIC_BUS_VOLUME;
    this.musicBus.connect(this.masterGain);

    this.sfxBus = context.createGain();
    this.sfxBus.gain.value = SFX_BUS_VOLUME;
    this.sfxBus.connect(this.masterGain);
  }

  async resume() {
    const context = this.ensureAudioContext();
    if (!context) return false;
    if (context.state !== 'running') {
      try {
        await context.resume();
      } catch (error) {
        return false; // still locked; a later gesture will retry
      }
    }
    if (context.state === 'running' && this.musicWanted) {
      this.musicBox.start();
    }
    return context.state === 'running';
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.audioContext && this.masterGain) {
      const now = this.audioContext.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      // Short ramp instead of a hard cut, so muting never clicks.
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : MASTER_VOLUME, now, 0.03,
      );
    }
    return this.muted;
  }

  startMusic() {
    this.musicWanted = true;
    const context = this.ensureAudioContext();
    if (!context) return false;
    if (context.state === 'running') return this.musicBox.start() || this.musicBox.isPlaying;
    // Not unlocked yet: remember the wish, resume() will start the box.
    this.resume();
    return true;
  }

  stopMusic() {
    this.musicWanted = false;
    return this.musicBox.stop();
  }

  sfx(name) {
    const synthesize = this.sfxSynthesizers[name];
    if (!synthesize) return false; // unknown names are silently ignored
    const context = this.ensureAudioContext();
    if (!context) return false;
    if (context.state === 'running') {
      synthesize(context.currentTime + 0.001);
      return true;
    }
    // The click that unlocks audio usually wants its own sound too.
    // Wait for the unlock, but drop the effect if it arrives stale
    // (e.g. queued long before the first real user gesture).
    const requestedAt = Date.now();
    this.resume().then((unlocked) => {
      if (unlocked && Date.now() - requestedAt < 700) {
        synthesize(this.audioContext.currentTime + 0.001);
      }
    });
    return true;
  }

  // -- Synthesis primitives ---------------------------------------------------

  // One oscillator through an optional filter and a percussive envelope.
  // `frequencyEnd` glides pitch (springs, creaks, falling booms).
  playTone(options) {
    const context = this.audioContext;
    if (!context) return null;
    const {
      destination = this.sfxBus, type = 'sine', frequency,
      frequencyEnd = null, detuneCents = 0, startTime,
      durationSeconds, peakGain, attackSeconds = 0.005,
      filterType = null, filterFrequency = null, filterQ = 0.8,
    } = options;

    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(Math.max(frequency, 1), startTime);
    if (frequencyEnd !== null) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(frequencyEnd, 1), startTime + durationSeconds,
      );
    }
    oscillator.detune.value = detuneCents;

    const gainNode = context.createGain();
    applyPercussiveEnvelope(gainNode, startTime, peakGain, attackSeconds, durationSeconds);

    let head = oscillator;
    if (filterType) {
      const filter = context.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = filterFrequency || frequency;
      filter.Q.value = filterQ;
      oscillator.connect(filter);
      head = filter;
    }
    head.connect(gainNode);
    gainNode.connect(destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + durationSeconds + 0.05);
    return oscillator;
  }

  // The shared noise buffer through one filter. Sweeping the filter
  // frequency turns the same noise into scrapes, slides and whooshes.
  playFilteredNoise(options) {
    const context = this.audioContext;
    if (!context || !this.noiseBuffer) return null;
    const {
      destination = this.sfxBus, startTime, durationSeconds, peakGain,
      attackSeconds = 0.004, filterType = 'bandpass', frequency = 1200,
      frequencyEnd = null, q = 1, playbackRate = 1,
    } = options;

    const source = context.createBufferSource();
    source.buffer = this.noiseBuffer;
    source.loop = true;
    source.playbackRate.value = playbackRate;

    const filter = context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(Math.max(frequency, 20), startTime);
    if (frequencyEnd !== null) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(frequencyEnd, 20), startTime + durationSeconds,
      );
    }
    filter.Q.value = q;

    const gainNode = context.createGain();
    applyPercussiveEnvelope(gainNode, startTime, peakGain, attackSeconds, durationSeconds);

    source.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(destination);
    // Start at a pseudo-random offset so repeated rattles never sound
    // like the identical sample looped.
    const offset = (startTime * 7.13) % (this.noiseBuffer.duration - 0.1);
    source.start(startTime, Math.max(offset, 0));
    source.stop(startTime + durationSeconds + 0.05);
    return source;
  }

  // Struck metal: a stack of inharmonic partials (ratios no piano would
  // use), each decaying faster than the one below. This one primitive is
  // padlocks, chain links, gear teeth and key glints, tuned by size.
  playMetallicStrike(options) {
    const {
      destination = this.sfxBus, fundamental, startTime,
      peakGain, durationSeconds,
    } = options;
    const partials = [
      [1.0, 1.0], [2.76, 0.55], [5.40, 0.28], [8.93, 0.13],
    ];
    for (const [ratio, level] of partials) {
      this.playTone({
        destination, type: 'sine', frequency: fundamental * ratio,
        startTime,
        durationSeconds: durationSeconds / (1 + ratio * 0.45),
        peakGain: peakGain * level, attackSeconds: 0.001,
      });
    }
  }

  // A proper bell: hum, prime, tierce and nominal partials, optionally
  // muffled by distance. Used for the tower bell and the victory peal.
  playBellStrike(options) {
    const {
      destination = this.sfxBus, fundamental, startTime,
      peakGain, durationSeconds, muffleHz = null,
    } = options;
    const partials = [
      [0.5, 0.55], [1.0, 1.0], [1.19, 0.42], [1.5, 0.30],
      [2.0, 0.62], [2.74, 0.22], [3.76, 0.12],
    ];
    for (const [ratio, level] of partials) {
      this.playTone({
        destination, type: 'sine', frequency: fundamental * ratio,
        startTime,
        durationSeconds: durationSeconds / (0.7 + ratio * 0.5),
        peakGain: peakGain * level, attackSeconds: 0.002,
        filterType: muffleHz ? 'lowpass' : null,
        filterFrequency: muffleHz,
      });
    }
    // The clapper's first contact.
    this.playFilteredNoise({
      destination, startTime, durationSeconds: 0.03,
      peakGain: peakGain * 0.5, filterType: 'bandpass',
      frequency: fundamental * 6, q: 1.4,
    });
  }

  // A music-box tooth: bright sine, one glassy harmonic, instant decay.
  playMusicBoxNote(midiNote, startTime, peakGain, durationSeconds = 1.1) {
    const frequency = midiToFrequency(midiNote);
    this.playTone({
      type: 'sine', frequency, startTime, durationSeconds,
      peakGain, attackSeconds: 0.001,
    });
    this.playTone({
      type: 'sine', frequency: frequency * 3, startTime,
      durationSeconds: durationSeconds * 0.35,
      peakGain: peakGain * 0.18, attackSeconds: 0.001,
    });
  }

  // -- Sound effects, one synthesizer per contract name -----------------------

  // UI click: a fingernail on brass — short noise snap plus a pitch blip.
  synthesizeUiClick(startTime) {
    this.playFilteredNoise({
      startTime, durationSeconds: 0.025, peakGain: 0.10,
      filterType: 'highpass', frequency: 2600, q: 0.7,
    });
    this.playTone({
      type: 'triangle', frequency: 1560, frequencyEnd: 1180,
      startTime, durationSeconds: 0.05, peakGain: 0.055, attackSeconds: 0.001,
    });
  }

  // Picking up a key or gear: three rising music-box sparkles and a
  // faint shimmer, like light catching polished brass.
  synthesizePickupSparkle(startTime) {
    const notes = [76, 81, 88]; // E5, A5, E6
    notes.forEach((midiNote, index) => {
      this.playMusicBoxNote(midiNote, startTime + index * 0.055, 0.075, 0.9);
    });
    this.playFilteredNoise({
      startTime, durationSeconds: 0.22, peakGain: 0.016, attackSeconds: 0.03,
      filterType: 'highpass', frequency: 6000, q: 0.6,
    });
  }

  // The padlock's shackle springing free: a hard metallic clack with a
  // springy pitch chirp underneath. Reused inside the unlock sequence.
  synthesizePadlockClick(startTime, intensity = 1) {
    this.playMetallicStrike({
      fundamental: 740, startTime,
      peakGain: 0.16 * intensity, durationSeconds: 0.42,
    });
    this.playFilteredNoise({
      startTime, durationSeconds: 0.03, peakGain: 0.12 * intensity,
      filterType: 'bandpass', frequency: 3400, q: 1.6,
    });
    this.playTone({
      type: 'sine', frequency: 300, frequencyEnd: 540,
      startTime: startTime + 0.01, durationSeconds: 0.09,
      peakGain: 0.045 * intensity, attackSeconds: 0.002,
    });
  }

  // Full unlock story: key scrapes into the keyway, tumblers click,
  // then the shackle pops and the body thunks against the hasp.
  synthesizePadlockUnlock(startTime) {
    this.playFilteredNoise({
      startTime, durationSeconds: 0.13, peakGain: 0.07, attackSeconds: 0.02,
      filterType: 'bandpass', frequency: 900, frequencyEnd: 2600, q: 2.4,
    });
    this.synthesizePadlockClick(startTime + 0.11, 0.45); // tumbler one
    this.synthesizePadlockClick(startTime + 0.19, 0.6); // tumbler two
    this.synthesizePadlockClick(startTime + 0.29, 1.15); // shackle free
    this.playTone({
      type: 'sine', frequency: 150, frequencyEnd: 92,
      startTime: startTime + 0.31, durationSeconds: 0.16,
      peakGain: 0.11, attackSeconds: 0.002,
    });
  }

  // Wrong safe code: two flat, dissonant buzzer pulses. Deliberately
  // ugly next to everything else in the room — that is the point.
  synthesizeSafeErrorBuzz(startTime) {
    for (const offset of [0, 0.19]) {
      for (const frequency of [155, 164]) {
        this.playTone({
          type: 'square', frequency, startTime: startTime + offset,
          durationSeconds: 0.15, peakGain: 0.038, attackSeconds: 0.004,
          filterType: 'lowpass', filterFrequency: 1100, filterQ: 0.8,
        });
      }
      this.playTone({
        type: 'sine', frequency: 78, startTime: startTime + offset,
        durationSeconds: 0.15, peakGain: 0.05, attackSeconds: 0.004,
      });
    }
  }

  // Safe keypad: a real dual-tone beep, cycling pairs per press, with
  // the rubber key's soft thock underneath.
  synthesizeSafeKeypadBeep(startTime) {
    const pair = SAFE_KEYPAD_DTMF_PAIRS[
      this.keypadPressCount % SAFE_KEYPAD_DTMF_PAIRS.length
    ];
    this.keypadPressCount += 1;
    for (const frequency of pair) {
      this.playTone({
        type: 'sine', frequency, startTime, durationSeconds: 0.10,
        peakGain: 0.042, attackSeconds: 0.003,
      });
    }
    this.playFilteredNoise({
      startTime, durationSeconds: 0.02, peakGain: 0.035,
      filterType: 'lowpass', frequency: 900, q: 0.7,
    });
  }

  // One detent of the great dial: a pawl snapping over a gear tooth.
  // Pitch climbs slightly with each step, then wraps, so turning the
  // dial feels like travelling around a circle.
  synthesizeDialDetentClick(startTime) {
    const stepInCircle = this.dialDetentCount % 12;
    this.dialDetentCount += 1;
    const fundamental = 920 + stepInCircle * 45;
    for (let microClick = 0; microClick < 3; microClick += 1) {
      this.playFilteredNoise({
        startTime: startTime + microClick * 0.016,
        durationSeconds: 0.018, peakGain: 0.075 - microClick * 0.018,
        filterType: 'bandpass', frequency: 2800 + microClick * 500, q: 2.2,
      });
    }
    this.playMetallicStrike({
      fundamental, startTime: startTime + 0.008,
      peakGain: 0.07, durationSeconds: 0.22,
    });
  }

  // The brass gear seating into the clockwork: a ratchet run that
  // accelerates as the teeth mesh, a rising mechanical whir, and a
  // final solid clunk as the gear drops home.
  synthesizeGearRatchetEngage(startTime) {
    let clickTime = startTime;
    let interval = 0.078;
    for (let tooth = 0; tooth < 8; tooth += 1) {
      this.playFilteredNoise({
        startTime: clickTime, durationSeconds: 0.02,
        peakGain: 0.06 + tooth * 0.008,
        filterType: 'bandpass', frequency: 1900 + tooth * 160, q: 2.6,
      });
      this.playMetallicStrike({
        fundamental: 620 + tooth * 55, startTime: clickTime,
        peakGain: 0.045, durationSeconds: 0.14,
      });
      clickTime += interval;
      interval *= 0.86; // teeth mesh faster and faster
    }
    this.playFilteredNoise({
      startTime, durationSeconds: 0.62, peakGain: 0.035, attackSeconds: 0.08,
      filterType: 'bandpass', frequency: 320, frequencyEnd: 980, q: 3.2,
    });
    this.playTone({
      type: 'sine', frequency: 185, frequencyEnd: 110,
      startTime: clickTime + 0.02, durationSeconds: 0.2,
      peakGain: 0.14, attackSeconds: 0.002,
    });
    this.playMetallicStrike({
      fundamental: 520, startTime: clickTime + 0.02,
      peakGain: 0.10, durationSeconds: 0.4,
    });
  }

  // The vault door: latch, a long iron creak over a low rumble, the
  // chain dragging, then the deep boom of the door meeting its stop.
  synthesizeVaultDoorOpening(startTime) {
    this.synthesizePadlockClick(startTime, 0.8);
    this.playFilteredNoise({
      startTime: startTime + 0.08, durationSeconds: 1.25,
      peakGain: 0.085, attackSeconds: 0.25,
      filterType: 'lowpass', frequency: 190, frequencyEnd: 120, q: 0.7,
    });
    // Two creaking harmonics sliding down, like stressed hinges.
    this.playTone({
      type: 'sawtooth', frequency: 96, frequencyEnd: 64,
      startTime: startTime + 0.12, durationSeconds: 1.05,
      peakGain: 0.026, attackSeconds: 0.18,
      filterType: 'bandpass', filterFrequency: 430, filterQ: 7,
    });
    this.playTone({
      type: 'sawtooth', frequency: 147, frequencyEnd: 98,
      startTime: startTime + 0.30, durationSeconds: 0.85,
      peakGain: 0.018, attackSeconds: 0.16,
      filterType: 'bandpass', filterFrequency: 640, filterQ: 8,
    });
    this.synthesizeChainRattle(startTime + 0.22, 0.55);
    this.playTone({
      type: 'sine', frequency: 58, frequencyEnd: 37,
      startTime: startTime + 1.22, durationSeconds: 1.0,
      peakGain: 0.20, attackSeconds: 0.004,
    });
    this.playMetallicStrike({
      fundamental: 392, startTime: startTime + 1.22,
      peakGain: 0.07, durationSeconds: 0.7,
    });
  }

  // Escape: a peal of bells climbing A major (the Picardy third — dawn
  // after the minor-key night), over one deep final toll.
  synthesizeVictoryBellArpeggio(startTime) {
    const pealNotes = [69, 73, 76, 81, 88]; // A4 C#5 E5 A5 E6
    pealNotes.forEach((midiNote, index) => {
      this.playBellStrike({
        fundamental: midiToFrequency(midiNote),
        startTime: startTime + index * 0.17,
        peakGain: 0.085 + index * 0.012, durationSeconds: 2.6,
      });
    });
    this.playBellStrike({
      fundamental: midiToFrequency(57), // A3, the vault door's own bell
      startTime: startTime + 0.88, peakGain: 0.11, durationSeconds: 4.2,
    });
    this.playFilteredNoise({
      startTime: startTime + 0.5, durationSeconds: 1.4,
      peakGain: 0.018, attackSeconds: 0.5,
      filterType: 'highpass', frequency: 7000, q: 0.5,
    });
  }

  // A hint arriving: the music box on the desk, three gentle notes that
  // ask a question instead of giving an order.
  synthesizeHintMusicBoxChime(startTime) {
    const notes = [81, 76, 84]; // A5, E5, C6
    notes.forEach((midiNote, index) => {
      this.playMusicBoxNote(midiNote, startTime + index * 0.14, 0.06, 1.5);
    });
  }

  // The desk drawer: wood sliding on wood (band-passed noise with
  // stick-slip bumps), contents rattling, a soft knock at full travel.
  synthesizeWoodenDrawerSlide(startTime) {
    this.playFilteredNoise({
      startTime, durationSeconds: 0.58, peakGain: 0.075, attackSeconds: 0.05,
      filterType: 'bandpass', frequency: 540, frequencyEnd: 270, q: 1.15,
      playbackRate: 0.7,
    });
    for (let bump = 0; bump < 3; bump += 1) {
      this.playFilteredNoise({
        startTime: startTime + 0.10 + bump * 0.15,
        durationSeconds: 0.06, peakGain: 0.045,
        filterType: 'bandpass', frequency: 380 - bump * 40, q: 2.0,
        playbackRate: 0.6,
      });
    }
    // Screwdriver and note shifting inside.
    this.playMetallicStrike({
      fundamental: 1480, startTime: startTime + 0.34,
      peakGain: 0.028, durationSeconds: 0.18,
    });
    this.playMetallicStrike({
      fundamental: 1960, startTime: startTime + 0.44,
      peakGain: 0.022, durationSeconds: 0.15,
    });
    this.playTone({
      type: 'sine', frequency: 168, frequencyEnd: 94,
      startTime: startTime + 0.58, durationSeconds: 0.14,
      peakGain: 0.13, attackSeconds: 0.002,
    });
  }

  // Chain: a dozen steel links, each a short band-passed noise burst at
  // its own pitch, some with a metallic ping, decaying as the chain
  // settles. Seeded randomness keeps the rattle identical every time.
  synthesizeChainRattle(startTime, intensity = 1) {
    const random = createSeededRandom(0xC4A17);
    this.playMetallicStrike({
      fundamental: 660, startTime,
      peakGain: 0.10 * intensity, durationSeconds: 0.35,
    });
    const linkCount = 14;
    for (let link = 0; link < linkCount; link += 1) {
      const linkTime = startTime + 0.03 + link * 0.042 + random() * 0.02;
      const decay = 1 - link / (linkCount + 3);
      this.playFilteredNoise({
        startTime: linkTime, durationSeconds: 0.045,
        peakGain: 0.085 * intensity * decay,
        filterType: 'bandpass',
        frequency: 1800 + random() * 2400, q: 5.5,
        playbackRate: 0.9 + random() * 0.5,
      });
      if (link % 3 === 0) {
        this.playMetallicStrike({
          fundamental: 1150 + random() * 1250, startTime: linkTime,
          peakGain: 0.035 * intensity * decay, durationSeconds: 0.2,
        });
      }
    }
    this.playTone({
      type: 'sine', frequency: 132, frequencyEnd: 84,
      startTime: startTime + 0.68, durationSeconds: 0.16,
      peakGain: 0.07 * intensity, attackSeconds: 0.002,
    });
  }
}

// ---------------------------------------------------------------------------
// 5. Public facade — exactly the contract surface, nothing more.
//    `muted` is a live getter, so UI code can read it every frame.
// ---------------------------------------------------------------------------

export function createAudio() {
  const system = new EscapeRoomAudioSystem();
  return {
    resume: () => system.resume(),
    toggleMute: () => system.toggleMute(),
    get muted() {
      return system.muted;
    },
    sfx: (name) => system.sfx(name),
    startMusic: () => system.startMusic(),
    stopMusic: () => system.stopMusic(),
  };
}
