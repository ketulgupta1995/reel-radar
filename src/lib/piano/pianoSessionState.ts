// Today's practice session state (pure helpers + localStorage): the current round's plan with any swaps, the current
// step, the result cards collected so far, and what was done in earlier rounds. A round ends on "Practice more?":
// nextRound starts another with a fresh plan, finish ends the session (it can still go on with nextRound later). One key per local day, `reel-radar-piano-session-YYYY-MM-DD`; not synced (not in DOC_KEY).
// Writing today's key removes every older day's key.
import type { ResultCard } from "@/app/piano/Results";
import { dayKey } from "./pianoLog";
import { Plan, StepId, workOf } from "./pianoSession";

export const SESSION_PREFIX = "reel-radar-piano-session-";

export type SessionState = {
  day: string; // local day, YYYY-MM-DD
  plan: Plan;
  started: boolean; // Start practice was tapped
  round: number; // 1 = the first round
  index: number; // current step of the round; plan.steps.length = the round is done
  finished: StepId[]; // ids of the round's finished steps
  cards: ResultCard[]; // one per finished step of the round, in order
  done: string[]; // workOf of every step finished today, all rounds (the planner skips them)
  pastCards: ResultCard[]; // earlier rounds' cards, in order
  over: boolean; // Finish was tapped
};

export const sessionKey = (day: string) => SESSION_PREFIX + day;
export const newState = (plan: Plan, now: number): SessionState => ({
  day: dayKey(new Date(now)),
  plan,
  started: false,
  round: 1,
  index: 0,
  finished: [],
  cards: [],
  done: [],
  pastCards: [],
  over: false,
});
export const roundDone = (s: SessionState) => s.index >= s.plan.steps.length;
export const isDone = (s: SessionState) => s.over; // Finish was tapped
export const allCards = (s: SessionState) => [...s.pastCards, ...s.cards];
// The start button's text: Start, Practice more after a round, or Resume with the step the learner is on.
export function startLabel(s: SessionState) {
  if (!s.started) return "Start practice";
  if (roundDone(s)) return "Practice more (10 min)";
  const step = `step ${s.index + 1} of ${s.plan.steps.length}`;
  return s.round > 1 ? `Resume: round ${s.round} · ${step}` : `Resume: ${step}`;
}
export const withSwap = (s: SessionState, plan: Plan): SessionState => ({ ...s, plan });
// A step ended with its card: record it and move on.
export const completeStep = (s: SessionState, card: ResultCard): SessionState => ({
  ...s,
  started: true,
  index: s.index + 1,
  finished: [...s.finished, s.plan.steps[s.index].id],
  cards: [...s.cards, card],
  done: [...s.done, workOf(s.plan.steps[s.index].target)],
});
// Practice more: the next round with its own plan; this round's cards move to pastCards.
export const nextRound = (s: SessionState, plan: Plan): SessionState => ({
  ...s,
  plan,
  started: true,
  round: s.round + 1,
  index: 0,
  finished: [],
  cards: [],
  pastCards: allCards(s),
  over: false,
});
export const finish = (s: SessionState): SessionState => ({ ...s, over: true });

const plain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
// A stored value is used only when it has the shape written here; anything else counts as no session. A value saved
// before rounds existed (no `round`) reads as round 1, finished when all its steps were.
function valid(v: unknown, day: string): v is SessionState {
  if (!plain(v) || v.day !== day || typeof v.started !== "boolean") return false;
  const p = v.plan;
  if (!plain(p) || !Array.isArray(p.steps) || !p.steps.length || !Array.isArray(p.alternates) || p.alternates.length !== p.steps.length) return false;
  if (!p.steps.every((s) => plain(s) && plain(s.target))) return false;
  if (typeof v.index !== "number" || !Number.isInteger(v.index) || v.index < 0 || v.index > p.steps.length) return false;
  if (!Array.isArray(v.finished) || !Array.isArray(v.cards) || v.cards.length !== v.index || v.finished.length !== v.index) return false;
  if (v.round === undefined) return true; // older shape, completed by upgrade
  return typeof v.round === "number" && Number.isInteger(v.round) && v.round >= 1 && Array.isArray(v.done) && Array.isArray(v.pastCards) && typeof v.over === "boolean";
}

function upgrade(v: SessionState): SessionState {
  if (v.round !== undefined) return v;
  const steps = v.plan.steps.slice(0, v.index);
  return { ...v, round: 1, done: steps.map((s) => workOf(s.target)), pastCards: [], over: v.index >= v.plan.steps.length };
}

export function loadToday(now: number): SessionState | null {
  const day = dayKey(new Date(now));
  try {
    const raw = localStorage.getItem(sessionKey(day));
    const v: unknown = raw ? JSON.parse(raw) : null;
    return valid(v, day) ? upgrade(v) : null;
  } catch {
    return null;
  }
}

export function saveToday(s: SessionState) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SESSION_PREFIX) && k !== sessionKey(s.day)) localStorage.removeItem(k);
    }
    localStorage.setItem(sessionKey(s.day), JSON.stringify(s));
  } catch {
    // Storage full or blocked: the session still runs, it just won't resume.
  }
}
