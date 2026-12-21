import { RATES } from "@/lib/player";
import { SKIP_STEPS, SLEEP_MINUTES, Sleep, label, pick } from "./ui";

const side = "flex h-[52px] items-center justify-center gap-0.5 rounded-xl border border-bf-line/60 text-[15px] font-extrabold transition hover:border-gold/40";

const Bookmark = ({ size = 20 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12v18l-6-4-6 4z" />
  </svg>
);

/**
 * The player bar: a line with the time left (chapter and book) and the sleep timer, the book's progress,
 * then Back and Forward (one skip step), a large Play/Pause, Bookmark and ⋯ (More). Speed is in ⋯.
 */
export function PlayerBar(props: {
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  step: number;
  onBack: () => void;
  onForward: () => void;
  onBookmark: () => void;
  moreOpen: boolean;
  onMore: () => void;
  left: { chapter: string; book: string } | null; // time left at your speed
  percent: number; // through the book
  rate: number;
  sleep: string | null; // the sleep timer's label while it runs
}) {
  const { playing, step, left, sleep } = props;
  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-2 flex items-center gap-2 font-bfm text-[11px] text-bf-ink/60">
        {left && (
          <span aria-label="Time left" className="min-w-0 truncate">
            <strong className="font-bold text-bf-ink">{left.chapter}</strong> left in chapter · book {left.book}
          </span>
        )}
        <span className="ml-auto shrink-0">{props.rate}×</span>
        {sleep && (
          <span role="status" aria-label="Sleep timer running" className="shrink-0 whitespace-nowrap rounded-full border border-gold/60 px-2 py-0.5 font-bold text-gold">
            {sleep}
          </span>
        )}
      </div>
      <div className="mb-3 h-[3px] overflow-hidden rounded-full bg-bf-s2" aria-hidden>
        <div className="h-full bg-gold" style={{ width: `${props.percent}%` }} />
      </div>
      <div className="grid grid-cols-[1fr_1.6fr_1fr_1fr_1fr] items-center gap-2">
        <button onClick={props.onBack} aria-label={`Back ${step} sentences`} className={side}>
          ‹ {step}
        </button>
        <button onClick={playing ? props.onPause : props.onPlay} className="h-[60px] rounded-2xl bg-gold text-[17px] font-black text-bf-ontag transition hover:bg-amber-300">
          {playing ? "Pause" : "Play"}
        </button>
        <button onClick={props.onForward} aria-label={`Forward ${step} sentences`} className={side}>
          {step} ›
        </button>
        <button onClick={props.onBookmark} aria-label="Bookmark this sentence" className={side}>
          <Bookmark />
        </button>
        <button onClick={props.onMore} aria-label="More" aria-expanded={props.moreOpen} className={`${side} ${props.moreOpen ? "border-gold text-gold" : ""}`}>
          {props.moreOpen ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}

/** The sleep timer's choice as a chip value: "" (off), minutes, or "chapter". */
export const sleepValue = (sleep: Sleep) => (!sleep ? "" : "chapterEnd" in sleep ? "chapter" : String(sleep.minutes));

/** The ⋯ panel's listening controls, flat: speed, skip step, dialogue voice, sleep timer, then the chapter. */
export function MoreControls(props: {
  rate: number;
  onRate: (rate: number) => void;
  step: number;
  onStep: (step: number) => void;
  dialogue: boolean;
  onDialogue: (on: boolean) => void;
  sleep: Sleep;
  sleepLeft: number;
  onSleep: (value: string) => void;
  chapters: string[];
  chapter: number;
  onChapter: (index: number) => void;
}) {
  const { chapter, chapters, sleep } = props;
  const now = sleepValue(sleep);
  const sleeps: [string, string][] = [["", "Off"], ...SLEEP_MINUTES.map((m): [string, string] => [String(m), `${m}m`]), ["chapter", "Ch. end"]];
  const small = "h-11 rounded-lg bg-bf-s2 text-lg font-black disabled:opacity-40";
  return (
    <div className="space-y-3.5">
      <div>
        <span className={label}>Speed</span>
        <div role="group" aria-label="Playback speed" className="mt-2 grid grid-cols-5 gap-1.5">
          {RATES.map((r) => (
            <button key={r} onClick={() => props.onRate(r)} aria-pressed={props.rate === r} className={pick(props.rate === r)}>
              {r}×
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className={label}>Skip step</span>
          <div role="group" aria-label="Skip step" className="mt-2 grid grid-cols-3 gap-1.5">
            {SKIP_STEPS.map((n) => (
              <button key={n} onClick={() => props.onStep(n)} aria-pressed={props.step === n} className={pick(props.step === n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
        <div>
          <span className={label}>Dialogue voice</span>
          <div role="group" aria-label="Dialogue voice for this book" className="mt-2 grid grid-cols-2 gap-1.5">
            {[true, false].map((on) => (
              <button key={String(on)} onClick={() => props.onDialogue(on)} aria-pressed={props.dialogue === on} className={pick(props.dialogue === on)}>
                {on ? "On" : "Off"}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div>
        <span className={label}>Sleep timer</span>
        <div role="group" aria-label="Sleep timer" className="mt-2 grid grid-cols-4 gap-1.5">
          {sleeps.map(([value, name]) => (
            <button key={value} onClick={() => props.onSleep(value)} aria-pressed={now === value} className={pick(now === value)}>
              {now === value && sleep && "until" in sleep ? `${props.sleepLeft} min left` : name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2">
        <button onClick={() => props.onChapter(chapter - 1)} disabled={chapter <= 0} aria-label="Previous chapter" className={small}>
          ‹
        </button>
        <label className="min-w-0">
          <span className="sr-only">Chapter</span>
          <select
            value={chapter}
            onChange={(e) => props.onChapter(Number(e.target.value))}
            className="h-11 w-full rounded-lg border border-bf-line/60 bg-bf-s1 px-3 text-sm font-semibold text-bf-ink outline-none focus:border-gold/50"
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
    </div>
  );
}

export { Bookmark };
