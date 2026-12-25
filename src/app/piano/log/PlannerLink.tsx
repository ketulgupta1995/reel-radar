"use client";

import { useEffect, useState } from "react";
import { LogItemDef, WATER_ID, activeLogItems } from "@/lib/todos/plannerSettings";
import { linkPianoHabit, pianoHabit, syncPlannerHabits, unlinkPianoHabit } from "@/lib/piano/pianoPlanner";

const BTN = "rounded-2xl bg-gold px-5 py-2 font-black text-bf-ontag disabled:opacity-40";
const FIELD = "rounded-lg border border-bf-line bg-bf-bg px-3 py-2";

// Send practice minutes to a Planner habit: pick the habit and the minutes a day, or stop sending.
export function PlannerLink() {
  const [habits, setHabits] = useState<LogItemDef[] | null>(null); // null until the Planner's habits are read
  const [linked, setLinked] = useState<LogItemDef | null>(null);
  const [pick, setPick] = useState("");
  const [perDay, setPerDay] = useState("10");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const read = () => {
    const list = activeLogItems().filter((i) => i.id !== WATER_ID);
    setHabits(list);
    setLinked(pianoHabit());
    setPick((p) => p || (list.find((i) => /piano/i.test(i.label)) ?? list[0])?.id || "");
  };
  useEffect(() => {
    void syncPlannerHabits().then(read);
  }, []);

  const n = Number(perDay);
  const valid = Number.isInteger(n) && n >= 1 && n <= 1440;
  const run = async (task: () => Promise<string | null>, done: string) => {
    setBusy(true);
    setMessage(null);
    const problem = await task();
    setBusy(false);
    setMessage(problem ?? done);
    read();
  };

  return (
    <section aria-label="Planner habit" className="space-y-2 rounded-2xl bg-bf-s1 p-4">
      <h2 className="text-lg font-extrabold">Planner habit</h2>
      {habits === null ? (
        <p className="text-sm text-bf-ink/60">Reading your Planner habits…</p>
      ) : linked ? (
        <>
          <p className="text-sm">
            Your practice minutes go to <b>{linked.label}</b>
            {linked.target?.kind === "daily" && linked.target.n ? `, aiming for ${linked.target.n} min a day` : ""}.
          </p>
          <button disabled={busy} onClick={() => run(unlinkPianoHabit, "Stopped. What's in the Planner stays.")} className="rounded-lg bg-bf-s2 px-5 py-2 font-extrabold disabled:opacity-40">
            Stop sending
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-bf-ink/70">Each day&apos;s practice minutes fill in a Planner habit by themselves. Past days fill in too. A tick habit becomes minutes.</p>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Habit" value={pick} onChange={(e) => setPick(e.target.value)} className={FIELD}>
              {habits.map((h) => (
                <option key={h.id} value={h.id} className="text-bf-ontag">{h.label}</option>
              ))}
            </select>
            <input aria-label="Minutes a day" type="number" inputMode="numeric" min={1} max={1440} value={perDay} onChange={(e) => setPerDay(e.target.value)} className={`w-20 ${FIELD}`} />
            <span className="text-sm text-bf-ink/70">min a day</span>
          </div>
          <button disabled={busy || !valid || !pick} onClick={() => run(() => linkPianoHabit(pick, n), "Linked. Your minutes are in the Planner.")} className={BTN}>
            Send minutes to Planner
          </button>
        </>
      )}
      {message && <p role="status" className="text-sm">{message}</p>}
    </section>
  );
}
