// What a goal can hold beyond its name and date: its area of life, why it matters, how it's measured and its
// stages. All optional and additive, so a goal from before (and an older device) is a plain one. Pure: stored
// by plannerSettings, judged by goalProgress.

// number: amounts that add up to a target (books read). level: a reading that moves to a target (weight).
// habit: days done in each week or month. limit: no more than an amount in each week or month. project: stages.
export type GoalKind = "number" | "level" | "habit" | "limit" | "project";
export type GoalPer = "week" | "month";
export type GoalEntry = { id: string; date: string; n: number; name?: string }; // an amount, a reading, or 1 for a habit's day; name: the book it is
// doneBy: the task that ticked it (see settleStages); reopenedAt: unticked by hand, so that task doesn't tick it again.
export type GoalStage = { id: string; text: string; by?: string; doneAt?: number; doneBy?: string; reopenedAt?: number };
// Something to do for a goal: how long it takes, and how often (`times` a week or month; 0 = just once).
export type GoalWork = { id: string; text: string; minutes: number; times: number; per?: "month" };
export type GoalPlan = {
  area?: string; // a GOAL_AREAS id
  why?: string;
  kind?: GoalKind;
  startOn?: string; // YYYY-MM-DD; unset = the day it was made
  target?: number;
  unit?: string; // "₹" is written before the number
  from?: number; // level: where it started; unset = the first reading
  per?: GoalPer; // habit and limit; unset = week
  source?: string; // the day log item that fills it in, WEIGHT_SOURCE or one of the app sources below; unset = typed in here
  entries?: GoalEntry[];
  stages?: GoalStage[];
  work?: GoalWork[]; // the steps the week's plan and Today offer
  habits?: string[]; // day log item ids that help reach it: ticked in the day log as always, never made into tasks
  accounts?: string[]; // SAVINGS_SOURCE: Money holding ids. Only ids are kept here, never a balance: this doc isn't encrypted
  count?: "added" | "saved" | "balance"; // SAVINGS_SOURCE: how much it rose since the start (unset), only what was put in (no growth or interest), or the whole balance
  category?: string; // SPENDING_SOURCE: a Money category id
  skip?: string[]; // BOOKS_SOURCE and PIANO_SOURCE: entry ids the user said don't count
  pausedUntil?: string; // nothing is asked of it before this day
  askAfter?: string; // "still behind" isn't asked again before this day
};

export const WEIGHT_SOURCE = "weight"; // the check-in's weight, for a level
export const BOOKS_SOURCE = "app:books"; // books finished in Books, kept as entries (lib/todos/goalLinks.ts)
export const PIANO_SOURCE = "app:piano"; // songs mastered in Piano, kept as entries like the books
export const TASKS_SOURCE = "app:tasks"; // finished tasks of the goal
export const SAVINGS_SOURCE = "app:savings"; // Money's savings, read when shown and never copied here
export const SPENDING_SOURCE = "app:spending"; // a Money category's spending, for a limit
export const keepsEntries = (g: GoalPlan): boolean => g.source === BOOKS_SOURCE || g.source === PIANO_SOURCE;
export const fromMoney = (g: GoalPlan): boolean => g.source === SAVINGS_SOURCE || g.source === SPENDING_SOURCE;
export const isPaused = (g: GoalPlan, today: string): boolean => !!g.pausedUntil && g.pausedUntil > today;

export const GOAL_KINDS: { id: GoalKind; label: string; hint: string }[] = [
  { id: "number", label: "Reach a number", hint: "Amounts add up: 12 books, ₹1,00,000 saved" },
  { id: "level", label: "Move a level", hint: "A reading goes up or down: weight 80 to 72" },
  { id: "habit", label: "Keep a habit", hint: "So many days a week or month" },
  { id: "limit", label: "Stay under", hint: "No more than this a week or month" },
  { id: "project", label: "Finish a project", hint: "Stages to tick off one by one" },
];

export type GoalExample = { name: string; kind: GoalKind; target?: number; unit?: string; per?: GoalPer; source?: string; stages?: string[]; step: string };
export type GoalArea = { id: string; label: string; emoji: string; color: string; ask: string; examples: GoalExample[] };

// Colours are from TAG_PALETTE (plannerSettings), which is checked for contrast and colour blindness.
export const GOAL_AREAS: GoalArea[] = [
  {
    id: "health", label: "Health", emoji: "💪", color: "#199e70", ask: "What would make your body feel better by the end of the year?",
    examples: [
      { name: "Walk 5 days a week", kind: "habit", target: 5, per: "week", source: "walk", step: "Walk for 20 minutes" },
      { name: "Reach a healthy weight", kind: "level", unit: "kg", source: WEIGHT_SOURCE, step: "Weigh myself in the morning" },
      { name: "Do yoga 3 times a week", kind: "habit", target: 3, per: "week", source: "yoga", step: "Do one 15-minute yoga video" },
    ],
  },
  {
    id: "money", label: "Money", emoji: "💰", color: "#c98500", ask: "How much do you want to save, or which spending should shrink?",
    examples: [
      { name: "Save for an emergency fund", kind: "number", unit: "₹", step: "Set up a monthly transfer" },
      { name: "Keep eating out under a limit", kind: "limit", unit: "₹", per: "month", step: "Check last month's eating out" },
      { name: "Invest every month", kind: "habit", target: 1, per: "month", step: "Pick the fund and the date" },
    ],
  },
  {
    id: "career", label: "Career", emoji: "💼", color: "#3987e5", ask: "What should be different about your work a year from now?",
    examples: [
      { name: "Get a better role", kind: "project", stages: ["Update CV and profile", "Practise interviews", "Apply to 10 places", "Accept an offer"], step: "List what I did this year" },
      { name: "Finish one course", kind: "project", stages: ["Pick the course", "Finish the first half", "Finish the course", "Use it in one project"], step: "Shortlist 3 courses" },
      { name: "Study 3 days a week", kind: "habit", target: 3, per: "week", step: "Study for 30 minutes" },
    ],
  },
  {
    id: "piano", label: "Piano", emoji: "🎹", color: "#9085e9", ask: "What do you want to be able to play?",
    examples: [
      { name: "Learn 6 songs", kind: "number", target: 6, unit: "songs", step: "Choose the first song" },
      { name: "Practise piano 5 days a week", kind: "habit", target: 5, per: "week", step: "Practise for 10 minutes" },
      { name: "Play one piece for someone", kind: "project", stages: ["Choose the piece", "Play each hand alone", "Play it slowly, both hands", "Play it at full speed", "Play it for someone"], step: "Listen to 3 pieces" },
    ],
  },
  {
    id: "reading", label: "Reading", emoji: "📚", color: "#d55181", ask: "What do you want to have read?",
    examples: [
      { name: "Read 12 books", kind: "number", target: 12, unit: "books", source: BOOKS_SOURCE, step: "Choose the first book" },
      { name: "Read 5 days a week", kind: "habit", target: 5, per: "week", step: "Read for 10 minutes" },
    ],
  },
  {
    id: "travel", label: "Travel", emoji: "✈️", color: "#d95926", ask: "Where do you want to have been?",
    examples: [
      { name: "Take 3 trips", kind: "number", target: 3, unit: "trips", step: "List 5 places I want to see" },
      { name: "Go on one big trip", kind: "project", stages: ["Choose the place and dates", "Set the budget", "Book travel and stay", "Go"], step: "Shortlist 3 places" },
    ],
  },
  {
    id: "family", label: "Family", emoji: "🏡", color: "#008300", ask: "What do you want for the people you live with?",
    examples: [
      { name: "One outing together a month", kind: "habit", target: 1, per: "month", step: "Pick a day for the first one" },
      { name: "Get ready for a big change", kind: "project", stages: ["Talk it through together", "See who can help", "Set a date"], step: "Talk it through together" },
    ],
  },
  { id: "other", label: "Something else", emoji: "⭐", color: "#e66767", ask: "What do you want to have done by the end of the year?", examples: [] },
];
export const goalArea = (id: string | undefined): GoalArea | undefined => GOAL_AREAS.find((a) => a.id === id);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_WHY = 200;
const MAX_STAGES = 30;
export const MAX_WORK = 12;
const MAX_IDS = 500;
const MAX_ENTRIES = 1500; // a few a day for a year
export const MAX_STAGE = 120;

const isDate = (d: unknown): d is string => typeof d === "string" && DATE_RE.test(d) && !Number.isNaN(Date.parse(d));
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const amount = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e12;

// The plan's fields from anything (a form, an untrusted backup), leaving out what's missing or malformed.
export function cleanPlan(raw: unknown): GoalPlan {
  const p = (raw ?? {}) as Record<string, unknown>;
  const kind = GOAL_KINDS.find((k) => k.id === p.kind)?.id;
  const why = text(p.why, MAX_WHY);
  const unit = text(p.unit, 12);
  const source = text(p.source, 60);
  const entries = (Array.isArray(p.entries) ? p.entries : []).flatMap((e): GoalEntry[] => (typeof e?.id === "string" && isDate(e.date) && amount(e.n) ? [{ id: e.id, date: e.date, n: e.n, ...(text(e.name, 120) ? { name: text(e.name, 120) } : {}) }] : [])).slice(-MAX_ENTRIES);
  const stages = (Array.isArray(p.stages) ? p.stages : [])
    .flatMap((s): GoalStage[] => {
      const t = text(s?.text, MAX_STAGE);
      return typeof s?.id === "string" && t ? [{ id: s.id, text: t, ...(isDate(s.by) ? { by: s.by } : {}), ...(typeof s.doneAt === "number" ? { doneAt: s.doneAt } : {}), ...(typeof s.doneBy === "string" ? { doneBy: s.doneBy } : {}), ...(typeof s.reopenedAt === "number" ? { reopenedAt: s.reopenedAt } : {}) }] : [];
    })
    .slice(0, MAX_STAGES);
  const work = (Array.isArray(p.work) ? p.work : [])
    .flatMap((w): GoalWork[] => {
      const t = text(w?.text, MAX_STAGE);
      if (typeof w?.id !== "string" || !t || !amount(w.minutes) || !amount(w.times)) return [];
      return [{ id: w.id, text: t, minutes: Math.min(720, Math.max(5, Math.round(w.minutes))), times: Math.min(31, Math.max(0, Math.round(w.times))), ...(w.per === "month" ? { per: "month" } : {}) }];
    })
    .slice(0, MAX_WORK);
  const ids = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && !!x).slice(0, MAX_IDS);
  const habits = [...new Set(ids(p.habits))].slice(0, MAX_WORK);
  const accounts = ids(p.accounts);
  const skip = ids(p.skip);
  const category = text(p.category, 40);
  return {
    ...(goalArea(p.area as string) ? { area: p.area as string } : {}),
    ...(why ? { why } : {}),
    ...(kind ? { kind } : {}),
    ...(isDate(p.startOn) ? { startOn: p.startOn } : {}),
    ...(amount(p.target) && (kind === "level" || p.target > 0) ? { target: p.target } : {}),
    ...(unit ? { unit } : {}),
    ...(amount(p.from) ? { from: p.from } : {}),
    ...(p.per === "week" || p.per === "month" ? { per: p.per } : {}),
    ...(source ? { source } : {}),
    ...(entries.length ? { entries } : {}),
    ...(stages.length ? { stages } : {}),
    ...(work.length ? { work } : {}),
    ...(habits.length ? { habits } : {}),
    ...(accounts.length ? { accounts } : {}),
    ...(p.count === "added" || p.count === "saved" || p.count === "balance" ? { count: p.count } : {}),
    ...(category ? { category } : {}),
    ...(skip.length ? { skip } : {}),
    ...(isDate(p.pausedUntil) ? { pausedUntil: p.pausedUntil } : {}),
    ...(isDate(p.askAfter) ? { askAfter: p.askAfter } : {}),
  };
}

// Why this plan can't be judged yet, or null.
export function planProblem(p: GoalPlan): string | null {
  if (!p.kind || p.kind === "project") return null;
  if (p.target === undefined) return p.kind === "habit" ? "How many days?" : "Give a number to aim for";
  if (p.source === SAVINGS_SOURCE && !p.accounts?.length) return "Pick at least one savings account";
  if (p.source === SPENDING_SOURCE && !p.category) return "Pick a kind of spending";
  if (p.kind === "habit" && (!Number.isInteger(p.target) || p.target > (p.per === "month" ? 31 : 7))) return p.per === "month" ? "Give whole days, 1 to 31" : "Give whole days, 1 to 7";
  return null;
}

// Two devices changed the same goal: the newer one wins, but amounts logged on either are kept.
export function mergeEntries(newer: GoalEntry[] | undefined, older: GoalEntry[] | undefined): GoalEntry[] | undefined {
  if (!older?.length) return newer;
  const have = new Set(newer?.map((e) => e.id));
  const all = [...(newer ?? []), ...older.filter((e) => !have.has(e.id))];
  return all.sort((a, b) => a.date.localeCompare(b.date));
}

export const fmtAmount = (n: number, unit?: string): string => {
  const num = n.toLocaleString("en-IN", { maximumFractionDigits: 1 });
  return unit === "₹" ? `₹${num}` : unit ? `${num} ${unit}` : num;
};

// The last day of the quarter holding `date`.
export function quarterEnd(date: string): string {
  const [y, m] = date.split("-").map(Number);
  const last = Math.ceil(m / 3) * 3;
  return `${y}-${String(last).padStart(2, "0")}-${last === 3 || last === 12 ? 31 : 30}`;
}

// The year being planned: from December on, the next one.
export function goalYear(today: string): { year: number; start: string; end: string } {
  const [y, m] = today.split("-").map(Number);
  const year = m === 12 ? y + 1 : y;
  return { year, start: m === 12 ? `${year}-01-01` : today, end: `${year}-12-31` };
}
