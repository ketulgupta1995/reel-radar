import { holidaysIn } from "./holidays";
import { inYear, type PlannerEvent } from "./plannerEvents";
import type { Goal } from "./plannerSettings";
import type { Todo } from "./todos";

// What Calendar › Year marks (pure): holidays, countdown events, deadlines still open, and the dates goals are set for.

export type MarkKind = "event" | "holiday" | "deadline" | "goal";
export const MARK_KINDS: { id: MarkKind; label: string }[] = [
  { id: "event", label: "Events" },
  { id: "holiday", label: "Holidays" },
  { id: "deadline", label: "Deadlines" },
  { id: "goal", label: "Goals" },
];
export type Mark = { key: string; date: string; kind: MarkKind; text: string; emoji?: string };

// Every mark in `year`, by day; on the same day in MARK_KINDS' order. `skip`: tasks to leave out, by id.
export function yearMarks(year: number, from: { events: PlannerEvent[]; days: Record<string, Todo[]>; goals: Goal[]; skip?: (id: string) => boolean }): Mark[] {
  const here = (d: string | undefined): d is string => !!d && d.startsWith(`${year}-`);
  const events = from.events.flatMap((e): Mark[] => {
    const date = e.yearly && +e.date.slice(0, 4) <= year ? inYear(e.date, year) : e.date;
    return here(date) ? [{ key: e.id, date, kind: "event", text: e.name, ...(e.emoji ? { emoji: e.emoji } : {}) }] : [];
  });
  const holidays = holidaysIn(year).map((h): Mark => ({ key: `${h.date}:${h.name}`, date: h.date, kind: "holiday", text: h.name }));
  const deadlines = Object.values(from.days)
    .flat()
    .flatMap((t): Mark[] => (here(t.due) && !t.completed && !from.skip?.(t.id) ? [{ key: t.id, date: t.due, kind: "deadline", text: t.text }] : []));
  const goals = from.goals.flatMap((g): Mark[] => (here(g.by) && !g.doneAt ? [{ key: g.id, date: g.by, kind: "goal", text: g.name }] : []));
  return [...events, ...holidays, ...deadlines, ...goals].sort((a, b) => a.date.localeCompare(b.date));
}
