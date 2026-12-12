"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppSwitcher } from "@/components/AppSwitcher";
import { Icon, IconName } from "./Icon";
import { TitleSheet } from "./TitleSheet";
import { MoviesProvider, useLaptop, useMovies } from "./movies";

export const TABS: { href: string; label: string; icon: IconName }[] = [
  { href: "/reel-radar", label: "Tonight", icon: "tonight" },
  { href: "/reel-radar/find", label: "Find", icon: "find" },
  { href: "/reel-radar/library", label: "Library", icon: "library" },
  { href: "/reel-radar/stats", label: "Stats", icon: "stats" },
];

const isActive = (path: string, href: string) =>
  href === "/reel-radar" ? path === href : path.startsWith(href) || (href.endsWith("/find") && path.startsWith("/reel-radar/person"));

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

  return (
    <div className={`lg:grid lg:min-h-screen ${selected && laptop ? "lg:grid-cols-[220px_minmax(0,1fr)_420px]" : "lg:grid-cols-[220px_minmax(0,1fr)]"}`}>
      <nav aria-label="Reel Radar" className="hidden border-r border-bf-line/60 bg-bf-s1 px-3.5 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:gap-1">
        <div className="mb-4 px-2">
          <AppSwitcher current="reel-radar" />
        </div>
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={isActive(path, t.href) ? "page" : undefined}
            className={`flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-[15px] font-bold ${
              isActive(path, t.href) ? "bg-gold/15 text-gold" : "text-bf-ink/85 hover:bg-bf-s2"
            }`}
          >
            <Icon name={t.icon} /> {t.label}
          </Link>
        ))}
        <Link
          href="/reel-radar/rate"
          aria-current={path === "/reel-radar/rate" ? "page" : undefined}
          className={`mt-auto flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 text-sm font-bold ${path === "/reel-radar/rate" ? "bg-gold/15 text-gold" : "text-bf-ink/85 hover:bg-bf-s2"}`}
        >
          <Icon name="love" size={18} /> Rate your history
        </Link>
      </nav>

      <div className="min-w-0 pb-24 lg:pb-10">
        <div className="flex items-center px-4 pt-3 lg:hidden">
          <AppSwitcher current="reel-radar" />
        </div>
        {children}
      </div>

      {selected && laptop && (
        <aside aria-label={selected.title} className="sticky top-0 h-screen overflow-y-auto border-l border-bf-line/60 bg-bf-s1">
          <TitleSheet title={selected} onClose={close} />
        </aside>
      )}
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

      <nav aria-label="Tabs" className="fixed inset-x-0 bottom-0 z-40 grid h-[70px] grid-cols-4 border-t border-bf-line/60 bg-bf-s1 lg:hidden">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={isActive(path, t.href) ? "page" : undefined}
            className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold ${isActive(path, t.href) ? "text-gold" : "text-bf-muted"}`}
          >
            <Icon name={t.icon} size={22} /> {t.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function MoviesShell({ children }: { children: React.ReactNode }) {
  return (
    <MoviesProvider>
      <Frame>{children}</Frame>
    </MoviesProvider>
  );
}
