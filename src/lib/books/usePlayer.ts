"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { DEFAULT_DIALOGUE, DEFAULT_VOICE, loadVoicePrefs, saveVoicePrefs, VoicePrefs } from "./books";
import { withoutClutter } from "./clutter";
import { quoteStarts, splitDialogue } from "./dialogue";
import { trackListening } from "./listenClock";
import { louder } from "./loudness";
import { loadModelFiles, loadPhonon, Progress } from "./neuralVoices";
import { chunkSentence, initialPlayer, playerReducer } from "./player";
import { withSilence } from "./wavSilence";
import { ModelFiles, PHONON_VOICES } from "./voiceTest";
import { Saying, applySayings, sayingsKey } from "./sayings";

// A sentence whose audio can't be made or played is tried again twice; after that playback stops.
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 500;
// Sentences made ahead of the one playing, so the next one is ready when this one ends.
const AHEAD = 3;

// Reads a chapter aloud one sentence at a time with Phonon, a voice model that runs on this device
// (lib/books/neuralVoices.ts). A sentence is split into narration and quoted speech (lib/books/dialogue.ts) when a
// dialogue voice is chosen, then into pieces (chunkSentence); each piece becomes a WAV clip in its voice, played by one
// <audio> element, which keeps going with the screen locked and changes speed without changing pitch.
// Clips for the next sentences are made while one plays. Pausing stops the clip, and playing again
// starts that sentence over (its clip is kept, so at once).
// onOutsidePause: called when something outside the page paused playing (lock screen, headset, car, Bluetooth).
// dialogueOn: this book's dialogue-voice switch; off reads every sentence in the narrator's voice.
// pauses: the silence to leave after each sentence, in ms (lib/books/paragraphs.ts), added to its last clip.
// sayings: the "say it like" words for this book, applied to the text before it is made into audio.
// ownRate: the speed chosen for this book; without one, the usual speed (prefs.rate).
export function usePlayer(sentences: string[], onOutsidePause?: () => void, dialogueOn = true, sayings: Saying[] = [], pauses: number[] = [], ownRate?: number) {
  const [state, dispatch] = useReducer(playerReducer, undefined, initialPlayer);
  const [supported, setSupported] = useState(true);
  const [error, setError] = useState("");
  const [prefs, setPrefs] = useState<VoicePrefs>({ model: "31m", voice: DEFAULT_VOICE, dialogue: DEFAULT_DIALOGUE, rate: 1, skipClutter: true, loud: false });
  const rate = ownRate ?? prefs.rate;
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const [own, setOwn] = useState<ModelFiles<Blob> | null>(null); // model files picked on this phone
  const [loading, setLoading] = useState<Progress | null>(null); // while the model downloads
  const [waiting, setWaiting] = useState(false); // playing, but this sentence's clip isn't made yet
  const stateRef = useRef(state);
  const sentencesRef = useRef(sentences);
  const prefsRef = useRef(prefs);
  const ownRef = useRef(own);
  const failures = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const dialogueOnRef = useRef(dialogueOn);
  dialogueOnRef.current = dialogueOn;
  const sayingsRef = useRef(sayings);
  sayingsRef.current = sayings;
  const pausesRef = useRef(pauses);
  pausesRef.current = pauses;
  const sayKey = sayingsKey(sayings);
  const sayKeyRef = useRef(sayKey);
  sayKeyRef.current = sayKey;
  const volume = useRef(1); // lowered by the sleep timer's fade; back to full on the next play
  const outside = useRef(onOutsidePause);
  outside.current = onOutsidePause;
  const selfPaused = useRef(false); // the next "pause" event comes from this hook, not from outside
  const urlRef = useRef("");
  const clips = useRef(new Map<string, Promise<Blob>>());
  // Whether each sentence starts inside a speech that began in an earlier one.
  const starts = useMemo(() => quoteStarts(sentences), [sentences]);
  const startsRef = useRef(starts);
  startsRef.current = starts;
  stateRef.current = state;
  sentencesRef.current = sentences;
  prefsRef.current = prefs;
  ownRef.current = own;

  // The picked files are used only while they exist; otherwise the 31M model.
  const model = prefs.model === "own" && own ? "own" : "31m";
  const modelRef = useRef(model);
  modelRef.current = model;

  useEffect(() => {
    const ok = typeof WebAssembly === "object" && typeof Audio === "function";
    setSupported(ok);
    setPrefs(loadVoicePrefs());
    void loadModelFiles().then(setOwn);
    if (!ok) return;
    const audio = new Audio();
    audioRef.current = audio;
    const stopClock = trackListening(audio);
    // Something outside the page paused or resumed the clip: the lock screen, a headset or car button,
    // Bluetooth dropping, a call. Follow it, so the place is saved on a pause and Pause/Play stay right.
    // Our own pauses (selfPaused) and the pause every clip fires as it ends are not that.
    const onPause = () => {
      if (selfPaused.current) return void (selfPaused.current = false);
      if (audio.ended || stateRef.current.status !== "playing") return;
      outside.current?.();
      dispatch({ type: "PAUSE" });
    };
    const onPlay = () => {
      if (stateRef.current.status === "playing") return;
      selfPaused.current = true;
      audio.pause(); // the sentence starts over from its kept clip, as Play does
      failures.current = 0;
      dispatch({ type: "PLAY" });
    };
    audio.addEventListener("pause", onPause);
    audio.addEventListener("play", onPlay);
    return () => {
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("play", onPlay);
      stopClock();
      audio.pause();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  // A speed change applies to the sentence being read.
  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
  }, [rate]);

  // The pieces of sentence `index` with the voice for each: narration in the main voice, quoted speech
  // in the dialogue voice (when one is chosen and differs). None when the sentence was only a link or a citation.
  const piecesOf = useCallback((index: number): { text: string; voice: string }[] => {
    const { voice } = prefsRef.current;
    const dialogue = dialogueOnRef.current ? prefsRef.current.dialogue : null;
    const written = sentencesRef.current[index] ?? "";
    const kept = prefsRef.current.skipClutter ? withoutClutter(written) : written;
    if (written && !kept) return [];
    const text = applySayings(kept, sayingsRef.current);
    const parts = dialogue && dialogue !== voice ? splitDialogue(text, startsRef.current[index] ?? null).parts : [];
    const spoken = parts.length ? parts : [{ text, quoted: false }];
    return spoken.flatMap((p) => chunkSentence(p.text).map((t) => ({ text: t, voice: p.quoted ? dialogue! : voice })));
  }, []);

  // The clip for piece `part` of sentence `index` of the loaded chapter, made once and shared.
  const clip = useCallback((index: number, part: number): Promise<Blob> => {
    const { voice: main } = prefsRef.current;
    const dialogue = dialogueOnRef.current ? prefsRef.current.dialogue : null;
    const pieces = piecesOf(index);
    const piece = pieces[part] ?? { text: "", voice: main };
    const pause = part === pieces.length - 1 ? (pausesRef.current[index] ?? 0) : 0;
    const key = `${stateRef.current.key}|${index}|${part}|${modelRef.current}|${main}|${dialogue}|${prefsRef.current.skipClutter}|${sayKeyRef.current}`;
    let made = clips.current.get(key);
    if (!made) {
      const { text, voice } = piece;
      const files = modelRef.current === "own" ? ownRef.current : null;
      made = loadPhonon("cpu", voice, setLoading, files).then((speaker) => {
        setLoading(null);
        return pause ? speaker.make(text).then((blob) => withSilence(blob, pause)) : speaker.make(text);
      });
      made.catch(() => clips.current.delete(key)); // a failed clip is made afresh next time
      clips.current.set(key, made);
    }
    return made;
  }, [piecesOf]);

  // Starts making the rest of this sentence and the next few, and forgets clips from other chapters,
  // voices or sentences already behind.
  const prefetch = useCallback(
    (index: number) => {
      const { key } = stateRef.current;
      for (const k of [...clips.current.keys()]) {
        const [chapter, i] = k.split("|");
        if (chapter !== key || Number(i) < index) clips.current.delete(k);
      }
      const last = Math.min(sentencesRef.current.length - 1, index + AHEAD);
      for (let i = index; i <= last; i++) {
        piecesOf(i).forEach((_, part) => void clip(i, part).catch(() => {}));
      }
    },
    [clip, piecesOf]
  );

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      selfPaused.current = true;
      audio.pause();
    }
    if (state.status !== "playing") return setWaiting(false);

    const { runId, index } = state;
    const parts = piecesOf(index).length;
    if (!parts) return dispatch({ type: "ENDED", runId }); // nothing to say here: on to the next sentence
    const timers: ReturnType<typeof setTimeout>[] = [];
    let stopped = false;
    const current = () => !stopped && stateRef.current.runId === runId;
    let part = 0;

    const fail = (err: unknown) => {
      if (!current()) return;
      if (++failures.current > MAX_RETRIES) {
        failures.current = 0;
        const why = err instanceof Error && err.message ? ` (${err.message})` : "";
        setError(`The voice stopped${why}. Press Play to try again.`);
        setLoading(null);
        setWaiting(false);
        dispatch({ type: "PAUSE" });
      } else {
        timers.push(setTimeout(() => dispatch({ type: "RETRY", runId }), RETRY_DELAY_MS));
      }
    };

    const playPart = async () => {
      try {
        setWaiting(true);
        const made = await clip(index, part);
        const blob = prefsRef.current.loud ? await louder(made) : made; // here, so the button works from the next sentence
        if (!current()) return;
        setWaiting(false);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = URL.createObjectURL(blob);
        audio.src = urlRef.current;
        audio.playbackRate = rateRef.current;
        audio.volume = volume.current;
        audio.onended = () => {
          if (!current()) return;
          if (++part < parts) return void playPart();
          failures.current = 0;
          dispatch({ type: "ENDED", runId });
        };
        audio.onerror = () => fail(new Error("the clip couldn't be played"));
        await audio.play();
      } catch (err) {
        fail(err);
      }
    };
    setError("");
    prefetch(index);
    void playPart();
    return () => {
      stopped = true;
      timers.forEach(clearTimeout);
    };
  }, [state.status, state.runId]); // eslint-disable-line react-hooks/exhaustive-deps

  const play = useCallback(() => {
    failures.current = 0;
    volume.current = 1;
    if (audioRef.current) audioRef.current.volume = 1;
    dispatch({ type: "PLAY" });
  }, []);
  // The sleep timer fades the voice out over its last seconds (0 = silent, 1 = full).
  const setVolume = useCallback((v: number) => {
    volume.current = Math.min(1, Math.max(0, v));
    if (audioRef.current) audioRef.current.volume = volume.current;
  }, []);
  // Says `text` once in the narrator's voice on its own <audio>, without touching the book's place
  // (Voice settings' "Hear it" for a saying).
  const preview = useCallback(async (text: string) => {
    if (typeof Audio !== "function") return;
    const files = modelRef.current === "own" ? ownRef.current : null;
    const speaker = await loadPhonon("cpu", prefsRef.current.voice, setLoading, files);
    setLoading(null);
    const blob = await speaker.make(text);
    const a = new Audio(URL.createObjectURL(blob));
    a.playbackRate = rateRef.current;
    await a.play();
  }, []);
  const pause = useCallback(() => dispatch({ type: "PAUSE" }), []);
  const jump = useCallback((index: number) => dispatch({ type: "JUMP", index }), []);
  const load = useCallback(
    (key: string, index: number, play: boolean) => dispatch({ type: "LOAD", key, count: sentencesRef.current.length, index, play }),
    []
  );
  const choose = useCallback((change: Partial<VoicePrefs>) => {
    const next = { ...prefsRef.current, ...change };
    setPrefs(next);
    saveVoicePrefs(next);
  }, []);

  // After model files are picked or deleted in Voice settings.
  const reloadOwn = useCallback(async () => setOwn(await loadModelFiles()), []);

  return { state, supported, error, loading, waiting: waiting && state.status === "playing", prefs, rate, model, hasOwn: !!own, voices: PHONON_VOICES, choose, play, pause, jump, load, reloadOwn, setVolume, preview };
}
