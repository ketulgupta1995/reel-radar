# Piano: stage, session, results, look

- **Piano stage, session, results** (`.scratch/piano/revamp-spec.md`): every practice screen (drills, rhythm, songs, scales, exercises, free play, metronome) renders in `<Stage>`: `top` (between back button and connection dot), children (middle), `above` (FallingNotes, may be a function of the range), `notes`/`range` (keyboard range from `keyboardRange`), `follow` (notes to keep in view when the keyboard scrolls sideways), keyboard props, `noKeyboard`, `sheet` (the settings sheet: hands, mode, speed, ladder chips, legend, hint delay; the Settings button shows only when there is a sheet), `backHref`/`backLabel`.
  The stage owns fullscreen (requested as it opens; Enter/Exit full screen button; fullscreen is kept across consecutive stages, the old one exits only if no new stage mounted by the next tick; leaving fullscreen doesn't stop anything), the orientation lock (tried only in fullscreen, failures ignored), the wake lock (`useWakeLock(true)` while mounted, so no page needs its own; `useMetronome` also holds one while running) and hides the Piano frame (rail, top row, tab bar).
  `StageProgress` is the session's bar (one segment per step, width = minutes).
  Today's practice: Start (TodayCard, calls `unlockAudio()` in the tap) goes to `/piano/practice?start=1` (the step starts at once, then the flag is cleared); each step runs in `practice/StepRunner.tsx` on its own stage with `autoStart`, `showResults={false}` and `lengthMs = minutes`; drill steps pass the step's `items` filter.
  Song steps use the SongPlayer props `hands`, `mode`, `tempo` (starting values, replacing the saved ladder step), `autoStart`, `onFinish(SongResult)` (fires once per started run, also for Stop; a stopped play-along run is discarded and a stopped wait run with a step played is saved; changing hands or mode mid-run abandons the run without it), `stopRef`; timing rule: after a finished run another run starts until the step's minutes have passed, then the step ends with the last run's card; a **Finish step** button ends it early.
  After a song run the summary replaces the falling notes.
  Back = "Pause practice" (state kept, home shows Resume: step N of 3).
  Finished steps are ordinary drill/song records, so minutes, streak and sync work unchanged.
  `Results` takes cards (`drill` with summary + prevAvgMs, `rhythm`, `song` with a SongResult; tag = small label) and an optional `noteSpeed`, plus `primary`/`secondary` actions; a drill or song opened from the Library ends on the same screen with its own card, and the note-speed keyboard (`todayNoteSpeed`, the note drill since midnight) shows when notes were played.
  Slow keys are named as tomorrow's warm-up.
- **Piano look** (`/piano`): the shared `bf-*` look above.
  Only the keyboard drawings keep the `pn-*` tokens (`pn-ivory` white keys, `pn-ebony` black keys, `pn-brass` the pressed key, `pn-crimson` the felt rail along the top of every keyboard): `PianoKeyboard`, the note-speed keyboard in Results and the home's ten-key minutes meter.
  Lists are hairline-divided rows (the home's Library, songs, scales), not cards.
  Stage: fixed full-screen, 46 px top bar, the middle fills, the keyboard docked at the bottom at full width (landscape first; portrait stacks and the keyboard scrolls at 28 px keys).
  Note-speed keyboard bands: fast `sky-300`, ok ivory, slow `orange-400`, no data `neutral-600`.
  Hand colours (amber, sky), play-along grades and the emerald drill target keep their meaning.
  Drill unlock groups render a visual two-column row plus one `sr-only` "Open: C D E" line that tests and screen readers read.
