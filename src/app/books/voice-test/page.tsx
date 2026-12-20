"use client";

import { useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/AppFrame";
import { deleteModels, loadModelFiles, loadPhonon, Progress, saveModelFiles, Speaker, storageUsed } from "@/lib/neuralVoices";
import { splitSentences } from "@/lib/sentences";
import { useWakeLock } from "@/lib/useWakeLock";
import { GpuInfo, gpuName, judge, ModelFiles, sortModelFiles, PHONON_SETUPS, PHONON_VOICES, PhononDevice, SAMPLE_TEXT, seconds, Timing, Verdict } from "@/lib/voiceTest";

type Run = { label: string; verdict: Verdict };
type GpuAdapter = { info?: { vendor?: string; architecture?: string; description?: string } };
type Status = "idle" | "loading" | "reading" | "done";

const LABEL = "font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45";
const SELECT = "w-full rounded-lg border border-bf-line/60 bg-bf-s2 px-3 py-2 text-sm text-bf-ink";
const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

// A test bench for Phonon, a voice that runs on the phone itself: download it, read a few sentences, and
// see whether it makes speech faster than it is spoken. Nothing here touches the books or their places.
export default function VoiceTestPage() {
  const [phononVoice, setPhononVoice] = useState(PHONON_VOICES[1].id);
  const [phononDevice, setPhononDevice] = useState<PhononDevice>("cpu");
  const [own, setOwn] = useState<ModelFiles<Blob> | null>(null); // model files picked on this phone
  const [useOwn, setUseOwn] = useState(false);
  const [fileNote, setFileNote] = useState("");
  const [text, setText] = useState(SAMPLE_TEXT);
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [rows, setRows] = useState<Timing[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [error, setError] = useState("");
  const [used, setUsed] = useState<number | null>(null);
  const [env, setEnv] = useState({ threads: false, cores: 0 });
  const [gpu, setGpu] = useState<GpuInfo>(null);
  const stopRef = useRef<() => void>(() => {});
  const speakers = useRef(new Map<string, Speaker>());
  useWakeLock(status === "loading" || status === "reading");

  // Browser facts are read after the first render, so it matches the prerendered page.
  useEffect(() => {
    setEnv({ threads: window.crossOriginIsolated === true, cores: navigator.hardwareConcurrency || 0 });
    const webgpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<GpuAdapter | null> } }).gpu;
    void webgpu
      ?.requestAdapter()
      .then((a) => a && setGpu({ name: gpuName(a.info) }))
      .catch(() => {});
    void storageUsed().then(setUsed);
    void loadModelFiles().then((files) => {
      setOwn(files);
      setUseOwn(!!files);
    });
    return () => stopRef.current();
  }, []);

  const label = `${useOwn ? "Your model files" : "Phonon 31M"} · ${PHONON_VOICES.find((v) => v.id === phononVoice)?.label}`;
  const busy = status === "loading" || status === "reading";

  async function start() {
    const sentences = splitSentences(text.trim());
    if (!sentences.length) return;
    // Made inside the tap, so the phone lets it play.
    const ctx = new AudioContext();
    let stopped = false;
    stopRef.current = () => {
      stopped = true;
      void ctx.close().catch(() => {});
    };
    setError("");
    setRows([]);
    setProgress(null);
    try {
      const key = `${useOwn ? "own" : "31m"}:${phononDevice}:${phononVoice}`;
      let speaker = speakers.current.get(key);
      if (!speaker) {
        setStatus("loading");
        speaker = await loadPhonon(phononDevice, phononVoice, setProgress, useOwn ? own : null);
        speakers.current.set(key, speaker);
      }
      if (stopped) return;
      setStatus("reading");
      const done: Timing[] = [];
      let nextAt = 0;
      for (const sentence of sentences) {
        const t0 = performance.now();
        const blob = await speaker.make(sentence);
        const makeMs = performance.now() - t0;
        if (stopped) return;
        const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
        const now = ctx.currentTime;
        const waitMs = done.length ? Math.max(0, now - nextAt) * 1000 : makeMs;
        const at = Math.max(now, nextAt);
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(ctx.destination);
        source.start(at);
        nextAt = at + buffer.duration;
        done.push({ text: sentence, makeMs, audioMs: buffer.duration * 1000, waitMs });
        setRows([...done]);
      }
      const verdict = judge(done);
      if (verdict) setRuns((r) => [{ label: `${label} · ${speaker.info}`, verdict }, ...r]);
      setStatus("done");
      void storageUsed().then(setUsed);
    } catch (err) {
      if (stopped) return;
      setError(`That voice didn't work here: ${err instanceof Error ? err.message : String(err)}`);
      setStatus("idle");
      void ctx.close().catch(() => {});
    }
  }

  function stop() {
    stopRef.current();
    setStatus("idle");
  }

  function phoneVoice() {
    if (!("speechSynthesis" in window)) return setError("This browser has no speech engine.");
    speechSynthesis.cancel();
    splitSentences(text.trim()).forEach((s) => speechSynthesis.speak(new SpeechSynthesisUtterance(s)));
  }

  async function pickFiles(list: FileList | null) {
    const sorted = sortModelFiles(Array.from(list ?? []));
    if (!sorted.files) return setFileNote(`Still needed: ${sorted.missing.join(", ")}. Pick all the files together.`);
    await saveModelFiles(sorted.files);
    for (const key of [...speakers.current.keys()]) if (key.startsWith("own:")) speakers.current.delete(key);
    setOwn(sorted.files);
    setUseOwn(true);
    setFileNote(`Saved on this phone: ${mb(sorted.files.weights.size)} model${sorted.files.voice ? " and its voice" : ""}.`);
    setUsed(await storageUsed());
  }

  async function clearModels() {
    await deleteModels();
    speakers.current.clear();
    setOwn(null);
    setUseOwn(false);
    setFileNote("");
    setUsed(await storageUsed());
  }

  const verdict = status === "done" ? judge(rows) : null;

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 pb-10 pt-3 lg:px-8 lg:pt-7">
      <BackLink href="/books">Library</BackLink>
      <div className="space-y-2">
        <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Voice test</h1>
        <p className="text-sm text-bf-ink/70">
          Try Phonon, a natural voice that runs on this phone. The first try downloads it from Hugging Face (about 65 MB), so use Wi-Fi; after that it works offline.
        </p>
        <p className="text-xs text-bf-ink/55">
          {env.cores} cores · fast mode {env.threads ? "on" : "off"}
          {gpu ? ` · graphics chip: ${gpu.name}` : " · no graphics chip access"}
          {used !== null ? ` · this app stores ${mb(used)}` : ""}
        </p>
        {!env.threads && (
          <p className="text-xs text-bf-ink/55">
            Fast mode lets the voice use every core. <button className="underline" onClick={() => location.reload()}>Reload the page</button> to turn it on.
          </p>
        )}
      </div>

      <section className="space-y-4 rounded-2xl bg-bf-s1 p-4">
        <div className="space-y-1">
          <label htmlFor="phonon-model" className={LABEL}>Model</label>
          <select id="phonon-model" className={SELECT} value={useOwn ? "own" : "31m"} onChange={(e) => setUseOwn(e.target.value === "own")} disabled={busy}>
            <option value="31m">Phonon 31M (downloads itself, about 65 MB)</option>
            <option value="own" disabled={!own}>
              {own ? `Your model files (${mb(own.weights.size)})` : "Your model files (pick them below first)"}
            </option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="phonon-voice" className={LABEL}>Voice</label>
          <select id="phonon-voice" className={SELECT} value={phononVoice} onChange={(e) => setPhononVoice(e.target.value)} disabled={busy}>
            {PHONON_VOICES.map((v) => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="phonon-setup" className={LABEL}>Run on</label>
          <select
            id="phonon-setup"
            className={SELECT}
            value={phononDevice}
            onChange={(e) => setPhononDevice(e.target.value as PhononDevice)}
            disabled={busy}
          >
            {PHONON_SETUPS.map((s) => (
              <option key={s.id} value={s.id} disabled={s.id === "webgpu" && !gpu}>{s.label}</option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="sample" className={LABEL}>Text to read</label>
          <textarea id="sample" rows={5} className={SELECT} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
        </div>

        <div className="flex flex-wrap gap-2">
          {busy ? (
            <button className="rounded-2xl bg-gold px-4 py-2 text-sm font-black text-bf-ontag" onClick={stop}>Stop</button>
          ) : (
            <button className="rounded-2xl bg-gold px-4 py-2 text-sm font-black text-bf-ontag" onClick={() => void start()}>Download and test</button>
          )}
          <button className="rounded-lg bg-bf-s2 px-3 py-2 text-sm font-extrabold" onClick={phoneVoice} disabled={busy}>Hear the phone voice</button>
        </div>

        {status === "loading" && (
          <div className="space-y-1" aria-live="polite">
            <p className="text-sm">
              {progress && progress.total ? `Downloading the voice: ${mb(progress.loaded)} of ${mb(progress.total)}` : "Getting the voice ready…"}
            </p>
            {progress && progress.total > 0 && <progress className="h-2 w-full accent-gold" value={progress.loaded} max={progress.total} />}
          </div>
        )}
        {status === "reading" && <p className="text-sm" aria-live="polite">Reading… sentence {rows.length + 1}</p>}
        {error && <p className="text-sm text-bf-late" role="alert">{error}</p>}
      </section>

      {verdict && (
        <section className="rounded-2xl bg-bf-s1 p-4" aria-label="Result">
          <p className={`text-lg font-black ${verdict.level === "good" ? "text-gold" : verdict.level === "slow" ? "text-bf-late" : ""}`}>{verdict.summary}</p>
          <p className="mt-1 text-sm text-bf-ink/70">
            Waited {seconds(verdict.startMs)} for the first sentence{verdict.gaps ? `; ${seconds(verdict.gapMs)} of gaps after that` : ""}.
          </p>
        </section>
      )}

      {rows.length > 0 && (
        <section className="space-y-2 rounded-2xl bg-bf-s1 p-4">
          <h2 className={LABEL}>Each sentence</h2>
          <table className="w-full text-left text-[13px]">
            <thead className="text-bf-ink/55">
              <tr><th className="py-1 font-bold">Sentence</th><th className="font-bold">Made in</th><th className="font-bold">Lasts</th><th className="font-bold">Gap</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-bf-line/40 align-top">
                  <td className="py-1 pr-2">{r.text.length > 40 ? `${r.text.slice(0, 40)}…` : r.text}</td>
                  <td className="pr-2">{seconds(r.makeMs)}</td>
                  <td className="pr-2">{seconds(r.audioMs)}</td>
                  <td>{i && r.waitMs > 250 ? seconds(r.waitMs) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {runs.length > 0 && (
        <section className="space-y-2 rounded-2xl bg-bf-s1 p-4">
          <h2 className={LABEL}>Tried so far</h2>
          <ul className="space-y-2 text-sm">
            {runs.map((r, i) => (
              <li key={i} className="rounded-xl bg-bf-s2 p-3">
                <p className="font-extrabold">{r.label}</p>
                <p className="text-bf-ink/70">{r.verdict.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="space-y-2 rounded-2xl bg-bf-s1 p-4">
        <h2 className={LABEL}>Use model files from this phone</h2>
        <p className="text-sm text-bf-ink/70">
          For Phonon models that need a Hugging Face sign-in (13.3M, 6.8M): accept the terms on the model&apos;s page, download model.q8.gguf,
          config.json, tokenizer.json and default-voice.safetensors, then pick all four here. They stay on this phone.
        </p>
        <label htmlFor="model-files" className="inline-block cursor-pointer rounded-lg bg-bf-s2 px-3 py-2 text-sm font-extrabold">
          Pick model files
        </label>
        <input id="model-files" type="file" multiple className="sr-only" disabled={busy} onChange={(e) => void pickFiles(e.target.files)} />
        {fileNote && <p className="text-sm" aria-live="polite">{fileNote}</p>}
      </section>

      <section className="space-y-2 rounded-2xl bg-bf-s1 p-4">
        <h2 className={LABEL}>Space on this phone</h2>
        <p className="text-sm text-bf-ink/70">Downloaded voices stay on this phone until you delete them. Your books are not touched.</p>
        <button className="rounded-lg bg-bf-s2 px-3 py-2 text-sm font-extrabold" onClick={() => void clearModels()} disabled={busy}>
          Delete downloaded voices
        </button>
      </section>
    </main>
  );
}
