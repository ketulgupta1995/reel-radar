"use client";

// Where the planner's attachments are, for the Attachments card in Stats → App: which task, list item or
// Bin entry points to each stored file, which files nothing points to, and taking references away once
// files are deleted for good.
import { loadAllItems, loadLists, updateItem } from "@/lib/todos/lists";
import { type MediaRef, type StoredMedia } from "@/lib/todos/media";
import { loadAllTodos, loadBin, removeMediaFromBin, saveTodos, shiftDate, type Todo } from "@/lib/todos/todos";

// task: a day's task (date, and whether it's done). item: a list item (its list's name). bin: a deleted
// task still in the Bin.
export type MediaUse =
  | { where: "task"; date: string; text: string; ref: MediaRef; done: boolean; doneDate?: string }
  | { where: "item"; list: string; text: string; ref: MediaRef }
  | { where: "bin"; date: string; text: string; ref: MediaRef };

const dateOf = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function mediaUses(): Map<string, MediaUse> {
  const uses = new Map<string, MediaUse>();
  for (const [date, todos] of Object.entries(loadAllTodos()))
    for (const t of todos)
      for (const ref of t.media ?? []) uses.set(ref.id, { where: "task", date, text: t.text, ref, done: t.completed, ...(t.completed ? { doneDate: t.doneAt ? dateOf(t.doneAt) : date } : {}) });
  const lists = new Map(loadLists().map((l) => [l.id, l.name]));
  for (const i of loadAllItems()) for (const ref of i.media ?? []) uses.set(ref.id, { where: "item", list: lists.get(i.listId) ?? "A list", text: i.text, ref });
  for (const b of loadBin()) for (const ref of b.todo.media ?? []) if (!uses.has(ref.id)) uses.set(ref.id, { where: "bin", date: b.date, text: b.todo.text, ref });
  return uses;
}

// A file uploaded this recently may belong to a task another device hasn't pushed yet, so it's never
// called leftover.
export const LEFTOVER_AFTER = 60 * 60 * 1000;

// Stored files that no task, list item or Bin entry points to, leaving out ones uploaded in the last hour.
export const leftoverMedia = (stored: StoredMedia[], uses: Map<string, MediaUse>, now = Date.now()): StoredMedia[] =>
  stored.filter((m) => !uses.has(m.id) && !(m.at !== undefined && now - m.at < LEFTOVER_AFTER));

// Files on tasks finished more than `days` days before `today` (by when they were ticked off).
export function oldTaskMedia(stored: StoredMedia[], uses: Map<string, MediaUse>, today: string, days: number): StoredMedia[] {
  const before = shiftDate(today, -days);
  return stored.filter((m) => {
    const u = uses.get(m.id);
    return u?.where === "task" && u.done && u.doneDate! < before;
  });
}

// Take deleted files off every task, list item and Bin entry that pointed to them.
export function forgetMedia(ids: Set<string>): void {
  if (!ids.size) return;
  const drop = (media: MediaRef[] | undefined) => (media ?? []).filter((m) => !ids.has(m.id));
  for (const [date, todos] of Object.entries(loadAllTodos())) {
    if (!todos.some((t) => t.media?.some((m) => ids.has(m.id)))) continue;
    saveTodos(
      todos.map((t): Todo => {
        if (!t.media?.some((m) => ids.has(m.id))) return t;
        const { media: _m, ...rest } = t;
        const kept = drop(t.media);
        return kept.length ? { ...rest, media: kept } : rest;
      }),
      date
    );
  }
  for (const i of loadAllItems()) {
    if (!i.media?.some((m) => ids.has(m.id))) continue;
    const kept = drop(i.media);
    updateItem(i.id, { media: kept.length ? kept : undefined });
  }
  removeMediaFromBin(ids);
}
