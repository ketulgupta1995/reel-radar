# Piano: drills, rhythm, chords, practice tools

- Drills: a drill is a `DrillDef` (lib/piano/pianoDrill.ts);
  `DrillRound` judges note-ons (`judge` gets the held set, so chords can return `pending`), picks items by weight (error + half the slow rate over the last ~3 months of records and the round so far, floor 0.1, unseen 1, never the same item twice in a row), counts the first answer only (a miss keeps the item until it is played right), and checks unlock and slow-limit tightening over the last 20 first answers (accuracy >= 90% and median under the limit opens the next group; median under the next step, 2 s to 1.5 s to 1 s, tightens; the window restarts after a change).
  Timings use the MIDI event time on the `performance.now()` clock; the saved record uses wall time.
  Rounds with no answers are not saved.
  Round options: `lengthMs` (default `ROUND_MS` 2 min) and `items` (ids; only open items count, fewer than 3 are padded with the weakest other open items, an empty or non-matching list is ignored).
  A filtered round never unlocks groups or moves the slow limit.
  `peek()` returns the next item and the following `next()` makes exactly it current;
  `previous` is the last item answered right and its time (the stage shows both beside the target).
  Per-item `ms` (optional, new records only; `ItemTotals.ms`, `Stats.ms`/`msN`): the SUM of reaction times (ms) of the item's correct first answers, so `msN` = attempts - misses of records that carry `ms`; old records lack it and are never counted into an average (`avg = ms / msN`; absent = "no data").
  Additive, so the sync union merge and older clients are unaffected.
  A new drill is a def plus a page that renders `<DrillRunner def blurb />`; props: `lengthMs`, `items`, `onFinish(summary, record, prevAvgMs)` (after the save; prevAvgMs = `lastRoundAvgMs` of the previous round, null = none), `top`, `autoStart` (skip the start screen), `showResults` (false in a session), `backHref`/`backLabel`.
- Rhythm (`lib/piano/pianoRhythm.ts`, `RhythmRunner.tsx` rendered by `/piano/rhythm`; same `lengthMs`/`onFinish(summary, record)`/`top`/`autoStart`/`showResults` props as DrillRunner): one pattern is not one note-on, so it does not use `DrillRound`;
  `RhythmRound` keeps the same shapes.
  Patterns are 8-char eighth-slot strings (`x` note, `-` held, `.` rest) in 5 groups; the learner hears a 1-bar count-in (scheduler `at`, `countInBars: 1`) then plays 2 bars on any key;
  `round.score(startMs, bpm, hitTimes, loadLatencyMs())` runs `scoreRun`.
  Rate = on-time notes / (expected + stray hits); pass = rate >= 0.75.
  Record (`drill: "rhythm"`): one run = one attempt, `misses` = failed runs, `slow` = 0, `avgMs` = mean absolute offset in ms (the log shows it as "Avg error" in ms).
  Unlock: 5 of the last 6 runs pass.
  The on-time window is `DrillSettings.slowStep` (saved in `slowSteps.rhythm`) indexing 100/80/60 ms, narrowing when the mean rate of the last 6 runs is >= 0.9; both windows restart after a change.
  Tempo (default 70) is component state, not saved.
  The runner guards double scoring with a ref (a tick can fire twice before a re-render).
  A def may add `caption(item)` (small line above the label) and `setup(item, range)` (finger numbers shown on the keyboard all round, before the hint).
- Chords (`lib/piano/pianoChordDrill.ts`): correct when the held pitch classes equal the chord's; only the newly pressed note can be a miss (keys left from the last chord aren't), and stale non-chord keys keep the answer pending until released.
  A def's optional `settle(item, held)` is checked on every note-off, so lifting the last stale key answers the chord (C to Am keeping C and E is the common case).
  Ids are ASCII (`Bb7`), labels use ♭.
  Five-finger (`lib/piano/pianoFingerDrill.ts`): positions are tonic + 0 2 4 5 7;
  RH thumb on tonic at octave 4, LH finger 5 on tonic at octave 3; exact key only; the position's fingers show always, the hint lights only the called key.
- **Piano practice tools**: Ear training (`/piano/ear`, `lib/piano/pianoEarDrill.ts`) is a plain DrillDef that uses the def's optional `sound(item)` ({groups, gapMs, velocity?}: DrillRunner plays it with `midi.play(..., at)` whenever a new item shows, `round.shownAt` changes, and on **Hear again**), `prompt(item)` (shown large instead of the label, and "?" for Next, so the answer stays hidden; the label names it under Last and in the summary), `leadMs(item)` (taken off the reaction time and the hint delay) and `hintAfterMs: Infinity` (hint only after a miss).
  `judge` gets a 4th argument `hits` (note-ons since the item showed or was last missed; DrillRound clears it on a miss), which is how a phrase is answered note by note.
  Evenness of touch (`lib/piano/pianoTouch.ts`): only `source: "keyboard"` note-ons count (screen keys send a fixed velocity);
  DrillRunner collects the velocity of each right answer for defs with `fingerOf` (five-finger) and passes `touch` to the drill card and as `onFinish`'s 4th argument;
  SongPlayer in scale mode maps each key to its finger in the chosen hand(s) and shows a Touch block after a run (`TouchBlock` in Results).
  Bar loops (`lib/piano/pianoLoop.ts`; not offered when `autoStart`, so never in a session): the player runs `sliceSong(song, range)` for wait and play-along, restarts 1.5 s after each finished run until Stop / Stop loop, feeds its own ladder instead of `applyRun` (loop runs are saved as practice but never change song progress), and counts bars in the whole song (`firstBar`), so "Practise bar N" under a rush/drag line opens exactly that bar.
  Melody + chords songs (`SongDef.chords`, `parseChords`): bars like the melody, tokens `Name[:beats]` sharing the bar evenly, `-`/`N.C.` = rest, a chord repeated over a bar line is held; the left hand gets `chordVoicing` (each tone at its lowest pitch from B2: C = C3 E3 G3, F = C3 F3 A3, G = B2 D3 G3; fingers 5 3 1 / 5 3 2 1); a melody that would hit a chord key is written an octave up (the library test checks no key is in both hands at once).
  Record and replay (`lib/piano/pianoRecording.ts`): every run's note events are recorded from its start; the last run is saved per device and **Hear your run** replays it with timers (so Stop replay cancels the rest) through `midi.play`, lighting the keys.
  Milestones (`lib/piano/pianoMilestones.ts`): the home checks `newlyMet` on load, saves new ones, and lists all eight (earned in brass, "New" for those reached this visit).
