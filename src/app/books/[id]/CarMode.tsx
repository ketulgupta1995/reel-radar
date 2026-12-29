import { useState } from "react";

const key = "flex min-h-0 min-w-0 flex-col items-center justify-center gap-0.5 rounded-[22px] bg-bf-s2 px-1.5 leading-tight active:bg-bf-s1 disabled:opacity-40";
const sub = "whitespace-nowrap text-[15px] font-semibold text-bf-ink/75 min-[380px]:text-base";
const word = "text-xl font-black";

/** Car mode: a full screen of large controls. Mark for later leaves a pause mark without pausing. */
export function CarMode(props: {
  chapter: string;
  timeLeft: string; // in the chapter, at this speed; "" when not known
  sentence: string;
  playing: boolean;
  step: number;
  rate: number;
  sleep: string; // "Off", "12 min", "Chapter end"
  loud: boolean;
  onPlay: () => void;
  onPause: () => void;
  onBack: () => void;
  onForward: () => void;
  onRate: (by: -1 | 1) => void;
  onMark: () => void;
  onPrevious?: () => void; // absent in the first chapter
  onNext?: () => void; // absent in the last chapter
  onSleep: () => void; // the next choice
  onLoud: () => void;
  onReturn?: () => void; // after a chapter jump, for a few seconds
  onExit: () => void;
}) {
  const [marked, setMarked] = useState(0); // times marked while open
  const sentences = `${props.step} sentence${props.step === 1 ? "" : "s"}`;
  return (
    <section role="dialog" aria-label="Car mode" className="fixed inset-0 z-50 flex flex-col gap-2.5 bg-bf-bg p-4 pb-[max(1.75rem,env(safe-area-inset-bottom))] [@media(max-height:480px)]:pb-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-lg font-extrabold">{props.chapter}</p>
          {props.timeLeft && <p className="text-base text-bf-ink/75">{props.timeLeft} left in chapter</p>}
        </div>
        <button onClick={props.onExit} className="h-12 shrink-0 rounded-lg bg-bf-s2 px-5 text-base font-extrabold">
          Exit
        </button>
      </div>
      <p className="line-clamp-4 shrink-0 font-serif text-[28px] leading-[1.3] text-bf-ink [@media(max-height:800px)]:line-clamp-3 [@media(max-height:700px)]:line-clamp-2 [@media(max-height:700px)]:text-2xl [@media(max-height:480px)]:!hidden">{props.sentence}</p>
      {/* Its space is always kept, so no control moves under a thumb. */}
      <div className="h-12 shrink-0 [@media(max-height:480px)]:absolute [@media(max-height:480px)]:right-28 [@media(max-height:480px)]:top-4 [@media(max-height:480px)]:w-64">
        {props.onReturn && (
          <button onClick={props.onReturn} className="h-full w-full rounded-2xl border border-gold bg-bf-bg text-lg font-extrabold text-gold">
            Go back to where I was
          </button>
        )}
      </div>
      {/* One column of rows; a phone lying on its side gets two. */}
      <div className="mt-auto grid max-h-[504px] min-h-0 flex-1 grid-cols-1 grid-rows-[12fr_9fr_10fr_8fr_8fr] gap-2.5 [@media(max-height:480px)]:grid-cols-2 [@media(max-height:480px)]:grid-rows-3">
        <div className="grid min-h-0 grid-cols-3 gap-2.5 [@media(max-height:480px)]:col-span-2">
          <button onClick={props.onBack} aria-label={`Back ${sentences}`} className={key}>
            <span className={word}>‹ Back</span>
            <span className={sub}>{sentences}</span>
          </button>
          <button onClick={props.playing ? props.onPause : props.onPlay} className="min-h-0 rounded-[22px] bg-gold text-[26px] font-black text-bf-ontag">
            {props.playing ? "Pause" : "Play"}
          </button>
          <button onClick={props.onForward} aria-label={`Forward ${sentences}`} className={key}>
            <span className="whitespace-nowrap text-lg font-black min-[380px]:text-xl">Forward ›</span>
            <span className={sub}>{sentences}</span>
          </button>
        </div>
        <div role="group" aria-label="Speed" className="grid min-h-0 grid-cols-3 gap-2.5">
          <button onClick={() => props.onRate(-1)} aria-label="Slower" className={key}>
            <span className="text-[28px] font-black leading-none">−</span>
            <span className={sub}>Slower</span>
          </button>
          <p className="flex min-h-0 flex-col items-center justify-center leading-tight">
            <span className="text-[28px] font-black leading-none text-gold">{props.rate}×</span>
            <span className={sub}>Speed</span>
          </p>
          <button onClick={() => props.onRate(1)} aria-label="Faster" className={key}>
            <span className="text-[28px] font-black leading-none">+</span>
            <span className={sub}>Faster</span>
          </button>
        </div>
        <button
          onClick={() => {
            props.onMark();
            setMarked((n) => n + 1);
          }}
          className="flex min-h-0 flex-col items-center justify-center gap-0.5 rounded-[22px] border-2 border-gold leading-tight"
        >
          <span className="text-2xl font-black leading-tight">Mark for later</span>
          <span role="status" className={sub}>
            {marked > 0 ? `Marked: ${marked} to sort in Marks` : "Keeps playing"}
          </span>
        </button>
        <div className="grid min-h-0 grid-cols-2 gap-2.5">
          <button onClick={props.onPrevious} disabled={!props.onPrevious} aria-label="Previous chapter" className={key}>
            <span className={word}>Previous</span>
            <span className={sub}>chapter</span>
          </button>
          <button onClick={props.onNext} disabled={!props.onNext} aria-label="Next chapter" className={key}>
            <span className={word}>Next</span>
            <span className={sub}>chapter</span>
          </button>
        </div>
        <div className="grid min-h-0 grid-cols-2 gap-2.5">
          <button onClick={props.onSleep} aria-label={`Sleep timer: ${props.sleep}`} className={key}>
            <span className={`${word} ${props.sleep === "Off" ? "" : "text-gold"}`}>{props.sleep}</span>
            <span className={sub}>Sleep timer</span>
          </button>
          <button onClick={props.onLoud} aria-label="Louder voice" aria-pressed={props.loud} className={key}>
            <span className={`${word} ${props.loud ? "text-gold" : ""}`}>{props.loud ? "On" : "Off"}</span>
            <span className={sub}>Louder voice</span>
          </button>
        </div>
      </div>
    </section>
  );
}
