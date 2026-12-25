// The Books stats page's numbers (pure): seconds listened per local day ("YYYY-MM-DD") in, minutes,
// streaks and the last days out. Days are local calendar days, stepped by date (not 24 h), so
// daylight-saving changes don't skip or repeat one.

export const STREAK_MIN_SECONDS = 5 * 60; // a day counts toward the streak from 5 minutes

const p2 = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export type DayBar = { key: string; date: Date; minutes: number };

export type ListeningStats = {
  today: number; // minutes
  week: number; // minutes, the last 7 days including today
  total: number; // hours, one decimal
  streak: number; // days in a row of at least STREAK_MIN_SECONDS, ending today (or yesterday while today doesn't count yet)
  best: number; // the longest such run ever
  days: DayBar[]; // the last 14 days, oldest first
};

const minutes = (s: number) => Math.round(s / 60);

export function listeningStats(byDay: Record<string, number>, now: Date): ListeningStats {
  const secs = (d: Date) => byDay[keyOf(d)] ?? 0;
  const counts = (d: Date) => secs(d) >= STREAK_MIN_SECONDS;
  let d = counts(now) ? now : addDays(now, -1);
  let streak = 0;
  for (; counts(d); d = addDays(d, -1)) streak++;

  let best = 0;
  let run = 0;
  let prev: Date | null = null;
  for (const key of Object.keys(byDay).filter((k) => byDay[k] >= STREAK_MIN_SECONDS).sort()) {
    const day = new Date(`${key}T00:00:00`);
    run = prev && keyOf(addDays(prev, 1)) === key ? run + 1 : 1;
    best = Math.max(best, run);
    prev = day;
  }

  const days = Array.from({ length: 14 }, (_, i) => {
    const date = addDays(now, i - 13);
    return { key: keyOf(date), date, minutes: minutes(secs(date)) };
  });
  const week = minutes(Array.from({ length: 7 }, (_, i) => secs(addDays(now, -i))).reduce((a, b) => a + b, 0));
  const total = Math.round(Object.values(byDay).reduce((a, b) => a + b, 0) / 360) / 10;
  return { today: minutes(secs(now)), week, total, streak, best, days };
}
