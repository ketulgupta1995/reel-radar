"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppFrame, FrameTab } from "@/components/AppFrame";
import { Icon } from "./Icon";
import { TitleSheet } from "./TitleSheet";
import { MoviesProvider, useLaptop, useMovies } from "./movies";

const TABS: FrameTab[] = [
  { href: "/reel-radar", label: "Tonight", icon: "tonight", match: (p) => p === "/reel-radar" },
  { href: "/reel-radar/find", label: "Find", icon: "find", match: (p) => p.startsWith("/reel-radar/find") || p.startsWith("/reel-radar/person") },
  { href: "/reel-radar/library", label: "Library", icon: "library" },
  { href: "/reel-radar/stats", label: "Stats", icon: "log" },
];

// The shared frame (components/AppFrame), plus Rate your history at the foot of the rail and the title sheet:
// a 420 px side panel from lg, a sheet from the bottom on a phone.
function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/reel-radar";
  const laptop = useLaptop();
  const { selected, close } = useMovies();

  useEffect(close, [path, close]);
  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, close]);

  const rate = path === "/reel-radar/rate";
  return (
    <>
      <AppFrame
        app="reel-radar"
        label="Reel Radar"
        tabs={TABS}
        railFooter={
          <Link
            href="/reel-radar/rate"
            aria-current={rate ? "page" : undefined}
            className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm font-bold ${rate ? "bg-gold/15 text-gold" : "text-bf-ink/85 hover:bg-bf-s2"}`}
          >
            <Icon name="love" size={18} /> Rate your history
          </Link>
        }
        aside={
          selected && laptop ? (
            <aside aria-label={selected.title} className="sticky top-0 h-screen overflow-y-auto border-l border-bf-line/60 bg-bf-s1">
              <TitleSheet title={selected} onClose={close} />
            </aside>
          ) : undefined
        }
      >
        {children}
      </AppFrame>
      {selected && !laptop && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/70" onClick={close}>
          <div
            role="dialog"
            aria-label={selected.title}
            className="mt-auto max-h-[92vh] overflow-y-auto rounded-t-3xl bg-bf-s1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-bf-line" />
            <TitleSheet title={selected} onClose={close} />
          </div>
        </div>
      )}
    </>
  );
}

export function MoviesShell({ children }: { children: React.ReactNode }) {
  return (
    <MoviesProvider>
      <Frame>{children}</Frame>
    </MoviesProvider>
  );
}
