"use client";

// Recent places: where you were before you jumped (a tap, a chapter, a mark), so a wrong jump can be
// undone. Kept on this device only, newest first; nothing here is synced.
import type { Place } from "./player";

export type RecentPlace = Place & { at: number };

export const RECENT_KEY = "books-recent-places-v1";
export const MAX_RECENT = 8;
const MAX_BOOKS = 30;
/** Places this close in one chapter count as the same one, so small skips don't fill the list. */
export const NEAR = 10;

export const isNear = (a: Place, b: Place) => a.chapter === b.chapter && Math.abs(a.sentence - b.sentence) <= NEAR;

/** The list with `place` in front, in place of the newest one when that is near it. */
export function addRecent(list: RecentPlace[], place: RecentPlace): RecentPlace[] {
  const rest = list[0] && isNear(list[0], place) ? list.slice(1) : list;
  return [place, ...rest].slice(0, MAX_RECENT);
}

const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;
const isPlace = (p: RecentPlace | null) => !!p && whole(p.chapter) && whole(p.sentence) && typeof p.at === "number";

const loadAll = (): Record<string, RecentPlace[]> => {
  try {
    const all = JSON.parse(localStorage.getItem(RECENT_KEY) || "{}");
    return all && typeof all === "object" && !Array.isArray(all) ? all : {};
  } catch {
    return {};
  }
};

export function loadRecent(id: string): RecentPlace[] {
  const list = loadAll()[id];
  return Array.isArray(list) ? list.filter(isPlace).slice(0, MAX_RECENT) : [];
}

/** Keeps a book's list, and only the MAX_BOOKS books jumped in last. */
export function saveRecent(id: string, list: RecentPlace[]) {
  const { [id]: _old, ...others } = loadAll();
  const kept = [[id, list] as const, ...Object.entries(others)].slice(0, MAX_BOOKS);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // Storage is full: the list on screen still works until the page closes.
  }
}
