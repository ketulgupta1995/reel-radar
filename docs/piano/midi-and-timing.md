# Piano: MIDI, provider, keyboard, timing

- **Piano** (`/piano`, plan in `.scratch/piano/`: `spec.md`, UI revamp in `revamp-spec.md`): only `lib/piano/pianoMidi.ts` touches Web MIDI (`navigator.requestMIDIAccess({ sysex: false })`);
  UI reads its snapshot (`unsupported | denied | disconnected | connected`, devices), subscribes with `onNote()` and calls `noteOn`/`noteOff` (on-screen keys, `source: "screen"`) or `play()`.
  Note events carry the device's own `timeStamp` (performance.now clock); use it for timing scores.
  Output goes to the keyboard when connected, otherwise `pianoSynth.ts`.
  `PianoProvider` creates the connection in `useState` and starts it in an effect, so the first render never reads browser state; it also runs `syncPiano()` on open and watches the open keys;
  `setStaged(true)` (a mounted Stage) hides its frame.
  Pages re-read local data with `usePianoSync(reload)` so another device's sessions appear.
  `PianoKeyboard` is the reusable keyboard (`pressed`, `lit`, `fingers`, `low`/`high`, `fill` = keys stretch to the parent's height, `minKey`; scrolls sideways when the range won't fit).
  Tests use `src/test/midi.ts` (`fakeMidi()`: plug, unplug, noteOn/noteOff with timestamps, `sent()`) and `src/test/audio.ts`.
  Real hardware is only checked by hand.
- Timing (`lib/piano/pianoTiming.ts`, all times ms on the `performance.now()` clock, the same as a note event's `time`): `createScheduler({onBeat, clock?})` with `start({bpm, beatsPerBar, countInBars, at?})`, `stop`, `setBpm` (from the next unscheduled beat), `nearest(time)` (nearest non-count-in beat); a 25 ms interval hands out each `Beat` {index, time, bar, beatInBar, accent, countIn} 100 ms ahead and the caller plays it at `beat.time`: `midi.click(accent, at)` sends GM percussion on channel 10 (status 0x99; Hi Wood Block 76 velocity 120 on the accent, Low Wood Block 77 velocity 95 otherwise; one-shots, no note-off) with `at` as the MIDI timestamp, or, with no keyboard, `pianoSynth` schedules a square-wave beep (1600 Hz accent, 1000 Hz) on the audio clock.
  Tests inject `clock: {now, setInterval, clearInterval}`.
  Scoring: `scoreHit(hit, expected | expected[], {windowMs = 100, latencyMs})` gives `{grade: early|on|late|missed, offsetMs (negative = early), expected}`;
  `scoreRun(expected[], hits[], opts)` matches each note to the nearest unused hit within 2.5 x window (else missed) and returns the stray hits as `extra`;
  `offsetStats` gives mean and spread.
  Latency: each device has its own input delay, so `reel-radar-piano-timing.latencyMs` (localStorage, not synced, with the last tempo and bar length) is subtracted from hit times: pass `loadLatencyMs()` as `latencyMs` in any scorer.
  The Metronome's tap-along measures it (average offset of the last 16 hits, "Set from average").
  `useMetronome({onBeat, windowMs})` (inside PianoProvider) is the engine and `BeatDisplay`, `TempoControl`, `StartStop`, `BeatsPerBar`, `CountInToggle`, `TapAlong` are its parts;
  `/piano/metronome` lays them out on a keyboardless Stage (the old `<Metronome>` card is only rendered by its test).
  Fake MIDI records `sent()` and `sentTimes()` (the timestamp of each send); the fake AudioContext records each voice's `hz` and `startAt`.
