import { RATES } from "@/lib/player";
import { SKIP_STEPS, SLEEP_MINUTES, Sleep, chip, label } from "./ui";

const side = "rounded-xl border border-bf-line/60 py-3 text-sm font-semibold transition hover:border-gold/40";

/** The player bar: speed, Back and Forward (one skip step), a large Play/Pause, Bookmark and ⋯ (More). */
export function PlayerBar(props: {
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  step: number;
  onBack: () => void;
  onForward: () => void;
  rate: number;
  onRate: (rate: number) => void;
  onBookmark: () => void;
  moreOpen: boolean;
  onMore: () => void;
}) {
  const { playing, step } = props;
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[auto_1fr_2fr_1fr_auto_auto] items-center gap-2">
      <select
        value={props.rate}
        onChange={(e) => props.onRate(Number(e.target.value))}
        aria-label="Playback speed"
        className="rounded-lg border border-bf-line/60 bg-bf-s1 px-1.5 py-3 text-[13px] text-bf-ink outline-none focus:border-gold/50"
      >
        {RATES.map((r) => (
          <option key={r} value={r}>
            {r}×
          </option>
        ))}
      </select>
      <button onClick={props.onBack} aria-label={`Back ${step} sentences`} className={side}>
        ‹ {step}
      </button>
      <button onClick={playing ? props.onPause : props.onPlay} className="rounded-xl bg-gold py-3 text-base font-black text-bf-ontag transition hover:bg-amber-300">
        {playing ? "Pause" : "Play"}
      </button>
      <button onClick={props.onForward} aria-label={`Forward ${step} sentences`} className={side}>
        {step} ›
      </button>
      <button onClick={props.onBookmark} aria-label="Bookmark this sentence" className={`${side} px-3`}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
          <path d="M6 3h12v18l-6-4-6 4z" />
        </svg>
      </button>
      <button onClick={props.onMore} aria-label="More" aria-expanded={props.moreOpen} className={`${side} px-3`}>
        ⋯
      </button>
    </div>
  );
}

/** The ⋯ panel's controls: chapter (previous, list, next), sleep timer and skip step. */
export function MoreControls(props: {
  chapters: string[];
  chapter: number;
  onChapter: (index: number) => void;
  sleep: Sleep;
  sleepLeft: number;
  onSleep: (value: string) => void;
  step: number;
  onStep: (step: number) => void;
  dialogue: boolean;
  onDialogue: (on: boolean) => void;
}) {
  const { chapter, chapters, sleep } = props;
  const small = "whitespace-nowrap rounded-lg bg-bf-s2 px-3 py-2 text-[13px] font-extrabold disabled:opacity-40";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[auto_1fr_auto] items-end gap-2">
        <button onClick={() => props.onChapter(chapter - 1)} disabled={chapter <= 0} aria-label="Previous chapter" className={small}>
          ‹
        </button>
        <label className="min-w-0">
          <span className={label}>Chapter</span>
          <select
            value={chapter}
            onChange={(e) => props.onChapter(Number(e.target.value))}
            className="mt-1 w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50"
          >
            {chapters.map((c, i) => (
              <option key={i} value={i}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => props.onChapter(chapter + 1)} disabled={chapter + 1 >= chapters.length} aria-label="Next chapter" className={small}>
          ›
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={!sleep ? "" : "chapterEnd" in sleep ? "chapter" : String(sleep.minutes)}
          onChange={(e) => props.onSleep(e.target.value)}
          aria-label="Sleep timer"
          className={`rounded-lg border bg-bf-s1 px-2 py-2 text-[13px] outline-none focus:border-gold/50 ${sleep ? "border-gold/50 text-gold" : "border-bf-line/60 text-bf-ink"}`}
        >
          <option value="">Sleep timer off</option>
          {SLEEP_MINUTES.map((m) => (
            <option key={m} value={m}>
              {sleep && "until" in sleep && sleep.minutes === m ? `${props.sleepLeft} min left` : `${m} min`}
            </option>
          ))}
          <option value="chapter">Chapter end</option>
        </select>
        <div role="group" aria-label="Skip step" className="flex items-center gap-1.5">
          <span className="text-[13px] text-bf-ink/60">Skip</span>
          {SKIP_STEPS.map((n) => (
            <button key={n} onClick={() => props.onStep(n)} aria-pressed={props.step === n} className={chip(props.step === n)}>
              {n}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Dialogue voice for this book" className="flex items-center gap-1.5">
          <span className="text-[13px] text-bf-ink/60">Dialogue voice</span>
          {[true, false].map((on) => (
            <button key={String(on)} onClick={() => props.onDialogue(on)} aria-pressed={props.dialogue === on} className={chip(props.dialogue === on)}>
              {on ? "On" : "Off"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
