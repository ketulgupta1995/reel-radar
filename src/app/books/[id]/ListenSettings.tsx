import { MAX_RATE, MIN_RATE, RATES, stepRate } from "@/lib/books/player";
import type { ParsedBook } from "@/lib/books/epub";
import type { RecentPlace } from "@/lib/books/recentPlaces";
import { TRACK_ACTIONS, type TrackAction, type TrackButtons } from "@/lib/books/trackButtons";
import { agoLabel, label, pick } from "./ui";

/** This book's speed: − and + in small steps, and common speeds to pick at once. When it isn't the usual speed, one button makes it so. */
export function SpeedPicker({ rate, onRate, name, usual, onUsual }: { rate: number; onRate: (rate: number) => void; name: string; usual: number; onUsual: () => void }) {
  const small = "h-11 rounded-lg bg-bf-s2 text-lg font-black disabled:opacity-40";
  return (
    <div>
      <span className={label}>Speed · this book</span>
      <div role="group" aria-label={name} className="mt-2 space-y-1.5">
        <div className="grid grid-cols-[56px_minmax(0,1fr)_56px] items-center gap-1.5">
          <button onClick={() => onRate(stepRate(rate, -1))} disabled={rate <= MIN_RATE} aria-label="A little slower" className={small}>
            −
          </button>
          <p aria-live="polite" className="text-center text-lg font-black">
            {rate}×
          </p>
          <button onClick={() => onRate(stepRate(rate, 1))} disabled={rate >= MAX_RATE} aria-label="A little faster" className={small}>
            +
          </button>
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {RATES.map((r) => (
            <button key={r} onClick={() => onRate(r)} aria-pressed={rate === r} className={pick(rate === r)}>
              {r}×
            </button>
          ))}
        </div>
      </div>
      {rate !== usual && (
        <p className="mt-1.5 text-[13px] text-bf-ink/65">
          Books without their own speed play at {usual}×.{" "}
          <button onClick={onUsual} className="min-h-11 font-bold text-gold">
            Use {rate}× for them too
          </button>
        </p>
      )}
    </div>
  );
}

/** Whether the voice leaves out links and citations. */
export function ClutterSwitch({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div>
      <span className={label}>Skip links and citations</span>
      <p className="mt-1 text-[13px] text-bf-ink/65">The voice leaves out web links, [12] and (Smith, 2019). They stay on the page.</p>
      <div role="group" aria-label="Skip links and citations" className="mt-2 grid grid-cols-2 gap-1.5">
        {[true, false].map((v) => (
          <button key={String(v)} onClick={() => onChange(v)} aria-pressed={on === v} className={pick(on === v)}>
            {v ? "On" : "Off"}
          </button>
        ))}
      </div>
    </div>
  );
}

const ACTION_NAMES: Record<TrackAction, string> = { skip: "Skip", mark: "Mark", chapter: "Chapter" };

/** What Previous and Next do on a car, a headset or the lock screen. */
export function TrackButtonSettings({ buttons, step, onChange }: { buttons: TrackButtons; step: number; onChange: (change: Partial<TrackButtons>) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-bf-ink/65">
        For the Previous and Next buttons in the car, on headphones and on the lock screen. Skip moves {step} sentence{step === 1 ? "" : "s"}, Mark
        marks the sentence for later with a beep and keeps playing, Chapter goes to the previous or next chapter.
      </p>
      {(["previous", "next"] as const).map((which) => {
        const name = which === "previous" ? "Previous button" : "Next button";
        return (
          <div key={which}>
            <span className={label}>{name}</span>
            <div role="group" aria-label={name} className="mt-2 grid grid-cols-3 gap-1.5">
              {TRACK_ACTIONS.map((a) => (
                <button key={a} onClick={() => onChange({ [which]: a })} aria-pressed={buttons[which] === a} className={pick(buttons[which] === a)}>
                  {ACTION_NAMES[a]}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Where you were before your last jumps; tapping one goes back there. */
export function RecentPlaces({ book, places, onGo }: { book: ParsedBook; places: RecentPlace[]; onGo: (place: RecentPlace) => void }) {
  const shown = places.filter((p) => book.chapters[p.chapter]?.sentences[p.sentence] !== undefined);
  if (!shown.length) return <p className="text-[13px] text-bf-ink/65">When you jump to another place, the one you left is kept here.</p>;
  return (
    <ul aria-label="Recent places" className="divide-y divide-bf-line/60">
      {shown.map((p) => (
        <li key={`${p.chapter}:${p.sentence}:${p.at}`}>
          <button onClick={() => onGo(p)} className="block min-h-12 w-full py-2 text-left">
            <span className="line-clamp-2 break-words text-sm font-semibold">{book.chapters[p.chapter].sentences[p.sentence]}</span>
            <span className="block truncate text-[13px] text-bf-ink/60">
              {agoLabel(p.at)} · {book.chapters[p.chapter].title}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
