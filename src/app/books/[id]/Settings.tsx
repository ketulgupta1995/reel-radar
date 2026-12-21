import { type ReactNode, useState } from "react";
import { deleteModels, forgetOwnModel, saveModelFiles } from "@/lib/neuralVoices";
import { sortModelFiles } from "@/lib/voiceTest";
import type { RecordingChoice } from "@/lib/booksDoc";
import { Recording, formatDuration } from "@/lib/librivox";
import { RATES } from "@/lib/player";
import { ReadingPrefs, SPACINGS, Spacing, TEXT_SIZES, THEMES, Theme, WIDTHS, Width } from "@/lib/readingPrefs";
import type { usePlayer } from "@/lib/usePlayer";
import { chip, label, select } from "./ui";

const WIDTH_NAMES: Record<Width, string> = { narrow: "Narrow", medium: "Medium", wide: "Wide" };
const THEME_NAMES: Record<Theme, string> = { app: "Default", sepia: "Sepia", paper: "Paper", night: "Night" };
const SPACING_NAMES: Record<Spacing, string> = { compact: "Compact", normal: "Normal", airy: "Airy" };

/** How the text looks: size, font, spacing, margins, page colour. */
export function DisplaySettings({ reading, choose }: { reading: ReadingPrefs; choose: (change: Partial<ReadingPrefs>) => void }) {
  return (
    <section aria-label="Reading settings" className="mt-2 space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => choose({ size: reading.size - 1 })} disabled={reading.size === 0} aria-label="Smaller text" className={chip(false)}>
          A−
        </button>
        <button onClick={() => choose({ size: reading.size + 1 })} disabled={reading.size === TEXT_SIZES.length - 1} aria-label="Larger text" className={chip(false)}>
          A+
        </button>
        <span className="mx-1 h-5 w-px bg-bf-line/60" aria-hidden />
        {(["serif", "sans"] as const).map((f) => (
          <button key={f} onClick={() => choose({ font: f })} aria-pressed={reading.font === f} className={chip(reading.font === f)}>
            {f === "serif" ? "Serif" : "Sans"}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Line spacing">
        {(Object.keys(SPACINGS) as Spacing[]).map((sp) => (
          <button key={sp} onClick={() => choose({ spacing: sp })} aria-pressed={reading.spacing === sp} className={chip(reading.spacing === sp)}>
            {SPACING_NAMES[sp]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Margins">
        {(Object.keys(WIDTHS) as Width[]).map((w) => (
          <button key={w} onClick={() => choose({ width: w })} aria-pressed={reading.width === w} className={chip(reading.width === w)}>
            {WIDTH_NAMES[w]}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Page colour">
        {(Object.keys(THEMES) as Theme[]).map((t) => (
          <button key={t} onClick={() => choose({ theme: t })} aria-pressed={reading.theme === t} className={chip(reading.theme === t)}>
            {THEME_NAMES[t]}
          </button>
        ))}
      </div>
    </section>
  );
}

/** The reading voice: model, voice, dialogue voice and speed; then the recording section. */
export function VoiceSettings({ player, children }: { player: ReturnType<typeof usePlayer>; children: ReactNode }) {
  return (
    <div className="mt-2 space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="voice-model" className={label}>
            Model
          </label>
          <select
            id="voice-model"
            value={player.model}
            onChange={(e) => player.choose({ model: e.target.value === "own" ? "own" : "31m" })}
            className={select}
          >
            <option value="31m">Phonon 31M</option>
            <option value="own" disabled={!player.hasOwn}>
              {player.hasOwn ? "Your model files" : "Your model files (pick them below)"}
            </option>
          </select>
        </div>
        <div>
          <label htmlFor="voice" className={label}>
            Voice
          </label>
          <select id="voice" value={player.prefs.voice} onChange={(e) => player.choose({ voice: e.target.value })} className={select}>
            {player.voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="dialogue-voice" className={label}>
            Dialogue voice
          </label>
          <select
            id="dialogue-voice"
            value={player.prefs.dialogue ?? ""}
            onChange={(e) => player.choose({ dialogue: e.target.value || null })}
            className={select}
          >
            <option value="">Same as the narrator</option>
            {player.voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <span className={label}>Speed</span>
          <div className="mt-1 flex flex-wrap gap-1.5" role="group" aria-label="Speed">
            {RATES.map((r) => (
              <button key={r} onClick={() => player.choose({ rate: r })} aria-pressed={player.prefs.rate === r} className={chip(player.prefs.rate === r)}>
                {r}×
              </button>
            ))}
          </div>
        </div>
      </div>
      <ModelFiles player={player} />
      {children}
    </div>
  );
}

export type Finder = { state: "loading" | "ready"; found: Recording[]; error: string };
// How this device listens to the book: read aloud by the voice, or the chosen LibriVox recording.
export type ListenMode = "speech" | "recording";

/** The LibriVox recording: find one, choose it, switch between it and the reading voice, or remove it. */
export function RecordingSection(props: {
  recording: RecordingChoice | null;
  mode: ListenMode;
  finder: Finder | null;
  onSwitch: (mode: ListenMode) => void;
  onFind: () => void;
  onClear: () => void;
  onPick: (r: Recording) => void;
}) {
  const { recording, mode, finder, onSwitch, onFind, onClear, onPick } = props;
  return (
    <section aria-label="Recording" className="space-y-3 rounded-2xl bg-bf-s1 p-3">
      {recording ? (
        <>
          <p className="text-sm">
            <span className="text-bf-ink/55">Recording: </span>
            {recording.title}
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Listen with">
            {(["speech", "recording"] as const).map((m) => (
              <button key={m} onClick={() => onSwitch(m)} aria-pressed={mode === m} className={chip(mode === m)}>
                {m === "speech" ? "Read aloud" : "The recording"}
              </button>
            ))}
            <button onClick={onFind} className={chip(false)}>
              Change recording
            </button>
            <button onClick={onClear} className={chip(false)}>
              Remove recording
            </button>
          </div>
        </>
      ) : (
        <button onClick={onFind} className="rounded-full border border-bf-line px-4 py-1.5 text-sm font-semibold transition hover:border-gold/40">
          Find a recording
        </button>
      )}
      {finder && (
        <div className="space-y-2" aria-label="Recordings found">
          {finder.state === "loading" && <p className="text-sm text-bf-ink/60">Looking for recordings…</p>}
          {finder.error && <p className="text-sm text-bf-ink/80">{finder.error}</p>}
          {finder.state === "ready" && !finder.error && !finder.found.length && (
            <p className="text-sm text-bf-ink/65">No recordings found for this book. LibriVox only records public-domain books.</p>
          )}
          {finder.found.map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-3 rounded-xl border border-bf-line/60 px-3 py-2">
              <div className="min-w-0 text-sm">
                <span className="block font-semibold">{r.title}</span>
                <span className="block text-bf-ink/60">
                  {r.readers.join(", ") || "Volunteer readers"} · {formatDuration(r.seconds)} · {r.sectionCount} sections
                </span>
              </div>
              <button
                onClick={() => onPick(r)}
                aria-label={`Choose ${r.title}, read by ${r.readers.join(", ") || "volunteers"}`}
                className="shrink-0 rounded-full bg-gold px-3 py-1.5 text-sm font-semibold text-bf-ontag hover:bg-amber-300"
              >
                Choose
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`;

/** Phonon model files picked on this device (gated models), and deleting downloaded voices. */
function ModelFiles({ player }: { player: ReturnType<typeof usePlayer> }) {
  const [note, setNote] = useState("");
  const pick = async (list: FileList | null) => {
    const sorted = sortModelFiles(Array.from(list ?? []));
    if (!sorted.files) return setNote(`Still needed: ${sorted.missing.join(", ")}. Pick all the files together.`);
    await saveModelFiles(sorted.files);
    forgetOwnModel();
    await player.reloadOwn();
    player.choose({ model: "own" });
    setNote(`Saved on this device: ${mb(sorted.files.weights.size)} model${sorted.files.voice ? " and its voice" : ""}.`);
  };
  const clear = async () => {
    await deleteModels();
    await player.reloadOwn();
    setNote("Downloaded voices deleted. Your books are not touched.");
  };
  return (
    <div className="space-y-2 rounded-xl bg-bf-s2 p-3">
      <span className={label}>Use model files from this device</span>
      <p className="text-xs text-bf-ink/70">
        For Phonon models behind a Hugging Face sign-in (13.3M, 6.8M): download model.q8.gguf, config.json, tokenizer.json and
        default-voice.safetensors, then pick all four here.
      </p>
      <div className="flex flex-wrap gap-2">
        <label htmlFor="model-files" className={`${chip(false)} cursor-pointer`}>
          Pick model files
        </label>
        <input id="model-files" type="file" multiple className="sr-only" onChange={(e) => void pick(e.target.files)} />
        <button onClick={() => void clear()} className={chip(false)}>
          Delete downloaded voices
        </button>
      </div>
      {note && (
        <p className="text-sm" aria-live="polite">
          {note}
        </p>
      )}
    </div>
  );
}
