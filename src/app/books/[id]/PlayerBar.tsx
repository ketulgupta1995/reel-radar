import { RATES } from "@/lib/player";
import { SLEEP_MINUTES, Sleep } from "./ui";

/** The player's controls: Back, Play/Pause, Next sentence; then chapter, speed and sleep timer. */
export function PlayerBar(props: {
  playing: boolean;
  onPlay: () => void;
  onPause: () => void;
  onBack: () => void;
  onNext: () => void;
  rate: number;
  onRate: (rate: number) => void;
  sleep: Sleep;
  sleepLeft: number;
  onSleep: (value: string) => void;
  canPrevChapter: boolean;
  canNextChapter: boolean;
  onPrevChapter: () => void;
  onNextChapter: () => void;
}) {
  const { playing, sleep } = props;
  return (
    <>
      <div className="mx-auto grid max-w-3xl grid-cols-[1fr_2fr_1fr] gap-2">
        <button onClick={props.onBack} aria-label="Previous sentence" className="rounded-xl border border-bf-line/60 py-3 text-sm font-semibold transition hover:border-gold/40">
          Back
        </button>
        <button onClick={playing ? props.onPause : props.onPlay} className="rounded-xl bg-gold py-3 text-sm font-black text-bf-ontag transition hover:bg-amber-300">
          {playing ? "Pause" : "Play"}
        </button>
        <button onClick={props.onNext} aria-label="Next sentence" className="rounded-xl border border-bf-line/60 py-3 text-sm font-semibold transition hover:border-gold/40">
          Next
        </button>
      </div>
      <div className="mx-auto mt-2 grid max-w-3xl grid-cols-[1fr_auto_auto_1fr] items-center gap-2">
        <button
          onClick={props.onPrevChapter}
          disabled={!props.canPrevChapter}
          aria-label="Previous chapter"
          className="whitespace-nowrap rounded-lg bg-bf-s2 py-2 text-[13px] font-extrabold disabled:opacity-40"
        >
          ‹ Chapter
        </button>
        <select
          value={props.rate}
          onChange={(e) => props.onRate(Number(e.target.value))}
          aria-label="Playback speed"
          className="rounded-lg border border-bf-line/60 bg-bf-s1 px-2 py-2 text-[13px] text-bf-ink outline-none focus:border-gold/50"
        >
          {RATES.map((r) => (
            <option key={r} value={r}>
              {r}×
            </option>
          ))}
        </select>
        <select
          value={!sleep ? "" : "chapterEnd" in sleep ? "chapter" : String(sleep.minutes)}
          onChange={(e) => props.onSleep(e.target.value)}
          aria-label="Sleep timer"
          className={`rounded-lg border bg-bf-s1 px-2 py-2 text-[13px] outline-none focus:border-gold/50 ${sleep ? "border-gold/50 text-gold" : "border-bf-line/60 text-bf-ink"}`}
        >
          <option value="">Sleep</option>
          {SLEEP_MINUTES.map((m) => (
            <option key={m} value={m}>
              {sleep && "until" in sleep && sleep.minutes === m ? `${props.sleepLeft} min left` : `${m} min`}
            </option>
          ))}
          <option value="chapter">Chapter end</option>
        </select>
        <button
          onClick={props.onNextChapter}
          disabled={!props.canNextChapter}
          aria-label="Next chapter"
          className="whitespace-nowrap rounded-lg bg-bf-s2 py-2 text-[13px] font-extrabold disabled:opacity-40"
        >
          Chapter ›
        </button>
      </div>
    </>
  );
}
