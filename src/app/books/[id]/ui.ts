// Shared looks for the book page's parts, and the sleep timer's choices.
export const chip = (on: boolean) =>
  `rounded-full border px-3 py-1.5 text-sm transition disabled:opacity-40 ${on ? "border-gold/50 bg-gold/15 text-gold" : "border-bf-line/60 text-bf-ink/70 hover:border-bf-ink/25"}`;
// A choice among a few, picked as solid ink (the shared look's chips); 44 px tall for a thumb.
export const pick = (on: boolean) =>
  `h-11 whitespace-nowrap rounded-lg border px-1 text-[13px] font-extrabold transition ${on ? "border-bf-ink bg-bf-ink text-bf-bg" : "border-bf-line/60 text-bf-ink hover:border-bf-ink/40"}`;
// A row in the ⋯ panel's list (Marks, Display, Voice & recording, Pop out player).
export const row = "flex min-h-12 w-full items-center gap-2.5 px-3.5 text-left text-[15px] font-extrabold";
// "2 h ago", "yesterday", "3 days ago", "just now".
export function agoLabel(at: number, now = Date.now()): string {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}
export const label ="block font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45";
export const select = "mt-1 w-full rounded-xl border border-bf-line/60 bg-bf-s1 px-3 py-2 text-sm text-bf-ink outline-none focus:border-gold/50";
export const summary = "cursor-pointer select-none rounded-xl bg-bf-s1 px-3 py-2 text-sm font-semibold";

// Sentences moved by Back/Forward, the lock screen, car and arrow keys; chosen per device in SKIP_KEY.
export const SKIP_STEPS = [1, 3, 5];
export const SKIP_KEY = "books-skip-v1";
export const loadSkipStep = () => {
  const n = Number(localStorage.getItem(SKIP_KEY));
  return SKIP_STEPS.includes(n) ? n : 3;
};

export const SLEEP_MINUTES = [5, 15, 30, 45, 60];
export type Sleep = { until: number; minutes: number } | { chapterEnd: true } | null;
