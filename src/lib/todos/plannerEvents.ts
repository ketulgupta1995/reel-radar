// Countdown events (pure): when an event next falls, and which to show on Today. Stored in planner-settings
// (see PlannerEvent in plannerSettings.ts).

// A step to get ready for an event: it becomes a task `before` days ahead (0 = on the day). `madeFor`: the event's day
// it was last made a task for, so it's made once each time the event comes round.
export type PrepStep = { id: string; text: string; before: number; madeFor?: string };
export type PlannerEvent = { id: string; name: string; date: string; emoji?: string; yearly?: boolean; prep?: PrepStep[] }; // date: YYYY-MM-DD

export const UPCOMING_DAYS = 30;
export const UPCOMING_MAX = 3;

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
// The event's month and day in `year`; 29 Feb falls on 28 Feb in other years.
export const inYear = (date: string, year: number) => {
  const md = date.slice(5);
  return `${year}-${md === "02-29" && !isLeap(year) ? "02-28" : md}`;
};

// Days from `from` to `to` (both YYYY-MM-DD); negative when `to` is earlier.
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8))) / 86_400_000);
}

// The next day the event falls on, on or after `today`; a one-off keeps its date even once past. A yearly
// event starts on its own date and then comes round each year.
export function nextDate(e: PlannerEvent, today: string): string {
  if (!e.yearly || e.date >= today) return e.date;
  const year = +today.slice(0, 4);
  const thisYear = inYear(e.date, year);
  return thisYear >= today ? thisYear : inYear(e.date, year + 1);
}

export const isPast = (e: PlannerEvent, today: string) => !e.yearly && e.date < today;

export type Upcoming = { event: PlannerEvent; date: string; days: number };

// Every event still to come, soonest first (ties by name).
export function upcoming(events: PlannerEvent[], today: string): Upcoming[] {
  return events
    .filter((e) => !isPast(e, today))
    .map((event) => {
      const date = nextDate(event, today);
      return { event, date, days: daysBetween(today, date) };
    })
    .sort((a, b) => a.days - b.days || a.event.name.localeCompare(b.event.name));
}

// What Today shows: events falling today, and the next few within UPCOMING_DAYS.
export function forToday(events: PlannerEvent[], today: string): { today: Upcoming[]; soon: Upcoming[] } {
  const all = upcoming(events, today);
  return { today: all.filter((u) => u.days === 0), soon: all.filter((u) => u.days > 0 && u.days <= UPCOMING_DAYS).slice(0, UPCOMING_MAX) };
}


// ---------------- Getting ready ----------------

export const MAX_PREP = 10;
export const MAX_BEFORE = 180; // under half a year, so a yearly event's steps never reach the time before

const addDays = (date: string, n: number) => new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8) + n)).toISOString().slice(0, 10);

// The day a step becomes a task, for the event falling on `date`.
export const prepDay = (step: PrepStep, date: string) => addDays(date, -step.before);

// Already made a task for this time round. An event moved by a few days is still the same one, so its steps aren't made
// again; a yearly event's next time is most of a year away.
export const isMade = (step: PrepStep, date: string) => !!step.madeFor && Math.abs(daysBetween(step.madeFor, date)) <= MAX_BEFORE;

export type DuePrep = { event: PlannerEvent; step: PrepStep; date: string }; // date: the day the event falls

// The steps whose day has come (or passed, with the event still ahead) and that aren't tasks yet.
export function duePrep(events: PlannerEvent[], today: string): DuePrep[] {
  return upcoming(events, today).flatMap(({ event, date }) => (event.prep ?? []).filter((step) => prepDay(step, date) <= today && !isMade(step, date)).map((step) => ({ event, step, date })));
}

type Idea = Pick<PrepStep, "text" | "before">;
const IDEAS: { match: RegExp; steps: Idea[] }[] = [
  { match: /birthday|b'?day|anniversary|🎂/iu, steps: [{ text: "Plan the day", before: 14 }, { text: "Buy a gift", before: 7 }, { text: "Call and wish", before: 0 }] },
  { match: /trip|travel|flight|vacation|holiday|tour|✈|🏖/iu, steps: [{ text: "Book travel", before: 45 }, { text: "Book a place to stay", before: 30 }, { text: "Check the packing list", before: 3 }, { text: "Pack", before: 1 }] },
  { match: /wedding|party|engagement|💍|🎉/iu, steps: [{ text: "Buy a gift", before: 10 }, { text: "Get clothes ready", before: 3 }] },
  { match: /exam|test|interview|📝/iu, steps: [{ text: "Start preparing", before: 14 }, { text: "Keep documents ready", before: 1 }] },
];
// Steps to offer for an event, from its name and emoji, leaving out the ones it has.
export function prepIdeas(name: string, emoji: string, have: string[]): Idea[] {
  const found = IDEAS.find((i) => i.match.test(`${name} ${emoji}`))?.steps ?? [{ text: "Get things ready", before: 1 }];
  return found.filter((i) => !have.some((h) => h.trim().toLowerCase() === i.text.toLowerCase()));
}
