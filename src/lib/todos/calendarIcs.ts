// Read-only Google Calendar import (pure, no I/O). parseIcs reads an iCal feed's events; eventsOn lists the
// ones on a day in the viewer's time zone. Repeats: DAILY, WEEKLY (BYDAY, WKST), MONTHLY (same date, or BYDAY
// such as 2TU or -1FR) and YEARLY with INTERVAL, COUNT and UNTIL. EXDATE and moved single occurrences (RECURRENCE-ID) are skipped in their series, and
// cancelled events are left out. Any other repeat rule is read as one event. Times without a zone are UTC.

// `id` names one occurrence of a timed event (the event's UID and its start), so the planner can tell it was made a task.
// `tag` is the planner tag chosen for the Google calendar it came from (Settings › Google Calendar); its task gets that tag.
export type CalEvent = { title: string; allDay: true } | { title: string; allDay: false; start: number; end: number; id?: string; tag?: string };

const DAY = 86400000;
const HOUR = 3600000;
const MAX_STEPS = 60000; // days walked per event; a repeat that began longer ago than this is cut short

// day counts civil days from 1970-01-01; secs is the time past midnight; tz null means UTC.
type When = { day: number; secs: number; tz: string | null; date: boolean };
// byday: weekday 0-6 with an optional nth in the month (MONTHLY only; negative counts from the end).
type Rule = { freq: string; interval: number; count?: number; until?: number; byday: { wd: number; nth?: number }[]; wkst: number };
// len is days for an all-day event, milliseconds otherwise. exdates and moved hold occurrence keys: the
// day for an all-day event, the start in ms otherwise.
export type Raw = { uid: string; title: string; allDay: boolean; start: When; len: number; rule: Rule | null; exdates: Set<number>; moved?: number };
type Prop = { name: string; params: Record<string, string>; value: string };

const dayOf = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d) / DAY;
const ymd = (day: number) => {
  const t = new Date(day * DAY);
  return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()] as const;
};
const weekday = (day: number) => (((day + 4) % 7) + 7) % 7; // 0 is Sunday; 1 January 1970 was a Thursday
// Weeks start on `wkst` (0 Sunday, 1 Monday, the iCal default).
const weekIndex = (day: number, wkst: number) => Math.floor((day + 4 - wkst + 7) / 7);

export function zoneOk(tz: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz }).resolvedOptions();
    return true;
  } catch {
    return false;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();
// The zone's offset from UTC at `ms`, in ms.
function offsetMs(ms: number, tz: string): number {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
    formatters.set(tz, f);
  }
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(ms))) if (x.type !== "literal") p[x.type] = Number(x.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

// The instant of a wall-clock time in a zone (null: UTC). Two passes so a daylight-saving edge still lands right.
function instantOf(day: number, secs: number, tz: string | null): number {
  const wall = day * DAY + secs * 1000;
  if (!tz) return wall;
  const first = wall - offsetMs(wall, tz);
  return wall - offsetMs(first, tz);
}

const occurrenceMs = (e: Raw, d: number) => (e.allDay ? d * DAY : instantOf(d, e.start.secs, e.start.tz));
const keyOfWhen = (w: When) => (w.date ? w.day : instantOf(w.day, w.secs, w.tz));

function unfold(text: string): string[] {
  return text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
}

function property(line: string): Prop | null {
  const colon = line.indexOf(":");
  if (colon < 0) return null;
  const [name, ...params] = line.slice(0, colon).split(";");
  const map: Record<string, string> = {};
  for (const p of params) {
    const eq = p.indexOf("=");
    if (eq > 0) map[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params: map, value: line.slice(colon + 1) };
}

const unescapeText = (s: string) => s.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1");

function parseWhen(value: string, params: Record<string, string>): When | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const date = m[4] === undefined;
  const tzid = params.TZID;
  return {
    day: dayOf(Number(m[1]), Number(m[2]), Number(m[3])),
    secs: date ? 0 : Number(m[4]) * 3600 + Number(m[5]) * 60 + Number(m[6] ?? 0),
    tz: !m[7] && tzid && zoneOk(tzid) ? tzid : null,
    date,
  };
}

// PT1H30M, P1D and the like, in ms.
function durationMs(value: string): number | null {
  const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
  if (!m) return null;
  const n = (x?: string) => Number(x ?? 0);
  return (n(m[1]) * 7 * 86400 + n(m[2]) * 86400 + n(m[3]) * 3600 + n(m[4]) * 60 + n(m[5])) * 1000;
}

const WEEKDAYS: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

function ruleOf(value: string): Rule | null {
  const parts: Record<string, string> = {};
  for (const p of value.split(";")) {
    const eq = p.indexOf("=");
    if (eq > 0) parts[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1);
  }
  const freq = parts.FREQ ?? "";
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(freq)) return null;
  // Any other part (BYMONTHDAY, BYSETPOS, ...) would pick days this reader can't: read the event once instead.
  if (Object.keys(parts).some((k) => !["FREQ", "INTERVAL", "COUNT", "UNTIL", "BYDAY", "WKST"].includes(k))) return null;
  const byday: { wd: number; nth?: number }[] = [];
  for (const x of parts.BYDAY ? parts.BYDAY.split(",") : []) {
    const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x.trim().toUpperCase());
    if (!m) return null;
    const nth = m[1] ? Number(m[1]) : undefined;
    if (nth !== undefined && (nth === 0 || freq !== "MONTHLY")) return null;
    byday.push({ wd: WEEKDAYS[m[2]], nth });
  }
  if (byday.length && freq !== "WEEKLY" && freq !== "MONTHLY") return null;
  const until = parts.UNTIL ? parseWhen(parts.UNTIL, {}) : null;
  const count = Number(parts.COUNT);
  return {
    freq,
    interval: Math.max(1, Number(parts.INTERVAL) || 1),
    count: parts.COUNT && Number.isFinite(count) ? count : undefined,
    until: until ? (until.date ? until.day * DAY : instantOf(until.day, until.secs, until.tz)) : undefined,
    byday,
    wkst: WEEKDAYS[(parts.WKST ?? "").toUpperCase()] ?? 1,
  };
}

function toRaw(props: Prop[]): Raw | null {
  const find = (name: string) => props.find((p) => p.name === name);
  const status = find("STATUS")?.value.trim().toUpperCase();
  const dtstart = find("DTSTART");
  const start = dtstart ? parseWhen(dtstart.value, dtstart.params) : null;
  if (status === "CANCELLED" || !start) return null;
  const endProp = find("DTEND");
  const end = endProp ? parseWhen(endProp.value, endProp.params) : null;
  let len: number;
  if (start.date) len = Math.max(1, (end?.day ?? start.day + 1) - start.day);
  else if (end) len = Math.max(0, instantOf(end.day, end.secs, end.tz) - instantOf(start.day, start.secs, start.tz));
  else len = durationMs(find("DURATION")?.value ?? "") ?? HOUR;
  const exdates = new Set<number>();
  for (const p of props) {
    if (p.name !== "EXDATE") continue;
    for (const v of p.value.split(",")) {
      const w = parseWhen(v, p.params);
      if (w) exdates.add(keyOfWhen(w));
    }
  }
  const recurrence = find("RECURRENCE-ID");
  const rid = recurrence ? parseWhen(recurrence.value, recurrence.params) : null;
  const rrule = find("RRULE");
  return {
    uid: find("UID")?.value.trim() ?? "",
    title: unescapeText(find("SUMMARY")?.value ?? "").trim() || "(no title)",
    allDay: start.date,
    start,
    len,
    rule: rrule ? ruleOf(rrule.value) : null,
    exdates,
    moved: rid ? keyOfWhen(rid) : undefined,
  };
}

// The events in an iCal feed. Moved single occurrences are removed from their series here.
export function parseIcs(text: string): Raw[] {
  const events: Raw[] = [];
  let props: Prop[] | null = null;
  let nested = 0; // depth inside a component within the event (VALARM), whose lines aren't the event's
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") {
      props = [];
      nested = 0;
    } else if (line === "END:VEVENT") {
      const raw = props && toRaw(props);
      if (raw) events.push(raw);
      props = null;
    } else if (props && line.startsWith("BEGIN:")) nested++;
    else if (props && line.startsWith("END:")) nested = Math.max(0, nested - 1);
    else if (props && !nested) {
      const p = property(line);
      if (p) props.push(p);
    }
  }
  for (const o of events) {
    if (o.moved === undefined) continue;
    for (const m of events) if (m.uid === o.uid && m.rule && m.moved === undefined) m.exdates.add(o.moved);
  }
  return events;
}

function repeatsOn(rule: Rule, first: number, d: number): boolean {
  const gap = d - first;
  const [fy, fm, fd] = ymd(first);
  const [y, m, dd] = ymd(d);
  switch (rule.freq) {
    case "DAILY":
      return gap % rule.interval === 0;
    case "WEEKLY":
      return (weekIndex(d, rule.wkst) - weekIndex(first, rule.wkst)) % rule.interval === 0 && (rule.byday.length ? rule.byday.map((b) => b.wd) : [weekday(first)]).includes(weekday(d));
    case "MONTHLY": {
      if (((y - fy) * 12 + (m - fm)) % rule.interval !== 0) return false;
      if (!rule.byday.length) return dd === fd;
      const monthDays = ymd(dayOf(y, m + 1, 1) - 1)[2];
      return rule.byday.some((b) => b.wd === weekday(d) && (b.nth === undefined || (b.nth > 0 ? Math.ceil(dd / 7) === b.nth : Math.ceil((monthDays - dd + 1) / 7) === -b.nth)));
    }
    case "YEARLY":
      return m === fm && dd === fd && (y - fy) % rule.interval === 0;
    default:
      return false;
  }
}

// The days from `from` to `to` on which an occurrence of `e` starts, counted from its first day.
function startsBetween(e: Raw, from: number, to: number): number[] {
  const first = e.start.day;
  if (to < first) return [];
  if (!e.rule) return first >= from && first <= to ? [first] : [];
  const rule = e.rule;
  const out: number[] = [];
  let n = 0;
  for (let d = first, steps = 0; d <= to && steps < MAX_STEPS; d++, steps++) {
    if (!repeatsOn(rule, first, d)) continue;
    if (rule.count !== undefined && n >= rule.count) break;
    n++;
    if (rule.until !== undefined && occurrenceMs(e, d) > rule.until) break;
    if (d >= from) out.push(d);
  }
  return out;
}

// When `date` (YYYY-MM-DD) starts and ends in the zone `tz`, in ms, and its day count from 1970-01-01.
export function dayBounds(date: string, tz: string): { day: number; from: number; to: number } {
  const [y, m, d] = date.split("-").map(Number);
  const day = dayOf(y, m, d);
  return { day, from: instantOf(day, 0, tz), to: instantOf(day + 1, 0, tz) };
}

// The events on `date` (YYYY-MM-DD) as the viewer's zone `tz` sees it: all-day ones first, then by start.
export function eventsOn(raws: Raw[], date: string, tz: string): CalEvent[] {
  const { day, from, to } = dayBounds(date, tz);
  const found: { at: number; event: CalEvent }[] = [];
  for (const e of raws) {
    if (e.allDay) {
      for (const s of startsBetween(e, day - e.len + 1, day)) {
        if (!e.exdates.has(s)) found.push({ at: -Infinity, event: { title: e.title, allDay: true } });
      }
      continue;
    }
    // The event's own zone can be a day either side of the viewer's, so look one day past `day` too.
    const span = Math.ceil(e.len / DAY) + 1;
    for (const s of startsBetween(e, day - span, day + 1)) {
      const start = instantOf(s, e.start.secs, e.start.tz);
      const end = start + e.len;
      if (e.exdates.has(start) || end <= from || start >= to) continue;
      found.push({ at: start, event: { title: e.title, allDay: false, start, end, ...(e.uid ? { id: `${e.uid}|${start}` } : {}) } });
    }
  }
  return found.sort((a, b) => (a.at === b.at ? 0 : a.at < b.at ? -1 : 1)).map((f) => f.event);
}

// Only a Google secret iCal address: https on calendar.google.com, under /calendar/ical/, ending .ics.
export function calendarLinkOk(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "calendar.google.com" && u.pathname.startsWith("/calendar/ical/") && u.pathname.endsWith(".ics") && !u.username && !u.password;
  } catch {
    return false;
  }
}
