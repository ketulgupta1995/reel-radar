"use client";

import { ReactNode, createContext, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { AppFrame, FrameTab } from "@/components/AppFrame";
import { onSessionChange, syncPiano, usePianoSync } from "@/lib/piano/pianoData";
import { queuePianoDay } from "@/lib/piano/pianoPlanner";
import { INITIAL, MidiSnapshot, PianoMidi, createPianoMidi } from "@/lib/piano/pianoMidi";

const TABS: FrameTab[] = [
  { href: "/piano", label: "Today", icon: "today", match: (p) => p === "/piano" || p.startsWith("/piano/practice") },
  { href: "/piano/songs", label: "Songs", icon: "music", match: (p) => p.startsWith("/piano/songs") || p.startsWith("/piano/scales") },
  { href: "/piano/play", label: "Play", icon: "keys" },
  { href: "/piano/log", label: "Log", icon: "log" },
];

const Ctx = createContext<{ midi: PianoMidi; snapshot: MidiSnapshot; setStaged: (on: boolean) => void } | null>(null);

// Every Piano page: the shared frame (rail or tab bar) with the keyboard's connection dot, and one shared MIDI connection.
export function usePiano() {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePiano needs <PianoProvider>");
  return v;
}

export function PianoProvider({ children }: { children: ReactNode }) {
  const [midi] = useState(() => createPianoMidi()); // touches no browser API until start()
  // The server snapshot is the initial one, so the first render matches the prerendered page.
  const snapshot = useSyncExternalStore(midi.subscribe, midi.getSnapshot, () => INITIAL);
  useEffect(() => {
    void midi.start();
    return () => midi.stop();
  }, [midi]);

  // Open: pull settings and this and last month; the tab coming back into view re-syncs them (lib/sync.ts).
  useEffect(() => void syncPiano(), []);
  usePianoSync(() => {});
  // Practice saved or deleted on any Piano page goes to the linked Planner habit, if there is one.
  useEffect(() => onSessionChange(queuePianoDay), []);

  // A stage covers the page and carries its own connection dot, so the frame steps aside while one is open.
  const [staged, setStaged] = useState(false);
  const on = snapshot.state === "connected";
  const device = snapshot.devices.find((d) => d.id === snapshot.deviceId);
  return (
    <Ctx.Provider value={{ midi, snapshot, setStaged }}>
      <AppFrame
        app="piano"
        label="Piano"
        tabs={TABS}
        hidden={staged}
        status={
          <div role="status" aria-label={on ? "Keyboard connected" : "Keyboard not connected"} className="flex min-w-0 items-center gap-2 font-bfm text-[11px] font-bold text-bf-muted">
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${on ? "bg-emerald-400 shadow-[0_0_8px_2px_rgba(52,211,153,0.6)]" : "border border-bf-ink/40"}`} />
            <span className="truncate">{on ? device?.name : "No keyboard"}</span>
          </div>
        }
      >
        {children}
      </AppFrame>
    </Ctx.Provider>
  );
}
