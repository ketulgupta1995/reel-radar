# piano: files

What each file is for, where its name doesn't say it. Not a full list: use CodeGraph to find code.

## Pages (`src/app/piano/`)

Piano: layout.tsx (fonts, `.bf` always dark) wraps every page in PianoProvider (the shared AppFrame with the tabs Today, Songs (also scales), Play, Log and the keyboard's connection dot, hidden while a Stage is mounted; one shared MIDI connection; usePiano()),
page.tsx the home (Today's practice card + minutes meter + streak + Library),
Stage.tsx the full-screen layout every practice screen renders in (StageProgress = the session bar),
practice/ today's session (page.tsx runner, TodayCard.tsx plan + Swap + Start/Resume + useTodaySession, StepRunner.tsx one step on its own stage),
Results.tsx the results screen (one card per step + the note-speed keyboard),
play/ the free keyboard,
metronome/ the metronome on the stage (Metronome.tsx: useMetronome hook + parts),
rhythm/ the rhythm page (RhythmRunner.tsx is the drill's round UI),
songs/ the song list (with a Coordination section for the exercises),
songs/[id] the player (SongPlayer.tsx wait and play-along modes with the ladders, on the stage; bar loops (LoopPicker, "Practise bar N"), the chord line of melody + chords songs, record and "Hear your run", evenness of touch in scale mode; `scale` prop = scale mode: R hand first, both hands locked until a one-hand play-along run >= 90%, no ladder list, evenness in the summary, logs drill "scales"; usePlayAlong.ts the play-along run driver, FallingNotes.tsx),
scales/ the scale list (unlock order) and scales/[id] (the player in scale mode),
notes/ chords/ fingers/ ear/ the note,
chord,
five-finger and ear-training drills,
log/ the practice log (today's minutes, streak, the Planner habit card (PlannerLink.tsx), last 14 days, weekly trends, manual entries),
DrillRunner.tsx the round UI for any DrillDef,
KeyboardStatus.tsx the connection messages

## Logic (`src/lib/piano/`)

- **pianoPlanner.ts**: Piano's practice minutes as a Planner habit: linkPianoHabit (habit → min + daily target, `from: "piano"`, backfills every past day), unlinkPianoHabit, sendPianoDay/queuePianoDay (a day's total after each record saved or deleted, via pianoData's `onSessionChange`, which PianoProvider registers) ("use client")
- **pianoMidi.ts**: Piano's one Web MIDI module: connection state, devices, note events, play(); noteName() ("use client" code, no React)
- **pianoSynth.ts**: Web Audio fallback synth for Piano (notes and the click); one shared AudioContext, `unlockAudio()` creates and resumes it inside a tap (Start practice)
- **pianoTiming.ts**: Piano's pure timing engine: beatAt, createScheduler (lookahead), scoreHit, scoreRun, offsetStats; shared by the metronome and later rhythm, play-along and scales
- **pianoTimingSettings.ts**: per-device metronome settings in localStorage `reel-radar-piano-timing` {bpm, beatsPerBar, latencyMs}; loadLatencyMs()
- **pianoDrill.ts**: Piano's pure drill engine: DrillDef (items, groupNames, label, judge, hint; optional sound/prompt/leadMs/hintAfterMs for ear training, fingerOf for touch), DrillRound (weighted pick, `peek()` next item, `previous` item + time, `lengthMs`, `items` filter, slow limit, unlock, finish -> SessionRecord + Summary), recordAvgMs, lastRoundAvgMs; time and rng injected
- **pianoNoteDrill.ts**: the note drill's DrillDef (groups C D E / F G / A B / sharps)
- **pianoChordDrill.ts**: the chord drill's DrillDef + pure chord tables (chordPcs, chordShape, judgeChord)
- **pianoFingerDrill.ts**: the five-finger drill's DrillDef + POSITIONS table (fingerKey, positionFingers)
- **pianoEarDrill.ts**: the ear drill's DrillDef (id "ear"): C-position notes after a reference C, 3-note phrases, major or minor; earSound, earLeadMs, judgeEar
- **pianoTouch.ts**: Evenness of touch (pure): touchStats(samples {finger, velocity}) -> evenness 0-100 (1 - spread/mean), per-finger means, weak/strong finger; touchLine
- **pianoLoop.ts**: Bar loops: barCount, clampRange, sliceSong (bars from..to, as pianoSongPlay.barOf counts them), the loop ladder (loopAfterPlay +5 BPM, loopAfterWait +10% speed), per-device store `reel-radar-piano-loops`
- **pianoRecording.ts**: Record and replay: recorder (note events -> [startMs, pitch, velocity, durMs]), the last run only in localStorage `reel-radar-piano-last-run` (per device, not synced)
- **pianoMilestones.ts**: Milestones (pure): MILESTONES (8), metNow(records, settings, now), newlyMet; earned ones are kept in piano-settings `milestones`
- **pianoRhythm.ts**: Piano's pure rhythm round: PATTERNS (one bar on an eighth grid, 5 unlock groups), patternOnsets, RhythmRound (weighted pick, score via scoreRun, unlock, window narrowing, finish -> DrillRecord "rhythm")
- **pianoLog.ts**: Piano's practice log maths (pure): msByDay, streak (days of >= 10 min, local days), lastDays, weeklyTrend
- **pianoKeyboardRange.ts**: The stage keyboard's range (pure): keyboardRange(notes, {width, landscape}) pads to whole octaves, at least C3-C5, clamped to C1-C8; minKey 44 px landscape / 28 portrait, `scrolls` when it won't fit
- **pianoNoteSpeed.ts**: Note-speed view (pure): noteSpeed(stats) -> 12 keys with avgMs and band fast (< 1 s) / ok (1-2 s) / slow (> 2 s or >= 30% missed) / none (no `ms` data) + slow names; todayNoteSpeed(records, now) = the note drill since local midnight
- **pianoSession.ts**: Today's practice planner (pure, deterministic): plan(records, settings, now) -> {steps [warm-up 2 min, weak spot 3, song 5], alternates}; swap(plan, i), canSwap.
  Warm-up: yesterday's slow/missed notes or fingers, else five-finger at the level (not the same work as the weak spot); weak spot: worst error rate over 7 local days (>= 10 attempts) limited to <= 5 weakest items (rhythm and ear only once played); song: the one in progress at its next ladder step, else the next easiest unmastered; review: when no mastered song was played in 7 days, the one unplayed longest (>= 10 days, by its latest "songs" record or progress `at`) takes the song step at full tempo ("Review: <title>"), the song in progress first among the alternates
- **pianoSessionState.ts**: The day's session in localStorage `reel-radar-piano-session-YYYY-MM-DD` (plan with swaps, started, index, finished ids, result cards); loadToday/saveToday (saving removes older days' keys), completeStep, startLabel ("Start practice" / "Resume: step N of 3").
  Per device and per day: not synced, not in DOC_KEY
- **pianoLibrary.ts**: Library rows for the home (pure): libraryRows(records, settings, now) -> level + one-line weak spot per area (weakSpot() over the last 7 days, same statsFrom as the drills; songs use progressLine), lastPlayed
- **pianoData.ts**: Piano's local data: month docs `piano-YYYY-MM` {items: {sessionId: record}} and `piano-settings` {unlocks, slowSteps, updatedAt} in localStorage `reel-radar-<doc>`; synced (registered in `registerDocs`, flushDelay 3 s; `syncPiano()` on open = settings + this + last month, `syncPianoHistory()` pulls every month in `settings.months` once from the log, `usePianoSync(onChange, keys?)` watches keys and re-reads pages on `SYNC_EVENT`).
  A record is a drill round (`kind:"drill"`) or a manual entry (`kind:"manual"`, note, minutes as durationMs), filed under its startedAt's local month.
  Deleting a manual entry removes its key from `items` (no tombstone): merge3 drops an item missing on one side and unchanged from base, so deletes carry across devices.
  Month merge (`mergeMonth`): union by id, newest `updatedAt` wins.
  Settings (`mergeSettings`): unlocks take the max per drill, `slowSteps` last-write-wins per drill by `slowAt` (an old copy without it counts as changed at its `updatedAt`), `songs` {[songId]: {step, tempo, best, mastered?, at}} (song progress, `pianoSongLadder`; `mergeSettings` takes the max of step, tempo and best per song and ORs mastered, so progress never goes back; `saveSongProgress` writes and marks dirty only when a value changed; additive, older copies read as `{}`), `milestones` {[id]: when first reached} is a union keeping the earliest time (`saveMilestones` writes and marks dirty only for a new one; the home calls it), `months` (months that have data, added by `saveSession`) is a union and lets a new device know which month docs to pull;
  `slowAt`/`months` are additive, so older copies read fine.
  `saveSession`/`deleteSession` markDirty their month, `saveDrillSettings` writes and marks the settings only on a real change: never mark dirty per answer.
  Streak and the log read 400 days back
- **pianoSongs.ts**: Piano's song model (pure): Song {id, title, bpm, beatsPerBar, level, key, notes: {start, dur (beats), pitch, hand R|L, finger 1-5, suggested?}, chords?}, parseHand() (compact notation), buildSong(), stepsOf() (notes starting on the same beat = one step), handOf(), songRange(), beatMs(); chord charts: parseChords, chordVoicing, chordNotes, chordAt, chordLabel
- **pianoSongLibrary.ts**: The 26 built-in songs (SONG_DEFS in the notation, SONGS parsed, songById), easiest first; 6 are melody + chords (a `chords` line instead of `lh`)
- **pianoSongLadder.ts**: Song ladders (pure): tempo ladder (startTempo ~60% of bpm in 5s, +5 after >= 90% on time, capped at the song bpm), hands ladder HANDS_LADDER (R wait, L wait, both wait, both play-along), applyRun(song, prev, run, now) -> progress + stepDone/mastered/nextTempo, mergeProgress, progressLine;
  SongProgress {step 0-3, tempo, best %, mastered?, at}
- **pianoSongPlay.ts**: Play-along (pure): beatTime (one-bar count-in first), onsetsFor, scorePlayAlong (each note scored on its own against hits of its key; wrong keys are `extra`), summarize (on-time %, early/late/missed, mean offset, rush/drag bar)
- **pianoScales.ts**: Scales (pure): SCALES (C G F D A major, A natural minor, in unlock order), scaleNotes(scale, hand) (15 notes up and down, standard fingering, `cross` "under"/"over" on the note after a crossing), scaleSong() builds a Song (id `scale-<name>`, quarter notes, both hands an octave apart, 4 bars, 80 BPM; SongNote.cross is optional), scaleUnlocked (a scale opens after the previous one's right hand is done = song progress step >= 1), bothUnlocked (best >= 90)
- **pianoExercises.ts**: The 8 coordination exercises (EXERCISE_DEFS in the song notation, EXERCISES, exerciseById; ids `coord-*`, 8 bars of 4/4 in C, RH in C position); played by the song player at /piano/songs/[id], progress in piano-settings.songs, logged as drill "songs"
- **pianoSongWait.ts**: Wait mode (pure): WaitState, startWait, expectedNotes/autoNotes, press(state, note, held), advance, stepDelayMs, stepsPlayed
