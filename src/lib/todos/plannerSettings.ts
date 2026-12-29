"use client";

import { useEffect, useState } from "react";
import { merge3, same } from "@/lib/syncDocs";
import { SYNC_EVENT, markDirty, registerDocs } from "@/lib/sync";
import type { Priority } from "@/lib/todos/todos";
import { MAX_BEFORE, MAX_PREP, type DuePrep, type PlannerEvent, type PrepStep } from "@/lib/todos/plannerEvents";
import { WATER_ID } from "@/lib/todos/reminders";
import { cleanPlan, mergeEntries, planProblem, type GoalEntry, type GoalPlan } from "@/lib/todos/goals";

// The planner's own settings, one synced doc: changes to tags, saved day templates, goals, and day log
// items. Built-in tags and log items have no entry until they're changed. A removed tag keeps its entry, so tasks and
// stats that use it still show its name and colour; it just isn't offered any more.

export type TagDef = { id: string; label: string; color: string; removed?: boolean };

// Categorical colours in a fixed order, checked for colour-blind separation and 3:1 contrast on `panel`.
export const TAG_PALETTE = ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"];
export const MAX_TAGS = TAG_PALETTE.length; // past this, colours stop being tellable apart
const MAX_LABEL = 24;

export const BUILTIN_TAGS: TagDef[] = ["Work", "Home", "Health", "Personal", "Learning", "Errands"].map((label, i) => ({
  id: label.toLowerCase(),
  label,
  color: TAG_PALETTE[i],
}));

export type TemplateItem = { text: string; note?: string; priority?: Priority; tag?: string; start?: number; duration?: number; subtasks?: string[] };
export type DayTemplate = { id: string; name: string; items: TemplateItem[]; createdAt: number };

export type Goal = { id: string; name: string; by?: string; createdAt: number; doneAt?: number; order?: number; archivedAt?: number } & GoalPlan; // by: YYYY-MM-DD; doneAt: when it was achieved; order: its place once arranged; archivedAt: put away ("not now")

// Something to tick off or count in each day's log. Like a tag, a removed item keeps its entry, so its
// history still shows.
export type LogItemDef = { id: string; label: string; kind: "tick" | "number"; order: number; unit?: string; removed?: boolean; target?: LogTarget; from?: LogSource; remindAt?: number };
// `remindAt`: minutes after midnight to remind about it if it isn't done by then (dueHabits); unset = never.
// `from`: another app fills the item in each day (Piano's practice minutes; see linkLogItem). Additive: older
// copies without it read as typed by hand.
export type LogSource = "piano";
// A countdown event is kept as a logItems entry (see "Countdown events" below), so tabs from before events,
// which rebuild the doc from its four lists, keep it when they merge.
type EventEntry = LogItemDef & { event: Omit<PlannerEvent, "id" | "name"> };
export const EVENT_PREFIX = "event-";
const isEventEntry = (i: LogItemDef): i is EventEntry => i.id.startsWith(EVENT_PREFIX);

// A habit's target (optional; an item without one counts a day as done when it's ticked or has a count).
// Tick items: "daily" on chosen `days`, or "week" = ticked `n` times Monday to Sunday. Number items:
// "daily" = at least `n` a day, "atMost" = no more than `n`. `days` (0 = Sunday; unset = every day)
// limits a daily or at-most target to those weekdays; other days are neither done nor missed.
export type LogTarget = { kind: "daily"; n?: number; days?: number[] } | { kind: "week"; n: number } | { kind: "atMost"; n: number; days?: number[] };

// Water's goal is kept as a log item entry with this id, marked removed so that tabs from before habits
// (which list every stored item) never show it as a tile. allLogItems() leaves it out.
export { WATER_ID };
export const DEFAULT_WATER_GOAL = 2500; // ml
export const MIN_WATER_GOAL = 250;
export const MAX_WATER_GOAL = 10000;

export const BUILTIN_LOG_ITEMS: LogItemDef[] = [
  { id: "bath", label: "Bath", kind: "tick" },
  { id: "brush", label: "Brush", kind: "tick" },
  { id: "stools", label: "Stools", kind: "tick" },
  { id: "med1", label: "Med 1", kind: "tick" },
  { id: "med2", label: "Med 2", kind: "tick" },
  { id: "walk", label: "Walk", kind: "number", unit: "steps" },
  { id: "yoga", label: "Yoga", kind: "tick" },
].map((item, order) => ({ ...item, order }) as LogItemDef);
export const MAX_LOG_ITEMS = 20;

type Entry<T> = { value: T; updatedAt: number };
type SettingsDoc = { tags: Entry<TagDef>[]; templates: Entry<DayTemplate>[]; goals: Entry<Goal>[]; logItems?: Entry<LogItemDef>[] }; // logItems: missing in a doc from before they existed

export const SETTINGS_DOC = "planner-settings";
const STORAGE_KEY = "reel-radar-" + SETTINGS_DOC;
const TAGS_EVENT = "reel-radar-tags";

const emptyDoc = (): SettingsDoc => ({ tags: [], templates: [], goals: [], logItems: [] });

// Labels and colours are read for every row drawn, so the parsed doc is kept until it changes.
let cached: { raw: string | null; doc: SettingsDoc } = { raw: null, doc: emptyDoc() };

function readDoc(): SettingsDoc {
  if (typeof window === "undefined") return emptyDoc();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === cached.raw) return cached.doc;
  let doc = emptyDoc();
  try {
    const parsed = JSON.parse(raw || "null");
    const list = (k: keyof SettingsDoc) => (Array.isArray(parsed[k]) ? parsed[k] : []);
    if (parsed) doc = { tags: list("tags"), templates: list("templates"), goals: list("goals"), logItems: list("logItems") };
  } catch {
    // Unreadable: treat it as empty.
  }
  cached = { raw, doc };
  return doc;
}

const writeDoc = (doc: SettingsDoc) => localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));

const idOf = <T extends { id: string }>(e: Entry<T>) => e.value.id;
const newer = <T>(local: Entry<T>, server: Entry<T>) => (server.updatedAt > local.updatedAt ? server : local);
// A goal changed on two devices keeps the amounts logged on both.
const newerGoal = (local: Entry<Goal>, server: Entry<Goal>): Entry<Goal> => {
  const [win, lose] = server.updatedAt > local.updatedAt ? [server, local] : [local, server];
  const entries = mergeEntries(win.value.entries, lose.value.entries);
  const skip = [...new Set([...(win.value.skip ?? []), ...(lose.value.skip ?? [])])];
  if (entries === win.value.entries && skip.length === (win.value.skip?.length ?? 0)) return win;
  return { ...win, value: { ...win.value, ...(entries ? { entries } : {}), ...(skip.length ? { skip } : {}) } };
};

export const mergeSettings = (local: SettingsDoc, server: SettingsDoc, base?: SettingsDoc): SettingsDoc => ({
  tags: merge3(local.tags || [], server.tags || [], base?.tags, idOf, newer),
  templates: merge3(local.templates || [], server.templates || [], base?.templates, idOf, newer),
  goals: merge3(local.goals || [], server.goals || [], base?.goals, idOf, newerGoal),
  logItems: merge3(local.logItems || [], server.logItems || [], base?.logItems, idOf, newer),
});

registerDocs((key) =>
  key === SETTINGS_DOC ? { read: readDoc, write: writeDoc, merge: mergeSettings, empty: emptyDoc, flushDelay: 3000 } : undefined
);

function save(tags: TagDef[], templates: DayTemplate[], goals: Goal[] = allGoals(), logItems: LogItemDef[] = storedLogItems()): void {
  const doc = readDoc();
  const now = Date.now();
  const stamp = <T extends { id: string }>(next: T[], before: Entry<T>[]): Entry<T>[] => {
    const old = new Map(before.map((e) => [e.value.id, e]));
    return next.map((value) => {
      const o = old.get(value.id);
      return o && same(o.value, value) ? o : { value, updatedAt: now };
    });
  };
  const next = { tags: stamp(tags, doc.tags), templates: stamp(templates, doc.templates), goals: stamp(goals, doc.goals), logItems: stamp(logItems, doc.logItems ?? []) };
  if (same(next, doc)) return;
  writeDoc(next);
  markDirty(SETTINGS_DOC);
  window.dispatchEvent(new Event(TAGS_EVENT));
}

const storedTags = () => readDoc().tags.map((e) => e.value);
const allTemplates = () => readDoc().templates.map((e) => e.value);
const allGoals = () => readDoc().goals.map((e) => e.value);
const storedLogItems = () => (readDoc().logItems ?? []).map((e) => e.value);

// ---------------- Tags ----------------

const memo = { doc: null as SettingsDoc | null, tags: BUILTIN_TAGS, byId: new Map<string, TagDef>() };

// Every tag, removed ones too: built-ins first (with any changes), then the user's.
export function allTags(): TagDef[] {
  const doc = readDoc();
  if (memo.doc !== doc) {
    const stored = doc.tags.map((e) => e.value);
    const changed = new Map(stored.map((t) => [t.id, t]));
    const builtin = new Set(BUILTIN_TAGS.map((t) => t.id));
    memo.doc = doc;
    memo.tags = [...BUILTIN_TAGS.map((t) => changed.get(t.id) ?? t), ...stored.filter((t) => !builtin.has(t.id))];
    memo.byId = new Map(memo.tags.map((t) => [t.id, t]));
  }
  return memo.tags;
}

export const activeTags = (): TagDef[] => allTags().filter((t) => !t.removed);

const findTag = (id: string) => {
  allTags();
  return memo.byId.get(id);
};

// A tag id from elsewhere (an old backup) may be unknown: it reads as a plain, neutral tag.
export const tagLabel = (id: string): string => findTag(id)?.label ?? "Other";
export const tagColor = (id: string): string => findTag(id)?.color ?? "rgba(255,255,255,0.35)";

const cleanLabel = (label: string) => label.trim().replace(/^#+/, "").slice(0, MAX_LABEL).trim();
const sameLabel = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function storeTag(tag: TagDef): void {
  const rest = storedTags().filter((t) => t.id !== tag.id);
  save([...rest, tag], allTemplates());
}

// Add a tag with the next free colour. A removed tag of the same name comes back. Returns why it
// couldn't, or null when it worked.
export function addTag(label: string): string | null {
  const name = cleanLabel(label);
  if (!name) return "Give the tag a name";
  const active = activeTags();
  if (active.some((t) => sameLabel(t.label, name))) return `There's already a ${name} tag`;
  if (active.length >= MAX_TAGS) return `You can have up to ${MAX_TAGS} tags. Remove one first.`;
  const color = TAG_PALETTE.find((c) => !active.some((t) => t.color === c))!;
  const old = allTags().find((t) => t.removed && sameLabel(t.label, name));
  storeTag(old ? { id: old.id, label: name, color } : { id: crypto.randomUUID(), label: name, color });
  return null;
}

export function renameTag(id: string, label: string): string | null {
  const tag = findTag(id);
  const name = cleanLabel(label);
  if (!tag) return "That tag is gone";
  if (!name) return "Give the tag a name";
  if (activeTags().some((t) => t.id !== id && sameLabel(t.label, name))) return `There's already a ${name} tag`;
  storeTag({ ...tag, label: name });
  return null;
}

export function removeTag(id: string): void {
  const tag = findTag(id);
  if (tag) storeTag({ ...tag, removed: true });
}

// The tags to offer, for React: the built-ins on the first render (pages are prerendered, and the
// browser's copy isn't known then), then the real ones, kept up to date.
export function useTags(): TagDef[] {
  const [tags, setTags] = useState(BUILTIN_TAGS);
  useEffect(() => {
    const refresh = () => setTags(activeTags());
    refresh();
    window.addEventListener(SYNC_EVENT, refresh);
    window.addEventListener(TAGS_EVENT, refresh);
    return () => {
      window.removeEventListener(SYNC_EVENT, refresh);
      window.removeEventListener(TAGS_EVENT, refresh);
    };
  }, []);
  return tags;
}

// ---------------- Day templates ----------------

export const loadTemplates = (): DayTemplate[] => (typeof window === "undefined" ? [] : allTemplates().sort((a, b) => a.createdAt - b.createdAt));

// Save under this name, replacing a template that already has it.
export function saveTemplate(name: string, items: TemplateItem[]): void {
  const clean = name.trim().slice(0, 40) || "Untitled day";
  const all = allTemplates();
  const old = all.find((t) => sameLabel(t.name, clean));
  const template: DayTemplate = { id: old?.id ?? crypto.randomUUID(), name: clean, items, createdAt: old?.createdAt ?? Date.now() };
  save(storedTags(), [...all.filter((t) => t.id !== template.id), template]);
}

export function deleteTemplate(id: string): void {
  save(storedTags(), allTemplates().filter((t) => t.id !== id));
}

// ---------------- Goals ----------------

const MAX_GOAL_NAME = 80;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Every goal, achieved ones too: in the order arranged, otherwise oldest first (a goal added after arranging has
// no order, and its createdAt puts it last). Tasks keep the id of a deleted goal, and it just stops matching.
const goalKey = (g: Goal) => g.order ?? g.createdAt;
export const loadGoals = (): Goal[] => (typeof window === "undefined" ? [] : allGoals().sort((a, b) => goalKey(a) - goalKey(b) || a.createdAt - b.createdAt));

// Goals that aren't archived, achieved ones too (like activeLists()): what the pickers, the heads-up and the
// review offer. An archived goal keeps its tasks and progress and stays in Search.
export const activeGoals = (goals: Goal[] = loadGoals()): Goal[] => goals.filter((g) => !g.archivedAt);

// Put the goals in this order (ids from first to last); goals left out keep theirs.
export function reorderGoals(ids: string[]): void {
  const at = new Map(ids.map((id, i) => [id, i]));
  storeGoals(allGoals().map((g) => (at.has(g.id) ? { ...g, order: at.get(g.id)! } : g)));
}

function storeGoals(goals: Goal[]): void {
  save(storedTags(), allTemplates(), goals);
}

const PLAN_KEYS = ["area", "why", "kind", "startOn", "target", "unit", "from", "per", "source", "entries", "stages", "work", "habits", "accounts", "count", "category", "skip", "pausedUntil", "askAfter"] as const;

// Add a goal, with a plan or as just a name and date. Returns why it couldn't, or null when it worked.
export function addGoal(name: string, by?: string, plan: GoalPlan = {}, id: string = crypto.randomUUID()): string | null {
  const clean = name.trim().slice(0, MAX_GOAL_NAME);
  if (!clean) return "Give the goal a name";
  if (allGoals().some((g) => !g.doneAt && sameLabel(g.name, clean))) return `There's already a goal called ${clean}`;
  const problem = planProblem(plan);
  if (problem) return problem;
  storeGoals([...allGoals(), { ...cleanPlan(plan), id, name: clean, createdAt: Date.now(), ...(by ? { by } : {}) }]);
  return null;
}

const changeGoal = (id: string, change: (g: Goal) => Goal): void => storeGoals(allGoals().map((g) => (g.id === id ? change(g) : g)));

// Change a goal's name, date or plan; an empty date removes it, and an empty name is ignored. A `plan` replaces
// the old one, apart from what was logged, left out, paused or put off asking. Returns why it couldn't, or null when it worked.
export function updateGoal(id: string, changes: { name?: string; by?: string; plan?: GoalPlan }): string | null {
  const problem = changes.plan ? planProblem(changes.plan) : null;
  if (problem) return problem;
  changeGoal(id, (g) => {
    const { by: _by, ...rest } = g;
    const by = changes.by === undefined ? g.by : changes.by;
    const next: Goal = { ...rest, name: changes.name?.trim().slice(0, MAX_GOAL_NAME) || g.name, ...(by ? { by } : {}) };
    if (!changes.plan) return next;
    for (const k of PLAN_KEYS) delete next[k];
    return { ...next, ...cleanPlan({ skip: g.skip, pausedUntil: g.pausedUntil, askAfter: g.askAfter, ...changes.plan, entries: g.entries }) };
  });
  return null;
}

// Change some of a goal's plan and leave the rest; undefined takes a field away.
export function patchGoal(id: string, patch: Partial<GoalPlan> & { by?: string }): void {
  changeGoal(id, (g) => {
    const next = { ...g };
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete next[k as keyof Goal];
      else Object.assign(next, { [k]: v });
    }
    return next;
  });
}

// Add entries that came from another app, each once (by id). Nothing is saved when all are there.
export function addGoalEntries(id: string, found: GoalEntry[]): void {
  changeGoal(id, (g) => {
    const have = new Set(g.entries?.map((e) => e.id));
    const fresh = found.filter((e) => !have.has(e.id));
    return fresh.length ? { ...g, entries: mergeEntries(g.entries ?? [], fresh) } : g;
  });
}

// Take a counted book out of the count for good, or put it back.
export function skipGoalEntry(id: string, entryId: string, skip: boolean): void {
  changeGoal(id, (g) => {
    const rest = (g.skip ?? []).filter((x) => x !== entryId);
    const { skip: _s, ...others } = g;
    const next = skip ? [...rest, entryId] : rest;
    return next.length ? { ...others, skip: next } : others;
  });
}

// Log an amount, a reading or a habit's day (n = 1) on a goal; a habit's day counts once.
export function logGoal(id: string, date: string, n: number): void {
  if (!Number.isFinite(n) || n === 0) return;
  changeGoal(id, (g) => {
    if (g.kind === "habit" && g.entries?.some((e) => e.date === date)) return g;
    return { ...g, entries: cleanPlan({ entries: [...(g.entries ?? []), { id: crypto.randomUUID(), date, n }] }).entries };
  });
}

export function removeGoalEntry(id: string, entryId: string): void {
  changeGoal(id, (g) => {
    const { entries, ...rest } = g;
    const left = (entries ?? []).filter((e: GoalEntry) => e.id !== entryId);
    return left.length ? { ...rest, entries: left } : rest;
  });
}

// `by`: the finished task that ticked it, when it wasn't ticked by hand.
export function setGoalStage(id: string, stageId: string, done: boolean, by?: string): void {
  changeGoal(id, (g) => ({
    ...g,
    stages: g.stages?.map((s) => {
      if (s.id !== stageId) return s;
      const { doneAt: _d, doneBy: _b, ...rest } = s;
      return done ? { ...rest, doneAt: Date.now(), ...(by ? { doneBy: by } : {}) } : { ...rest, reopenedAt: Date.now() };
    }),
  }));
}

export function setGoalDone(id: string, done: boolean): void {
  storeGoals(
    allGoals().map((g) => {
      if (g.id !== id) return g;
      const { doneAt: _d, ...rest } = g;
      return done ? { ...rest, doneAt: Date.now() } : rest;
    })
  );
}

// Put a goal away, or bring it back where it was (its order is kept).
export function setGoalArchived(id: string, archived: boolean): void {
  storeGoals(
    allGoals().map((g) => {
      if (g.id !== id) return g;
      const { archivedAt: _a, ...rest } = g;
      return archived ? { ...rest, archivedAt: Date.now() } : rest;
    })
  );
}

export function deleteGoal(id: string): void {
  storeGoals(allGoals().filter((g) => g.id !== id));
}

// The goals, for React: none on the first render (pages are prerendered, and the browser's copy
// isn't known then), then the real ones, kept up to date.
export function useGoals(): Goal[] {
  const [goals, setGoals] = useState<Goal[]>([]);
  useEffect(() => {
    const refresh = () => setGoals(loadGoals());
    refresh();
    window.addEventListener(SYNC_EVENT, refresh);
    window.addEventListener(TAGS_EVENT, refresh);
    return () => {
      window.removeEventListener(SYNC_EVENT, refresh);
      window.removeEventListener(TAGS_EVENT, refresh);
    };
  }, []);
  return goals;
}

// ---------------- Day log items ----------------

const logMemo = { doc: null as SettingsDoc | null, items: BUILTIN_LOG_ITEMS };

// Every log item, removed ones too, in their order: the built-ins (with any changes), then the user's.
export function allLogItems(): LogItemDef[] {
  const doc = readDoc();
  if (logMemo.doc !== doc) {
    const stored = (doc.logItems ?? []).map((e) => e.value);
    const changed = new Map(stored.map((i) => [i.id, i]));
    const builtin = new Set(BUILTIN_LOG_ITEMS.map((i) => i.id));
    logMemo.doc = doc;
    logMemo.items = [...BUILTIN_LOG_ITEMS.map((i) => changed.get(i.id) ?? i), ...stored.filter((i) => !builtin.has(i.id) && i.id !== WATER_ID && !isEventEntry(i))].sort((a, b) => a.order - b.order);
  }
  return logMemo.items;
}

export const activeLogItems = (): LogItemDef[] => allLogItems().filter((i) => !i.removed);

function storeLogItems(changed: LogItemDef[]): void {
  const ids = new Set(changed.map((i) => i.id));
  save(storedTags(), allTemplates(), allGoals(), [...storedLogItems().filter((i) => !ids.has(i.id)), ...changed]);
}

// Add an item at the end of the list. A removed item of the same name and kind comes back. Returns why
// it couldn't, or null when it worked.
export function addLogItem(label: string, kind: LogItemDef["kind"], unit?: string): string | null {
  const name = cleanLabel(label);
  if (!name) return "Give the item a name";
  const active = activeLogItems();
  if (active.some((i) => sameLabel(i.label, name))) return `There's already a ${name} item`;
  if (active.length >= MAX_LOG_ITEMS) return `You can have up to ${MAX_LOG_ITEMS} items. Remove one first.`;
  const order = Math.max(-1, ...allLogItems().map((i) => i.order)) + 1;
  const u = kind === "number" ? cleanUnit(unit) : undefined;
  const old = allLogItems().find((i) => i.removed && i.kind === kind && sameLabel(i.label, name));
  storeLogItems([old ? { ...old, label: name, order, removed: undefined, ...(u ? { unit: u } : {}) } : { id: crypto.randomUUID(), label: name, kind, order, unit: u }].map(withoutUndefined));
  return null;
}

const cleanUnit = (unit: string | undefined) => unit?.trim().slice(0, 12) || undefined;

// Change how an item is tracked: a tick, or a number with an optional unit ("min" for minutes). The old
// kind's values stay in the log but stop counting, and the old target goes (the editor saves a new one
// with it). An item another app fills in keeps its kind. Returns why it couldn't, or null when it worked.
export function setLogItemKind(id: string, kind: LogItemDef["kind"], unit?: string): string | null {
  const item = allLogItems().find((i) => i.id === id);
  if (!item) return "That item is gone";
  const u = kind === "number" ? cleanUnit(unit) : undefined;
  if (item.kind === kind && item.unit === u) return null;
  if (item.from) return "Another app fills this in, so it stays minutes. Unlink it there first.";
  const { target, unit: _u, ...rest } = item;
  storeLogItems([withoutUndefined({ ...rest, kind, unit: u, target: item.kind === kind ? target : undefined })]);
  return null;
}

// Make sure an item with this id is in the list (another app fills it in, like Books' listening minutes):
// added at the end, or brought back if it was removed. Returns why it couldn't, or null.
export function ensureLogItem(def: Pick<LogItemDef, "id" | "label" | "kind" | "unit">): string | null {
  const have = allLogItems().find((i) => i.id === def.id);
  if (have && !have.removed) return null;
  if (activeLogItems().length >= MAX_LOG_ITEMS) return `The Planner's day log is full (${MAX_LOG_ITEMS} items). Remove one there first.`;
  const order = Math.max(-1, ...allLogItems().map((i) => i.order)) + 1;
  storeLogItems([withoutUndefined(have ? { ...have, order, removed: undefined } : { ...def, order })]);
  return null;
}

// Let another app fill in an item: it becomes a minutes count with a daily target of `perDay`, and no other
// item keeps the same source. A tick item's old ticks stay in the log but no longer count; the app fills in
// the minutes instead. Returns why it couldn't, or null.
export function linkLogItem(id: string, from: LogSource, perDay: number): string | null {
  const item = activeLogItems().find((i) => i.id === id);
  if (!item || item.id === WATER_ID) return "That habit is gone";
  const n = wholeIn(Math.round(perDay), 1, 24 * 60);
  if (!n) return "Give the minutes a day as a whole number";
  const others = allLogItems().filter((i) => i.from === from && i.id !== id).map(({ from: _f, ...rest }) => rest);
  storeLogItems([...others, { ...item, kind: "number", unit: "min", target: { kind: "daily", n }, from }]);
  return null;
}

// Stop another app filling in an item; it stays a minutes count, typed by hand from now on.
export function unlinkLogItem(id: string): void {
  const item = allLogItems().find((i) => i.id === id);
  if (!item?.from) return;
  const { from: _f, ...rest } = item;
  storeLogItems([rest]);
}

const withoutUndefined = (i: LogItemDef): LogItemDef => Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined)) as LogItemDef;

export function renameLogItem(id: string, label: string): string | null {
  const item = allLogItems().find((i) => i.id === id);
  const name = cleanLabel(label);
  if (!item) return "That item is gone";
  if (!name) return "Give the item a name";
  if (activeLogItems().some((i) => i.id !== id && sameLabel(i.label, name))) return `There's already a ${name} item`;
  storeLogItems([{ ...item, label: name }]);
  return null;
}

export function removeLogItem(id: string): void {
  const item = allLogItems().find((i) => i.id === id);
  if (item) storeLogItems([{ ...item, removed: true }]);
}

// Swap an item with its neighbour among the items still in use (-1 = up, 1 = down).
export function moveLogItem(id: string, by: -1 | 1): void {
  const active = activeLogItems();
  const i = active.findIndex((x) => x.id === id);
  const other = active[i + by];
  if (i < 0 || !other) return;
  storeLogItems([{ ...active[i], order: other.order }, { ...other, order: active[i].order }]);
}

const MAX_TARGET = 1_000_000;
const wholeIn = (n: unknown, min: number, max: number) => (typeof n === "number" && Number.isInteger(n) && n >= min && n <= max ? n : undefined);
const cleanDays = (days: unknown): number[] | undefined => {
  if (!Array.isArray(days)) return undefined;
  const d = [...new Set(days.filter((n): n is number => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
  return d.length === 0 || d.length === 7 ? undefined : d;
};

// A target that fits an item of this kind, or null. Backups are untrusted, so restore goes through this too.
export function cleanTarget(raw: unknown, kind: LogItemDef["kind"]): LogTarget | null {
  const t = raw as { kind?: unknown; n?: unknown; days?: unknown } | null;
  const days = cleanDays(t?.days);
  if (kind === "tick") {
    if (t?.kind === "week") {
      const n = wholeIn(t.n, 1, 7);
      return n ? { kind: "week", n } : null;
    }
    // Every day with no weekdays chosen is the same as no target.
    return t?.kind === "daily" && days ? { kind: "daily", days } : null;
  }
  const n = wholeIn(t?.n, t?.kind === "atMost" ? 0 : 1, MAX_TARGET);
  if (n === undefined || (t?.kind !== "daily" && t?.kind !== "atMost")) return null;
  return { kind: t.kind, n, ...(days ? { days } : {}) };
}

// Give an item a target, or take it away (undefined). Returns why it couldn't, or null when it worked.
export function setLogTarget(id: string, target: LogTarget | undefined): string | null {
  const item = allLogItems().find((i) => i.id === id);
  if (!item) return "That item is gone";
  const clean = target === undefined ? undefined : cleanTarget(target, item.kind);
  if (clean === null) return item.kind === "tick" ? "Pick the days, or how many times a week (1 to 7)" : "Give the target as a whole number";
  const { target: _old, ...rest } = item;
  storeLogItems([clean ? { ...rest, target: clean } : rest]);
  return null;
}

const cleanTime = (at: unknown) => wholeIn(at, 0, 24 * 60 - 1);

// Set when to be reminded about an item that isn't done yet (minutes after midnight), or never (undefined).
export function setLogRemind(id: string, at: number | undefined): void {
  const item = id === WATER_ID ? (waterEntry() ?? waterOf(DEFAULT_WATER_GOAL)) : allLogItems().find((i) => i.id === id);
  if (!item || item.remindAt === cleanTime(at)) return;
  storeLogItems([withoutUndefined({ ...item, remindAt: cleanTime(at) })]);
}

const waterEntry = () => (readDoc().logItems ?? []).find((e) => e.value.id === WATER_ID)?.value;
const waterOf = (n: number): LogItemDef => ({ id: WATER_ID, label: "Water", kind: "number", unit: "ml", order: -1, removed: true, target: { kind: "daily", n } });
export const waterRemindAt = (): number | undefined => waterEntry()?.remindAt;

// Every item that can remind: those in use, and water.
export const remindableItems = (): LogItemDef[] => [...activeLogItems(), ...[waterEntry()].filter((i) => i !== undefined)];

// Water's daily goal in ml.
export function waterGoal(): number {
  const entry = waterEntry();
  return (entry?.target?.kind === "daily" && wholeIn(entry.target.n, MIN_WATER_GOAL, MAX_WATER_GOAL)) || DEFAULT_WATER_GOAL;
}

export function setWaterGoal(ml: number): string | null {
  const n = Math.round(ml);
  if (!wholeIn(n, MIN_WATER_GOAL, MAX_WATER_GOAL)) return `Pick a goal from ${MIN_WATER_GOAL / 1000} to ${MAX_WATER_GOAL / 1000} L`;
  storeLogItems([withoutUndefined({ ...waterOf(n), remindAt: waterRemindAt() })]);
  return null;
}

// Water's goal, for React: the default on the first render, then the stored one.
export const useWaterGoal = (): number => useStored(DEFAULT_WATER_GOAL, waterGoal);
export const useWaterRemindAt = (): number | undefined => useStored(undefined, waterRemindAt);

function useStored<T>(first: T, read: () => T): T {
  const [value, setValue] = useState(first);
  useEffect(() => {
    const refresh = () => setValue(read());
    refresh();
    window.addEventListener(SYNC_EVENT, refresh);
    window.addEventListener(TAGS_EVENT, refresh);
    return () => {
      window.removeEventListener(SYNC_EVENT, refresh);
      window.removeEventListener(TAGS_EVENT, refresh);
    };
  }, [read]);
  return value;
}

// The items to offer, for React: the built-ins on the first render (pages are prerendered), then the real ones.
export function useLogItems(): LogItemDef[] {
  const [items, setItems] = useState(BUILTIN_LOG_ITEMS);
  useEffect(() => {
    const refresh = () => setItems(activeLogItems());
    refresh();
    window.addEventListener(SYNC_EVENT, refresh);
    window.addEventListener(TAGS_EVENT, refresh);
    return () => {
      window.removeEventListener(SYNC_EVENT, refresh);
      window.removeEventListener(TAGS_EVENT, refresh);
    };
  }, []);
  return items;
}

// ---------------- Countdown events ----------------
// Each event is a logItems entry `{ id: "event-<uuid>", label: name, kind: "tick", order: 0, removed: true,
// event: { date, emoji?, yearly?, prep? } }`: removed, so tabs from before events never show it as a tile, and in
// a list older tabs already merge entry by entry. allLogItems() leaves these out.

export const MAX_EVENTS = 50;
export const MAX_EVENT_NAME = 40;
const MAX_EMOJI = 8; // UTF-16 units: one emoji, flags and skin tones included

const toEvent = (i: EventEntry): PlannerEvent => ({ id: i.id, name: i.label, date: i.event.date, ...(i.event.emoji ? { emoji: i.event.emoji } : {}), ...(i.event.yearly ? { yearly: true } : {}), ...(i.event.prep?.length ? { prep: i.event.prep } : {}) });

export const MAX_PREP_TEXT = 80;
const realDay = (d: unknown): d is string => typeof d === "string" && DATE_RE.test(d) && !Number.isNaN(Date.parse(d));
const cleanPrep = (raw: unknown): PrepStep[] =>
  (Array.isArray(raw) ? raw : [])
    .flatMap((r): PrepStep[] => {
      const s = r as Partial<PrepStep> | null;
      const text = typeof s?.text === "string" ? s.text.trim().replace(/\s+/g, " ").slice(0, MAX_PREP_TEXT) : "";
      const before = wholeIn(s?.before, 0, MAX_BEFORE);
      if (typeof s?.id !== "string" || !s.id || !text || before === undefined) return [];
      return [{ id: s.id, text, before, ...(realDay(s.madeFor) ? { madeFor: s.madeFor } : {}) }];
    })
    .slice(0, MAX_PREP);

// A well-formed event or null; backups are untrusted, so restore goes through this too.
export function cleanEvent(raw: unknown): PlannerEvent | null {
  const e = raw as Partial<PlannerEvent> | null;
  const name = typeof e?.name === "string" ? e.name.trim().replace(/\s+/g, " ").slice(0, MAX_EVENT_NAME) : "";
  if (typeof e?.id !== "string" || !e.id.startsWith(EVENT_PREFIX) || !name || !realDay(e.date)) return null;
  const emoji = typeof e.emoji === "string" ? e.emoji.trim().slice(0, MAX_EMOJI) : "";
  const prep = cleanPrep(e.prep);
  return { id: e.id, name, date: e.date, ...(emoji ? { emoji } : {}), ...(e.yearly === true ? { yearly: true } : {}), ...(prep.length ? { prep } : {}) };
}

const toEntry = (e: PlannerEvent): EventEntry => ({ id: e.id, label: e.name, kind: "tick", order: 0, removed: true, event: { date: e.date, ...(e.emoji ? { emoji: e.emoji } : {}), ...(e.yearly ? { yearly: true } : {}), ...(e.prep?.length ? { prep: e.prep } : {}) } });

export const loadEvents = (): PlannerEvent[] =>
  typeof window === "undefined"
    ? []
    : storedLogItems()
        .filter(isEventEntry)
        .map(toEvent)
        .sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));

// Add or change an event. Returns why it couldn't, or null when it worked.
export function saveEvent(input: { id?: string; name: string; date: string; emoji?: string; yearly?: boolean; prep?: PrepStep[] }): string | null {
  const isNew = !input.id;
  if (isNew && loadEvents().length >= MAX_EVENTS) return `You can have up to ${MAX_EVENTS} events. Delete one first.`;
  if (!input.name.trim()) return "Give the event a name";
  const e = cleanEvent({ ...input, id: input.id ?? `${EVENT_PREFIX}${crypto.randomUUID()}` });
  if (!e) return "Pick a date";
  const old = loadEvents().find((x) => x.id === e.id);
  if (!isNew && !old) return "That event is gone";
  // A step may have become a task while the form was open.
  const prep = e.prep?.map((s) => ({ ...s, ...(old?.prep?.find((o) => o.id === s.id && o.madeFor) ?? {}), text: s.text, before: s.before }));
  storeLogItems([toEntry({ ...e, prep })]);
  return null;
}

// Remember that these steps are tasks now, for the day their event falls.
export function markPrepMade(made: DuePrep[]): void {
  const at = new Map(made.map((m) => [m.step.id, m.date]));
  const changed = loadEvents().filter((e) => e.prep?.some((s) => at.has(s.id)));
  if (changed.length) storeLogItems(changed.map((e) => toEntry({ ...e, prep: e.prep!.map((s) => (at.has(s.id) ? { ...s, madeFor: at.get(s.id)! } : s)) })));
}

export function deleteEvent(id: string): void {
  save(storedTags(), allTemplates(), allGoals(), storedLogItems().filter((i) => i.id !== id));
}

// The events, for React: none on the first render (pages are prerendered), then the stored ones.
export function useEvents(): PlannerEvent[] {
  const [events, setEvents] = useState<PlannerEvent[]>([]);
  useEffect(() => {
    const refresh = () => setEvents(loadEvents());
    refresh();
    window.addEventListener(SYNC_EVENT, refresh);
    window.addEventListener(TAGS_EVENT, refresh);
    return () => {
      window.removeEventListener(SYNC_EVENT, refresh);
      window.removeEventListener(TAGS_EVENT, refresh);
    };
  }, []);
  return events;
}

// ---------------- Backup ----------------

export type SettingsBackup = { tags: TagDef[]; templates: DayTemplate[]; goals: Goal[]; logItems: LogItemDef[]; events: PlannerEvent[] };

export const settingsBackup = (): SettingsBackup => ({ tags: storedTags(), templates: allTemplates(), goals: allGoals(), logItems: storedLogItems().filter((i) => !isEventEntry(i)), events: loadEvents() });

const cleanItem = (raw: unknown): TemplateItem | null => {
  const i = raw as Partial<TemplateItem> | null;
  if (typeof i?.text !== "string" || !i.text) return null;
  const whole = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 24 * 60 ? n : undefined);
  const start = whole(i.start);
  return {
    text: i.text,
    ...(typeof i.note === "string" && i.note ? { note: i.note } : {}),
    ...(i.priority === "high" || i.priority === "medium" || i.priority === "low" ? { priority: i.priority } : {}),
    ...(typeof i.tag === "string" ? { tag: i.tag } : {}),
    ...(start !== undefined ? { start, duration: whole(i.duration) || 60 } : {}),
    ...(Array.isArray(i.subtasks) && i.subtasks.length ? { subtasks: i.subtasks.filter((s): s is string => typeof s === "string") } : {}),
  };
};

// Add tags, templates and goals from a backup: the same id takes the backup's copy, and nothing is deleted.
// Backups are untrusted, so a colour must be one of the palette's; any other becomes the first.
export function restoreSettings(backup: unknown): { tags: number; templates: number; goals: number; logItems: number; events: number } {
  const b = (backup ?? {}) as { tags?: unknown; templates?: unknown; goals?: unknown; logItems?: unknown; events?: unknown };
  const tags = (Array.isArray(b.tags) ? b.tags : []).flatMap((raw): TagDef[] => {
    const t = raw as Partial<TagDef> | null;
    if (typeof t?.id !== "string" || typeof t.label !== "string" || !cleanLabel(t.label)) return [];
    const color = typeof t.color === "string" && TAG_PALETTE.includes(t.color) ? t.color : TAG_PALETTE[0];
    return [{ id: t.id, label: cleanLabel(t.label), color, ...(t.removed === true ? { removed: true } : {}) }];
  });
  const templates = (Array.isArray(b.templates) ? b.templates : []).flatMap((raw): DayTemplate[] => {
    const t = raw as Partial<DayTemplate> | null;
    if (typeof t?.id !== "string" || typeof t.name !== "string" || !Array.isArray(t.items)) return [];
    const items = t.items.map(cleanItem).filter((i): i is TemplateItem => !!i);
    return [{ id: t.id, name: t.name.slice(0, 40), items, createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now() }];
  });
  const goals = (Array.isArray(b.goals) ? b.goals : []).flatMap((raw): Goal[] => {
    const g = raw as Partial<Goal> | null;
    if (typeof g?.id !== "string" || typeof g.name !== "string" || !g.name.trim()) return [];
    return [{
      ...cleanPlan(g),
      id: g.id,
      name: g.name.trim().slice(0, MAX_GOAL_NAME),
      createdAt: typeof g.createdAt === "number" ? g.createdAt : Date.now(),
      ...(typeof g.by === "string" && DATE_RE.test(g.by) ? { by: g.by } : {}),
      ...(typeof g.doneAt === "number" ? { doneAt: g.doneAt } : {}),
      ...(typeof g.archivedAt === "number" ? { archivedAt: g.archivedAt } : {}),
      ...(typeof g.order === "number" && Number.isFinite(g.order) ? { order: g.order } : {}),
    }];
  });
  const logItems = (Array.isArray(b.logItems) ? b.logItems : []).flatMap((raw): LogItemDef[] => {
    const i = raw as Partial<LogItemDef> | null;
    if (typeof i?.id !== "string" || i.id.startsWith(EVENT_PREFIX) || typeof i.label !== "string" || !cleanLabel(i.label) || (i.kind !== "tick" && i.kind !== "number")) return [];
    return [{
      id: i.id,
      label: cleanLabel(i.label),
      kind: i.kind,
      order: typeof i.order === "number" && Number.isFinite(i.order) ? i.order : 0,
      ...(typeof i.unit === "string" && i.unit.trim() ? { unit: i.unit.trim().slice(0, 12) } : {}),
      ...(i.removed === true ? { removed: true } : {}),
      ...(i.target !== undefined && cleanTarget(i.target, i.kind) ? { target: cleanTarget(i.target, i.kind)! } : {}),
      ...(cleanTime(i.remindAt) !== undefined ? { remindAt: i.remindAt } : {}),
    }];
  });
  const byId = <T extends { id: string }>(current: T[], incoming: T[]) => [...current.filter((c) => !incoming.some((i) => i.id === c.id)), ...incoming];
  const events = (Array.isArray(b.events) ? b.events : []).map(cleanEvent).filter((e): e is PlannerEvent => !!e).slice(0, MAX_EVENTS);
  save(byId(storedTags(), tags), byId(allTemplates(), templates), byId(allGoals(), goals), byId(storedLogItems(), [...logItems, ...events.map(toEntry)]));
  return { tags: tags.length, templates: templates.length, goals: goals.length, logItems: logItems.length, events: events.length };
}
