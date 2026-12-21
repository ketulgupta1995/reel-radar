"use client";

// The article queue: unfinished articles read back to back by "Play all". The order is per device
// (localStorage QUEUE_KEY, ids in the order you arranged them); articles not placed yet follow in the
// order they were added, so one shared today goes to the end.
import type { ShelfBook } from "./booksDoc";

export const QUEUE_KEY = "books-article-queue-v1";

const saved = (): string[] => {
  try {
    const ids = JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]");
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** Unfinished articles in queue order. */
export function articleQueue(articles: ShelfBook[]): ShelfBook[] {
  const open = articles.filter((a) => a.entry.source === "article" && a.finishedAt === undefined);
  const order = saved();
  const rank = (a: ShelfBook) => {
    const i = order.indexOf(a.entry.id);
    return i === -1 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...open].sort((a, b) => rank(a) - rank(b) || a.entry.addedAt - b.entry.addedAt);
}

/** Moves an article one place up (-1) or down (+1) in the queue and keeps the order on this device. */
export function moveInQueue(queue: ShelfBook[], id: string, by: -1 | 1): string[] {
  const ids = queue.map((a) => a.entry.id);
  const at = ids.indexOf(id);
  const to = at + by;
  if (at === -1 || to < 0 || to >= ids.length) return ids;
  [ids[at], ids[to]] = [ids[to], ids[at]];
  localStorage.setItem(QUEUE_KEY, JSON.stringify(ids));
  return ids;
}

/** The article after `id` in the queue (the first one when `id` isn't in it), or null at the end. */
export function nextInQueue(queue: ShelfBook[], id: string): ShelfBook | null {
  const at = queue.findIndex((a) => a.entry.id === id);
  return queue.filter((a) => a.entry.id !== id)[at === -1 ? 0 : at] ?? null;
}
