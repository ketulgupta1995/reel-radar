import type { Todo } from "./todos";

// Why a task was put off (pure): asked every time one is pushed to a later day, kept on the task, counted in Stats.

export type WhyId = "later" | "boring" | "big" | "unclear" | "time" | "surprise" | "mood" | "distracted";
// What helps: a fixed time, ten minutes of it, or a smaller first step.
export type Fix = "time" | "ten" | "step";
export const WHYS: { id: WhyId; label: string; fix: Fix; tip: string }[] = [
  { id: "later", label: "Not urgent", fix: "time", tip: "Give it a fixed time, or drop it if it doesn't matter." },
  { id: "boring", label: "Boring", fix: "ten", tip: "Do just 10 minutes of it. Starting is the hard part." },
  { id: "big", label: "Too big", fix: "step", tip: "Write the first piece that takes 30 minutes." },
  { id: "unclear", label: "Not clear", fix: "step", tip: "Write the very next thing to do, as an action." },
  { id: "time", label: "Ran out of time", fix: "time", tip: "Give it a time early in the day, and plan less around it." },
  { id: "surprise", label: "Something came up", fix: "time", tip: "Give it a new fixed time, and leave some of the day free." },
  { id: "mood", label: "Not in the mood", fix: "ten", tip: "Do just 10 minutes of it. Starting is the hard part." },
  { id: "distracted", label: "Got distracted", fix: "time", tip: "Give it a time, and use Focus when it starts." },
];
export type Why = { at: string; why: WhyId }; // at: YYYY-MM-DD it was answered
export const MAX_WHYS = 30;

export const whyOf = (id: string) => WHYS.find((w) => w.id === id);

// Tasks carried over before the count existed have only `carriedFrom`, so they count once.
export const postponeCount = (t: Todo): number => t.postponed ?? (t.carriedFrom ? 1 : 0);

// A todo pushed to a later day: it remembers where it started and how often this has happened.
export const pushedFrom = (t: Todo, from: string): Todo => ({ ...t, carriedFrom: t.carriedFrom ?? from, postponed: postponeCount(t) + 1, askWhy: true });

// How often each reason was given from `from` to `to`, most often first.
export function countWhys(days: Record<string, Todo[]>, from: string, to: string): { id: WhyId; label: string; tip: string; n: number }[] {
  const all = Object.values(days).flat().flatMap((t) => t.whys ?? []).filter((w) => w.at >= from && w.at <= to);
  return WHYS.map(({ id, label, tip }) => ({ id, label, tip, n: all.filter((w) => w.why === id).length }))
    .filter((w) => w.n)
    .sort((a, b) => b.n - a.n);
}

// The well-formed reasons from a backup, which is untrusted.
export const cleanWhys = (raw: unknown): Why[] =>
  (Array.isArray(raw) ? raw : []).flatMap((w): Why[] => (typeof w?.at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(w.at) && whyOf(w.why) ? [{ at: w.at, why: w.why }] : [])).slice(-MAX_WHYS);
