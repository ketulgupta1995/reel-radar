"use client";

import { useEffect, useRef, useState } from "react";
import { AppSwitcher } from "@/components/AppSwitcher";
import { fromShare } from "@/lib/quickAdd";
import { getTodayDate, shiftDate, weekday } from "@/lib/todos";
import { DAY_NAMES, shiftMonth } from "./planner";
import { Calendar, type CalendarView } from "./Calendar";
import { Plans, type PlansView } from "./Plans";
import { Search } from "./Search";
import { Settings } from "./Settings";
import { Stats } from "./Stats";
import { useFocusAlert, useReminders } from "./Tools";
import { useDaypart, useTheme } from "./theme";
import { Today } from "./Today";
import { useDay } from "./useDay";
import { WeekStrip } from "./WeekStrip";

type Tab = "today" | "calendar" | "plans" | "stats";
const TABS: { id: Tab; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "calendar", label: "Calendar" },
  { id: "plans", label: "Plans" },
  { id: "stats", label: "Stats" },
];

// "Sun · Today" over "8 Nov"; a day further off shows its year when it isn't this one.
const dayLabel = (date: string, today: string) => {
  const near = date === today ? "Today" : date === shiftDate(today, -1) ? "Yesterday" : date === shiftDate(today, 1) ? "Tomorrow" : null;
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  const title = new Date(date + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
  return { kicker: `${DAY_NAMES[weekday(date)]}${near ? ` · ${near}` : ""}`, title };
};

const SETTINGS_HASH = "#settings";

// The Daily Planner (Bold focus): four tabs, a bar along the bottom on a phone and in the header on a laptop.
// Settings opens from the gear in the header, over whichever tab is showing.
export default function PlannerPage() {
  const day = useDay();
  const [tab, setTab] = useState<Tab>("today");
  const [calView, setCalView] = useState<CalendarView>("week");
  const [plansView, setPlansView] = useState<PlansView>("all");
  const [linked, setLinked] = useState<{ list?: string; item?: string; archived?: boolean }>({});
  // Text another app shared to the planner (the manifest's share_target), put in Today's add box.
  const [shared, setShared] = useState<string>();
  // Search opens over whichever tab is showing; null when it's closed.
  const [search, setSearch] = useState<string | null>(null);
  // Settings opens over the tab too, with its own history entry (#settings) so a phone's Back closes it.
  const [settings, setSettings] = useState(false);
  const [theme, setTheme] = useTheme();
  // On a laptop Today puts its check-in into the date row here (a portal), so it sits beside the date.
  const [checkInSlot, setCheckInSlot] = useState<HTMLDivElement | null>(null);
  useDaypart();
  // Reminders and the focus alert run whichever tab is open.
  const reminders = useReminders(day.date === day.today ? day.todos : [], day.now, day.flash);
  useFocusAlert(day.focus);

  // Search and Goals link straight to a day (?date=) or a list item (?list=&item=), and the phone's Share menu
  // opens ?shared_title=&shared_text=&shared_url=. The parameters are cleared, so a later reload opens on today.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const list = q.get("list") ?? undefined;
    const item = q.get("item") ?? undefined;
    if (list || item) {
      setLinked({ list, item });
      setPlansView("lists");
      setTab("plans");
    }
    const share = fromShare(q.get("shared_title"), q.get("shared_text"), q.get("shared_url"));
    if (share) {
      setShared(share);
      day.flash("Shared: pick a day or a list, then Add");
    }
    if ([...q.keys()].length) window.history.replaceState(null, "", window.location.pathname);
    // A reload opens Today, not Settings.
    if (window.location.hash === SETTINGS_HASH) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    const onPop = () => setSettings(window.location.hash === SETTINGS_HASH);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const openSettings = () => {
    setSearch(null);
    setSettings(true);
    if (window.location.hash !== SETTINGS_HASH) window.history.pushState(null, "", SETTINGS_HASH);
  };
  const closeSettings = () => {
    setSettings(false);
    // Going back drops the entry we pushed, which also clears the hash.
    if (window.location.hash === SETTINGS_HASH) window.history.back();
  };
  const tabRef = useRef({ tab, calView, search, settings });
  tabRef.current = { tab, calView, search, settings };
  const { date, setDate, today, reviewDue, message, setMessage, sync, syncStatus } = day;

  // ← → change the day (or the week or month in Calendar), T goes back to today, W and M open the
  // week and month and, pressed again, go back to the day.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable], [role=dialog]"))) return;
      const { tab, calView, search, settings } = tabRef.current;
      if (settings) {
        if (e.key === "Escape") closeSettings();
        return;
      }
      if (search !== null) return;
      const step = (n: number) => setDate((d) => d && (tab !== "calendar" ? shiftDate(d, n) : calView === "week" ? shiftDate(d, 7 * n) : shiftMonth(d, n)));
      const open = (v: CalendarView) => {
        if (tab === "calendar" && calView === v) return setTab("today");
        setCalView(v);
        setTab("calendar");
      };
      if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "t") setDate(getTodayDate());
      else if (e.key === "w") open("week");
      else if (e.key === "m") open("month");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDate]);

  const label = date && today ? dayLabel(date, today) : null;
  const tabButton = (t: (typeof TABS)[number], place: "bar" | "header") => (
    <button
      key={t.id}
      onClick={() => {
        setSearch(null);
        if (settings) closeSettings();
        // Tapping the open tab again goes back to its start.
        if (tab === t.id && t.id === "plans") setPlansView("all");
        setTab(t.id);
      }}
      aria-current={tab === t.id && search === null && !settings ? "page" : undefined}
      className={`relative rounded-xl px-3 py-2 text-xs font-extrabold uppercase [font-stretch:110%] ${
        tab === t.id && search === null && !settings ? (place === "bar" ? "bg-bf-s2 text-bf-ink" : "bg-white/15 text-white") : place === "bar" ? "text-bf-muted" : "text-white/60 hover:text-white"
      }`}
    >
      {t.label}
      {t.id === "plans" && reviewDue && <span aria-label="Weekly review is ready" className="absolute right-2 top-1 h-[7px] w-[7px] rounded-full bg-gold" />}
    </button>
  );

  return (
    <main>
      <header className="sticky top-0 z-40 bg-ink text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-x-2 lg:gap-x-4 gap-y-2 px-3 py-2.5 lg:px-6">
          <AppSwitcher current="planner" />
          <nav aria-label="Planner" className="ml-auto hidden gap-1 lg:flex">
            {TABS.map((t) => tabButton(t, "header"))}
          </nav>
          <button onClick={() => {
              if (settings) closeSettings();
              setSearch((s) => (s === null ? "" : null));
            }}
            aria-label="Search the planner" aria-pressed={search !== null} className={`ml-auto grid h-9 w-9 place-items-center rounded-lg lg:ml-0 ${search !== null ? "bg-white text-ink" : "bg-white/10"}`}>
            ⌕
          </button>
          <button onClick={settings ? closeSettings : openSettings} aria-label="Settings" aria-pressed={settings} className={`flex h-9 items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-extrabold uppercase ${settings ? "bg-white text-ink" : "bg-white/10"}`}>
            <span aria-hidden className="text-base leading-none">
              ⚙
            </span>
            <span className="hidden lg:inline">Settings</span>
          </button>
          <button
            onClick={sync}
            disabled={syncStatus === "syncing"}
            aria-label={syncStatus === "syncing" ? "Syncing" : syncStatus === "error" ? "Sync failed, try again" : syncStatus === "synced" ? "Synced" : "Sync now"}
            title="Sync with your other devices now"
            className="grid h-9 w-9 place-items-center rounded-lg bg-white/10"
          >
            <span className={`h-2 w-2 rounded-full ${syncStatus === "error" ? "bg-red-400" : syncStatus === "syncing" ? "animate-pulse bg-gold" : "bg-emerald-400"}`} />
          </button>
        </div>
        {tab === "today" && search === null && !settings && label && (
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 pb-3 lg:px-6">
            <div className="min-w-0 flex-1">
              <div className="font-bfm text-[11px] uppercase text-white/60">{label.kicker}</div>
              <h1 className="text-[22px] font-black uppercase leading-tight [font-stretch:125%]">{label.title}</h1>
            </div>
            {/* Dark tokens inside the always-dark header; empty (and hidden) on a phone. */}
            <div ref={setCheckInSlot} data-theme="dark" className="bf hidden shrink-0 empty:hidden lg:block lg:w-[30rem] xl:w-[36rem]" />
            {date !== today && (
              <button onClick={() => setDate(getTodayDate())} aria-label="Go to today" className="rounded-lg bg-white/10 px-3 py-2 text-xs font-extrabold uppercase">
                Today
              </button>
            )}
            <button onClick={() => setDate((d) => d && shiftDate(d, -1))} aria-label="Previous day" className="grid h-9 w-9 place-items-center rounded-lg bg-white/10">
              ‹
            </button>
            <button onClick={() => setDate((d) => d && shiftDate(d, 1))} aria-label="Next day" className="grid h-9 w-9 place-items-center rounded-lg bg-white/10">
              ›
            </button>
          </div>
        )}
      </header>
      {/* Scrolls away with the page, so the sticky header stays short on a phone. From xl the left pane has a week calendar instead. */}
      {tab === "today" && search === null && !settings && date && today && (
        <div className="bg-ink pb-3 text-white xl:hidden">
          <div className="mx-auto max-w-6xl px-3 lg:px-6">
            <WeekStrip date={date} today={today} todos={day.todos} onPick={setDate} />
          </div>
        </div>
      )}

      {settings ? (
        <Settings day={day} reminders={reminders} onClose={closeSettings} theme={theme} onTheme={setTheme} />
      ) : search !== null ? (
        <Search
          initialQuery={search}
          onClose={() => setSearch(null)}
          onOpenDay={(d) => {
            setSearch(null);
            setDate(d);
            setTab("today");
          }}
          onOpenGoals={(archived) => {
            setSearch(null);
            setLinked({ archived });
            setPlansView("goals");
            setTab("plans");
          }}
          onOpenItem={(list, item) => {
            setSearch(null);
            setLinked({ list, item });
            setPlansView("lists");
            setTab("plans");
          }}
        />
      ) : tab === "today" ? (
        <Today
          day={day}
          checkInSlot={checkInSlot}
          shared={shared}
          reminders={reminders}
          onSearch={setSearch}
          onOpenEvents={() => {
            setPlansView("events");
            setTab("plans");
          }}
        />
      ) : tab === "calendar" && date ? (
        <Calendar
          anchor={date}
          view={calView}
          now={day.now}
          onView={setCalView}
          onAnchor={setDate}
          onOpenDay={(d) => {
            setDate(d);
            setTab("today");
          }}
          flash={day.flash}
        />
      ) : tab === "plans" ? (
        <Plans
          view={plansView}
          onView={(v) => {
            setPlansView(v);
            setLinked({}); // a linked list item opens once
            day.refresh(); // a finished review clears the dot on the tab
          }}
          onOpenDay={(d) => {
            setDate(d);
            setTab("today");
          }}
          onOpenWeek={() => {
            setDate(getTodayDate());
            setCalView("week");
            setTab("calendar");
          }}
          onMessage={day.flash}
          initialList={linked.list}
          initialItem={linked.item}
          initialArchived={linked.archived}
        />
      ) : (
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 pb-36 pt-3 lg:max-w-[1600px] lg:px-6 lg:pb-12">
          <h2 className="text-[26px] font-black uppercase [font-stretch:125%]">Stats</h2>
          <Stats
            onOpenReview={() => {
              setPlansView("review");
              setTab("plans");
            }}
            onOpenToday={() => {
              setDate(day.today ?? getTodayDate());
              setTab("today");
            }}
          />
        </div>
      )}

      <nav aria-label="Planner tabs" className="fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-4 gap-1 rounded-[18px] bg-bf-s1 p-1.5 shadow-lg ring-1 ring-bf-s2 lg:hidden">
        {TABS.map((t) => tabButton(t, "bar"))}
      </nav>

      {message && (
        <div role="status" className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full bg-bf-ink px-4 py-2.5 text-sm font-bold text-bf-bg shadow-xl lg:bottom-6">
          <span className="min-w-0 truncate">{message.text}</span>
          {message.undo && (
            <button onClick={message.undo} className="shrink-0 font-black uppercase text-gold underline">
              Undo
            </button>
          )}
          <button onClick={() => setMessage(null)} aria-label="Dismiss" className="shrink-0 opacity-70">
            ✕
          </button>
        </div>
      )}
    </main>
  );
}
