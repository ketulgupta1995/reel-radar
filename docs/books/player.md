# Books: player and voices

- **Player** (`lib/books/player.ts`, `lib/books/usePlayer.ts`): sentence-at-a-time, read by Phonon on the device (the phone's speechSynthesis voice was removed on 2026-12-20 at the owner's request).
  The model is Phonon 31M from Hugging Face or the model files picked in Voice settings (`books-voice-v1` = `{model: "31m" | "own", voice, dialogue, rate}`; "own" falls back to 31M while no files are stored; an old saved `voiceURI` is ignored; a copy without `dialogue` gets Hugh, `null` = same voice).
  With a dialogue voice that differs from the narrator's, `lib/books/dialogue.ts` splits each sentence into narration and quoted speech (“curly”, "straight", ‘single’ with an apostrophe rule: a ’ followed by a letter never closes; quote marks are not spoken; pieces without letters are dropped) and `quoteStarts` carries an open speech into the next sentences, giving up after 4 sentences without a quote mark; speech is read in the dialogue voice, the sentence is still highlighted as one.
  Each piece (then `chunkSentence`, 1,000 characters) becomes a WAV clip from `loadPhonon(...).make()`, played by one `<audio>` element (works with the screen locked; speed is `playbackRate`, which keeps the pitch, and applies at once); clips for the current sentence and `AHEAD` (3) more are made while one plays, kept by chapter, index, piece, model, voice and dialogue voice, and dropped once behind or from another chapter.
  Links, note numbers and citations are left out of the spoken text (`withoutClutter`, before the sayings; `skipClutter` in `books-voice-v1`, on unless switched off); a sentence with nothing else in it has no pieces and is passed over.
  It must never change the sentences themselves, which places and marks are numbered by.
  The speed is the book's own (`bookRate`, synced) or else the usual one (`rate` in `books-voice-v1`, per device); use `player.rate`, not `prefs.rate`, which is only the usual one.
  Louder voice (`loud` in `books-voice-v1`, off at first) changes the clip's samples just before it plays (`loudness.ts`), not through Web Audio, which can fall silent with the screen locked; recordings are not made louder.
  A voice change applies from the next sentence that wasn't made yet.
  While a clip isn't ready the page shows "Getting the voice ready…" or the download's progress.
  Pause = `audio.pause()`, play repeats the sentence from its kept clip.
  Every played sentence carries a `runId`; an end from an older run is ignored.
  A clip that fails to be made or played is retried twice (`MAX_RETRIES`), then playback pauses with "The voice stopped (…)"; the old stall watchdog and pause-in-background are gone (audio keeps playing in the background).
  A pause or play from outside the page (lock screen, headset or car button, Bluetooth dropping, a call) is followed through the element's `pause`/`play` events: `selfPaused` marks the hook's own pauses, and the pause a clip fires as it ends (`audio.ended`) is ignored; an outside play starts the sentence over.
  So an outside pause queues the place like Pause does, and while playing the book page also calls `commitPosition` every `COMMIT_EVERY_MS` (3 min; about 20 pushes per hour listened).
  The position is saved after every sentence, only once `state.key` matches the loaded chapter.
  `/books/:id` gets the cross-origin isolation headers (multi-threaded wasm), and the library links to books with plain `<a>` so they load fresh with them.
  Tests mock `@/lib/books/neuralVoices` with `fakeNeuralVoices()` from `src/test/bookPlayer.ts` (a fake Phonon whose `voice` records what it makes, can fail or hold the download) and stub `Audio` with its `FakeAudio`, whose clip a test ends by hand (see `app/books/[id]/page.test.tsx`; the listening helpers are in `page.listen.test.tsx`).
- **Phonon package and model files** (`lib/books/voiceTest.ts`, `lib/books/neuralVoices.ts`; the `/books/voice-test` page was removed on 2026-12-21, its "Pick model files" and "Delete downloaded voices" moved to the book page's Voice settings (`ModelFiles` in `Settings.tsx`; picking calls `forgetOwnModel` and `usePlayer().reloadOwn`)).
  It runs Phonon (Gradium's on-device TTS, package `phonon-tts` 0.10.0) in the browser for the player.
  Kokoro and Piper were tried first and removed (Kokoro ran at 0.2-0.3× on the owner's phone);
  Delete downloaded voices still clears their leftovers (Cache Storage `transformers-cache`, the origin file system's `piper` folder) as well as Phonon's (`phonon-tts-v1`) and picked files (`voice-test-files`).
  The package is not an npm dependency: it starts workers from its own address, which a browser only allows from this site, so `proxy.ts` serves `PHONON_PATH` (`/vendor/phonon-tts/`) as a rewrite to `PHONON_CDN` (jsDelivr, pinned), only for a session, only for plain `.js`/`.wasm` names (`PHONON_FILE`, 404 otherwise), and adds `Cross-Origin-Embedder-Policy: credentialless` there, because workers on an isolated page need it and Next's `headers()` doesn't reach a response fetched from another site.
  The library is imported by URL through `new Function("url", "return import(url)")` so the bundler leaves it alone;
  `loadPhonon` takes the importer as its last argument for tests.
  Models: Phonon 31M (Apache 2.0, public, about 65 MB) downloads itself from Hugging Face; the December 2026 13.3M and 6.8M English models are gated (CC BY-NC 4.0, personal use only), so the owner downloads `model.q8.gguf`, `config.json`, `tokenizer.json`, `default-voice.safetensors` and picks them ("Use model files from this phone", `sortModelFiles` matches names loosely); they are kept in Cache Storage `voice-test-files` and passed to Phonon as blob URLs with `cache: false`.
  Voices besides the default come from the public `gradium/phonon-voices` catalogue.
  Books' pages (`/books/:id`, which covers this one and each book) get `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless` (`voiceTestHeaders`), which turn on multi-threaded wasm; the library and the book page link here with plain `<a>` so the page loads fresh with those headers.
  The player (above) uses the same loader and the files picked here.
  Checked in headless Chromium on 2026-12-20 (production build): Phonon 31M at 6.6-7.1× on 3 threads, from the Hub and from picked files.
