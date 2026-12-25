"use client";

// The task gestures shared by the Any time list and the day's timeline: swipe a row sideways, or hold it and drag it.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { Todo } from "@/lib/todos/todos";

export const SWIPE = 90; // px a row must travel to count as a swipe
const AFTER_MOVE_MS = 400;
// When the last swipe or drag ended. Finishing a task moves its row, so the tap that ends the gesture can land on
// another row: any row ignores a tap this soon after.
let movedAt = -Infinity;
export const justMoved = () => Date.now() - movedAt < AFTER_MOVE_MS;
// True while a held task is being dragged, so its row doesn't also swipe.
let holding = false;

// Follows one pointer until it lifts. Returns the function that stops following.
function follow(move: (e: PointerEvent) => void, end: (cancelled: boolean) => void) {
  const up = () => stop(false);
  const cancel = () => stop(true);
  const stop = (cancelled: boolean) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    end(cancelled);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
}

// A row follows a finger sideways and, past SWIPE, finishes (right) or goes to tomorrow (left).
// A mouse never swipes, so dragging to select text on a laptop stays as it was.
export function useSwipe(onRight: () => void, onLeft: () => void) {
  const [dx, setDx] = useState(0);
  const start = (e: ReactPointerEvent) => {
    if (e.pointerType === "mouse" || (e.target as Element).closest("[data-noswipe]")) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    let on = false;
    let last = 0;
    follow(
      (ev) => {
        if (holding) return;
        const x = ev.clientX - x0;
        if (!on && Math.abs(x) > 10 && Math.abs(x) > Math.abs(ev.clientY - y0)) on = true;
        if (!on) return;
        last = x;
        setDx(x);
      },
      () => {
        setDx(0);
        if (!on) return;
        movedAt = Date.now(); // the click that follows the gesture isn't a tap
        if (last > SWIPE) onRight();
        else if (last < -SWIPE) onLeft();
      }
    );
  };
  return { dx, start };
}

const HOLD_MS = 350;
const HOLD_SLOP = 8; // px a finger may wander before the hold is off (it's a scroll or a swipe)

// A task being dragged by a held finger: where the finger is, and where it would land: a time on the timeline (`at`) or,
// while it is still over the Any time tray, before another task (`before`, null = last).
export type HeldTask = { todo: Todo; x: number; y: number; at: number | null; before: string | null | undefined; inTray: boolean };
export type Hold = { held: HeldTask | null; start: (e: ReactPointerEvent, todo: Todo) => void };

// Hold a task for a moment, then drag it: onto a time in the timeline, or up and down in the tray to reorder it. A mouse
// uses the browser's own drag instead. Times are elements with data-slot-time; the tray is the one with data-tray.
export function useHold({ onPlace, onReorder }: { onPlace: (id: string, start: number) => void; onReorder: (id: string, before: string | null) => void }): Hold {
  const [held, setHeld] = useState<HeldTask | null>(null);
  const latest = useRef({ onPlace, onReorder });
  latest.current = { onPlace, onReorder };

  // The page mustn't scroll under a held task, nor the browser open its own long-press menu.
  useEffect(() => {
    const block = (e: Event) => {
      if (holding && e.cancelable) e.preventDefault();
    };
    document.addEventListener("touchmove", block, { passive: false });
    document.addEventListener("contextmenu", block);
    return () => {
      document.removeEventListener("touchmove", block);
      document.removeEventListener("contextmenu", block);
      holding = false;
    };
  }, []);

  const start = (e: ReactPointerEvent, todo: Todo) => {
    if (e.pointerType === "mouse" || todo.completed || (e.target as Element).closest("[data-noswipe]")) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    const tray = (e.currentTarget as Element).closest<HTMLElement>("[data-tray]");
    let task: HeldTask | null = null;
    let wandered = false;
    const timer = setTimeout(() => {
      if (wandered) return;
      holding = true;
      navigator.vibrate?.(10);
      task = { todo, x: x0, y: y0, at: null, before: undefined, inTray: !!tray };
      setHeld(task);
    }, HOLD_MS);
    follow(
      (ev) => {
        const { clientX: x, clientY: y } = ev;
        if (!task) {
          if (Math.hypot(x - x0, y - y0) > HOLD_SLOP) {
            wandered = true;
            clearTimeout(timer);
          }
          return;
        }
        const inTray: boolean = task.inTray && !!tray && y > tray.getBoundingClientRect().top;
        let before: string | null | undefined;
        let at: number | null = null;
        if (inTray) {
          const rows = Array.from(tray!.querySelectorAll<HTMLElement>("[data-reorder-id]")).filter((r) => r.dataset.reorderId !== todo.id);
          before = rows.find((r) => y < r.getBoundingClientRect().top + r.getBoundingClientRect().height / 2)?.dataset.reorderId ?? null;
        } else {
          // Near an edge, the page scrolls so a later hour can be reached.
          if (y < 100) window.scrollBy(0, -10);
          else if (y > window.innerHeight - 170) window.scrollBy(0, 10);
          const slot = document.elementFromPoint?.(x, y)?.closest<HTMLElement>("[data-slot-time]");
          at = slot ? Number(slot.dataset.slotTime) : null;
        }
        task = { todo, x, y, at, before, inTray };
        setHeld(task);
      },
      (cancelled) => {
        clearTimeout(timer);
        if (!task) return;
        holding = false;
        movedAt = Date.now();
        setHeld(null);
        if (cancelled) return;
        if (task.at !== null) latest.current.onPlace(todo.id, task.at);
        else if (task.before !== undefined) latest.current.onReorder(todo.id, task.before);
      }
    );
  };
  return { held, start };
}
