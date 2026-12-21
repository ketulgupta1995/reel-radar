import { useState } from "react";

const big = "flex flex-col items-center justify-center gap-0.5 rounded-3xl bg-bf-s2 active:bg-bf-s1";

/** Car mode: a full screen of four large controls. Mark for later leaves a pause mark without pausing. */
export function CarMode(props: {
  title: string;
  chapter: string;
  sentence: string;
  playing: boolean;
  step: number;
  onPlay: () => void;
  onPause: () => void;
  onBack: () => void;
  onForward: () => void;
  onMark: () => void;
  onExit: () => void;
}) {
  const [marked, setMarked] = useState(0); // times marked while open, for the status line
  const sentences = `${props.step} sentence${props.step === 1 ? "" : "s"}`;
  return (
    <section role="dialog" aria-label="Car mode" className="fixed inset-0 z-50 flex flex-col gap-3 bg-bf-bg p-4 pb-[max(1.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/60">
          {props.title} · {props.chapter}
        </p>
        <button onClick={props.onExit} className="h-11 rounded-lg bg-bf-s2 px-5 text-[15px] font-extrabold">
          Exit
        </button>
      </div>
      <p className="line-clamp-3 font-serif text-xl leading-snug text-bf-ink/90">{props.sentence}</p>
      <button onClick={props.playing ? props.onPause : props.onPlay} className="flex-[2] rounded-[28px] bg-gold text-[40px] font-black text-bf-ontag">
        {props.playing ? "Pause" : "Play"}
      </button>
      <div className="grid flex-1 grid-cols-2 gap-3">
        <button onClick={props.onBack} aria-label={`Back ${sentences}`} className={big}>
          <span className="text-[26px] font-black">‹ Back</span>
          <span className="text-sm font-semibold text-bf-ink/65">{sentences}</span>
        </button>
        <button onClick={props.onForward} aria-label={`Forward ${sentences}`} className={big}>
          <span className="text-[26px] font-black">Forward ›</span>
          <span className="text-sm font-semibold text-bf-ink/65">{sentences}</span>
        </button>
      </div>
      <button
        onClick={() => {
          props.onMark();
          setMarked((n) => n + 1);
        }}
        className="flex flex-1 flex-col items-center justify-center gap-1 rounded-3xl border-2 border-gold"
      >
        <span className="text-[26px] font-black">Mark for later</span>
        <span className="text-sm font-semibold text-bf-ink/65">Keeps playing · sort it in Marks</span>
      </button>
      <p role="status" className="h-5 text-center text-[15px] font-bold text-gold">
        {marked > 0 ? `Marked: ${marked} to sort in Marks` : ""}
      </p>
    </section>
  );
}
