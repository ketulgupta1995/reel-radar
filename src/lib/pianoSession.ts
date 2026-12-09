// Today's practice (pure), in 10-minute rounds until the learner taps Finish. Round 1 is three steps chosen from the
// practice history, each with ordered alternates for Swap:
//   warm-up (2 min)   items missed or slow yesterday in the note or five-finger drill, else five-finger at the learner's level
//   weak spot (3 min) the drill with the worst error rate over the last 7 local days, limited to its weakest items
//   song (5 min)      the song in progress (most recently changed, not mastered) at its next hands-ladder step and ladder tempo,
//                     else the next easiest unmastered song. About once a week a mastered song comes back instead (review):
//                     when no mastered song was played in the last REVIEW_GAP_DAYS, the one unplayed longest (at least
//                     REVIEW_DAYS) is the song step at full tempo, and the song in progress becomes the first alternate
// Every later round (planned fresh when the learner taps Practice more, so it sees the rounds just played) is two steps:
//   weak spot (5 min) as above, ranked again
//   song (5 min)      a scale (the newest unlocked one at its next step) when none was played today, else a song as above
// Work already done today (`done`, keys from workOf) is skipped; when everything in a slot is done, repeats come back in
// the slot's own order (weakest first). Every drill is offered, played before or not; a drill with no record in the
// history read is marked `intro` so its step opens on the drill's how-to instead of starting at once.
// Deterministic: no clock except `now`, no randomness. Days are local days, like pianoLog.
import type { SessionRecord, Stats } from "./pianoDrill";
import { statsFrom } from "./pianoDrill";
import type { PianoSettings } from "./pianoData";
import { dayKey } from "./pianoLog";
import { FINGER_DRILL } from "./pianoFingerDrill";
import { HANDS_LADDER, LAST_STEP, ladderTempo } from "./pianoSongLadder";
import type { SongMode } from "./pianoSongLadder";
import type { HandChoice, Song } from "./pianoSongs";
import { SONGS } from "./pianoSongLibrary";
import { RHYTHM_ID } from "./pianoRhythm";
import { SCALES, bothUnlocked, scaleSongById, scaleUnlocked } from "./pianoScales";
import { EAR_ID } from "./pianoEarDrill";

export const WARMUP_MIN = 2;
export const WEAK_MIN = 3;
export const SONG_MIN = 5;
export const ROUND_MIN = 10; // every round's length: WARMUP_MIN + WEAK_MIN + SONG_MIN, or LATER_WEAK_MIN + SONG_MIN
export const LATER_WEAK_MIN = 5; // the weak spot in rounds after the first (no warm-up there)
export const WEAK_DAYS = 7; // today and the 6 days before
export const MIN_WEAK_ATTEMPTS = 10; // a drill needs this many attempts in the window to be ranked by its error rate
export const MAX_ITEMS = 5; // items in a filter
export const REVIEW_DAYS = 10; // a mastered song is due for review when it hasn't been played for this long
export const REVIEW_GAP_DAYS = 7; // and no mastered song was played this recently (so reviews come about weekly)

export type DrillTarget = { kind: "drill"; drill: string; items?: string[]; minutes: number };
export type SongTarget = { kind: "song"; song: string; scale?: true; hands: HandChoice; mode: SongMode; tempo: number; minutes: number };
export type Target = DrillTarget | SongTarget;
export type StepId = "warmup" | "weak" | "song";
export type Step = { id: StepId; target: Target; label: string; why: string; intro?: true };
export type Plan = { steps: Step[]; alternates: Step[][] }; // alternates[i] are step i's, in order

// What a step practises, for skipping work already done today: the drill, "scale" for any scale, or the song.
export const workOf = (t: Target) => (t.kind === "drill" ? t.drill : t.scale ? "scale" : `song:${t.song}`);

const DRILL_TITLES: Record<string, string> = { notes: "Note drill", chords: "Chord drill", fingers: FINGER_DRILL.title, [RHYTHM_ID]: "Rhythm drill", [EAR_ID]: "Ear training" };
const NOUN: Record<string, string> = { notes: "notes", chords: "chords", fingers: "finger keys", [RHYTHM_ID]: "patterns", [EAR_ID]: "sounds" };
const WEAK_ORDER = ["notes", "chords", "fingers", RHYTHM_ID, EAR_ID]; // tie-break and the order of drills with no data

const itemScore = (s: Stats) => s.misses + 0.5 * s.slow; // a slow answer is half a miss (as pianoDrill)
const plural = (n: number, noun: string) => `${n} ${noun}`;

const startOfDay = (now: number, back: number) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
};
const inDay = (r: SessionRecord, key: string) => dayKey(new Date(r.startedAt)) === key;

// Up to MAX_ITEMS item ids, worst first (by score, then attempts, then id).
function worstItems(stats: Record<string, Stats>): string[] {
  return Object.entries(stats)
    .filter(([, s]) => s.attempts > 0 && itemScore(s) > 0)
    .sort(([ia, a], [ib, b]) => itemScore(b) / b.attempts - itemScore(a) / a.attempts || b.attempts - a.attempts || (ia < ib ? -1 : 1))
    .slice(0, MAX_ITEMS)
    .map(([id]) => id);
}

const drillStep = (id: StepId, drill: string, minutes: number, items: string[] | undefined, why: string, label?: string): Step => ({
  id,
  target: { kind: "drill", drill, ...(items ? { items } : {}), minutes },
  label: label ?? `${DRILL_TITLES[drill]}${items ? `: ${items.length} weakest` : ""}`,
  why,
});

const same = (a: Step, b: Step) => JSON.stringify(a.target) === JSON.stringify(b.target);
const dedupe = (steps: Step[]) => steps.reduce<Step[]>((out, s) => (out.some((o) => same(o, s)) ? out : [...out, s]), []);

function warmupCandidates(records: readonly SessionRecord[], settings: PianoSettings, now: number): Step[] {
  const yKey = dayKey(new Date(startOfDay(now, 1)));
  const yesterday = records.filter((r) => inDay(r, yKey));
  const flagged = ["notes", "fingers"]
    .map((drill) => {
      const stats = statsFrom(yesterday, drill);
      const items = worstItems(stats);
      const total = Object.values(stats).reduce((n, s) => n + itemScore(s), 0);
      const count = Object.values(stats).filter((s) => itemScore(s) > 0).length;
      return { drill, items, total, count };
    })
    .filter((f) => f.items.length)
    .sort((a, b) => b.total - a.total);
  const out = flagged.map((f) =>
    drillStep("warmup", f.drill, WARMUP_MIN, f.items, `Slow or missed ${plural(f.count, NOUN[f.drill])} yesterday`, `${DRILL_TITLES[f.drill]}: yesterday's ${NOUN[f.drill]}`),
  );
  const level = Math.max(1, Math.min(settings.unlocks.fingers ?? 1, FINGER_DRILL.groupNames.length));
  // At the first level the warm-up is the right-hand C position; later levels use the whole unlocked pool.
  const cItems = level <= 1 ? [1, 2, 3, 4, 5].map((f) => `RH-C-${f}`) : undefined;
  out.push(drillStep("warmup", "fingers", WARMUP_MIN, cItems, `Five-finger positions at your level (${level} of ${FINGER_DRILL.groupNames.length})`, cItems ? "Five-finger C" : "Five-finger positions"));
  out.push(drillStep("warmup", "notes", WARMUP_MIN, undefined, "Warm up on the notes you know", "Note drill"));
  return dedupe(out);
}

function weakCandidates(records: readonly SessionRecord[], now: number, minutes = WEAK_MIN): Step[] {
  const from = startOfDay(now, WEAK_DAYS - 1);
  const week = records.filter((r) => r.startedAt >= from && r.startedAt <= now);
  const rows = WEAK_ORDER.map((drill, order) => {
    const stats = statsFrom(week, drill);
    const attempts = Object.values(stats).reduce((n, s) => n + s.attempts, 0);
    const score = Object.values(stats).reduce((n, s) => n + itemScore(s), 0);
    return { drill, order, attempts, rate: attempts ? score / attempts : 0, items: worstItems(stats) };
  });
  const ranked = rows.filter((r) => r.attempts >= MIN_WEAK_ATTEMPTS).sort((a, b) => b.rate - a.rate || a.order - b.order);
  const out = ranked.map((r) =>
    drillStep("weak", r.drill, minutes, r.items.length ? r.items : undefined, `Error rate ${Math.round(r.rate * 100)}% over the last ${WEAK_DAYS} days`),
  );
  // Drills without enough data come after, in a fixed order.
  const rest = rows.filter((r) => r.attempts < MIN_WEAK_ATTEMPTS);
  out.push(...rest.map((r) => drillStep("weak", r.drill, minutes, undefined, r.attempts ? "Not enough rounds yet to rank" : "No practice yet this week")));
  return dedupe(out);
}

function songStep(song: Song, step: number, tempo: number, why: string): Step {
  const l = HANDS_LADDER[Math.min(Math.max(step, 0), LAST_STEP)];
  return { id: "song", target: { kind: "song", song: song.id, hands: l.hands, mode: l.mode, tempo, minutes: SONG_MIN }, label: `${song.title}: ${l.label}`, why };
}

// The unlocked scales, newest first, each at its next hands-ladder step. Both hands stay locked until a one-hand
// play-along run reached 90% on time (pianoScales), so a scale at a both-hands step without that plays the right
// hand at tempo instead: the run that opens both hands.
function scaleCandidates(settings: PianoSettings): Step[] {
  const prog = (id: string) => settings.songs?.[id];
  const open = SCALES.filter((_, i) => scaleUnlocked(i, prog)).reverse();
  return open.map((sc, n) => {
    const song = scaleSongById(sc.id)!;
    const p = prog(sc.id);
    let l: { hands: HandChoice; mode: SongMode; label: string } = HANDS_LADDER[Math.min(Math.max(p?.step ?? 0, 0), LAST_STEP)];
    if (l.hands === "both" && !bothUnlocked(p)) l = { hands: "R", mode: "play", label: "Right hand at tempo (90% opens both hands)" };
    return {
      id: "song",
      target: { kind: "song", song: sc.id, scale: true, hands: l.hands, mode: l.mode, tempo: ladderTempo(song, p), minutes: SONG_MIN },
      label: `${song.title}: ${l.label}`,
      why: n === 0 ? "Your newest scale, next step" : "An earlier scale",
    };
  });
}

// When each song was last played: its latest "songs" record (records only reach PLAN_DAYS back), else when its
// progress last changed.
function lastPlayedAt(records: readonly SessionRecord[], settings: PianoSettings, id: string): number {
  let at = settings.songs?.[id]?.at ?? 0;
  for (const r of records) if (r.kind === "drill" && r.drill === "songs" && id in r.items) at = Math.max(at, r.startedAt);
  return at;
}

// The mastered song to review today, or null (see the header).
function reviewSong(records: readonly SessionRecord[], settings: PianoSettings, now: number): { song: Song; days: number } | null {
  const mastered = SONGS.filter((s) => settings.songs?.[s.id]?.mastered).map((song) => ({ song, at: lastPlayedAt(records, settings, song.id) }));
  if (!mastered.length || mastered.some((m) => now - m.at < REVIEW_GAP_DAYS * DAY)) return null;
  const due = mastered.filter((m) => now - m.at >= REVIEW_DAYS * DAY).sort((a, b) => a.at - b.at)[0];
  return due ? { song: due.song, days: Math.floor((now - due.at) / DAY) } : null;
}
const DAY = 86_400_000;

function songCandidates(records: readonly SessionRecord[], settings: PianoSettings, now: number): Step[] {
  const prog = (s: Song) => settings.songs?.[s.id];
  const index = new Map(SONGS.map((s, i) => [s.id, i]));
  const live = SONGS.filter((s) => prog(s) && !prog(s)!.mastered).sort((a, b) => prog(b)!.at - prog(a)!.at || index.get(a.id)! - index.get(b.id)!);
  const fresh = SONGS.filter((s) => !prog(s));
  const done = SONGS.filter((s) => prog(s)?.mastered);
  const review = reviewSong(records, settings, now);
  const out = [
    ...live.map((s) => songStep(s, prog(s)!.step, ladderTempo(s, prog(s)), "The song you are learning, next step")),
    ...fresh.map((s) => songStep(s, 0, ladderTempo(s), live.length ? "A new song" : "The easiest song you have not mastered")),
    ...done.filter((s) => s !== review?.song).map((s) => songStep(s, LAST_STEP, s.bpm, "Mastered: play it again at full tempo")),
  ];
  if (!review) return out;
  const r = songStep(review.song, LAST_STEP, review.song.bpm, `Mastered, not played for ${review.days} days: keep it fresh`);
  return [{ ...r, label: `Review: ${review.song.title}` }, ...out];
}

// Marks drill steps whose drill has no record in `records` (see the header).
function withIntro(steps: Step[], records: readonly SessionRecord[]): Step[] {
  const played = new Set(records.flatMap((r) => (r.kind === "drill" ? [r.drill] : [])));
  return steps.map((s) => (s.target.kind === "drill" && !played.has(s.target.drill) ? { ...s, intro: true } : s));
}

// Candidates not done today, in order; all of them again when every one is done.
const notDone = (c: Step[], done: ReadonlySet<string>) => {
  const left = c.filter((s) => !done.has(workOf(s.target)));
  return left.length ? left : c;
};

// Round `round` (1 = the first) of today's practice; `done` is workOf of every step finished today.
export function plan(records: readonly SessionRecord[], settings: PianoSettings, now: number, round = 1, done: readonly string[] = []): Plan {
  const split = (c: Step[]): [Step, Step[]] => {
    const all = withIntro(c, records);
    return [all[0], all.slice(1)];
  };
  if (round > 1) {
    const d = new Set(done);
    const [k, ka] = split(notDone(weakCandidates(records, now, LATER_WEAK_MIN), d));
    const scales = scaleCandidates(settings);
    const songs = songCandidates(records, settings, now);
    const [s, sa] = split(notDone(d.has("scale") ? [...songs, ...scales] : [...scales, ...songs], d));
    return { steps: [k, s], alternates: [ka, sa] };
  }
  const [k, ka] = split(weakCandidates(records, now));
  // The warm-up is not the weak spot again (yesterday's misses are often the week's too, e.g. when yesterday was the
  // only practice): it takes the first candidate that differs from the weak spot; the others stay alternates, in order.
  const work = (st: Step) => JSON.stringify({ ...st.target, minutes: 0 });
  const wc = warmupCandidates(records, settings, now);
  const wi = Math.max(0, wc.findIndex((c) => work(c) !== work(k)));
  const [w, ...wa] = withIntro([wc[wi], ...wc.filter((_, i) => i !== wi)], records);
  const [s, sa] = split(songCandidates(records, settings, now));
  return { steps: [w, k, s], alternates: [wa, ka, sa] };
}

export const canSwap = (p: Plan, i: number) => (p.alternates[i]?.length ?? 0) > 0;

// Replaces step i with its next alternate (the replaced step is dropped). With no alternate left the plan is returned unchanged.
export function swap(p: Plan, i: number): Plan {
  if (!canSwap(p, i)) return p;
  const steps = [...p.steps];
  const alternates = [...p.alternates];
  steps[i] = alternates[i][0];
  alternates[i] = alternates[i].slice(1);
  return { steps, alternates };
}
