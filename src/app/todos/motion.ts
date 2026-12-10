"use client";

import { flushSync } from "react-dom";

// True only when the device says motion is welcome. Without matchMedia (tests, old browsers) or with reduced motion
// asked for, it's false, so every animation below is skipped and changes land at once.
export function motionOK(): boolean {
  try {
    return window.matchMedia?.("(prefers-reduced-motion: no-preference)")?.matches === true;
  } catch {
    return false;
  }
}

type ViewTransitionDocument = Document & { startViewTransition?: (update: () => void) => unknown };

// Runs a state change inside the browser's View Transitions API, so rows that move slide to their new place
// instead of jumping. Where it isn't supported, or motion is unwelcome, the change just happens.
export function withTransition(update: () => void) {
  const doc = document as ViewTransitionDocument;
  if (!motionOK() || typeof doc.startViewTransition !== "function") return update();
  doc.startViewTransition(() => flushSync(update));
}

// A view-transition-name from a task id (names must be CSS identifiers).
export const transitionName = (id: string) => `task-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
