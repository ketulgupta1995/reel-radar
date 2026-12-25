"use client";

// What the Previous and Next buttons of a car, a headset or the lock screen do, chosen per device.
export type TrackAction = "skip" | "mark" | "chapter";
export type TrackButtons = { previous: TrackAction; next: TrackAction };

export const TRACK_KEY = "books-track-buttons-v1";
export const TRACK_ACTIONS: TrackAction[] = ["skip", "mark", "chapter"];
export const DEFAULT_TRACK: TrackButtons = { previous: "skip", next: "skip" };

const action = (x: unknown): TrackAction => (TRACK_ACTIONS.includes(x as TrackAction) ? (x as TrackAction) : "skip");

export function loadTrackButtons(): TrackButtons {
  try {
    const saved = JSON.parse(localStorage.getItem(TRACK_KEY) || "{}");
    return { previous: action(saved?.previous), next: action(saved?.next) };
  } catch {
    return DEFAULT_TRACK;
  }
}

export const saveTrackButtons = (buttons: TrackButtons) => localStorage.setItem(TRACK_KEY, JSON.stringify(buttons));
