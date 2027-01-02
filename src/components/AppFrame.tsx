"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { AppId } from "@/lib/apps";
import { AppSwitcher } from "./AppSwitcher";

// The frame Reel Radar, Piano, Books and Money share: from lg a side rail with the
// app switcher and the tabs, below lg a top row with the switcher and a bottom tab bar. Render it inside a `.bf` wrapper.

const PATHS = {
  wallet: ["M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1", "M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"],
  savings: ["M22 7 13.5 15.5 8.5 10.5 2 17", "M16 7h6v6"],
  upload: ["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m17 8-5-5-5 5", "M12 3v12"],
  settings: [
    "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
    "M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6",
  ],
  book: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"],
  today: ["M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8", "M12 2v2", "M12 20v2", "m4.93 4.93 1.41 1.41", "m17.66 17.66 1.41 1.41", "M2 12h2", "M20 12h2", "m6.34 17.66-1.41 1.41", "m19.07 4.93-1.41 1.41"],
  music: ["M9 18V5l12-2v13", "M6 15a3 3 0 1 0 0 6 3 3 0 1 0 0-6", "M18 13a3 3 0 1 0 0 6 3 3 0 1 0 0-6"],
  keys: ["M3 4h18v16H3z", "M8 4v9", "M8 13v7", "M12 13v7", "M16 4v9", "M16 13v7", "M7 4h2v9H7z", "M15 4h2v9h-2z"],
  log: ["M3 3v18h18", "M18 17V9", "M13 17V5", "M8 17v-3"],
  film: ["M3 3h18v18H3z", "M7 3v18", "M17 3v18", "M3 7.5h4", "M3 12h18", "M3 16.5h4", "M17 7.5h4", "M17 16.5h4"],
  back: ["m15 18-6-6 6-6"],
  tonight: ["M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"],
  find: ["M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20", "m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36 6.36-2.12z"],
  library: ["m16 6 4 14", "M12 6v14", "M8 8v12", "M4 4v16"],
  checklist: ["m3 17 2 2 4-4", "m3 7 2 2 4-4", "M13 6h8", "M13 12h8", "M13 18h8"],
  clock: ["M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20", "M12 6v6l4 2"],
  calendar: ["M3 5h18v16H3z", "M3 10h18", "M8 2v5", "M16 2v5"],
  file: ["M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z", "M14 2v4a2 2 0 0 0 2 2h4", "M16 13H8", "M16 17H8"],
  more: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  import: ["M12 3v12", "m7 10 5 5 5-5", "M5 21h14"],
  target: ["M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20", "M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8"],
  bills: ["M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5", "M9 18h6", "M10 22h4"],
  home: ["m3 11 9-8 9 8", "M5 10v11h14V10", "M10 21v-6h4v6"],
  shield: ["M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5z"],
  people: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  highlight: ["m9 11-6 6v3h9l3-3", "m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4"],
} as const;


export type FrameIcon = keyof typeof PATHS;

export function FrameIconSvg({ name, size = 20 }: { name: FrameIcon; size?: number }) {
  return (
    <svg data-icon={name} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export type FrameTab = { href: string; label: string; icon: FrameIcon; match?: (path: string) => boolean; phone?: true }; // phone: in the bottom bar only (Money's More)

const activeOf = (tabs: FrameTab[], path: string) =>
  tabs.find((t) => (t.match ? t.match(path) : path === t.href)) ??
  // otherwise the tab (without its own match) with the longest href the path starts with
  [...tabs].filter((t) => !t.match).sort((a, b) => b.href.length - a.href.length).find((t) => path.startsWith(t.href + "/"));

export function AppFrame({
  app,
  label,
  tabs,
  more = [],
  action,
  status,
  hidden = false,
  barOnTabs = false,
  railOnTabs = false,
  railFooter,
  aside,
  solid = false,
  children,
}: {
  app: AppId;
  label: string;
  tabs: FrameTab[];
  more?: FrameTab[]; // further pages, under a line in the laptop rail only (Money's Update, Your plan, Payments and the rest)
  action?: ReactNode; // a button in the middle of a phone's tab bar (Money's +)
  status?: ReactNode; // a small line at the end of the top row (on a laptop the row holds only it), rendered once
  hidden?: boolean; // the rail and tab bar step aside (a full-screen piano stage)
  barOnTabs?: boolean; // a phone's tab bar shows only on the tabs' own pages (Books: none on a book)
  railOnTabs?: boolean; // a laptop's rail shows only on the tabs' own pages (Books: a book has the whole width)
  railFooter?: ReactNode; // at the foot of the laptop rail (Reel Radar's Rate your history)
  aside?: ReactNode; // a third, 420 px column from lg (Reel Radar's title panel)
  solid?: boolean; // the rail's current page as a solid gold pill (Money)
  children: ReactNode;
}) {
  const path = usePathname() ?? tabs[0]?.href ?? "/";
  const active = activeOf(tabs, path);
  const railActive = more.find((t) => t.match?.(path)) ?? active;
  const onTab = tabs.some((t) => t.href === path);
  const bar = tabs.length > 1 && !hidden && (!barOnTabs || onTab);
  const rail = !railOnTabs || onTab;
  const railLink = (t: FrameTab) => (
    <Link
      key={t.href}
      href={t.href}
      aria-current={t === railActive ? "page" : undefined}
      className={`flex min-h-[44px] items-center gap-2.5 px-3 text-[15px] font-bold ${solid ? "rounded-full" : "rounded-xl"} ${t !== railActive ? "text-bf-ink/85 hover:bg-bf-s2" : solid ? "bg-gold text-bf-ontag" : "bg-gold/15 text-gold"}`}
    >
      <FrameIconSvg name={t.icon} /> {t.label}
    </Link>
  );
  const middle = action ? Math.ceil(tabs.length / 2) : tabs.length;
  const barLink = (t: FrameTab) => (
    <Link key={t.href} href={t.href} aria-current={t === active ? "page" : undefined} className={`flex flex-col items-center justify-center gap-1 text-[11px] font-bold ${t === active ? "text-gold" : "text-bf-muted"}`}>
      <FrameIconSvg name={t.icon} size={22} /> {t.label}
    </Link>
  );
  return (
    <div className={`lg:min-h-screen ${!rail ? "" : aside ? "lg:grid lg:grid-cols-[220px_minmax(0,1fr)_420px]" : "lg:grid lg:grid-cols-[220px_minmax(0,1fr)]"}`}>
      {rail && (
        <nav hidden={hidden} aria-label={label} className="hidden border-r border-bf-line/60 bg-bf-s1 px-3.5 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:gap-1">
          <div className="mb-4 px-2">
            <AppSwitcher current={app} />
          </div>
          {tabs.filter((t) => !t.phone).map(railLink)}
          {more.length > 0 && <div className="mx-3 my-3 h-px shrink-0 bg-bf-line/60" />}
          {more.map(railLink)}
          {railFooter && <div className="mt-auto">{railFooter}</div>}
        </nav>
      )}

      <div className={`min-w-0 ${bar ? "pb-24" : "pb-10"} lg:pb-10`}>
        <div hidden={hidden} className={`flex items-center justify-between gap-3 px-4 pt-3 lg:px-8 lg:pt-5 ${status ? "" : "lg:hidden"}`}>
          <div className="lg:hidden">
            <AppSwitcher current={app} />
          </div>
          {status && <div className="ml-auto min-w-0">{status}</div>}
        </div>
        {children}
      </div>

      {aside}

      {bar && (
        <nav aria-label="Tabs" className="fixed inset-x-0 bottom-0 z-40 grid h-[70px] border-t border-bf-line/60 bg-bf-s1 lg:hidden" style={{ gridTemplateColumns: `repeat(${tabs.length + (action ? 1 : 0)}, minmax(0, 1fr))` }}>
          {tabs.slice(0, middle).map(barLink)}
          {action && <div className="flex items-center justify-center">{action}</div>}
          {tabs.slice(middle).map(barLink)}
        </nav>
      )}
    </div>
  );
}

// "‹ Songs": the way back from a page below a tab, as Reel Radar's person page has it.
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="flex min-h-[36px] items-center gap-1 self-start text-sm font-bold text-gold">
      <FrameIconSvg name="back" size={16} /> {children}
    </Link>
  );
}
