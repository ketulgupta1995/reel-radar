"use client";

import { useEffect, useRef, useState } from "react";
import { dayWindow, planDay, readyToPlan, type DayPlan, type DayWindow, type PlannedBlock } from "@/lib/todos/autoSchedule";
import { addGoalTask, goalAsks, goalSteps, type GoalOffer } from "@/lib/todos/goalSteps";
import type { Nudge } from "@/lib/todos/goalWork";
import { WHYS, type WhyId } from "@/lib/todos/postpone";
import { enablePush, loadChecks, loadReminderLead, notify, saveChecks, saveReminderLead, stopPush, withButtons } from "@/lib/todos/push";
import { dueChecks, dueHabits, missedBlocks, REMINDER_LEADS, reminderBody, reminderKey, taskButtons, type Checks } from "@/lib/todos/reminders";
import { addTodo, answerWhy, applyTemplate, dueReminders, getTodayDate, loadAllDayLogs, loadAllTodos, loadTodos, moveTodoToDate, saveDayAsTemplate, scheduleTodo, shiftDate, sortTodos, type FocusSession, type TagId, type Todo } from "@/lib/todos/todos";
import { deleteTemplate, loadTemplates, remindableItems, tagColor, tagLabel, type DayTemplate } from "@/lib/todos/plannerSettings";
import { SYNC_EVENT } from "@/lib/sync";
import { LengthSelect, clampStart, fmtTime, fromInputTime, toInputTime } from "./planner";
import { focusClock } from "./CurrentCard";
import { Icon } from "./Icon";

const CHIP = "min-h-9 rounded-lg bg-bf-s2 px-2.5 text-xs font-bold";
const FIELD = "rounded-lg bg-bf-s2 px-2 py-1 text-xs font-bold text-bf-ink focus:outline-none focus:ring-2 focus:ring-bf-ink";
const PRIMARY = "rounded-lg bg-bf-ink px-3 py-1.5 text-xs font-bold text-bf-bg disabled:opacity-40";

// Reminders before each block: kept on this device, pushed by the server when the app is closed (once
// push is set up), and shown here while the page is open. The server's and these share a tag, so a block
// that gets both shows once.
export function useReminders(todayTodos: Todo[], now: number, flash: (text: string) => void) {
  const [lead, setLead] = useState<number | null>(null);
  const [checks, setChecks] = useState<Checks | null>(null);
  const fired = useRef(new Set<string>());
  useEffect(() => {
    const saved = loadReminderLead();
    setLead(saved);
    setChecks(loadChecks());
    // Keeps the server's copy current: this device's time zone, or a subscription the browser replaced.
    if (saved !== null && typeof Notification !== "undefined" && Notification.permission === "granted") void enablePush(saved);
  }, []);
  useEffect(() => {
    if (lead === null || typeof Notification === "undefined" || Notification.permission !== "granted") return;
    const today = getTodayDate();
    for (const t of dueReminders(loadTodos(today), now, lead)) {
      const key = reminderKey(today, t);
      if (fired.current.has(key)) continue;
      fired.current.add(key);
      notify(t.text, { body: reminderBody(t, now), tag: key, ...withButtons(taskButtons(today, t)) });
    }
    for (const h of dueHabits(today, remindableItems(), loadAllDayLogs(), now)) {
      if (fired.current.has(h.key)) continue;
      fired.current.add(h.key);
      notify(h.title, { body: h.body, tag: h.key, ...withButtons(h) });
    }
    if (!checks) return;
    for (const c of dueChecks(today, loadTodos(today), now, checks, fired.current, 0)) {
      fired.current.add(c.key);
      notify(c.title, { body: c.body, tag: c.key, ...withButtons(c, c.act) });
    }
  }, [now, lead, checks, todayTodos]);

  // When the planner asks about the day; null = never. It needs reminders on, and the server is told the new times.
  const changeChecks = (next: Checks | null) => {
    setChecks(next);
    saveChecks(next);
    if (lead !== null) void enablePush(lead);
  };

  const change = async (value: string) => {
    if (value === "") {
      setLead(null);
      saveReminderLead(null);
      void stopPush();
      return;
    }
    if (typeof Notification === "undefined") return flash("This browser can't show notifications");
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") return flash("Notifications are blocked for this site");
    setLead(Number(value));
    saveReminderLead(Number(value));
    const everywhere = await enablePush(Number(value));
    flash(everywhere ? "Reminders on, even with the app closed" : "Reminders on while this page is open");
  };
  return { lead, change, checks, changeChecks };
}
export type Reminders = ReturnType<typeof useReminders>;

// Tells you once when a focus session's planned time runs out.
export function useFocusAlert(focus: FocusSession | null) {
  const alerted = useRef<string | null>(null);
  useEffect(() => {
    if (!focus) return;
    const key = `${focus.todoId}${focus.startedAt}:${focus.minutes ?? ""}`; // kept going after a start with help: the block's own end is told too
    const check = () => {
      if (!focusClock(focus, Date.now()).over || alerted.current === key) return;
      alerted.current = key;
      if (typeof Notification !== "undefined" && Notification.permission === "granted") notify(focus.minutes ? `${focus.minutes} minutes done: ${focus.text}` : `Time's up: ${focus.text}`, { body: focus.minutes ? "Stop here, or keep going." : "Your planned time for this block is over." });
    };
    check();
    const id = setInterval(check, 15000);
    return () => clearInterval(id);
  }, [focus]);
}

// A proposed plan for the day's tasks without a time and, on today, its missed blocks: the morning's plan and the re-plan.
// Goals that need time get a step each, after the tasks. Nothing is saved until it's applied. What doesn't fit can go to the next day, and goals with nothing on this day offer
// their next step.
export function AutoPlan({ todos, date, onApplied, onMessage, onClose, framed = true }: { todos: Todo[]; date: string; onApplied: () => void; onMessage: (text: string) => void; onClose: () => void; framed?: boolean }) {
  const [plan, setPlan] = useState<{ plan: DayPlan; window: DayWindow; missed: Todo[]; offers: GoalOffer[]; goals: Map<string, Nudge> } | null>(null);
  const [why, setWhy] = useState<WhyId | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const window = dayWindow(loadAllDayLogs(), date);
    const d = new Date();
    const isToday = date === getTodayDate();
    const now = isToday ? d.getHours() * 60 + d.getMinutes() : undefined;
    const current = round ? loadTodos(date) : todos;
    const missed = isToday ? missedBlocks(current, now!).filter((t) => !t.dailyId) : [];
    const days = loadAllTodos();
    const goals = new Map(goalAsks(date, getTodayDate()).nudges.map((n) => [`goal:${n.goal.id}`, n]));
    const tasks = sortTodos(readyToPlan(current, new Set(missed.map((t) => t.id)), days));
    const steps = [...goals].map(([id, n]): Todo => ({ id, text: n.work.text, completed: false, createdAt: "", duration: n.minutes, priority: "low" }));
    setPlan({ plan: planDay([...tasks, ...steps], window, now), window, missed, goals, offers: goalSteps(date, days, new Set([...goals.values()].map((n) => n.goal.id))) });
    // Planned when opened, and again after a task is added or moved here: other edits are the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  if (!plan) return null;
  const placed = plan.plan.placed;
  const update = (id: string, change: Partial<PlannedBlock>) => setPlan({ ...plan, plan: { ...plan.plan, placed: placed.map((b) => (b.id === id ? { ...b, ...change } : b)) } });
  const again = () => {
    onApplied();
    setRound((n) => n + 1);
  };
  const toNextDay = (t: Todo) => {
    moveTodoToDate(t.id, date, shiftDate(date, 1));
    again();
  };
  const take = (o: GoalOffer) => {
    if (o.step) moveTodoToDate(o.step.todo.id, o.step.date, date);
    else addTodo(o.text, date, undefined, undefined, false, undefined, undefined, { goalId: o.goal.id });
    again();
  };
  const unplaced = plan.plan.unplaced.filter((t) => !plan.goals.has(t.id));
  const noRoom = plan.plan.unplaced.filter((t) => plan.goals.has(t.id));
  const repeating = todos.filter((t) => t.dailyId && !t.completed && t.start === undefined).length;
  const apply = () => {
    for (const b of placed) {
      const step = plan.goals.get(b.id);
      if (step) addGoalTask(date, step.goal, step.work, b.duration, b.start);
      else scheduleTodo(b.id, { start: b.start, duration: b.duration }, date);
    }
    if (why) for (const t of plan.missed) answerWhy(t.id, date, why);
    onApplied();
    onMessage(`Scheduled ${placed.length} ${placed.length === 1 ? "task" : "tasks"}`);
    onClose();
  };
  return (
    <section aria-label="Proposed schedule" className={`text-sm ${framed ? "rounded-xl border border-bf-line bg-bf-s1 p-3" : ""}`}>
      {plan.missed.length > 0 && (
        <div className="mb-3">
          <p className="font-bold">
            {plan.missed.length === 1 ? "One block wasn't done" : `${plan.missed.length} blocks weren't done`}. What got in the way?
          </p>
          <div role="group" aria-label="What got in the way" className="mt-1.5 flex flex-wrap gap-1.5">
            {WHYS.map((w) => (
              <button key={w.id} onClick={() => setWhy(why === w.id ? null : w.id)} aria-pressed={why === w.id} className={why === w.id ? "min-h-9 rounded-lg bg-bf-ink px-2.5 text-xs font-bold text-bf-bg" : CHIP}>
                {w.label}
              </button>
            ))}
          </div>
          {why && <p className="mt-1.5 text-xs font-semibold">{WHYS.find((w) => w.id === why)!.tip}</p>}
        </div>
      )}
      <p className="text-xs text-bf-muted">
        {placed.length ? "Proposed" : "No free time"} between {fmtTime(plan.window.from)} and {fmtTime(plan.window.to)}
        {plan.window.usual ? " (your usual times)" : ""}, most important first. Change anything, then apply.
      </p>
      {placed.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1.5">
          {[...placed].sort((a, b) => a.start - b.start).map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-1.5">
              <span className="min-w-0 flex-1 basis-24 break-words font-bold">
                {b.text}
                {plan.goals.has(b.id) && <small className="block font-bfm text-[11px] font-normal text-bf-muted">{plan.goals.get(b.id)!.goal.name}</small>}
              </span>
              <input
                type="time"
                step={900}
                value={toInputTime(b.start)}
                onChange={(e) => {
                  const v = fromInputTime(e.target.value);
                  if (v !== null) update(b.id, { start: clampStart(v, b.duration) });
                }}
                aria-label={`Start time for “${b.text}”`}
                className={FIELD}
              />
              <LengthSelect value={b.duration} onChange={(mins) => update(b.id, { duration: mins, start: clampStart(b.start, mins) })} label={`Length of “${b.text}”`} className={FIELD} />
              <button onClick={() => setPlan({ ...plan, plan: { ...plan.plan, placed: placed.filter((x) => x.id !== b.id) } })} aria-label={`Leave “${b.text}” out`} className="px-1 text-bf-muted">
                <Icon name="x" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {noRoom.length > 0 && <p className="mt-2.5 text-xs text-bf-muted">No room today for your goals&apos; {noRoom.map((t) => t.text).join(", ")}</p>}
      {unplaced.length > 0 && (
        <div className="mt-2.5">
          <p className="text-xs text-bf-muted">Didn&apos;t fit: {unplaced.map((t) => t.text).join(", ")}</p>
          <p className="mt-1 text-xs font-bold">This is more than the day holds. Move what matters least:</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {unplaced.map((t) => (
              <button key={t.id} onClick={() => toNextDay(t)} aria-label={`Move “${t.text}” to the next day`} className={CHIP}>
                {t.text} → next day
              </button>
            ))}
          </div>
        </div>
      )}
      {plan.offers.length > 0 && (
        <div className="mt-2.5">
          <p className="text-xs font-bold">A step for your goals:</p>
          <ul className="mt-1.5 flex flex-col gap-1.5">
            {plan.offers.map((o) => (
              <li key={o.goal.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 break-words font-bold">
                  {o.text}
                  {o.text !== o.goal.name && <small className="block font-bfm text-[11px] font-normal text-bf-muted">{o.goal.name}</small>}
                </span>
                <button onClick={() => take(o)} aria-label={`Add “${o.text}” to this day`} className={CHIP}>
                  Add
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {repeating > 0 && (
        <p className="mt-2 text-xs text-bf-muted">
          Left out {repeating} repeating {repeating === 1 ? "task" : "tasks"}: giving one a time sets it for every later day too.
        </p>
      )}
      <div className="mt-2.5 flex gap-1.5">
        <button onClick={apply} disabled={!placed.length} className={PRIMARY}>
          Apply
        </button>
        <button onClick={onClose} className={CHIP}>
          Cancel
        </button>
      </div>
    </section>
  );
}

// Save a day's one-off tasks and times as a layout, and add a saved one to this day.
export function Templates({ date, onApplied, onMessage }: { date: string; onApplied: () => void; onMessage: (text: string) => void }) {
  const [templates, setTemplates] = useState<DayTemplate[]>([]);
  const [name, setName] = useState("");
  const [confirming, setConfirming] = useState<string | null>(null);
  const reload = () => setTemplates(loadTemplates());
  useEffect(() => {
    reload();
    window.addEventListener(SYNC_EVENT, reload);
    return () => window.removeEventListener(SYNC_EVENT, reload);
  }, []);
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const saved = saveDayAsTemplate(name, date);
    if (!saved) return onMessage("This day has no one-off tasks to save");
    onMessage(`Saved “${name.trim()}” with ${saved} ${saved === 1 ? "task" : "tasks"}`);
    setName("");
    reload();
  };
  const apply = (t: DayTemplate) => {
    const { added } = applyTemplate(t.id, date);
    onApplied();
    onMessage(added ? `Added ${added} ${added === 1 ? "task" : "tasks"} from “${t.name}”` : `Everything in “${t.name}” is already on this day`);
  };
  return (
    <section aria-label="Day templates" className="rounded-xl border border-bf-line bg-bf-s1 p-3 text-sm">
      {templates.length === 0 ? (
        <p className="text-xs text-bf-muted">Save a day&apos;s tasks and times as a layout, then add them to any other day. Repeating tasks stay out, since they arrive on their own.</p>
      ) : (
        <ul className="flex flex-col">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 border-b border-bf-s2 py-1.5 last:border-0">
              <span className="min-w-0 flex-1 basis-24 break-words font-bold">{t.name}</span>
              <span className="font-bfm text-[11px] text-bf-muted">
                {t.items.length} {t.items.length === 1 ? "task" : "tasks"}
              </span>
              {confirming === t.id ? (
                <button
                  onClick={() => {
                    deleteTemplate(t.id);
                    setConfirming(null);
                    reload();
                  }}
                  className="text-xs font-bold text-bf-late"
                >
                  Delete it?
                </button>
              ) : (
                <button onClick={() => setConfirming(t.id)} aria-label={`Delete “${t.name}”`} className="text-xs text-bf-muted">
                  Delete
                </button>
              )}
              <button onClick={() => apply(t)} aria-label={`Apply “${t.name}”`} className={PRIMARY}>
                Apply
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={save} className="mt-2 flex gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Save this day as… (Workday)" aria-label="Template name" className={`${FIELD} min-w-0 flex-1 py-1.5`} />
        <button type="submit" disabled={!name.trim()} className={PRIMARY}>
          Save
        </button>
      </form>
    </section>
  );
}

// The day tools, behind ⋯ in the Any time header: the hours view, the filters, day templates, the reminders lead and
// clearing what's done. Today owns which panel is open, so the header's Auto-plan can open the plan without them.
export type ToolPanel = "plan" | "templates" | null;
export type DayView = "line" | "hours";
export function DayTools({
  todos,
  date,
  reminders,
  panel,
  onPanel,
  chips,
  view,
  onView,
  filter,
  onFilter,
  onClearDone,
  onApplied,
  onMessage,
}: {
  todos: Todo[];
  date: string;
  reminders: Reminders;
  panel: ToolPanel;
  onPanel: (p: ToolPanel) => void;
  chips: boolean;
  view: DayView;
  onView: (v: DayView) => void;
  filter: Filter;
  onFilter: (f: Filter) => void;
  onClearDone: () => void;
  onApplied: () => void;
  onMessage: (text: string) => void;
}) {
  const [clearing, setClearing] = useState(false);
  const done = todos.filter((t) => t.completed).length;
  if (!chips && !panel) return null;
  return (
    <div className="flex flex-col gap-2">
      {chips && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            <div role="group" aria-label="View" className="flex rounded-lg bg-bf-s2 p-0.5 text-xs font-bold">
              {(["line", "hours"] as const).map((v) => (
                <button key={v} aria-pressed={view === v} onClick={() => onView(v)} title={v === "line" ? "The day as one line" : "The day by the hour: change a block's length, see when things were done"} className={`min-h-8 rounded-lg px-2.5 ${view === v ? "bg-bf-ink text-bf-bg" : "text-bf-muted"}`}>
                  {v === "line" ? "Timeline" : "Hours"}
                </button>
              ))}
            </div>
            <button onClick={() => onPanel(panel === "templates" ? null : "templates")} aria-expanded={panel === "templates"} className={CHIP}>
              Templates <Icon name={panel === "templates" ? "chevronUp" : "chevronDown"} />
            </button>
            <select value={reminders.lead ?? ""} onChange={(e) => reminders.change(e.target.value)} aria-label="Reminders" title="Notification on this device before each block" className={`${CHIP} focus:outline-none`}>
              <option value="">No reminders</option>
              {REMINDER_LEADS.map((m) => (
                <option key={m} value={m}>
                  Remind me {m === 0 ? "at the start" : `${m} min before`}
                </option>
              ))}
            </select>
            {/* Takes them off the day; asks once more, since there's no undo (a repeat's copy stays done for its streak). */}
            {done > 0 && (
              <button
                onClick={() => {
                  if (!clearing) return setClearing(true);
                  setClearing(false);
                  onClearDone();
                }}
                onBlur={() => setClearing(false)}
                className={`${CHIP} ${clearing ? "text-bf-late" : ""}`}
              >
                {clearing ? `Clear ${done} done? Tap again` : "Clear completed"}
              </button>
            )}
          </div>
          {todos.length > 0 && <Filters todos={todos} filter={filter} onChange={onFilter} />}
        </>
      )}
      {panel === "plan" && <AutoPlan todos={todos} date={date} onApplied={onApplied} onMessage={onMessage} onClose={() => onPanel(null)} />}
      {panel === "templates" && <Templates date={date} onApplied={onApplied} onMessage={onMessage} />}
    </div>
  );
}

export type Filter = { show: "all" | "active" | "done"; query: string; tag: TagId | "all" };
export const NO_FILTER: Filter = { show: "all", query: "", tag: "all" };

export function filterTodos(todos: Todo[], f: Filter): Todo[] {
  const q = f.query.trim().toLowerCase();
  return todos.filter(
    (t) =>
      (f.show === "all" || (f.show === "active" ? !t.completed : t.completed)) &&
      (f.tag === "all" || t.tag === f.tag) &&
      (!q || t.text.toLowerCase().includes(q) || t.note?.toLowerCase().includes(q))
  );
}

// Narrow the day's list: all, still to do or done; words in a title or note; one tag.
export function Filters({ todos, filter, onChange }: { todos: Todo[]; filter: Filter; onChange: (f: Filter) => void }) {
  const active = todos.filter((t) => !t.completed).length;
  const tags = [...new Set(todos.map((t) => t.tag).filter((t): t is string => !!t))];
  if (filter.tag !== "all" && !tags.includes(filter.tag)) tags.push(filter.tag);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div role="group" aria-label="Show" className="flex rounded-lg bg-bf-s2 p-0.5 text-xs font-bold">
        {(["all", "active", "done"] as const).map((s) => (
          <button key={s} aria-pressed={filter.show === s} onClick={() => onChange({ ...filter, show: s })} className={`rounded-lg px-2.5 py-1 capitalize ${filter.show === s ? "bg-bf-ink text-bf-bg" : "text-bf-muted"}`}>
            {s}
            {s === "active" ? ` (${active})` : s === "done" ? ` (${todos.length - active})` : ""}
          </button>
        ))}
      </div>
      <input type="search" value={filter.query} onChange={(e) => onChange({ ...filter, query: e.target.value })} placeholder="Filter this day" aria-label="Filter this day" className={`${FIELD} min-w-0 flex-1 py-1.5`} />
      {tags.length > 0 && (
        <div className="flex basis-full flex-wrap gap-1">
          {(["all", ...tags] as const).map((tag) => (
            <button
              key={tag}
              aria-pressed={filter.tag === tag}
              onClick={() => onChange({ ...filter, tag })}
              className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold ${filter.tag === tag ? "bg-bf-ink text-bf-bg" : "bg-bf-s2 text-bf-muted"}`}
            >
              {tag !== "all" && <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: tagColor(tag) }} />}
              {tag === "all" ? "All tags" : tagLabel(tag)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function NoMatches({ query, onSearch }: { query: string; onSearch: (q: string) => void }) {
  return (
    <p className="py-3 text-center text-sm text-bf-muted">
      No tasks match this filter.
      {query.trim() && (
        <>
          {" "}
          <button onClick={() => onSearch(query.trim())} className="font-bold text-bf-ink underline">
            Search every day →
          </button>
        </>
      )}
    </p>
  );
}
