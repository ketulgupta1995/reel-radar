"use client";

import { useState } from "react";
import { spreadStages, suggestStages } from "@/lib/todos/goalCoach";
import { goalContext } from "@/lib/todos/goalSteps";
import { loadWith, smaller, type Load } from "@/lib/todos/goalWork";
import { BOOKS_SOURCE, cleanPlan, GOAL_AREAS, GOAL_KINDS, goalArea, goalYear, PIANO_SOURCE, planProblem, quarterEnd, SAVINGS_SOURCE, SPENDING_SOURCE, WEIGHT_SOURCE, type GoalExample, type GoalKind, type GoalPlan, type GoalStage, type GoalWork } from "@/lib/todos/goals";
import { activeGoals, addGoal, updateGoal, useLogItems, type Goal } from "@/lib/todos/plannerSettings";
import { parseQuickAdd } from "@/lib/todos/quickAdd";
import { addTodo, getTodayDate, shiftDate, syncPlanner } from "@/lib/todos/todos";
import { GoalSource, type SourceDraft } from "./GoalSource";
import { firstSteps, StepIdeas } from "./GoalSteps";
import { Icon } from "./Icon";
import { formatShortDate } from "./planner";
import { BTN, FIELD, FOOT, PRIMARY, Section, WIDE } from "./TaskDetails";
import { TooMany, type Fit } from "./TooMany";
import { Window } from "./Window";

const newId = () => crypto.randomUUID();
const num = (s: string): number | undefined => {
  const n = Number(s.replace(/[,₹\s]/g, ""));
  return s.trim() && Number.isFinite(n) ? n : undefined;
};
const STEPS = ["Area", "Result", "Why and when", "Steps"];

// Adds a step to a goal from a line of the add box's shorthand, on `day` unless the line names another.
export async function addGoalStep(line: string, goalId: string, day: string): Promise<void> {
  const q = parseQuickAdd(line);
  if (!q.text) return;
  const schedule = q.start !== undefined ? { start: q.start, duration: q.duration } : undefined;
  const to = q.date ?? day;
  // Another day's month may not be on this device yet.
  if (to !== getTodayDate()) await syncPlanner([to]);
  addTodo(q.text, to, q.priority, schedule, q.repeat ?? q.daily, undefined, q.tag, { due: q.due, goalId });
}

// Makes a goal by asking a few things in turn (area, result, why and when, steps), or edits one with everything on one
// page. Only the result has to be filled in. When all goals together would be too much, it asks about that before saving. From December on, a new goal is for the coming year.
export function GoalGuide({ goal, area: startArea, onClose, onSaved }: { goal?: Goal; area?: string; onClose: () => void; onSaved: (message: string) => void }) {
  const today = getTodayDate();
  const plan = goalYear(today);
  const items = useLogItems();
  const [step, setStep] = useState(goal ? -1 : startArea ? 1 : 0); // -1: editing, everything at once
  const [area, setArea] = useState(goal?.area ?? startArea ?? "");
  const [name, setName] = useState(goal?.name ?? "");
  const [kind, setKind] = useState<GoalKind | "">(goal?.kind ?? "");
  const [target, setTarget] = useState(goal?.target?.toString() ?? "");
  const [from, setFrom] = useState(goal?.from?.toString() ?? "");
  const [unit, setUnit] = useState(goal?.unit ?? "");
  const [per, setPer] = useState<"week" | "month">(goal?.per ?? "week");
  const [link, setLink] = useState<SourceDraft>({ source: goal?.source, accounts: goal?.accounts, count: goal?.count, category: goal?.category });
  const source = link.source ?? "";
  const setSource = (s: string) => setLink({ source: s || undefined });
  const [work, setWork] = useState<GoalWork[] | null>(goal ? (goal.work ?? []) : null); // null: not come to yet
  const [habits, setHabits] = useState<string[]>(goal?.habits ?? []);
  const [load, setLoad] = useState<Load | null>(null); // too much with this goal: what to do is being asked
  const [fit, setFit] = useState<Fit>("later");
  const [id] = useState(goal?.id ?? newId);
  const [stages, setStages] = useState<GoalStage[]>(goal?.stages ?? []);
  const [stage, setStage] = useState("");
  const [why, setWhy] = useState(goal?.why ?? "");
  const [startOn, setStartOn] = useState(goal ? (goal.startOn ?? "") : plan.start);
  const [by, setBy] = useState(goal ? (goal.by ?? "") : plan.end);
  const [quarter, setQuarter] = useState("");
  const [first, setFirst] = useState("");
  const [hint, setHint] = useState("What's the smallest thing you could do?");
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const picked = goalArea(area);
  const editing = step === -1;
  const at = (n: number) => editing || (step === n && !load);
  const counts = kind === "number" || kind === "habit" || kind === "limit" || kind === "level";
  const sources = kind === "level" ? [{ id: WEIGHT_SOURCE, label: "Weight in the check-in" }] : items.filter((i) => kind === "habit" || i.kind === "number").map((i) => ({ id: i.id, label: `${i.label} in the day log` }));
  const quarterDay = quarterEnd(startOn > today ? startOn : today);

  const useExample = (e: GoalExample) => {
    setName(e.name);
    setKind(e.kind);
    setTarget(e.target?.toString() ?? "");
    setUnit(e.unit ?? "");
    setPer(e.per ?? "week");
    // Piano's minutes and Books' listening are day log items once they're linked there.
    const own = area === "piano" && e.kind === "habit" ? items.find((i) => i.from === "piano")?.id : undefined;
    setSource(own ?? (e.source === WEIGHT_SOURCE || e.source === BOOKS_SOURCE || items.some((i) => i.id === e.source) ? (e.source ?? "") : ""));
    setStages((e.stages ?? []).map((text) => ({ id: newId(), text })));
    setHint(e.step);
    setProblem("");
  };
  const addStage = () => {
    if (!stage.trim()) return;
    setStages((all) => [...all, { id: newId(), text: stage.trim() }]);
    setStage("");
  };
  const build = (): GoalPlan => ({
    area: area || undefined,
    why,
    kind: kind || undefined,
    startOn: startOn || undefined,
    ...(counts ? { target: num(target), unit: kind === "habit" ? undefined : unit, ...link } : {}),
    ...(work?.length ? { work } : {}),
    ...(habits.length && kind !== "habit" ? { habits } : {}),
    ...(kind === "level" ? { from: num(from) } : {}),
    ...(kind === "habit" || kind === "limit" ? { per } : {}),
    stages: [...stages, ...(stage.trim() ? [{ id: newId(), text: stage.trim() }] : []), ...(quarter.trim() ? [{ id: newId(), text: quarter.trim(), by: quarterDay }] : [])],
  });
  const next = () => {
    if (step === 1) {
      const why = name.trim() ? planProblem(build()) : "Say what you want to have done";
      setProblem(why ?? "");
      if (why) return;
    }
    if (step === 2 && by && startOn && by < startOn) return setProblem("The end is before the start");
    setProblem("");
    // Habits that help, or else the first idea, are there to begin with.
    if (step === 2 && !work) {
      const start = firstSteps({ ...build(), name, by: by || undefined }, today);
      setWork(start.work);
      setHabits(start.habits);
    }
    setStep(step + 1);
  };
  const draft = (plan: GoalPlan = build()): Goal => ({ ...cleanPlan(plan), id, name: name.trim(), createdAt: Date.now(), ...(by ? { by } : {}) });
  // The start of the quarter after the goal's own start, when that still leaves it time.
  const nextQuarter = shiftDate(quarterEnd(startOn > today ? startOn : today), 1);
  const later = !by || nextQuarter < by ? nextQuarter : null;
  const save = async () => {
    if (saving) return;
    if (by && startOn && by < startOn) return setProblem("The end is before the start");
    if (goal) {
      const why = name.trim() ? updateGoal(goal.id, { name, by, plan: build() }) : "Give the goal a name";
      if (why) return setProblem(why);
      onSaved(`Saved “${name.trim()}”`);
      return onClose();
    }
    let plan = build();
    if (!load) {
      const all = loadWith(draft(plan), activeGoals(), goalContext(today));
      if (all.tooMuch && !addProblem(plan)) {
        setFit(later ? "later" : "smaller");
        return setLoad(all);
      }
    } else if (fit === "later" && later) plan = { ...plan, startOn: later };
    else if (fit === "smaller") plan = { ...plan, ...cleanPlan(smaller(draft(plan))) };
    const start = plan.startOn ?? today;
    const why = addGoal(name, by || undefined, plan, id);
    if (why) {
      setProblem(why);
      setLoad(null);
      return setStep(1);
    }
    setSaving(true);
    if (first.trim()) await addGoalStep(first, id, start > today ? start : today);
    onSaved(`Added “${name.trim()}”`);
    onClose();
  };
  const addProblem = (plan: GoalPlan) => (name.trim() ? planProblem(plan) : "Give the goal a name");
  const choice = (on: boolean) => `${on ? PRIMARY : BTN} text-left`;

  return (
    <Window label={goal ? "Edit goal" : "New goal"} onClose={() => !name.trim() && onClose()}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (editing || step === 3) void save();
          else next();
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-black leading-tight [font-stretch:110%]">{load ? (load.usual === null ? "That's a lot at once" : "That's more than you usually manage") : goal ? "Edit goal" : step === 0 ? `What matters in ${plan.year}?` : (picked?.ask ?? "What do you want to have done?")}</h2>
            {!goal && !load && (
              <p className="mt-1 font-bfm text-[11px] uppercase text-bf-muted">
                Step {step + 1} of {STEPS.length} · {STEPS[step]}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-bf-s2">
            <Icon name="x" />
          </button>
        </div>

        {load && <TooMany goal={draft()} load={load} later={later} fit={fit} onFit={setFit} />}
        {at(0) && (
          <div role="group" aria-label="Area" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {GOAL_AREAS.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={area === a.id}
                onClick={() => {
                  setArea(a.id);
                  if (!editing) setStep(1);
                }}
                className={`flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-extrabold ${area === a.id ? "bg-bf-ink text-bf-bg" : "bg-bf-s2"}`}
              >
                <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: a.color }} />
                {a.label}
              </button>
            ))}
          </div>
        )}

        {at(1) && (
          <>
            {!editing && !!picked?.examples.length && (
              <Section label="Start from an example, then change it">
                <div className="flex flex-wrap gap-1.5">
                  {picked.examples.map((e) => (
                    <button key={e.name} type="button" onClick={() => useExample(e)} className={BTN}>
                      {e.name}
                    </button>
                  ))}
                </div>
              </Section>
            )}
            <Section label="The result you want">
              <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Goal" placeholder="Read 12 books" className={`${FIELD} min-h-11`} />
            </Section>
            <Section label="How will you know?">
              <div role="group" aria-label="Type of goal" className="grid gap-1.5 sm:grid-cols-2">
                {GOAL_KINDS.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    aria-pressed={kind === k.id}
                    onClick={() => {
                      setKind(kind === k.id ? "" : k.id);
                      setSource("");
                      setProblem("");
                    }}
                    className={choice(kind === k.id)}
                  >
                    {k.label}
                    <span className="block text-xs font-normal opacity-75">{k.hint}</span>
                  </button>
                ))}
              </div>
            </Section>
            {counts && (
              <div className="flex flex-wrap items-end gap-2 text-sm font-semibold">
                {kind === "level" && (
                  <label className="flex flex-col gap-1 text-xs">
                    From
                    <input inputMode="decimal" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Starts at" placeholder="80" className={`${FIELD} w-24`} />
                  </label>
                )}
                <label className="flex flex-col gap-1 text-xs">
                  {kind === "habit" ? "Days" : kind === "limit" ? "At most" : "Target"}
                  <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Target" placeholder={kind === "habit" ? "5" : "12"} className={`${FIELD} w-28`} />
                </label>
                {kind !== "habit" && (
                  <label className="flex flex-col gap-1 text-xs">
                    Unit
                    <input value={unit} onChange={(e) => setUnit(e.target.value)} aria-label="Unit" placeholder="books, ₹, kg" maxLength={12} className={`${FIELD} w-28`} />
                  </label>
                )}
                {(kind === "habit" || kind === "limit") && (
                  <label className="flex flex-col gap-1 text-xs">
                    Every
                    <select value={per} onChange={(e) => setPer(e.target.value as "week" | "month")} aria-label="Every" className={FIELD}>
                      <option value="week">week</option>
                      <option value="month">month</option>
                    </select>
                  </label>
                )}
                {(kind === "habit" || kind === "level") && (
                <label className="flex min-w-0 flex-col gap-1 text-xs">
                  Counted from
                  <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Counted from" className={FIELD}>
                    <option value="">I&apos;ll log it on the goal</option>
                    {sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                )}
              </div>
            )}
            {(kind === "number" || kind === "limit") && (
              <GoalSource
                kind={kind}
                value={link}
                onChange={(v) => {
                  setLink(v);
                  setProblem("");
                  if (!unit.trim() || v.source !== link.source) {
                    if (v.source === SAVINGS_SOURCE || v.source === SPENDING_SOURCE) setUnit("₹");
                    if (v.source === BOOKS_SOURCE) setUnit("books");
                    if (v.source === PIANO_SOURCE) setUnit("songs");
                  }
                }}
                items={items.filter((i) => i.kind === "number")}
                plan={build()}
                by={by || undefined}
              />
            )}
            {(kind === "project" || (editing && stages.length > 0)) && (
              <Section label="Stages">
                <ul className="flex flex-col gap-1.5">
                  {stages.map((s) => (
                    <li key={s.id} className="flex flex-wrap items-center gap-1.5">
                      <input value={s.text} onChange={(e) => setStages((all) => all.map((x) => (x.id === s.id ? { ...x, text: e.target.value } : x)))} aria-label="Stage" className={`${FIELD} flex-1 basis-40`} />
                      <input type="date" value={s.by ?? ""} onChange={(e) => setStages((all) => all.map((x) => (x.id === s.id ? { ...x, by: e.target.value || undefined } : x)))} aria-label={`Date for “${s.text}”`} className={FIELD} />
                      <button type="button" onClick={() => setStages((all) => all.filter((x) => x.id !== s.id))} aria-label={`Remove “${s.text}”`} className="px-1 text-bf-muted">
                        <Icon name="x" />
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="flex gap-1.5">
                  <input
                    value={stage}
                    onChange={(e) => setStage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter" || !stage.trim()) return;
                      e.preventDefault(); // adds the stage, doesn't go on
                      addStage();
                    }}
                    aria-label="New stage"
                    placeholder="Add a stage"
                    className={`${FIELD} flex-1`}
                  />
                  <button type="button" onClick={addStage} className={BTN}>
                    Add
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {!stages.length && (
                    <button type="button" onClick={() => setStages(suggestStages({ name, area, unit }).map((text) => ({ id: newId(), text })))} className={BTN}>
                      Suggest stages
                    </button>
                  )}
                  {by && stages.some((s) => !s.by && !s.doneAt) && (
                    <button type="button" onClick={() => setStages((all) => spreadStages(all, startOn > today ? startOn : today, by))} className={BTN}>
                      Spread them until {formatShortDate(by)}
                    </button>
                  )}
                </div>
              </Section>
            )}
          </>
        )}

        {at(2) && (
          <>
            <Section label="Why does it matter? You'll see this when it gets hard">
              <textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={2} maxLength={200} aria-label="Why it matters" placeholder="So that I…" className={`${FIELD} resize-y`} />
            </Section>
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-xs font-semibold">
                Starts
                <input type="date" value={startOn} onChange={(e) => setStartOn(e.target.value)} aria-label="Starts" className={FIELD} />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold">
                Done by
                <input type="date" value={by} onChange={(e) => setBy(e.target.value)} aria-label="Done by" className={FIELD} />
              </label>
            </div>
            <Section label={`What should be true by ${formatShortDate(quarterDay)}?`}>
              <input value={quarter} onChange={(e) => setQuarter(e.target.value)} aria-label="By the end of the quarter" placeholder="Optional: the first quarter's piece of it" className={FIELD} />
            </Section>
          </>
        )}

        {at(3) && <StepIdeas goal={{ ...build(), name, by: by || undefined }} work={work ?? []} onChange={setWork} habits={habits} onHabits={setHabits} />}
        {step === 3 && !load && (
          <Section label={startOn > today ? `Something small to start with on ${formatShortDate(startOn)}` : "Something small to start with today"}>
            <input value={first} onChange={(e) => setFirst(e.target.value)} aria-label="First step" placeholder={hint} className={`${FIELD} min-h-11`} />
            <p className="text-xs text-bf-muted">You can add a day and time (“{shiftDate(today, 1).slice(8)} {new Date(shiftDate(today, 1) + "T00:00:00").toLocaleDateString("en-US", { month: "short" }).toLowerCase()} 7am”), or make it repeat (“3x week”).</p>
          </Section>
        )}

        {problem && <p role="alert" className="text-sm font-bold text-bf-late">{problem}</p>}
        <div className={`flex gap-2 border-t border-bf-s2 pt-3.5 ${FOOT}`}>
          {step > 0 && (
            <button type="button" onClick={() => (load ? setLoad(null) : setStep(step - 1))} className={`${WIDE} bg-bf-s2`}>
              Back
            </button>
          )}
          <span className="flex-1" />
          <button type="submit" disabled={saving || (step === 0 && !area)} className={`${WIDE} bg-bf-ink text-bf-bg disabled:opacity-40`}>
            {editing || load ? "Save goal" : step === 3 ? "Add goal" : "Next"}
          </button>
        </div>
      </form>
    </Window>
  );
}
