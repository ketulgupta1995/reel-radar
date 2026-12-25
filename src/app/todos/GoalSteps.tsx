"use client";

import { useMemo, useState } from "react";
import { COACH_ASKS, helpfulHabits, suggestSteps, timesLabel, weeklyMinutes, type CoachGoal, type StepIdea } from "@/lib/todos/goalCoach";
import { MAX_STAGE, MAX_WORK, WEIGHT_SOURCE, type GoalWork } from "@/lib/todos/goals";
import { pickableHabits, targetLabel } from "@/lib/todos/plannerHabits";
import { patchGoal, type Goal, type LogItemDef } from "@/lib/todos/plannerSettings";
import { getTodayDate } from "@/lib/todos/todos";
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
// What a new goal starts with: the habits you already have that help it, else the first idea.
export function firstSteps(goal: CoachGoal, today: string): { habits: string[]; work: GoalWork[] } {
  const habits = helpfulHabits(goal, pickableHabits()).map((h) => h.id);
  return { habits, work: habits.length ? [] : suggestSteps(goal, today).filter((i) => i.pick).map(toWork) };
}

// Habits from the day log that help reach a goal. They're ticked there as always and never become tasks.
function HabitPicks({ goal, picked, onChange }: { goal: CoachGoal; picked: string[]; onChange: (ids: string[]) => void }) {
  const [items] = useState(pickableHabits);
  const [all, setAll] = useState(false);
  const likely = new Set([...helpfulHabits(goal, items).map((i) => i.id), ...picked]);
  const shown = all ? items : items.filter((i) => likely.has(i.id));
  const about = (i: LogItemDef) => targetLabel(i) || "no target";
  return (
    <Section label="Habits that help">
      <p className="text-xs text-bf-muted">You tick them in your day as you do now. The goal shows how they&apos;re going, and no tasks are made.</p>
      <div role="group" aria-label="Habits that help" className="flex flex-wrap gap-1.5">
        {shown.map((i) => {
          const on = picked.includes(i.id);
          return (
            <button key={i.id} type="button" aria-pressed={on} onClick={() => onChange(on ? picked.filter((x) => x !== i.id) : [...picked, i.id].slice(0, MAX_WORK))} className={`min-h-11 max-w-full rounded-xl px-3 py-1.5 text-left text-sm font-extrabold ${on ? "bg-bf-ink text-bf-bg" : "bg-bf-s2"}`}>
              <span className="break-words">{i.label}</span> <span className="block font-bfm text-[11px] font-normal opacity-75">{about(i)}</span>
            </button>
          );
        })}
        {!all && shown.length < items.length && (
          <button type="button" onClick={() => setAll(true)} className="min-h-11 px-2 text-[13px] font-bold underline underline-offset-4">
            {shown.length ? "Show all habits" : "Pick from my habits"}
          </button>
        )}
      </div>
    </Section>
  );
}

// Help to say what to do for a goal: the steps picked so far, each with how long and how often, ideas from the goal's
// name to add with a tap, and three questions for when none of them fits. An answer becomes a step.
export function StepIdeas({ goal, work, onChange, habits, onHabits }: { goal: CoachGoal; work: GoalWork[]; onChange: (work: GoalWork[]) => void; habits: string[]; onHabits: (ids: string[]) => void }) {
  const today = getTodayDate();
  const [asking, setAsking] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [own, setOwn] = useState("");
  const { name, area, kind, target, unit, per, startOn, by } = goal;
  const ideas = useMemo(() => suggestSteps({ name, area, kind, target, unit, per, startOn, by }, today), [name, area, kind, target, unit, per, startOn, by, today]);
  // An idea that is one of the habits by another name would ask for the same thing twice, and so would weighing yourself when the check-in has it.
  const names = habits.flatMap((id) => pickableHabits().find((h) => h.id === id)?.label.toLowerCase() ?? []);
  const open = ideas.filter((i) => !work.some((w) => w.text.toLowerCase() === i.text.toLowerCase()) && !names.includes(i.text.toLowerCase()) && !(goal.source === WEIGHT_SOURCE && /^weigh\b/i.test(i.text)));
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
      {kind !== "habit" && <HabitPicks goal={goal} picked={habits} onChange={onHabits} />}
      <Section label={habits.length ? "Anything else you will do for it?" : "What will you do for it?"}>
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
          <p className="text-sm text-bf-muted">{habits.length ? "Nothing else is needed. You can add a step the planner finds time for." : "Pick one or two from the ideas below. Small ones you can keep up work best."}</p>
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
  const [first] = useState(() => (goal.work || goal.habits ? { work: goal.work ?? [], habits: goal.habits ?? [] } : firstSteps(goal, getTodayDate())));
  const [work, setWork] = useState<GoalWork[]>(first.work);
  const [habits, setHabits] = useState(first.habits);
  const save = () => {
    const kept = work.map((w) => ({ ...w, text: w.text.trim() })).filter((w) => w.text);
    patchGoal(goal.id, { work: kept.length ? kept : undefined, habits: habits.length ? habits : undefined });
    const picked = [[habits.length, "habit"], [kept.length, "step"]].filter(([n]) => n).map(([n, what]) => `${n} ${what}${n === 1 ? "" : "s"}`);
    onSaved(picked.length ? `${picked.join(" and ")} for “${goal.name}”` : `No steps for “${goal.name}”`);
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
        <StepIdeas goal={goal} work={work} onChange={setWork} habits={habits} onHabits={setHabits} />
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
