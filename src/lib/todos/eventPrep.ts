"use client";

import { duePrep, type PlannerEvent } from "./plannerEvents";
import { loadEvents, markPrepMade } from "./plannerSettings";
import { getTodayDate, loadAllTodos, loadTodos, saveTodos, setTodoDue, type Todo } from "./todos";

// Turns an event's "get ready" steps into tasks. Each is made once, on the first day the planner is open on or after its
// day, with the event's day as its deadline. Call these only after a sync: another device may have made them already.

export const PREP_PREFIX = "prep:";
const prepId = (stepId: string, date: string) => `${PREP_PREFIX}${stepId}:${date}`;

// Put the steps that are due on today's list. The id comes from the step and the event's day, so two devices agree on one
// task, and `madeFor` keeps a deleted one from coming back. Returns the new tasks.
export function makePrepTasks(today = getTodayDate()): Todo[] {
  const due = duePrep(loadEvents(), today);
  if (!due.length) return [];
  const have = new Set(Object.values(loadAllTodos()).flat().map((t) => t.id));
  const fresh = due
    .map(({ event, step, date }): Todo => ({ id: prepId(step.id, date), text: step.text, note: `For ${event.name}`, completed: false, createdAt: new Date().toISOString(), due: date }))
    .filter((t) => !have.has(t.id));
  if (fresh.length) saveTodos([...loadTodos(today), ...fresh], today);
  markPrepMade(due); // last: it tells the open day to redraw
  return fresh;
}

// The event moved to another day: its unfinished tasks are due then.
export function movePrepTasks(event: PlannerEvent, date: string): void {
  const steps = (event.prep ?? []).map((s) => `${PREP_PREFIX}${s.id}:`);
  if (!steps.length) return;
  for (const [day, todos] of Object.entries(loadAllTodos()))
    for (const t of todos) if (!t.completed && t.due !== date && steps.some((p) => t.id.startsWith(p))) setTodoDue(t.id, date, day);
}
