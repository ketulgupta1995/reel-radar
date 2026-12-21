// Shared looks for the book page's parts, and the sleep timer's choices.
export const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40 ${on ? "border-gold/50 bg-gold/15 text-gold" : "border-bf-line/60 text-bf-ink/70 hover:border-bf-ink/25"}`;
export const label = "block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45";
export const select = "mt-1 w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50";
export const summary = "cursor-pointer select-none rounded-xl bg-bf-s1 px-3 py-2 text-sm font-semibold";

export const SLEEP_MINUTES = [5, 15, 30, 45, 60];
export type Sleep = { until: number; minutes: number } | { chapterEnd: true } | null;
