import { DEFAULT_DURATION, postponeCount, shiftDate, toDateString, type TagId, type Todo } from "./todos";

export type Bucket = { start: string; end: string; plannedMinutes: number; doneMinutes: number };

export type CarriedTask = { id: string; text: string; from: string; to: string; days: number; completed: boolean; times: number };

export type PlannerStats = {
  total: number;
  done: number;
  plannedMinutes: number; // all scheduled blocks
  doneMinutes: number; // scheduled blocks that were finished
  focusedMinutes: number; // focus-timer time
  byWeekday: { day: number; total: number; done: number }[]; // Monday first
  buckets: Bucket[]; // one per day, or per week (from Monday) for ranges longer than 31 days
  byTag: { tag: TagId | null; total: number; done: number }[]; // most tasks first
  carried: CarriedTask[]; // most-postponed first, at most 10
};

const daysBetween = (a: string, b: string) =>
  Math.round((new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime()) / 86400000);

const weekdayOf = (date: string) => new Date(date + "T00:00:00").getDay();

export function weekStart(date: string): string {
  return shiftDate(date, -((weekdayOf(date) + 6) % 7));
}

// Stats for the days from `from` to `to` (inclusive, YYYY-MM-DD) in `days` (date -> todos).
export function computePlannerStats(days: Record<string, Todo[]>, from: string, to: string): PlannerStats {
  const weekly = daysBetween(from, to) >= 31;
  const byWeekday = [1, 2, 3, 4, 5, 6, 0].map((day) => ({ day, total: 0, done: 0 }));
  const tags = new Map<TagId | null, { total: number; done: number }>();
  const buckets: Bucket[] = [];
  const carried: CarriedTask[] = [];
  let total = 0;
  let done = 0;
  let plannedMinutes = 0;
  let doneMinutes = 0;
  let focusedMinutes = 0;

  for (let date = from; date <= to; date = shiftDate(date, 1)) {
    const bucketStart = weekly ? (weekStart(date) < from ? from : weekStart(date)) : date;
    let bucket = buckets[buckets.length - 1];
    if (!bucket || bucket.start !== bucketStart) {
      bucket = { start: bucketStart, end: date, plannedMinutes: 0, doneMinutes: 0 };
      buckets.push(bucket);
    }
    bucket.end = date;

    for (const t of days[date] ?? []) {
      total++;
      if (t.completed) done++;
      const wd = byWeekday[(weekdayOf(date) + 6) % 7];
      wd.total++;
      if (t.completed) wd.done++;
      const tag = tags.get(t.tag ?? null) ?? { total: 0, done: 0 };
      tag.total++;
      if (t.completed) tag.done++;
      tags.set(t.tag ?? null, tag);
      focusedMinutes += t.spent ?? 0;
      if (t.start !== undefined) {
        const mins = t.duration ?? DEFAULT_DURATION;
        plannedMinutes += mins;
        bucket.plannedMinutes += mins;
        if (t.completed) {
          doneMinutes += mins;
          bucket.doneMinutes += mins;
        }
      }
      if (t.carriedFrom && t.carriedFrom < date) {
        carried.push({
          id: t.id,
          text: t.text,
          from: t.carriedFrom,
          to: date,
          days: daysBetween(t.carriedFrom, date),
          completed: t.completed,
          times: postponeCount(t),
        });
      }
    }
  }

  return {
    total,
    done,
    plannedMinutes,
    doneMinutes,
    focusedMinutes,
    byWeekday,
    buckets,
    byTag: Array.from(tags, ([tag, v]) => ({ tag, ...v })).sort((a, b) => b.total - a.total),
    carried: carried.sort((a, b) => b.days - a.days || a.text.localeCompare(b.text)).slice(0, 10),
  };
}

// ---------------- Unscheduled tasks done ----------------

export type UnscheduledDay = { date: string; done: number; open: number };
export type Unscheduled = { days: UnscheduledDay[]; total: number; average: number; best: UnscheduledDay | null };

// Tasks with no time slot (`start`), repeat copies included, per day from `from` to `to`. A finished one
// counts on the day it was ticked (`doneAt`, local time), or on its planned day when it has none; ticks
// outside the range are left out. `open` counts unfinished ones still sitting on a day before `today`
// (a task moved to another day is only on that day, so it counts once). The average leaves out a range
// end that is still under way, as today's bar is the day so far.
export function computeUnscheduled(days: Record<string, Todo[]>, from: string, to: string, today: string): Unscheduled {
  const out = new Map<string, UnscheduledDay>();
  for (let d = from; d <= to; d = shiftDate(d, 1)) out.set(d, { date: d, done: 0, open: 0 });
  for (const [date, list] of Object.entries(days)) {
    for (const t of list) {
      if (t.start !== undefined) continue;
      if (t.completed) {
        const day = out.get(t.doneAt ? toDateString(new Date(t.doneAt)) : date);
        if (day) day.done++;
      } else if (date < today) {
        const day = out.get(date);
        if (day) day.open++;
      }
    }
  }
  const list = [...out.values()];
  const total = list.reduce((n, d) => n + d.done, 0);
  const counted = to >= today && list.length > 1 ? list.filter((d) => d.date < today) : list;
  const best = list.reduce<UnscheduledDay | null>((b, d) => (d.done > 0 && (!b || d.done > b.done) ? d : b), null);
  return { days: list, total, average: counted.length ? counted.reduce((n, d) => n + d.done, 0) / counted.length : 0, best };
}
