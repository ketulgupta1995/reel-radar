"use client";

import { useEffect, useMemo, useState } from "react";
import { fmtCount, goalStart, hasStarted, lateStages, stagesAhead, wantsStep, type GoalStatus, type GoalVerdict } from "@/lib/todos/goalProgress";
import { timesLabel } from "@/lib/todos/goalCoach";
import { isLinkedEntry, LINKS_EVENT, measuredGoals, refreshGoalLinks } from "@/lib/todos/goalLinks";
import { addGoalTask, goalContext, settleStages, stuckBehind, weekSessions } from "@/lib/todos/goalSteps";
import { habitsThisWeek, verdictOf, type HabitWeek, type Stuck } from "@/lib/todos/goalWork";
import { BOOKS_SOURCE, PIANO_SOURCE, keepsEntries, fmtAmount, fromMoney, GOAL_AREAS, goalArea, goalYear, isPaused, quarterEnd, SAVINGS_SOURCE, TASKS_SOURCE, WEIGHT_SOURCE, type GoalStage } from "@/lib/todos/goals";
import { computeGoalProgress, type GoalProgress } from "@/lib/todos/plannerInsights";
import { addGoalEntries, allLogItems, deleteGoal, loadGoals, logGoal, patchGoal, removeGoalEntry, reorderGoals, setGoalArchived, setGoalDone, setGoalStage, skipGoalEntry, tagColor, tagLabel, useGoals, type Goal } from "@/lib/todos/plannerSettings";
import { weekStart } from "@/lib/todos/plannerStats";
import { getTodayDate, loadAllTodos, loadDailyTasks, moveTodoToDate, normalizeRepeat, shiftDate, syncAllPlanner, syncPlanner } from "@/lib/todos/todos";
import { Arrange } from "./Arrange";
import { daysUntil } from "./Deadlines";
import { GoalBehind } from "./GoalBehind";
import { addGoalStep, GoalGuide } from "./GoalGuide";
import { StepsWindow } from "./GoalSteps";
import { GoalWeek } from "./GoalWeek";
import { HalfRow, Halves } from "./Halves";
import { fmtDuration, formatDate, formatShortDate } from "./planner";
import { repeatLabel } from "./RepeatPicker";
import { Icon } from "./Icon";

const FIELD = "rounded-lg bg-bf-s2 px-2.5 py-1.5 text-sm font-semibold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";

// "12 days left", "today", "3 days past".
function timeLeft(by: string, today: string): string {
  const left = daysUntil(by, today);
  if (left === 0) return "today";
  const n = Math.abs(left);
  return `${n} ${n === 1 ? "day" : "days"} ${left > 0 ? "left" : "past"}`;
}

// Bigger aims as tiles, in the colour of the tag their tasks use most, with what's been done and the next step.
// `split` (a laptop) lists them as rows, the ones that need something first, beside the picked one's tile. There the New
// goal button is in Plans' header (`adding`), and `nextEvent` joins the line on top.
type GoalsProps = { onOpenDay: (date: string) => void; onMessage: (text: string) => void; initialArchived?: boolean; split?: boolean; adding?: boolean; onAdding?: (on: boolean) => void; nextEvent?: React.ReactNode };
export function Goals({ onOpenDay, onMessage, initialArchived = false, split = false, adding = false, onAdding, nextEvent }: GoalsProps) {
  const goals = useGoals();
  const [today, setToday] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [guide, setGuide] = useState<{ goal?: Goal; area?: string } | null>(null);
  const [steps, setSteps] = useState<Goal | null>(null); // whose steps are being picked
  const [behind, setBehind] = useState<{ goal: Goal; stuck: Stuck } | null>(null);
  const [week, setWeek] = useState(false);
  const [only, setOnly] = useState(""); // the area shown; "" = all
  const [showAchieved, setShowAchieved] = useState(false);
  const [showArchived, setShowArchived] = useState(initialArchived);
  const [arranging, setArranging] = useState(false);
  const [picked, setPicked] = useState(""); // the goal in the right half
  const [showStages, setShowStages] = useState(false);

  // Today comes from the browser, so it's read after the first render. Steps can be on any day: pull them all.
  useEffect(() => {
    setToday(getTodayDate());
    const again = () => setVersion((v) => v + 1);
    window.addEventListener(LINKS_EVENT, again);
    syncAllPlanner().then(async () => {
      settleStages();
      again();
      await refreshGoalLinks();
    });
    return () => window.removeEventListener(LINKS_EVENT, again);
  }, []);
  // A goal just linked to another app gets its number at once.
  const links = goals.map((g) => `${g.id}${g.source}${g.accounts}${g.count}${g.category}${g.startOn}`).join();
  useEffect(() => {
    if (today) void refreshGoalLinks();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [links]);

  // Archived wins over achieved: a goal that's both shows only under Archived.
  const active = goals.filter((g) => !g.doneAt && !g.archivedAt);
  const achieved = goals.filter((g) => g.doneAt && !g.archivedAt);
  const archived = goals.filter((g) => g.archivedAt);
  const areas = GOAL_AREAS.filter((a) => active.some((g) => g.area === a.id));
  const shown = areas.some((a) => a.id === only) ? active.filter((g) => g.area === only) : active;
  // One verdict per goal, for its tile and the summary.
  const { verdicts, helping, needs, stuck, sessions } = useMemo(() => {
    const verdicts = new Map<string, GoalVerdict>();
    const helping = new Map<string, HabitWeek[]>();
    const needs = new Set<string>(); // behind, over, ended, or without a next step
    if (!today) return { verdicts, helping, needs, stuck: [], sessions: 0 };
    const ctx = goalContext(today);
    const [days, daily] = split ? [loadAllTodos(), loadDailyTasks()] : [{}, []];
    for (const g of goals) {
      const v = verdictOf(g, ctx);
      if (v) verdicts.set(g.id, v);
      if (g.habits) helping.set(g.id, habitsThisWeek(g, ctx));
      const off = v?.status === "behind" || v?.status === "over" || (!!g.by && g.by < today && v?.status !== "reached");
      if (split && (off || noNextStep(g, computeGoalProgress(g.id, days, daily, weekStart(today), shiftDate(weekStart(today), 6)), v, today))) needs.add(g.id);
    }
    return { verdicts, helping, needs, stuck: stuckBehind(goals.filter((g) => !g.doneAt && !g.archivedAt), ctx), sessions: weekSessions(ctx, today).length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goals, today, version, split]);
  const having = (...s: GoalStatus[]) => active.filter((g) => s.includes(verdicts.get(g.id)?.status as GoalStatus)).length;
  const summary = [[having("on"), "on track"], [having("behind", "over"), "need attention"], [having("reached"), "reached"], [having("soon"), "start later"], [having("paused"), "paused"]].filter(([n]) => n).map(([n, what]) => `${n} ${what}`);
  const ahead = today ? stagesAhead(active, today, quarterEnd) : null;

  const closeGuide = () => {
    setGuide(null);
    onAdding?.(false);
  };
  const tile = (g: Goal, split = false) => (
    <GoalTile key={g.id} split={split} goal={g} verdict={verdicts.get(g.id) ?? null} habits={helping.get(g.id) ?? []} onEdit={() => setGuide({ goal: g })} onSteps={() => setSteps(g)} today={today!} version={version} onChange={() => setVersion((v) => v + 1)} onOpenDay={onOpenDay} onMessage={onMessage} />
  );
  const windows = (
    <>
      {(guide || adding) && (
        <GoalGuide
          goal={guide?.goal}
          area={guide?.area}
          onClose={closeGuide}
          onSaved={(text) => {
            setVersion((v) => v + 1);
            const fresh = loadGoals().find((g) => !goals.some((old) => old.id === g.id));
            if (fresh) {
              setPicked(fresh.id);
              setOnly("");
            }
            onMessage(text);
          }}
        />
      )}
      {steps && <StepsWindow goal={steps} onClose={() => setSteps(null)} onSaved={onMessage} />}
      {behind && <GoalBehind goal={behind.goal} stuck={behind.stuck} onSteps={() => setSteps(behind.goal)} onClose={() => setBehind(null)} onDone={onMessage} />}
      {week && today && (
        <GoalWeek
          today={today}
          onClose={() => setWeek(false)}
          onAdded={(text) => {
            setVersion((v) => v + 1);
            onMessage(text);
          }}
        />
      )}
    </>
  );
  const decide = (
    <>
      {!arranging &&
        stuck.slice(0, 1).map((s) => ( // one at a time; the next comes once it's decided
          <button key={s.goal.id} onClick={() => setBehind(s)} className="flex min-h-11 items-center gap-2 rounded-2xl bg-bf-s1 px-3.5 py-2 text-left text-sm font-extrabold ring-2 ring-bf-late">
            <span className="min-w-0 flex-1 break-words">
              {s.goal.name} has been behind for {s.stuck.weeks} weeks
              {stuck.length > 1 && <span className="font-medium text-bf-muted"> · {stuck.length - 1} more</span>}
            </span>
            Decide
          </button>
        ))}

    </>
  );
  const filter = (
    <>
      {areas.length > 1 && !arranging && (
        <div role="group" aria-label="Show area" className="flex flex-wrap gap-1.5">
          {[{ id: "", label: "All" }, ...areas].map((a) => (
            <button key={a.id} onClick={() => setOnly(a.id)} aria-pressed={only === a.id} className={`min-h-9 rounded-lg px-2.5 text-xs font-bold ${only === a.id ? "bg-bf-ink text-bf-bg" : "bg-bf-s1"}`}>
              {a.label}
            </button>
          ))}
        </div>
      )}

    </>
  );
  const arrange = (
    <>
      {arranging && active.length > 0 && <Arrange label="Arrange goals" rows={active} onOrder={reorderGoals} onDone={() => setArranging(false)} />}

    </>
  );
  const empty = (
    <>
      {today && active.length === 0 && !arranging && (
        <div className="rounded-2xl border-2 border-dashed border-bf-line p-4 text-sm">
          <p className="text-bf-muted">No goals yet. Pick a part of your life to start with, and answer a few short questions. You&apos;ll get examples for {goalYear(today).year}.</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {GOAL_AREAS.map((a) => (
              <button key={a.id} onClick={() => setGuide({ area: a.id })} className="min-h-11 rounded-xl bg-bf-s1 px-3 font-extrabold">
                <span aria-hidden className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: a.color }} />
                {a.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
  const folds = (
    <>
      {achieved.length > 0 && (
        <section>
          <button onClick={() => setShowAchieved((v) => !v)} aria-expanded={showAchieved} className="px-0.5 py-1.5 font-bfm text-[11px] uppercase tracking-[.08em] text-bf-muted">
            Achieved · {achieved.length} <Icon name={showAchieved ? "chevronUp" : "chevronDown"} />
          </button>
          {showAchieved && (
            <ul className="flex flex-col gap-1">
              {achieved.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bf-s1 px-3 py-2 text-sm">
                  <span className="min-w-0 break-words font-bold"><Icon name="check" className="mr-1" />{g.name}</span>
                  <button onClick={() => setGoalDone(g.id, false)} aria-label={`Reopen “${g.name}”`} className="rounded-lg bg-bf-s2 px-2.5 py-1 text-xs font-bold">
                    Reopen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {archived.length > 0 && (
        <section>
          <button onClick={() => setShowArchived((v) => !v)} aria-expanded={showArchived} className="px-0.5 py-1.5 font-bfm text-[11px] uppercase tracking-[.08em] text-bf-muted">
            Archived · {archived.length} <Icon name={showArchived ? "chevronUp" : "chevronDown"} />
          </button>
          {showArchived && (
            <ul className="flex flex-col gap-1">
              {archived.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bf-s1 px-3 py-2 text-sm">
                  <span className="min-w-0 break-words font-bold text-bf-muted">
                    {g.doneAt && <Icon name="check" className="mr-1" />}
                    {g.name}
                  </span>
                  <button onClick={() => setGoalArchived(g.id, false)} aria-label={`Unarchive “${g.name}”`} className="rounded-lg bg-bf-s2 px-2.5 py-1 text-xs font-bold">
                    Unarchive
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );

  if (split) {
    const groups = [
      { name: "Needs you", goals: shown.filter((g) => needs.has(g.id)) },
      { name: "Moving along", goals: shown.filter((g) => !needs.has(g.id)) },
    ].filter((g) => g.goals.length);
    const inOrder = groups.flatMap((g) => g.goals);
    const open = inOrder.find((g) => g.id === picked) ?? inOrder[0];
    const first = ahead?.stages[0];
    const link = "min-h-9 text-left text-sm text-bf-muted";
    return (
      <div className="flex flex-col gap-3">
        {windows}
        {(sessions > 0 || first || nextEvent) && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-2xl bg-bf-s1 py-1.5 pl-4 pr-3">
            {sessions > 0 && (
              <p className="flex items-center gap-3 text-sm font-extrabold">
                {sessions} {sessions === 1 ? "step" : "steps"} for your goals this week
                <button onClick={() => setWeek(true)} className="min-h-9 rounded-lg bg-gold px-3 text-xs text-bf-ontag">
                  Plan them
                </button>
              </p>
            )}
            <span className="flex-1" />
            {first && ahead && today && (
              <button onClick={() => setShowStages((v) => !v)} aria-expanded={showStages} className={link}>
                Next stage: <b className="text-bf-ink">{first.stage.text}</b>, <span className={first.stage.by! < today ? "text-bf-late" : ""}>{first.stage.by! < today ? "was due " : ""}{formatShortDate(first.stage.by!)}</span>{" "}
                <span className="ml-1 font-bold text-bf-ink underline underline-offset-2">{showStages ? "Hide" : ahead.stages.length > 1 ? `All ${ahead.stages.length} by ${formatShortDate(ahead.by)}` : "Show"}</span>
              </button>
            )}
            {nextEvent}
            {showStages && ahead && today && (
              <ul aria-label="Stages ahead" className="grid basis-full grid-cols-3 gap-x-8 border-t border-bf-line pt-1">
                {ahead.stages.map(({ goal, stage }) => (
                  <StageAhead key={stage.id} goal={goal} stage={stage} today={today} />
                ))}
              </ul>
            )}
          </div>
        )}
        {decide}
        {empty}
        {active.length > 0 && (
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">{filter}</div>
            {active.length > 1 && !arranging && (
              <button onClick={() => setArranging(true)} className="min-h-9 text-xs font-bold text-bf-muted underline">
                Arrange goals
              </button>
            )}
          </div>
        )}
        {today && open ? (
          <Halves
            label="Picked goal"
            open={open.id}
            left={
              <>
                {arrange}
                {!arranging &&
                  groups.map(({ name, goals }) => (
                    <section key={name} aria-label={name} className="flex flex-col gap-1.5">
                      <h3 className="px-0.5 text-sm font-black [font-stretch:110%]">
                        {name} <span className="font-semibold text-bf-muted">{goals.length}</span>
                      </h3>
                      {goals.map((g) => (
                        <GoalLine key={g.id} goal={g} verdict={verdicts.get(g.id) ?? null} on={g.id === open.id} onPick={() => setPicked(g.id)} />
                      ))}
                    </section>
                  ))}
                {folds}
              </>
            }
          >
            <ul>{tile(open, true)}</ul>
          </Halves>
        ) : (
          folds
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 rounded-2xl bg-bf-s1 p-2.5 pl-3.5">
        <p className="min-w-0 flex-1 text-sm font-semibold">{summary.length ? summary.join(" · ") : "What do you want from the year?"}</p>
        <button onClick={() => setGuide({})} className="shrink-0 rounded-lg bg-bf-s2 px-3.5 py-2 text-xs font-extrabold">
          New goal
        </button>
      </div>
      {windows}
      {sessions > 0 && !arranging && (
        <button onClick={() => setWeek(true)} className="flex min-h-11 items-center gap-2 rounded-2xl bg-bf-s1 py-2 pl-3.5 pr-2.5 text-left text-sm font-extrabold">
          <span className="min-w-0 flex-1">
            {sessions} {sessions === 1 ? "step" : "steps"} for your goals this week
          </span>
          <span className="shrink-0 rounded-lg bg-gold px-3 py-2 text-xs text-bf-ontag">Plan them</span>
        </button>
      )}
      {decide}

      {ahead && today && !arranging && (
        <section aria-label="Stages ahead" className="rounded-2xl bg-bf-s1 px-3.5 py-2.5">
          <h4 className="text-[13px] font-black uppercase [font-stretch:110%]">By {formatShortDate(ahead.by)}</h4>
          <ul>
            {ahead.stages.map(({ goal, stage }) => (
              <StageAhead key={stage.id} goal={goal} stage={stage} today={today} />
            ))}
          </ul>
        </section>
      )}

      {filter}

      {active.length > 1 && !arranging && (
        <button onClick={() => setArranging(true)} className="self-end text-xs font-bold text-bf-muted underline">
          Arrange goals
        </button>
      )}
      {arrange}

      {empty}
      {today && !arranging && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {shown.map((g) => tile(g))}
        </ul>
      )}


      {folds}
    </div>
  );
}

const StageTick = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button onClick={onClick} aria-label={label} className="grid h-9 w-7 shrink-0 place-items-center">
    <span aria-hidden className="h-5 w-5 rounded-md border-2 border-current opacity-70" />
  </button>
);

const StageAhead = ({ goal, stage, today }: { goal: Goal; stage: GoalStage; today: string }) => (
  <li className="flex items-center gap-2 border-t border-bf-line py-1 text-sm first:border-t-0">
    <StageTick label={`Finish stage “${stage.text}”`} onClick={() => setGoalStage(goal.id, stage.id, true)} />
    <span className="min-w-0 flex-1 break-words font-bold">
      {stage.text}
      <small className={`block text-xs font-normal ${stage.by! < today ? "text-bf-late" : "text-bf-muted"}`}>
        {goal.name} · {stage.by! < today ? "was due" : "by"} {formatShortDate(stage.by!)}
      </small>
    </span>
  </li>
);

// Nothing planned for a goal that wants a next step.
const noNextStep = (goal: Goal, progress: GoalProgress, verdict: GoalVerdict | null, today: string) => progress.open.length === 0 && progress.repeats.length === 0 && wantsStep(goal, today) && verdict?.status !== "reached";

const STATUS: Record<GoalStatus, string> = { soon: "Starts later", on: "On track", behind: "Behind", over: "Over", reached: "Reached", paused: "Paused" };

const Bar = ({ name, percent, colour }: { name: string; percent: number; colour?: string }) => (
  <div className={"h-1.5 overflow-hidden rounded-full bg-bf-s2"} role="progressbar" aria-label={`Progress on “${name}”`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <div className="h-full rounded-full bg-bf-ink" style={{ width: `${percent}%`, background: colour }} />
  </div>
);

// A goal as one row of the left half: its name, and how far it is.
function GoalLine({ goal, verdict, on, onPick }: { goal: Goal; verdict: GoalVerdict | null; on: boolean; onPick: () => void }) {
  const status = verdict?.status;
  const bad = status === "behind" || status === "over";
  return (
    <HalfRow on={on} onClick={onPick}>
      <span className="min-w-0 flex-1 break-words text-[15px] font-extrabold leading-tight">{goal.name}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 text-[13px]">
        <span className="flex justify-between gap-2">
          <span className="min-w-0 break-words">{verdict ? verdict.label : goal.by ? `By ${formatShortDate(goal.by)}` : "No number or stages yet"}</span>
          {status && status !== "on" && <b className={`shrink-0 ${bad ? "text-bf-late" : "text-bf-muted"}`}>{STATUS[status]}</b>}
        </span>
        {verdict && verdict.fraction !== null && (
          <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-bf-s2">
            <span className="block h-full rounded-full bg-bf-ink" style={{ width: `${Math.round(verdict.fraction * 100)}%`, background: goalArea(goal.area)?.color }} />
          </span>
        )}
      </span>
    </HalfRow>
  );
}

function GoalTile({ split, goal, verdict, habits, today, version, onEdit, onSteps, onChange, onOpenDay, onMessage }: { split: boolean; goal: Goal; verdict: GoalVerdict | null; habits: HabitWeek[]; onEdit: () => void; onSteps: () => void; today: string; version: number; onChange: () => void; onOpenDay: (date: string) => void; onMessage: (text: string) => void }) {
  const [amount, setAmount] = useState("");
  const [menu, setMenu] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [step, setStep] = useState("");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const progress = useMemo(() => computeGoalProgress(goal.id, loadAllTodos(), loadDailyTasks(), weekStart(today), shiftDate(weekStart(today), 6)), [goal.id, today, version]);
  // The tag its open steps and repeats use most gives the tile its colour.
  const tag = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of [...progress.open.map((s) => s.todo.tag), ...progress.repeats.map((d) => d.tag)]) if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  }, [progress]);

  const addStep = async (e: React.FormEvent) => {
    e.preventDefault();
    const line = step;
    if (!line.trim()) return;
    setStep("");
    await addGoalStep(line, goal.id, today);
    onChange();
  };
  const next = progress.open.find((s) => s.date >= today) ?? progress.open[0];
  const stuck = noNextStep(goal, progress, verdict, today);
  const toToday = async () => {
    await syncPlanner([today]);
    moveTodoToDate(next!.todo.id, next!.date, today);
    onChange();
    onMessage(`Moved “${next!.todo.text}” to today`);
  };
  const area = goalArea(goal.area);
  const colour = area?.color ?? (tag && tagColor(tag));
  const status = verdict?.status;
  const paused = isPaused(goal, today);
  const ended = !!goal.by && goal.by < today && status !== "reached";
  const counted = keepsEntries(goal);
  const gone = measuredGoals()[goal.id]?.missing ?? [];
  const openStages = (goal.stages ?? []).filter((s) => !s.doneAt);
  const late = new Set(lateStages(goal, today).map((s) => s.id));
  // Logged here rather than by the day log: an amount, a reading, or today's tick.
  const logs = goal.kind && goal.kind !== "project" && !goal.source && hasStarted(goal, today);
  const last = counted ? undefined : goal.entries?.at(-1);
  const tickedToday = goal.kind === "habit" && goal.entries?.some((e) => e.date === today);
  const logAmount = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(amount.replace(/[,₹\s]/g, ""));
    if (!amount.trim() || !Number.isFinite(n) || n === 0) return;
    logGoal(goal.id, today, n);
    setAmount("");
  };
  const muted = "text-bf-muted";
  const chip = "rounded-lg bg-bf-s2 px-2.5 py-1 text-xs font-extrabold";

  return (
    <li
      aria-label={goal.name}
      className={split ? "flex flex-col gap-3.5" : `flex flex-col gap-2 rounded-2xl bg-bf-s1 p-3.5 ${colour ? "pl-5" : ""} ${stuck ? "ring-2 ring-bf-late" : ""}`}
      style={colour && !split ? { backgroundImage: `linear-gradient(90deg, ${colour} 6px, transparent 6px)` } : undefined}
    >
      <div className={`flex items-start justify-between gap-2 font-bfm text-[11px] font-bold uppercase ${muted}`}>
        <span>
          {split && <span aria-hidden className="mr-2 inline-block h-2.5 w-2.5 rounded-full bg-bf-ink" style={{ background: colour }} />}
          {area ? area.label : tag ? tagLabel(tag) : "Goal"}
        </span>
        <span className="ml-auto flex items-start gap-1.5">
          {goal.by && (
            <span className={daysUntil(goal.by, today) < 0 ? "text-bf-late opacity-100" : ""}>
              By {formatShortDate(goal.by)} · {timeLeft(goal.by, today)}
            </span>
          )}
          <span className="relative normal-case">
            <button
              onClick={() => {
                setMenu((v) => !v);
                setConfirming(false);
              }}
              aria-label={`Options for “${goal.name}”`}
              aria-haspopup="menu"
              aria-expanded={menu}
              className="-mt-1 rounded-md px-1.5 text-base font-black leading-none opacity-100"
            >
              <Icon name="more" />
            </button>
            {menu && (
              <span role="menu" className="absolute right-0 top-6 z-20 flex w-44 flex-col rounded-xl bg-bf-bg p-1 font-sans text-[13px] font-bold text-bf-ink shadow-xl ring-1 ring-bf-line">
                <button role="menuitem" onClick={() => (setGoalDone(goal.id, true), setMenu(false))} className="rounded-lg px-2.5 py-2 text-left hover:bg-bf-s1">
                  Mark done
                </button>
                <button role="menuitem" onClick={() => (onEdit(), setMenu(false))} className="rounded-lg px-2.5 py-2 text-left hover:bg-bf-s1">
                  Edit goal
                </button>
                <button role="menuitem" onClick={() => (onSteps(), setMenu(false))} className="rounded-lg px-2.5 py-2 text-left hover:bg-bf-s1">
                  Choose steps
                </button>
                <button role="menuitem" onClick={() => (setGoalArchived(goal.id, true), setMenu(false), onMessage(`Archived “${goal.name}”`))} className="rounded-lg px-2.5 py-2 text-left hover:bg-bf-s1">
                  Archive goal
                </button>
                {confirming ? (
                  <button role="menuitem" onClick={() => deleteGoal(goal.id)} className="rounded-lg px-2.5 py-2 text-left text-bf-late hover:bg-bf-s1">
                    Really delete? Its tasks stay
                  </button>
                ) : (
                  <button role="menuitem" onClick={() => setConfirming(true)} className="rounded-lg px-2.5 py-2 text-left text-bf-late hover:bg-bf-s1">
                    Delete goal…
                  </button>
                )}
              </span>
            )}
          </span>
        </span>
      </div>
      <div className="flex items-start gap-3">
        <h3 className={`min-w-0 flex-1 break-words font-black leading-tight [font-stretch:110%] ${split ? "text-[26px]" : "text-lg"}`}>{goal.name}</h3>
        {split && (
          <button onClick={onEdit} className={`${chip} min-h-9`}>
            Edit
          </button>
        )}
      </div>
      {goal.why && <p className="break-words text-[13px] font-semibold">{goal.why}</p>}
      {verdict && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="min-w-0 flex-1 text-[15px] font-extrabold">{verdict.label}</span>
            {status && (
              <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${status === "behind" || status === "over" ? "bg-bf-late text-white" : "bg-bf-s2"}`}>{STATUS[status]}</span>
            )}
          </div>
          {verdict.fraction !== null && <Bar name={goal.name} percent={Math.round(verdict.fraction * 100)} colour={colour} />}
          <p className={`text-xs ${muted}`}>{status === "soon" ? `Starts ${formatShortDate(goalStart(goal))}. Nothing is asked of you before then` : verdict.detail}</p>
          {paused && status !== "reached" && (
            <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
              Paused until {formatShortDate(goal.pausedUntil!)}
              <button onClick={() => patchGoal(goal.id, { pausedUntil: undefined })} className={chip}>
                Go on now
              </button>
            </p>
          )}
          {!ended && verdict.forecast && <p className="text-[13px] font-bold">{verdict.forecast}</p>}
          {goal.source && <p className={`text-xs ${muted}`}>{sourceLine(goal)}</p>}
          {gone.length > 0 && (
            <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
              {gone.length === 1 ? "An account this goal counted is" : `${gone.length} accounts this goal counted are`} no longer in Money, so it&apos;s left out.
              <button onClick={() => patchGoal(goal.id, { accounts: goal.accounts?.filter((a) => !gone.includes(a)) })} className={chip}>
                OK
              </button>
            </p>
          )}
          {ended && (
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="w-full text-[13px] font-bold">
                Ended {formatShortDate(goal.by!)} with {verdict.label}
              </p>
              <button onClick={onEdit} className={`${chip} min-h-9`}>
                Give it longer
              </button>
              <button onClick={() => (setGoalArchived(goal.id, true), onMessage(`Archived “${goal.name}”`))} className={`${chip} min-h-9`}>
                Let it go
              </button>
            </div>
          )}
          {status === "behind" && !ended && (
            <p className="text-[13px] font-bold">
              What&apos;s in the way? Add a smaller step below, or{" "}
              <button onClick={onEdit} className="underline underline-offset-2">
                change the target or date
              </button>
              .
            </p>
          )}
        </div>
      )}
      {!paused && status !== "reached" && ((!goal.kind && !goal.stages?.length) || (goal.kind === "project" && !goal.stages?.length)) && (
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
          No forecast: this goal has no {goal.kind ? "stages" : "number or stages"} yet
          <button onClick={onEdit} className={chip}>
            {goal.kind ? "Add stages" : "Add them"}
          </button>
        </p>
      )}
      {counted && hasStarted(goal, today) && <Counted goal={goal} today={today} chip={chip} field={FIELD} muted={muted} />}
      {logs && goal.kind === "habit" && (
        <button onClick={() => (tickedToday ? removeGoalEntry(goal.id, goal.entries!.find((e) => e.date === today)!.id) : logGoal(goal.id, today, 1))} aria-pressed={tickedToday} className={`${chip} min-h-9 self-start`}>
          {tickedToday && <Icon name="check" className="mr-1" />}
          {tickedToday ? "Done today" : "Did it today"}
        </button>
      )}
      {logs && goal.kind !== "habit" && (
        <form onSubmit={logAmount} className="flex flex-wrap items-center gap-1.5">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label={`${goal.kind === "level" ? "New reading" : "Amount to add"} for “${goal.name}”`} placeholder={goal.kind === "level" ? "Now at" : "Add"} className={`${FIELD} w-24`} />
          <button type="submit" className={`${chip} min-h-8`}>
            {goal.kind === "level" ? "Log" : "Add"}
          </button>
          {last && (
            <span className={`font-bfm text-[11px] ${muted}`}>
              last {fmtCount(last.n, goal.unit)}, {formatShortDate(last.date)} ·{" "}
              <button type="button" onClick={() => removeGoalEntry(goal.id, last.id)} aria-label={`Undo the last amount on “${goal.name}”`} className="underline">
                undo
              </button>
            </span>
          )}
        </form>
      )}
      {!!goal.stages?.length && (
        <ul aria-label={`Stages of “${goal.name}”`} className="flex flex-col text-sm font-semibold">
          {openStages.slice(0, 4).map((s, i) => (
            <li key={s.id} className="flex items-center gap-2">
              <StageTick label={`Finish stage “${s.text}”`} onClick={() => setGoalStage(goal.id, s.id, true)} />
              <span className="min-w-0 flex-1 break-words">
                {s.text}
                {s.by && <span className={`font-bfm text-[11px] font-normal ${late.has(s.id) ? "text-bf-late" : muted}`}> {late.has(s.id) ? "was due" : "by"} {formatShortDate(s.by)}</span>}
              </span>
              {i === 0 && hasStarted(goal, today) && !paused && !progress.open.some((o) => o.todo.goalStep === s.id) && (
                <button onClick={() => (addGoalTask(today, goal, s, 60), onChange(), onMessage(`Added “${s.text}” to today`))} aria-label={`Do stage “${s.text}” today`} title="Ticking the task ticks the stage" className={chip}>
                  + Today
                </button>
              )}
            </li>
          ))}
          {openStages.length < goal.stages.length && (
            <li className={`font-bfm text-[11px] font-normal ${muted}`}>
              {goal.stages.length - openStages.length} done{" "}
              <button onClick={() => setGoalStage(goal.id, goal.stages!.filter((s) => s.doneAt).sort((a, b) => b.doneAt! - a.doneAt!)[0].id, false)} aria-label={`Reopen the last stage of “${goal.name}”`} className="underline">
                reopen last
              </button>
            </li>
          )}
        </ul>
      )}
      {status === "reached" && (
        <button onClick={() => setGoalDone(goal.id, true)} className={`${chip} min-h-9 self-start`}>
          You made it. Mark done
        </button>
      )}
      {status === "reached" && goal.kind !== "project" && (
        <button onClick={onEdit} className={`self-start text-[13px] font-bold underline underline-offset-2`}>
          Aim higher
        </button>
      )}
      {!verdict && progress.percent !== null && <Bar name={goal.name} percent={progress.percent} colour={colour} />}
      {(!verdict || progress.done > 0 || progress.open.length > 0) && (      <p className={`text-xs ${muted}`}>
        {progress.done} done · {progress.doneInRange} this week · {progress.open.length} still open
        {progress.focused > 0 && ` · ${fmtDuration(progress.focused)} focused`}
        {progress.lastDone && ` · last ${formatShortDate(progress.lastDone)}`}
      </p>
      )}
      {progress.repeats.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-sm font-semibold">
          {progress.repeats.map((d) => (
            <li key={d.id} className="break-words">
              <Icon name="repeat" className="mr-1" />{d.text} <span className={`font-bfm text-[11px] font-normal ${muted}`}>{repeatLabel(normalizeRepeat(d))}</span>
            </li>
          ))}
        </ul>
      )}
      {habits.length > 0 && status !== "reached" && (
        <div className="text-[13px] font-semibold">
          <p className={`flex items-center justify-between gap-2 text-xs ${muted}`}>
            Habits this week
            <button onClick={onSteps} aria-label={`Change the habits of “${goal.name}”`} className="underline underline-offset-2">
              change
            </button>
          </p>
          <ul aria-label={`Habits of “${goal.name}”`} className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5">
            {habits.map((h) => (
              <li key={h.item.id} className="break-words">
                {h.item.label} <span className="font-extrabold">{h.of ? `${h.done} of ${h.of}` : h.done}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {!!goal.work?.length && status !== "reached" && (
        <p className="break-words text-[13px] font-semibold">
          {goal.work.map((w) => `${w.text} (${fmtDuration(w.minutes)}, ${timesLabel(w)})`).join(" · ")}{" "}
          <button onClick={onSteps} aria-label={`Change the steps of “${goal.name}”`} className="underline underline-offset-2">
            change
          </button>
        </p>
      )}
      {next && (
        <div className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-bold bg-bf-s2`}>
          <button onClick={() => onOpenDay(next.date)} className="min-w-0 flex-1 break-words text-left underline-offset-2 hover:underline">
            Next: {next.todo.text} <span className={`font-bfm text-[11px] font-normal ${muted}`}>{formatDate(next.date)}</span>
          </button>
          {next.date !== today && (
            <button onClick={toToday} aria-label={`Move “${next.todo.text}” to today`} className={chip}>
              → Today
            </button>
          )}
        </div>
      )}
      {stuck && <p className={`text-sm font-bold ${split ? "" : "text-bf-late"}`}>No next step planned. What&apos;s the smallest thing you could do? Add a step:</p>}
      {stuck && (
        <button onClick={onSteps} className={`${chip} min-h-9 self-start`}>
          Help me with steps
        </button>
      )}
      <form onSubmit={addStep}>
        <input value={step} onChange={(e) => setStep(e.target.value)} placeholder="Add a step: Book a race sat 9am, or Run 3x week" aria-label={`Add a step to “${goal.name}”`} className={`${FIELD} w-full`} />
      </form>
    </li>
  );
}

// Where a goal's number comes from, in a few words.
function sourceLine(goal: Goal): string {
  if (goal.source === BOOKS_SOURCE) return "Counts books you finish in Books";
  if (goal.source === PIANO_SOURCE) return "Counts songs you master in Piano";
  if (goal.source === TASKS_SOURCE) return "Counts the steps you finish";
  if (goal.source === WEIGHT_SOURCE) return "Uses the weight in your check-in";
  if (goal.source === SAVINGS_SOURCE) {
    const last = measuredGoals()[goal.id]?.points?.at(-1);
    const what = goal.count === "saved" ? "What you put in, without growth. " : "";
    return last ? `${what}From Money, filled in up to ${new Date(`${last.date}T00:00:00`).toLocaleDateString("en-US", { month: "long" })}` : `${what}From Money. No month is filled in yet`;
  }
  if (fromMoney(goal)) return "Counts one kind of spending in Money";
  const item = allLogItems().find((i) => i.id === goal.source);
  return item ? `Counts ${item.label} in the day log` : "";
}

// The books or songs a goal has counted. One can be left out, and one from elsewhere added by hand.
function Counted({ goal, today, chip, field, muted }: { goal: Goal; today: string; chip: string; field: string; muted: string }) {
  const other = goal.source === PIANO_SOURCE ? "Another song" : "A paper book";
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const inside = (goal.entries ?? []).filter((e) => e.date >= goalStart(goal) && !(goal.by && e.date > goal.by)).reverse();
  const out = new Set(goal.skip);
  const last = inside.find((e) => !out.has(e.id));
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addGoalEntries(goal.id, [{ id: crypto.randomUUID(), date: today, n: 1, name: name.trim().slice(0, 120) }]);
    setName("");
  };
  return (
    <div className="text-[13px]">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="min-h-9 font-bold underline underline-offset-2">
        {last ? `Last: ${last.name ?? fmtCount(last.n, goal.unit)}, ${formatShortDate(last.date)}` : "Nothing counted yet"} <Icon name={open ? "chevronUp" : "chevronDown"} />
      </button>
      {open && (
        <>
          <ul aria-label={`Counted for “${goal.name}”`}>
            {inside.map((e) => (
              <li key={e.id} className="flex min-h-9 items-center gap-2">
                <span className={`min-w-0 flex-1 break-words font-semibold ${out.has(e.id) ? "line-through opacity-60" : ""}`}>
                  {e.name ?? fmtCount(e.n, goal.unit)} <span className={`font-bfm text-[11px] font-normal ${muted}`}>{formatShortDate(e.date)}</span>
                </span>
                <button onClick={() => (isLinkedEntry(e) ? skipGoalEntry(goal.id, e.id, !out.has(e.id)) : removeGoalEntry(goal.id, e.id))} aria-label={`${!isLinkedEntry(e) ? "Remove" : out.has(e.id) ? "Count" : "Don't count"} “${e.name ?? "this one"}”`} className="shrink-0 text-xs font-bold underline underline-offset-2">
                  {!isLinkedEntry(e) ? "Remove" : out.has(e.id) ? "Count it" : "Don't count"}
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={add} className="mt-1 flex gap-1.5">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder={other} aria-label={`Add ${other.toLowerCase()} to “${goal.name}”`} className={`${field} min-w-0 flex-1`} />
            <button type="submit" className={chip}>
              Add
            </button>
          </form>
        </>
      )}
    </div>
  );
}
