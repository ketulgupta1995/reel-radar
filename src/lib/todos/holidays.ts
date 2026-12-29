// India's public holidays, and the long weekends they make (pure). The three national days and Christmas fall on the same
// date every year; the rest follow the moon, so each year is typed in from the central government's list (Delhi offices).
// 2027: DoPT O.M. 12/2/2023-JCA of 16 July 2026. Eid, Muharram and Milad can still move by a day with the moon.
// Add the next year here when its list comes out (usually July).

export type Holiday = { date: string; name: string };

const FIXED: [string, string][] = [
  ["01-26", "Republic Day"],
  ["08-15", "Independence Day"],
  ["10-02", "Gandhi Jayanti"],
  ["12-25", "Christmas"],
];
const MOVING: Record<number, [string, string][]> = {
  2027: [
    ["03-10", "Eid al-Fitr"],
    ["03-23", "Holi"],
    ["03-26", "Good Friday"],
    ["04-15", "Ram Navami"],
    ["04-19", "Mahavir Jayanti"],
    ["05-17", "Eid al-Adha"],
    ["05-20", "Buddha Purnima"],
    ["06-16", "Muharram"],
    ["08-15", "Milad-un-Nabi"],
    ["08-25", "Janmashtami"],
    ["10-09", "Dussehra"],
    ["10-29", "Diwali"],
    ["11-14", "Guru Nanak Jayanti"],
  ],
};

// Whether the whole list is known, not only the fixed dates.
export const holidaysKnown = (year: number) => !!MOVING[year];

export const holidaysIn = (year: number): Holiday[] =>
  [...FIXED, ...(MOVING[year] ?? [])].map(([md, name]) => ({ date: `${year}-${md}`, name })).sort((a, b) => a.date.localeCompare(b.date));

const DAY = 86_400_000;
const ms = (date: string) => Date.parse(date + "T00:00:00Z");
const day = (t: number) => new Date(t).toISOString().slice(0, 10);

// takeOff: the working day to take as leave, when the break needs one.
export type LongWeekend = { from: string; to: string; days: number; names: string[]; takeOff?: string };

// Breaks of 3 days or more made by holidays next to a Saturday and Sunday, and those of 4 or more that one day of leave
// makes. Soonest first.
export function longWeekends(holidays: Holiday[]): LongWeekend[] {
  const named = new Map<string, string[]>();
  for (const h of holidays) named.set(h.date, [...(named.get(h.date) ?? []), h.name]);
  const off = (t: number) => named.has(day(t)) || [0, 6].includes(new Date(t).getUTCDay());
  const found = new Map<string, LongWeekend>();
  const add = (inside: number, takeOff?: number) => {
    const free = (t: number) => off(t) || t === takeOff;
    let from = inside;
    let to = inside;
    while (free(from - DAY)) from -= DAY;
    while (free(to + DAY)) to += DAY;
    const days = (to - from) / DAY + 1;
    if (days < (takeOff === undefined ? 3 : 4)) return;
    const names = Array.from({ length: days }, (_, i) => named.get(day(from + i * DAY)) ?? []).flat();
    found.set(`${from}:${takeOff ?? ""}`, { from: day(from), to: day(to), days, names, ...(takeOff === undefined ? {} : { takeOff: day(takeOff) }) });
  };
  for (const date of named.keys()) {
    const t = ms(date);
    add(t);
    // The working day between this holiday and more days off.
    for (const side of [-1, 1]) if (!off(t + side * DAY) && off(t + 2 * side * DAY)) add(t, t + side * DAY);
  }
  return [...found.values()].sort((a, b) => a.from.localeCompare(b.from) || a.days - b.days);
}
