"use client";

import { useEffect, useRef } from "react";

// The lock screen, the notification, a car or headset and a laptop's media keys: what they show while a
// book is open, and what their buttons do. Browsers without a media session (or an action) are left alone.
// artwork: a picture of the cover (a blob URL), shown on the lock screen and the car display.
export type NowPlaying = { title: string; artist: string; album: string; artwork?: { src: string; type: string } };
// previous and next do what was chosen for them (trackButtons.ts); seek buttons (where a device shows them)
// always move the place one skip step.
export type MediaControls = { play: () => void; pause: () => void; previous: () => void; next: () => void; back: () => void; forward: () => void };

const ACTIONS: [MediaSessionAction, keyof MediaControls][] = [
  ["play", "play"],
  ["pause", "pause"],
  ["previoustrack", "previous"],
  ["nexttrack", "next"],
  ["seekbackward", "back"],
  ["seekforward", "forward"],
];

export function useMediaControls(now: NowPlaying | null, playing: boolean, controls: MediaControls) {
  const latest = useRef(controls);
  latest.current = controls;
  const live = !!now;
  const session = () => (typeof navigator !== "undefined" ? navigator.mediaSession : undefined);

  useEffect(() => {
    const ms = session();
    if (!ms || !live) return;
    const set = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
      try {
        ms.setActionHandler(action, fn);
      } catch {
        // This browser doesn't offer that button.
      }
    };
    for (const [action, control] of ACTIONS) set(action, () => latest.current[control]());
    return () => ACTIONS.forEach(([action]) => set(action, null));
  }, [live]);

  useEffect(() => {
    const ms = session();
    if (!ms || !now || typeof MediaMetadata === "undefined") return;
    const { artwork, ...text } = now;
    ms.metadata = new MediaMetadata({ ...text, ...(artwork && { artwork: [{ src: artwork.src, sizes: "512x512", type: artwork.type }] }) });
    return () => {
      ms.metadata = null;
    };
  }, [now?.title, now?.artist, now?.album, now?.artwork?.src]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const ms = session();
    if (ms && live) ms.playbackState = playing ? "playing" : "paused";
  }, [live, playing]);
}
