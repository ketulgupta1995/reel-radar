"use client";

import { useMemo, useState } from "react";
import { COACH_ASKS, suggestSteps, timesLabel, weeklyMinutes, type CoachGoal, type StepIdea } from "@/lib/goalCoach";
import { MAX_STAGE, MAX_WORK, type GoalWork } from "@/lib/goals";
import { patchGoal, type Goal } from "@/lib/plannerSettings";
import { getTodayDate } from "@/lib/todos";
import { Icon } from "./Icon";
import { fmtDuration, LengthSelect } from "./planner";
import { BTN, FIELD, FOOT, Section, WIDE } from "./TaskDetails";
import { Window } from "./Window";

const newId = () => crypto.randomUUID();
// How often a step comes: the value is "0" (once), "3" (a week) or "m1" (a month).
const OFTEN = ["0", "1", "2", "3", "4", "5", "6", "7", "m1", "m2"];
const often = (w: Pick<GoalWork, "times" | "per">) => `${w.per === "month" && w.times ? "m" : ""}${w.times}`;
const fromOften = (v: string): Pick<GoalWork, "times" | "per"> => ({ times: Number(v.replace("m", "")), per: v.startsWith("m") ? "month" : undefined });
const label = (v: string) => {
  const text = timesLabel(fromOften(v));
  return v === "0" ? "Just once" : v === "7" ? "Every day" : text[0].toUpperCase() + text.slice(1);
};
const toWork = ({ why: _w, pick: _p, ...idea }: StepIdea): GoalWork => ({ id: newId(), ...idea });
export const firstWork = (goal: CoachGoal, today: string): GoalWork[] => suggestSteps(goal, today).filter((i) => i.pick).map(toWork);

// Help to say what to do for a goal: the steps picked so far, each with how long and how often, ideas from the goal's
// name to add with a tap, and three questions for when none of them fits. An answer becomes a step.
export function StepIdeas({ goal, work, onChange }: { goal: CoachGoal; work: GoalWork[]; onChange: (work: GoalWork[]) => void }) {
  const today = getTodayDate();
  const [asking, setAsking] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [own, setOwn] = useState("");
  const { name, area, kind, target, unit, per, startOn, by } = goal;
  const ideas = useMemo(() => suggestSteps({ name, area, kind, target, unit, per, startOn, by }, today), [name, area, kind, target, unit, per, startOn, by, today]);
  const open = ideas.filter((i) => !work.some((w) => w.text.toLowerCase() === i.text.toLowerCase()));
  const change = (id: string, patch: Partial<GoalWork>) => onChange(work.map((w) => (w.id === id ? { ...w, ...patch } : w)));
  const add = (w: Omit<GoalWork, "id">) => work.length < MAX_WORK && onChange([...work, { id: newId(), ...w }]);
  const answer = (a: (typeof COACH_ASKS)[number]) => {
    const text = answers[a.id]?.trim();
    if (!text) return;
    add({ text, minutes: a.minutes, times: a.times });
    setAnswers({ ...answers, [a.id]: "" });
  };
  const addOwn = () => {
    if (!own.trim()) return;
    add({ text: own.trim(), minutes: 30, times: 2 });
    setOwn("");
  };
  const enter = (e: React.KeyboardEvent, act: () => void) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    act();
  };
  const weekly = weeklyMinutes(work);
  return (
    <>
      <Section label="What will you do for it?">
        {work.length > 0 ? (
          <ul aria-label="Steps picked" className="flex flex-col gap-1.5">
            {work.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-1.5 rounded-xl bg-bf-s2 p-1.5">
                <input value={w.text} maxLength={MAX_STAGE} onChange={(e) => change(w.id, { text: e.target.value })} aria-label="Step" className={`${FIELD} flex-1 basis-44 bg-transparent font-extrabold`} />
                <LengthSelect value={w.minutes} onChange={(minutes) => change(w.id, { minutes })} label={`How long “${w.text}” takes`} className={`${FIELD} bg-bf-bg`} />
                <select value={often(w)} onChange={(e) => change(w.id, fromOften(e.target.value))} aria-label={`How often “${w.text}”`} className={`${FIELD} bg-bf-bg`}>
                  {[...new Set([...OFTEN, often(w)])].map((v) => (
                    <option key={v} value={v}>
                      {label(v)}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => onChange(work.filter((x) => x.id !== w.id))} aria-label={`Take out “${w.text}”`} className="grid h-9 w-8 place-items-center text-bf-muted">
                  <Icon name="x" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-bf-muted">Pick one or two from the ideas below. Small ones you can keep up work best.</p>
        )}
        {weekly > 0 && <p className="text-xs text-bf-muted">About {fmtDuration(Math.max(5, Math.round(weekly / 5) * 5))} a week. The planner finds free time for these on Today and in your week.</p>}
      </Section>
      {open.length > 0 && (
        <Section label="Ideas for this goal">
          <ul className="flex flex-col gap-1.5">
            {open.map((i) => (
              <li key={i.text}>
                <button type="button" onClick={() => add(toWork(i))} className="flex min-h-11 w-full items-center gap-2.5 rounded-xl border-2 border-dashed border-bf-line px-3 py-1.5 text-left">
                  <Icon name="plus" className="shrink-0" />
                  <span className="min-w-0 flex-1 break-words text-sm font-bold">
                    {i.text}
                    {i.why && <span className="block text-xs font-normal text-bf-muted">{i.why}</span>}
                  </span>
                  <span className="shrink-0 font-bfm text-[11px] text-bf-muted">
                    {fmtDuration(i.minutes)} · {timesLabel(i)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <div className="flex flex-col gap-2">
        <div className="flex gap-1.5">
          <input value={own} onChange={(e) => setOwn(e.target.value)} onKeyDown={(e) => enter(e, addOwn)} maxLength={MAX_STAGE} aria-label="Your own step" placeholder="Or your own step" className={`${FIELD} flex-1`} />
          <button type="button" onClick={addOwn} className={BTN}>
            Add step
          </button>
        </div>
        <button type="button" onClick={() => setAsking((v) => !v)} aria-expanded={asking} className="min-h-9 self-start text-[13px] font-bold underline underline-offset-4">
          None of these fit? Answer 3 short questions
        </button>
        {asking &&
          COACH_ASKS.map((a) => (
            <label key={a.id} className="flex flex-col gap-1 text-[13px] font-bold">
              {a.ask}
              <span className="flex gap-1.5">
                <input value={answers[a.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [a.id]: e.target.value })} onKeyDown={(e) => enter(e, () => answer(a))} maxLength={MAX_STAGE} placeholder={a.hint} className={`${FIELD} flex-1`} />
                <button type="button" onClick={() => answer(a)} aria-label={`Add the answer to “${a.ask}”`} className={BTN}>
                  Add
                </button>
              </span>
            </label>
          ))}
      </div>
    </>
  );
}

// The same help for a goal that's already there.
export function StepsWindow({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved: (message: string) => void }) {
  const [work, setWork] = useState<GoalWork[]>(() => goal.work ?? firstWork(goal, getTodayDate()));
  const save = () => {
    const kept = work.map((w) => ({ ...w, text: w.text.trim() })).filter((w) => w.text);
    patchGoal(goal.id, { work: kept.length ? kept : undefined });
    onSaved(kept.length ? `${kept.length} ${kept.length === 1 ? "step" : "steps"} for “${goal.name}”` : `No steps for “${goal.name}”`);
    onClose();
  };
  return (
    <Window label={`Steps for “${goal.name}”`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-2xl font-black leading-tight [font-stretch:110%]">Steps for this goal</h2>
            <p className="mt-1 break-words text-sm text-bf-muted">{goal.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-bf-s2">
            <Icon name="x" />
          </button>
        </div>
        <StepIdeas goal={goal} work={work} onChange={setWork} />
        <div className={`flex border-t border-bf-s2 pt-3.5 ${FOOT}`}>
          <span className="flex-1" />
          <button type="button" onClick={save} className={`${WIDE} bg-bf-ink text-bf-bg`}>
            Save steps
          </button>
        </div>
      </div>
    </Window>
  );
}
