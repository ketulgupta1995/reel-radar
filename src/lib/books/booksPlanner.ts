"use client";

// Books' listening minutes as a Planner day-log item ("Listening", minutes), when turned on for this
// device. The Planner keeps each day's log as one record, so before writing today's minutes this pulls
// the latest log; when the server can't be reached nothing is written, so a stale copy of today never
// replaces the day's log made on another device.
import { dayKey, loadListening } from "./booksDoc";
import { ensureLogItem, SETTINGS_DOC } from "@/lib/todos/plannerSettings";
import { syncKeys } from "@/lib/sync";
import { loadDayLog, setLogCount } from "@/lib/todos/todos";

export const PLANNER_ITEM = "books-listening";
const LINK_KEY = "books-planner-link-v1";
const LOG_DOC = "planner-log";

export const plannerLinked = () => typeof window !== "undefined" && localStorage.getItem(LINK_KEY) === "1";

/** Turn the link on (adding the item to the Planner) or off (the item and its history stay there). */
export async function linkPlanner(on: boolean): Promise<string | null> {
  if (!on) {
    localStorage.removeItem(LINK_KEY);
    return null;
  }
  if ((await syncKeys([SETTINGS_DOC], { force: true })) === null) return "Couldn't reach the Planner. Check your connection and try again.";
  const problem = ensureLogItem({ id: PLANNER_ITEM, label: "Listening", kind: "number", unit: "min" });
  if (problem) return problem;
  localStorage.setItem(LINK_KEY, "1");
  await sendToPlanner();
  return null;
}

/** Put today's listening minutes into today's Planner log, when linked. One read, and a write when they changed. */
export async function sendToPlanner(now = new Date()): Promise<void> {
  if (!plannerLinked()) return;
  const day = dayKey(now);
  const minutes = Math.round((loadListening()[day] ?? 0) / 60);
  if (!minutes) return;
  if ((await syncKeys([LOG_DOC], { force: true })) === null) return;
  if (loadDayLog(day).counts?.[PLANNER_ITEM] === minutes) return;
  setLogCount(day, PLANNER_ITEM, minutes);
}
