# Piano

Pages: `src/app/piano/`. Logic: `src/lib/piano/`. Tests while working: `npm run test:piano`.

## Always

- Only `lib/piano/pianoMidi.ts` touches Web MIDI. Pages use `usePiano()`.
- Time everything with the note event's own time (`performance.now()` clock), and pass `loadLatencyMs()` to any scorer.
- Drill, song and session logic is pure, with time and randomness passed in, so tests are exact.
- Practice screens render in `Stage.tsx`. A refused fullscreen or orientation lock must not break the page.
- Save a finished round once; never mark the settings doc dirty on each answer.
- Imported MIDI files and synced songs are untrusted: only `decodeSong()` turns a stored doc into a `Song`.
- Practice minutes fill the Planner's Piano habit (`pianoPlanner.ts`).
- Real hardware can't be tested here; tests use `src/test/midi.ts` and `src/test/audio.ts`. Say what is left to check by hand.

## Read when the task touches it

- `docs/piano/midi-and-timing.md`: MIDI, the provider, the on-screen keyboard, scheduler, scoring, metronome
- `docs/piano/drills.md`: note, chord, finger, ear and rhythm drills, touch, loops, recording, milestones
- `docs/piano/songs.md`: song format, wait mode, play-along, ladders, MIDI import
- `docs/piano/stage.md`: the stage, today's session, results, Piano's look
- `docs/piano/files.md`: what each file is for
