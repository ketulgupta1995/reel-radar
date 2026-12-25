import { entryOf, valueOf } from "@/lib/money/money";
import { round, savingAccounts, sum, type MoneyData } from "@/lib/money/moneyNow";
import { monthPlan } from "@/lib/money/moneyPlan";
import { heldGroups } from "@/lib/money/moneyWealth";
import { DEPOSIT_COVER, placesOf } from "@/lib/money/savingsAnalytics";
import { categoryOf, monthOf, shiftMonth } from "@/lib/money/savingsMath";

// What is worth doing about your money, the most urgent first. Rules on this device: nothing is sent anywhere, and no
// tip names a company, a fund or a share. The words are in app/money/suggestions. Pure, like moneyNow.

// ---------------- What you told it ----------------

// `about:<key>` in money-settings. Counts are people; health and term are 1 when there is cover.
export const ABOUT = ["spouse", "parents", "siblings", "children", "health", "term"] as const;
export type About = Record<(typeof ABOUT)[number], number>;

// The answers, or null until they are given.
export function aboutYou({ settings }: Pick<MoneyData, "settings">): About | null {
  if (!entryOf(settings, "about:health")) return null;
  return Object.fromEntries(ABOUT.map((k) => [k, valueOf(settings, `about:${k}`) ?? 0])) as About;
}
export const dependents = (a: About) => a.spouse + a.parents + a.siblings + a.children;

// ---------------- The tips ----------------

export type Tip =
  | { id: "about" } // the questions the rest depend on
  | { id: "health"; about: About; people: number }
  | { id: "term"; people: number; low: number; high: number } // cover worth having
  | { id: "safety"; months: number; need: number } // how many months the quick money would last; what six take
  | { id: "banks"; bank: string; over: number }
  | { id: "invest"; share: number }; // how much of everything is in deposits
export type TipId = Tip["id"];
export const TIP_IDS: TipId[] = ["about", "health", "term", "safety", "banks", "invest"];

const SAFE_MONTHS = 6;
const COVER = [10, 15]; // years of pay term cover is usually worth
const STEP = 2500000;
const DEPOSITS = 0.6; // more than this in deposits: a small part could grow more

// What a month costs: the plan's spending, else the average of the last three months with any.
export function monthlyNeed(data: MoneyData): number {
  const now = monthOf(data.today);
  const { budget } = monthPlan(data, now);
  if (budget) return budget;
  const past = [1, 2, 3].map((n) => monthPlan(data, shiftMonth(now, -n))).filter((p) => p.spent > 0 && !p.part).map((p) => p.spent);
  return past.length ? round(sum(past, (n) => n) / past.length) : 0;
}

// Every tip that applies, answered or not.
function applying(data: MoneyData): Tip[] {
  const { savings } = data;
  const about = aboutYou(data);
  const pay = (valueOf(data.settings, "income") ?? 0) * 12;
  const groups = heldGroups(data);
  const total = sum(groups, (g) => g.value);
  const quick = sum(groups.filter((g) => g.id !== "locked"), (g) => sum(g.rows.filter((r) => ["bank", "fd"].includes(categoryOf(r.holding, savings.categories))), (r) => r.value));
  const need = monthlyNeed(data);
  const full = placesOf(savingAccounts(data), savings.snapshots, savings.categories, monthOf(data.today)).find((p) => p.cover === "over");
  const out: Tip[] = [];
  if (!about) out.push({ id: "about" });
  if (about && !about.health) out.push({ id: "health", about, people: 1 + dependents(about) });
  if (about && !about.term && dependents(about) > 0 && pay > 0) {
    const [low, high] = COVER.map((years) => Math.max(STEP, Math.round((pay * years) / STEP) * STEP));
    out.push({ id: "term", people: dependents(about), low, high });
  }
  if (need > 0 && total > 0 && quick < need * SAFE_MONTHS) out.push({ id: "safety", months: quick / need, need: need * SAFE_MONTHS });
  if (full) out.push({ id: "banks", bank: full.name, over: round(full.value - DEPOSIT_COVER) });
  if (total > 0 && quick / total > DEPOSITS && quick >= need * SAFE_MONTHS) out.push({ id: "invest", share: quick / total });
  return out;
}

export type Answer = "done" | "later" | "never";
export const ANSWER: Record<Answer, number> = { done: 1, later: 2, never: 3 };
export const LATER_DAYS = 30;

// What you said to a tip, unless "Not now" has run out.
export function answerTo(data: MoneyData, id: TipId): Answer | null {
  const e = entryOf(data.settings, `tip:${id}`);
  if (!e || (e.value === ANSWER.later && (e.at ?? 0) <= data.now)) return null;
  return (Object.keys(ANSWER) as Answer[]).find((k) => ANSWER[k] === e.value) ?? null;
}

// Tips still open, and the ones you have answered. Investing waits until the ones that protect you are dealt with.
export function tips(data: MoneyData): { open: Tip[]; answered: { tip: Tip; answer: Answer }[] } {
  const all = applying(data).map((tip) => ({ tip, answer: answerTo(data, tip.id) }));
  const open = all.filter((t) => !t.answer).map((t) => t.tip);
  const first = open.some((t) => t.id === "about" || t.id === "health" || t.id === "term" || t.id === "safety") || all.some((t) => t.answer === "later" && t.tip.id !== "invest" && t.tip.id !== "banks");
  return { open: open.filter((t) => t.id !== "invest" || !first), answered: all.flatMap((t) => (t.answer ? [{ tip: t.tip, answer: t.answer }] : [])) };
}
