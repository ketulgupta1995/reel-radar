import { useState } from "react";

const big = "rounded-3xl bg-bf-s2 text-2xl font-black active:bg-bf-s1";

/** Car mode: a full screen of four large controls. Mark this leaves a pause mark without pausing. */
export function CarMode(props: {
  title: string;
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
  const [marked, setMarked] = useState(0); // times marked while open, for the "Marked" line
  return (
    <section role="dialog" aria-label="Car mode" className="fixed inset-0 z-50 flex flex-col gap-3 bg-bf-bg p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/60">{props.title}</p>
        <button onClick={props.onExit} className="rounded-lg bg-bf-s2 px-4 py-2 text-sm font-extrabold">
          Exit
        </button>
      </div>
      <p className="line-clamp-2 text-sm text-bf-ink/70">{props.sentence}</p>
      <button onClick={props.playing ? props.onPause : props.onPlay} className="flex-[2] rounded-3xl bg-gold text-4xl font-black text-bf-ontag">
        {props.playing ? "Pause" : "Play"}
      </button>
      <div className="grid flex-1 grid-cols-2 gap-3">
        <button onClick={props.onBack} aria-label={`Back ${props.step} sentences`} className={big}>
          ‹ Back
        </button>
        <button onClick={props.onForward} aria-label={`Forward ${props.step} sentences`} className={big}>
          Forward ›
        </button>
      </div>
      <button
        onClick={() => {
          props.onMark();
          setMarked((n) => n + 1);
        }}
        className={`${big} flex-1`}
      >
        Mark this
      </button>
      <p role="status" className="h-5 text-center text-sm text-gold">
        {marked > 0 ? "Marked: sort it later in Marks" : ""}
      </p>
    </section>
  );
}
