// How Money writes amounts and dates. No React.

let hidden = false;
// Set by useHidden() from the Hide button on Now; every amount goes through inr(), so all of them hide together.
export const setAmountsHidden = (on: boolean) => {
  hidden = on;
};

export const inr = (n: number) => (hidden ? "₹•••" : `${n < 0 ? "−" : ""}₹${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`);
export const rs = (n: number) => inr(Math.round(n) || 0); // whole rupees

// "₹18.6 L", "₹1.2 Cr"
export const short = (n: number) => (hidden ? "₹•••" : Math.abs(n) >= 1e7 ? `₹${(n / 1e7).toFixed(1)} Cr` : Math.abs(n) >= 1e5 ? `₹${(n / 1e5).toFixed(1)} L` : inr(Math.round(n)));

// "₹1.5 crore", "₹50 lakh": round amounts in a sentence
export const worded = (n: number) => (hidden ? "₹•••" : n >= 1e7 ? `₹${+(n / 1e7).toFixed(2)} crore` : n >= 1e5 ? `₹${+(n / 1e5).toFixed(1)} lakh` : rs(n));

// "1.8k" where there is no room for more
export const tiny = (n: number) => (hidden ? "•••" : n >= 1e5 ? `${(n / 1e5).toFixed(1).replace(/\.0$/, "")}L` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(Math.round(n)));

const of = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date.length === 7 ? `${date}-01` : date}T00:00:00`).toLocaleDateString("en-GB", options).replace(",", "").replace(/\bSept\b/, "Sep");
export const day = (date: string) => of(date, { day: "numeric", month: "short" }); // "24 Dec"
export const dayYear = (date: string) => of(date, { day: "numeric", month: "short", year: "numeric" });
export const weekday = (date: string) => of(date, { weekday: "short", day: "numeric", month: "short" }); // "Thu 24 Dec"
export const longDay = (date: string) => of(date, { weekday: "long", day: "numeric", month: "long" }); // "Friday 25 December"
export const dayName = (date: string) => of(date, { weekday: "long" });
export const dayMonth = (date: string) => of(date, { day: "numeric", month: "long" }); // "1 January"
export const monthName = (month: string) => of(month, { month: "long" });
export const monthShort = (month: string) => of(month, { month: "short" });
export const monthYear = (month: string) => of(month, { month: "long", year: "numeric" });

// "14:05" → "2:05 PM"
export function clock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

const localDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// "Today", "Yesterday", else "Tue 22 Dec"
export function nearDay(date: string, today: string): string {
  if (date === today) return "Today";
  const y = new Date(`${today}T00:00:00`);
  y.setDate(y.getDate() - 1);
  return date === localDay(y) ? "Yesterday" : weekday(date);
}
// "today at 9:05 AM", "20 Dec at 9:05 AM"
export function moment(ms: number, today: string): string {
  const d = new Date(ms);
  const near = nearDay(localDay(d), today);
  return `${near === "Today" || near === "Yesterday" ? near.toLowerCase() : `on ${day(localDay(d))}`} at ${clock(d.toTimeString().slice(0, 5))}`;
}
export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
// "a, b and c"
export const listed = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);
