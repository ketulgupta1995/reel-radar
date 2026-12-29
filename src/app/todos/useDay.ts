"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  getDueTodos,
  getFocusSession,
  getOverdueTodos,
  getTodayDate,
  getUnfinishedFromYesterday,
  loadAllTodos,
  loadDailyTasks,
  loadDayLog,
  loadTodosWithDaily,
  restoreTodo,
  shiftDate,
  syncPlanner,
  syncTrayPlanner,
  usePlannerSync,
  weekday,
  type DayLog,
  type FocusSession,
  type OverdueTodo,
  type Todo,
} from "@/lib/todos/todos";
import { makePrepTasks } from "@/lib/todos/eventPrep";
import { LINKS_EVENT, refreshGoalLinks } from "@/lib/todos/goalLinks";
import { goalAsks, NO_GOAL_ASKS, settleStages, type GoalAsks } from "@/lib/todos/goalSteps";
import { computeGoalProgress } from "@/lib/todos/plannerInsights";
import { wantsStep } from "@/lib/todos/goalProgress";
import { weekStart } from "@/lib/todos/plannerStats";
import { activeGoals, setGoalStage, useGoals, useTags, type Goal } from "@/lib/todos/plannerSettings";

export type Attention = { due: OverdueTodo[]; overdue: OverdueTodo[]; yesterday: Todo[]; stuck: Goal[]; goals: GoalAsks };
const NO_ATTENTION: Attention = { due: [], overdue: [], yesterday: [], stuck: [], goals: NO_GOAL_ASKS };

// Active goals that need a next step (wantsStep) and have none: no open one-off step and no linked repeat.
function stuckGoals(today: string): Goal[] {
  const goals = activeGoals().filter((g) => !g.doneAt && wantsStep(g, today));
  if (!goals.length) return [];
  const days = loadAllTodos();
  const daily = loadDailyTasks();
  return goals.filter((g) => {
    const p = computeGoalProgress(g.id, days, daily, weekStart(today), shiftDate(weekStart(today), 6));
    return p.open.length === 0 && p.repeats.length === 0;
  });
}

// Everything the planner shows for one day, kept current with this device's storage and the server.
// `date` is null until mounted: today depends on the browser's clock, so it's read in an effect.
export function useDay() {
  const [date, setDate] = useState<string | null>(null);
  const [today, setToday] = useState<string | null>(null);
  const [todos, setTodos] = useState<Todo[]>([]);
  const [log, setLog] = useState<DayLog>({});
  const [attention, setAttention] = useState<Attention>(NO_ATTENTION);
  const [reviewDue, setReviewDue] = useState(false);
  const [now, setNow] = useState(0);
  const [focus, setFocus] = useState<FocusSession | null>(null);
  const [message, setMessage] = useState<{ text: string; undo?: () => void } | null>(null);
  const [syncStatus, setSyncStatus] = useState<"idle" | "syncing" | "synced" | "error">("idle");
  // The day whose sync with the server has finished (or failed); calendar events become tasks only after it.
  const [syncedDate, setSyncedDate] = useState<string | null>(null);
  const pastSynced = useRef(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useTags(); // redraw when a tag changes: rows read tagLabel()
  const goals = useGoals();

  useEffect(() => {
    const t = getTodayDate();
    setToday(t);
    // A link to a day (?date=YYYY-MM-DD) opens it; anything else opens today.
    const linked = new URLSearchParams(window.location.search).get("date");
    setDate(linked && /^\d{4}-\d{2}-\d{2}$/.test(linked) && !Number.isNaN(new Date(linked + "T00:00:00").getTime()) ? linked : t);
    setFocus(getFocusSession());
    const tick = () => {
      const d = new Date();
      setNow(d.getHours() * 60 + d.getMinutes());
      setToday(getTodayDate());
    };
    tick();
    const id = setInterval(tick, 60000);
    return () => {
      clearInterval(id);
      clearTimeout(flashTimer.current);
    };
  }, []);

  const refresh = (d = date) => {
    if (!d || !today) return;
    setTodos(loadTodosWithDaily(d));
    setLog(loadDayLog(d));
    const isToday = d === today;
    // A stage is done once the task made from it is.
    for (const s of settleStages())
      flash(`Stage done: ${s.text}`, () => {
        setGoalStage(s.goal.id, s.stageId, false);
        setMessage(null);
      });
    // A task with a deadline coming up shows there, not in both groups.
    const due = isToday ? getDueTodos(today) : [];
    setAttention({
      due,
      overdue: isToday ? getOverdueTodos(today).filter((o) => !due.some((x) => x.todo.id === o.todo.id)) : [],
      yesterday: isToday ? [] : getUnfinishedFromYesterday(d),
      stuck: isToday ? stuckGoals(today) : [],
      goals: goalAsks(d, today),
    });
    setReviewDue(weekday(today) === 0 && !loadDayLog(today).reviewedAt);
  };

  // The day shown, and the day before for "add from yesterday".
  const dates = useMemo(() => (date ? [date, shiftDate(date, -1)] : []), [date]);

  useEffect(() => {
    if (!date || !today) return;
    let cancelled = false;
    refresh(date);
    // Sync before reading again, so repeating tasks are copied into the latest version of the day.
    // The first one always asks: a notification's button may have changed the day while the planner was closed.
    syncPlanner(dates, !pastSynced.current).then((synced) => {
      if (cancelled) return;
      // An event's "get ready" steps whose day has come. Only after a sync that worked: another device may have made them.
      const made = synced !== null && date === today ? makePrepTasks(today) : [];
      if (made.length) flash(`Get ready: ${made.map((t) => t.text).join(", ")}`);
      refresh(date);
      setSyncedDate(date);
      // Overdue and due tasks can be in a month this device doesn't have yet. Once per visit.
      if (pastSynced.current) return;
      pastSynced.current = true;
      syncTrayPlanner().then((changed) => {
        if (changed && !cancelled) refresh(date);
        void refreshGoalLinks();
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, today]);

  // A goal changed, or a number arrived from Books or Money: what's asked about goals may change with it.
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => latest.current(), [goals]);
  useEffect(() => {
    const again = () => latest.current();
    window.addEventListener(LINKS_EVENT, again);
    return () => window.removeEventListener(LINKS_EVENT, again);
  }, []);

  // Edits from another device, picked up when this tab comes back into view.
  usePlannerSync(dates, () => refresh());

  const flash = (text: string, undo?: () => void) => {
    setMessage({ text, undo });
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setMessage(null), undo ? 6000 : 3000);
  };

  // A task taken off a day can be put back from the message that says so.
  const removed = (todo: Todo, from: string, text: string) =>
    flash(text, () => {
      restoreTodo(todo, from);
      setMessage(null);
      refresh();
    });

  const sync = async () => {
    setSyncStatus("syncing");
    const result = await syncPlanner(dates, true);
    refresh();
    setSyncStatus(result === null ? "error" : "synced");
    setTimeout(() => setSyncStatus("idle"), 2000);
  };

  return { date, setDate, today, todos, log, setLog, attention, reviewDue, now, focus, setFocus, message, setMessage, flash, removed, refresh, sync, syncStatus, synced: syncedDate !== null && syncedDate === date };
}

export type Day = ReturnType<typeof useDay>;
