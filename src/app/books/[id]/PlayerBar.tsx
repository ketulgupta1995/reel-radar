import { BookCover } from "../BookCover";
import { SpeedPicker } from "./ListenSettings";
import { SKIP_STEPS, SLEEP_MINUTES, Sleep, label, pick } from "./ui";

const side = "flex h-14 w-11 shrink-0 items-center justify-center gap-0.5 rounded-xl text-[17px] font-extrabold transition hover:text-gold lg:w-14";

const Bookmark = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12v18l-6-4-6 4z" />
  </svg>
);

/**
 * The player, the book standing at its left. Phone: the time left over Back, a round Play/Pause, Forward,
 * Bookmark and ⋯ (More). Laptop: the title beside the book, Play in the middle over the chapter's progress,
 * Bookmark and ⋯ on the right, all on a shelf. Speed is in ⋯.
 */
export function PlayerBar(props: {
  title: string;
  author: string;
  where: string; // "Chapter 2 of 16"
  cover?: string;
  laptop: boolean;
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
  percent: number; // through the chapter
  rate: number;
  sleep: string | null; // the sleep timer's label while it runs
}) {
  const { playing, step, left, sleep, laptop } = props;
  const time = (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bfm text-[11px] text-bf-ink/65 lg:flex-nowrap lg:gap-x-3 lg:text-xs">
      {left && (
        <span aria-label="Time left" className="min-w-0 truncate">
          <strong className="font-bold text-bf-ink">{left.chapter}</strong> left in chapter · book {left.book}
        </span>
      )}
      <span aria-hidden className="hidden h-1 flex-1 overflow-hidden rounded-full bg-bf-s2 lg:block">
        <span className="block h-full bg-gold" style={{ width: `${props.percent}%` }} />
      </span>
      <span className="ml-auto shrink-0">{props.rate}×</span>
      {sleep && (
        <span role="status" aria-label="Sleep timer running" className="shrink-0 whitespace-nowrap rounded-full border border-gold/60 px-2 py-0.5 font-bold text-gold">
          {sleep}
        </span>
      )}
    </div>
  );
  const transport = (
    <>
      <button onClick={props.onBack} aria-label={`Back ${step} sentences`} className={side}>
        ‹ {step}
      </button>
      <button
        onClick={playing ? props.onPause : props.onPlay}
        aria-label={playing ? "Pause" : "Play"}
        className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full bg-gold text-bf-ontag transition hover:bg-amber-300"
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d={playing ? "M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z" : "M7 4.5v15l12.5-7.5z"} />
        </svg>
      </button>
      <button onClick={props.onForward} aria-label={`Forward ${step} sentences`} className={side}>
        {step} ›
      </button>
    </>
  );
  const others = (
    <>
      <button onClick={props.onBookmark} aria-label="Bookmark this sentence" className={side}>
        <Bookmark />
      </button>
      <button onClick={props.onMore} aria-label="More" aria-expanded={props.moreOpen} className={`${side} ${props.moreOpen ? "text-gold" : ""}`}>
        {props.moreOpen ? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        ) : (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="5" cy="12" r="2" />
            <circle cx="12" cy="12" r="2" />
            <circle cx="19" cy="12" r="2" />
          </svg>
        )}
      </button>
    </>
  );
  if (!laptop)
    return (
      <div className="mx-auto flex max-w-xl items-center gap-3">
        <div className="w-[52px] shrink-0 max-[350px]:hidden">
          <BookCover title={props.title} src={props.cover} small />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          {time}
          <div className="flex items-center justify-between">
            {transport}
            {others}
          </div>
        </div>
      </div>
    );
  return (
    <div className="mx-auto grid max-w-[1216px] grid-cols-[minmax(0,248px)_minmax(0,680px)_minmax(0,1fr)] items-center gap-8 xl:gap-12">
      <div className="flex min-w-0 items-center gap-4 self-end">
        <div className="w-[62px] shrink-0">
          <BookCover title={props.title} src={props.cover} small />
        </div>
        <div aria-hidden className="min-w-0">
          <p className="line-clamp-2 text-[15px] font-black leading-tight">{props.title}</p>
          <p className="truncate text-[13px] text-bf-ink/65">{props.author}</p>
          <p className="truncate font-bfm text-xs text-bf-ink/65">{props.where}</p>
        </div>
      </div>
      <div className="space-y-1.5 pb-2">
        <div className="flex items-center justify-center gap-3">{transport}</div>
        {time}
      </div>
      <div className="flex justify-end">{others}</div>
    </div>
  );
}

/** The sleep timer's choice as a chip value: "" (off), minutes, or "chapter". */
export const sleepValue = (sleep: Sleep) => (!sleep ? "" : "chapterEnd" in sleep ? "chapter" : String(sleep.minutes));

/** The ⋯ panel's listening controls, flat: speed, louder voice, skip step, dialogue voice, sleep timer, then the chapter. */
export function MoreControls(props: {
  rate: number;
  onRate: (rate: number) => void;
  usualRate: number; // for books without a speed of their own
  onUsualRate: () => void; // make this book's speed the usual one
  loud: boolean;
  onLoud: (on: boolean) => void;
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
      <SpeedPicker rate={props.rate} onRate={props.onRate} name="Playback speed" usual={props.usualRate} onUsual={props.onUsualRate} />
      <button onClick={() => props.onLoud(!props.loud)} aria-pressed={props.loud} className={`${pick(props.loud)} w-full`}>
        Louder voice: {props.loud ? "on" : "off"}
      </button>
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
