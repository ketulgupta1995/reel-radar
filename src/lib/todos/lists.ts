"use client";

import { useEffect } from "react";
import { merge3, same } from "@/lib/syncDocs";
import { SYNC_EVENT, markDirty, registerDocs, syncKeys, watchKeys } from "@/lib/sync";
import { addTodo, deleteTodo, getTodayDate, type Todo } from "@/lib/todos/todos";
import { cleanMedia, copyMedia, type MediaRef } from "@/lib/todos/media";

// The planner's lists: things to remember that don't belong to a day (a wishlist, gift ideas,
// books to read). Lists and their items are one synced doc, "planner-lists". Photos and voice
// notes are uploaded separately (lib/todos/media.ts); items only keep references to them.

// order: where it sits among the lists once they've been arranged (lower first); archivedAt: put away, kept but out of sight.
export type RememberList = { id: string; name: string; icon?: string; createdAt: number; order?: number; archivedAt?: number };

export type ListItem = {
  id: string;
  listId: string;
  text: string;
  note?: string;
  link?: string; // always http(s)
  price?: number; // rupees
  done: boolean;
  doneAt?: number;
  pinned?: boolean;
  media?: MediaRef[];
  createdAt: number;
  order?: number; // its place in the list once arranged; without one, newest first
};

export const STARTER_LISTS: { name: string; icon: string }[] = [
  { name: "Wishlist", icon: "🎁" },
  { name: "Things to remember", icon: "📌" },
  { name: "Books to read", icon: "📚" },
  { name: "Ideas", icon: "💡" },
];

export const LIST_ICONS = ["📌", "🎁", "🛒", "📚", "💡", "✈️", "🍽️", "🎬", "🏠", "💊", "🎵", "⭐"];

// ---------------- Storage ----------------
// Each list and item carries `updatedAt`, so when two devices changed the same one, the later
// edit wins; deletes carry across through the three-way merge.

type Entry<T> = { value: T; updatedAt: number };
type ListsDoc = { lists: Entry<RememberList>[]; items: Entry<ListItem>[] };

const LISTS_DOC = "planner-lists";
const STORAGE_KEY = "reel-radar-" + LISTS_DOC;

const emptyDoc = (): ListsDoc => ({ lists: [], items: [] });

function readListsDoc(): ListsDoc {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    return parsed && Array.isArray(parsed.lists) && Array.isArray(parsed.items) ? parsed : emptyDoc();
  } catch {
    return emptyDoc();
  }
}

const writeListsDoc = (doc: ListsDoc) => localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));

const idOf = <T extends { id: string }>(e: Entry<T>) => e.value.id;
const newer = <T>(local: Entry<T>, server: Entry<T>) => (server.updatedAt > local.updatedAt ? server : local);

export const mergeLists = (local: ListsDoc, server: ListsDoc, base?: ListsDoc): ListsDoc => ({
  lists: merge3(local.lists || [], server.lists || [], base?.lists, idOf, newer),
  items: merge3(local.items || [], server.items || [], base?.items, idOf, newer),
});

registerDocs((key) =>
  key === LISTS_DOC
    ? { read: readListsDoc, write: writeListsDoc, merge: mergeLists, empty: emptyDoc, flushDelay: 3000 }
    : undefined
);

// Replace the lists and items. Only the ones that changed get a new `updatedAt`, and the doc is
// pushed a few seconds after the last change.
function save(lists: RememberList[], items: ListItem[]): void {
  const doc = readListsDoc();
  const now = Date.now();
  const stamp = <T extends { id: string }>(next: T[], before: Entry<T>[]): Entry<T>[] => {
    const old = new Map(before.map((e) => [e.value.id, e]));
    return next.map((value) => {
      const o = old.get(value.id);
      return o && same(o.value, value) ? o : { value, updatedAt: now };
    });
  };
  const next = { lists: stamp(lists, doc.lists), items: stamp(items, doc.items) };
  if (same(next, doc)) return;
  writeListsDoc(next);
  markDirty(LISTS_DOC);
}

const allLists = () => readListsDoc().lists.map((e) => e.value);
const allItems = () => readListsDoc().items.map((e) => e.value);
// Every item in every list, archived ones too (for Stats → App, which shows where each attachment is).
export const loadAllItems = (): ListItem[] => (typeof window === "undefined" ? [] : allItems());

// Add `incoming` to `current`: the same id takes the incoming copy, and nothing is deleted.
export function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(incoming.map((t) => [t.id, t]));
  const have = new Set(current.map((t) => t.id));
  return [...current.map((t) => byId.get(t.id) ?? t), ...incoming.filter((t) => !have.has(t.id))];
}

// Drop unset fields, so a cleared note doesn't linger as `note: undefined` in the synced copy.
const compact = <T extends object>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;

// ---------------- Lists ----------------

// Every list, archived ones too: in the order they were arranged, otherwise oldest first. A list made after
// arranging has no order yet, and its createdAt puts it at the end.
const listKey = (l: RememberList) => l.order ?? l.createdAt;
export function loadLists(): RememberList[] {
  if (typeof window === "undefined") return [];
  return allLists().sort((a, b) => listKey(a) - listKey(b) || a.createdAt - b.createdAt);
}

// The lists that aren't archived: the ones to show and to offer as a place for things.
export const activeLists = (): RememberList[] => loadLists().filter((l) => !l.archivedAt);

// Put the lists in this order (ids from first to last); lists left out keep theirs.
export function reorderLists(ids: string[]): void {
  const at = new Map(ids.map((id, i) => [id, i]));
  save(
    allLists().map((l) => (at.has(l.id) ? { ...l, order: at.get(l.id)! } : l)),
    allItems()
  );
}

// Archive a list, or bring it back. Its items stay, and so do their photos and voice notes.
export function archiveList(id: string, archived: boolean): void {
  save(
    allLists().map((l) => {
      if (l.id !== id) return l;
      const { archivedAt: _a, ...rest } = l;
      return archived ? { ...rest, archivedAt: Date.now() } : rest;
    }),
    allItems()
  );
}

export function addList(name: string, icon?: string): RememberList {
  const list: RememberList = compact({ id: crypto.randomUUID(), name: name.trim() || "Untitled list", icon, createdAt: Date.now() });
  save([...allLists(), list], allItems());
  return list;
}

export function updateList(id: string, changes: { name?: string; icon?: string }): void {
  const name = changes.name?.trim();
  save(
    allLists().map((l) => (l.id === id ? compact({ ...l, ...changes, name: name || l.name }) : l)),
    allItems()
  );
}

// Delete a list and its items. Returns the media the items had, for the caller to delete.
export function deleteList(id: string): MediaRef[] {
  const items = allItems();
  save(
    allLists().filter((l) => l.id !== id),
    items.filter((i) => i.listId !== id)
  );
  return items.filter((i) => i.listId === id).flatMap((i) => i.media ?? []);
}

// ---------------- Items ----------------

// Pinned first, then what's still to do (in the order arranged, else newest first), then done ones (most
// recently done first). An item added after arranging has no order, and -createdAt puts it at the top.
const itemKey = (i: ListItem) => i.order ?? -i.createdAt;
export function sortItems(items: ListItem[]): ListItem[] {
  return [...items].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a.done) return (b.doneAt ?? 0) - (a.doneAt ?? 0);
    if (!a.pinned !== !b.pinned) return a.pinned ? -1 : 1;
    return itemKey(a) - itemKey(b) || b.createdAt - a.createdAt;
  });
}

// Put a list's items in this order (ids from first to last); items left out keep theirs.
export function reorderItems(ids: string[]): void {
  const at = new Map(ids.map((id, i) => [id, i]));
  save(
    allLists(),
    allItems().map((i) => (at.has(i.id) ? { ...i, order: at.get(i.id)! } : i))
  );
}

export function loadItems(listId: string): ListItem[] {
  if (typeof window === "undefined") return [];
  return sortItems(allItems().filter((i) => i.listId === listId));
}

export function getItem(id: string): ListItem | undefined {
  if (typeof window === "undefined") return undefined;
  return allItems().find((i) => i.id === id);
}

// Items still to do, per list.
export function openCounts(): Record<string, number> {
  if (typeof window === "undefined") return {};
  const counts: Record<string, number> = {};
  for (const i of allItems()) if (!i.done) counts[i.listId] = (counts[i.listId] ?? 0) + 1;
  return counts;
}

// Items in any list whose text, note or link contains `query`.
export function searchItems(query: string): ListItem[] {
  const q = query.trim().toLowerCase();
  if (!q || typeof window === "undefined") return [];
  return sortItems(allItems().filter((i) => [i.text, i.note, i.link].some((s) => s?.toLowerCase().includes(q))));
}

export const totalPrice = (items: ListItem[]) => items.reduce((n, i) => n + (i.done ? 0 : i.price ?? 0), 0);

// A link the page can safely put in an href: http(s) only, "https://" added when left out.
export function cleanLink(raw: string): string | undefined {
  const text = raw.trim();
  if (!text) return undefined;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export const linkHost = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return link;
  }
};

// A price typed as "2500", "2,500", "₹2,500" or "Rs. 2500".
export function parsePrice(raw: string): number | undefined {
  const m = /^\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*$/i.exec(raw);
  if (!m) return undefined;
  const n = Number(m[1].replace(/,/g, ""));
  return n > 0 ? n : undefined;
}

// Read a link and a price out of what was typed in the add box: "Headphones ₹2,999 amazon.in/x"
// becomes { text: "Headphones", price: 2999, link: "https://amazon.in/x" }. A bare link is
// named after its site.
export function parseQuickItem(raw: string): { text: string; link?: string; price?: number } {
  let text = raw.trim();
  let link: string | undefined;
  let price: number | undefined;
  const url = /(?:^|\s)((?:https?:\/\/|www\.)\S+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|io|co|app|dev)(?:\/\S*)?)(?=\s|$)/i.exec(text);
  if (url) {
    link = cleanLink(url[1]);
    if (link) text = (text.slice(0, url.index) + " " + text.slice(url.index + url[0].length)).trim();
  }
  const money = /(?:^|\s)((?:₹|rs\.?\s?|inr\s?)\d[\d,]*(?:\.\d+)?)(?=\s|$)/i.exec(text);
  if (money) {
    price = parsePrice(money[1]);
    if (price) text = (text.slice(0, money.index) + " " + text.slice(money.index + money[0].length)).trim();
  }
  text = text.replace(/\s+/g, " ");
  if (!text && link) text = linkHost(link);
  return compact({ text, link, price });
}

export function addItem(listId: string, text: string, extra: Partial<Omit<ListItem, "id" | "listId" | "createdAt">> = {}): ListItem {
  const item: ListItem = compact({ done: false, ...extra, id: crypto.randomUUID(), listId, text: text.trim(), createdAt: Date.now() });
  save(allLists(), [...allItems(), item]);
  return item;
}

export type ItemChanges = Partial<Pick<ListItem, "text" | "note" | "link" | "price" | "pinned" | "listId" | "media">>;

// Change an item. A field set to undefined is cleared; an empty text keeps the old one.
export function updateItem(id: string, changes: ItemChanges): void {
  save(
    allLists(),
    allItems().map((i) => {
      if (i.id !== id) return i;
      const next = { ...i, ...changes, text: changes.text?.trim() || i.text };
      if (changes.listId && changes.listId !== i.listId) delete next.order; // its place meant nothing in the other list
      if (!next.media?.length) delete next.media;
      if (!next.pinned) delete next.pinned;
      return compact(next);
    })
  );
}

export function toggleItem(id: string): void {
  save(
    allLists(),
    allItems().map((i) => {
      if (i.id !== id) return i;
      const { doneAt: _d, ...rest } = i;
      return i.done ? { ...rest, done: false } : { ...rest, done: true, doneAt: Date.now() };
    })
  );
}

// Delete an item. Returns its media, for the caller to delete.
export function deleteItem(id: string): MediaRef[] {
  const items = allItems();
  save(allLists(), items.filter((i) => i.id !== id));
  return items.find((i) => i.id === id)?.media ?? [];
}

// Delete a list's done items. Returns their media.
export function clearDone(listId: string): MediaRef[] {
  const items = allItems();
  const gone = items.filter((i) => i.listId === listId && i.done);
  save(allLists(), items.filter((i) => !gone.includes(i)));
  return gone.flatMap((i) => i.media ?? []);
}

// Untick everything in a list, to use it again (packing, groceries); each item goes back to its place. Returns the
// items as they were, for Undo.
export function untickAll(listId: string): ListItem[] {
  const items = allItems();
  const ticked = items.filter((i) => i.listId === listId && i.done);
  save(allLists(), items.map((i) => (ticked.includes(i) ? withoutTick(i) : i)));
  return ticked;
}
const withoutTick = ({ doneAt: _d, ...i }: ListItem): ListItem => ({ ...i, done: false });

// Undo untickAll: the ticks come back, on the items that are still there.
export function retick(ticked: ListItem[]): void {
  const at = new Map(ticked.map((i) => [i.id, i.doneAt]));
  save(allLists(), allItems().map((i) => (at.has(i.id) ? compact({ ...i, done: true, doneAt: at.get(i.id) }) : i)));
}

// Add an item to a day's tasks (today by default); the list item stays.
export function planItem(item: ListItem, date = getTodayDate()): void {
  const note = [item.note, item.link].filter(Boolean).join("\n");
  addTodo(item.text, date, undefined, undefined, undefined, note || undefined);
}

function itemFrom(todo: Todo, listId: string, media?: MediaRef[]): ListItem {
  const steps = (todo.subtasks ?? []).filter((s) => !s.done).map((s) => `- ${s.text}`);
  const note = [todo.note, ...steps].filter(Boolean).join("\n");
  return addItem(listId, todo.text, { ...(note ? { note } : {}), ...(media?.length ? { media } : {}) });
}

// Put a copy of a day's task in a list; the task stays where it is. Steps still open go into the note,
// so they aren't lost. Its attachments are uploaded again for the item, so each owns its own; they
// arrive once copied. Resolves once they have.
export function addTodoToList(todo: Todo, listId: string): { item: ListItem; media: Promise<void> } {
  const item = itemFrom(todo, listId);
  const media = todo.media?.length
    ? copyMedia(todo.media).then((copies) => {
        const current = getItem(item.id);
        if (current && copies.length) updateItem(item.id, { media: [...(current.media ?? []), ...copies] });
      })
    : Promise.resolve();
  return { item, media };
}

// Turn a day's task into a list item, for something that no longer belongs to a day. Its attachments
// go with it.
export function moveTodoToList(todo: Todo, date: string, listId: string): ListItem {
  const item = itemFrom(todo, listId, todo.media);
  deleteTodo(todo.id, date);
  return item;
}

// ---------------- Backup ----------------

export type ListsBackup = { lists: RememberList[]; items: ListItem[] };

export const listsBackup = (): ListsBackup => ({ lists: allLists(), items: allItems() });

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

// Backups are untrusted: keep only well-formed fields, and links that pass cleanLink().
function cleanBackupList(raw: unknown): RememberList | null {
  const l = raw as Partial<RememberList> | null;
  if (typeof l?.id !== "string" || typeof l.name !== "string") return null;
  return compact({ id: l.id, name: l.name, icon: str(l.icon), createdAt: num(l.createdAt) ?? Date.now(), order: num(l.order), archivedAt: num(l.archivedAt) });
}

function cleanBackupItem(raw: unknown): ListItem | null {
  const i = raw as Partial<ListItem> | null;
  if (typeof i?.id !== "string" || typeof i.listId !== "string" || typeof i.text !== "string") return null;
  const media = cleanMedia(i.media);
  const price = num(i.price);
  return compact({
    id: i.id,
    listId: i.listId,
    text: i.text,
    note: str(i.note),
    link: typeof i.link === "string" ? cleanLink(i.link) : undefined,
    price: price !== undefined && price >= 0 ? price : undefined,
    done: i.done === true,
    doneAt: num(i.doneAt),
    pinned: i.pinned === true ? true : undefined,
    media: media.length ? media : undefined,
    createdAt: num(i.createdAt) ?? Date.now(),
    order: num(i.order),
  });
}

// Add lists and items from a backup to what's here: the same id takes the backup's copy, and
// nothing is deleted. An item whose list is in neither place is left out.
export function restoreLists(backup: unknown): { lists: number; items: number } {
  const b = (backup ?? {}) as { lists?: unknown; items?: unknown };
  const lists = (Array.isArray(b.lists) ? b.lists : []).map(cleanBackupList).filter((l): l is RememberList => !!l);
  const items = (Array.isArray(b.items) ? b.items : []).map(cleanBackupItem).filter((i): i is ListItem => !!i);
  const mergedLists = mergeById(allLists(), lists);
  const known = new Set(mergedLists.map((l) => l.id));
  const usable = items.filter((i) => known.has(i.listId));
  save(mergedLists, mergeById(allItems(), usable));
  return { lists: lists.length, items: usable.length };
}

// ---------------- Sync ----------------

export async function syncLists(force = false): Promise<boolean | null> {
  const changed = await syncKeys([LISTS_DOC], { force });
  return changed && changed.length > 0;
}

// While the page is open, re-sync when the tab comes back into view and call `onChange` when
// another device's edits arrive.
export function useListsSync(onChange: () => void): void {
  useEffect(() => {
    const stop = watchKeys([LISTS_DOC]);
    const onSync = (e: Event) => {
      if ((e as CustomEvent<{ keys: string[] }>).detail.keys.includes(LISTS_DOC)) onChange();
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => {
      stop();
      window.removeEventListener(SYNC_EVENT, onSync);
    };
    // onChange reloads from localStorage; subscribe once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
