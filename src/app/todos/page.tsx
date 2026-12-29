"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AppSwitcher } from "@/components/AppSwitcher";
import { fromShare } from "@/lib/todos/quickAdd";
import { sharedTextIn } from "@/lib/books/articleUrl";
import type { Shared } from "./AddBox";
import { useSoundWhile } from "@/lib/todos/focusSound";
import { CHECK_ACTS } from "@/lib/todos/reminders";
import { getTodayDate, shiftDate, syncPlanner, weekday } from "@/lib/todos/todos";
import { DAY_NAMES, shiftMonth, useLaptop } from "./planner";
import { Calendar, type CalendarView } from "./Calendar";
import { Icon, type IconName } from "./Icon";
import { NightWindow, PlanWindow, WeekWindow, type Moment } from "./Moments";
import { NewTask, type NewTaskStart } from "./NewTask";
import { Plans, type PlansView } from "./Plans";
import { Search } from "./Search";
import { Settings } from "./Settings";
import { Stats } from "./Stats";
import { useFocusAlert, useReminders } from "./Tools";
import { useDaypart, useTheme } from "./theme";
import { Today } from "./Today";
import { useDay } from "./useDay";
import { WeekStrip } from "./WeekStrip";
import { WhyMoved } from "./WhyMoved";

type Tab = "today" | "calendar" | "plans" | "stats";
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: "today", label: "Today", icon: "sun" },
  { id: "calendar", label: "Calendar", icon: "calendar" },
  { id: "plans", label: "Plans", icon: "checklist" },
  { id: "stats", label: "Stats", icon: "chart" },
];
const PLANS_VIEWS: readonly PlansView[] = ["all", "goals", "lists", "events", "review"];

// "Sun · Nov 8" over "Today"; a day further off is its own title ("Nov 12", with the year when it isn't this one).
const dayLabel = (date: string, today: string) => {
  const near = date === today ? "Today" : date === shiftDate(today, -1) ? "Yesterday" : date === shiftDate(today, 1) ? "Tomorrow" : null;
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  const day = new Date(date + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
  const name = DAY_NAMES[weekday(date)];
  return near ? { kicker: `${name} · ${day}`, title: near } : { kicker: name, title: day };
};

// Each screen has its own address, so a phone's Back goes to the screen before and a reload stays on the tab:
// Today is the bare path, then #calendar (#calendar/month, …/year), #plans (#plans/goals, …/lists, …/events, …/review), #stats,
// and #search and #settings over whichever tab is showing.
type Overlay = "search" | "settings";
type Screen = { overlay?: Overlay; tab?: Tab; cal?: CalendarView; plans?: PlansView };
const hashOf = (tab: Tab, cal: CalendarView, plans: PlansView) =>
  tab === "today" ? "" : tab === "calendar" ? (cal === "week" ? "#calendar" : `#calendar/${cal}`) : tab === "plans" ? (plans === "all" ? "#plans" : `#plans/${plans}`) : "#stats";
function screenOf(hash: string): Screen {
  const [a, b] = hash.replace(/^#/, "").split("/");
  if (a === "settings" || a === "search") return { overlay: a };
  if (a === "calendar") return { tab: "calendar", cal: b === "month" || b === "year" ? b : "week" };
  if (a === "plans") return { tab: "plans", plans: PLANS_VIEWS.find((v) => v === b) ?? "all" };
  if (a === "stats") return { tab: "stats" };
  return { tab: "today" };
}
const BACK_LABEL: Partial<Record<Tab, string>> = { calendar: "Calendar", plans: "Plans", stats: "Stats" };
// What a history entry of ours carries, beside Next's own fields: where the page was scrolled when it was left, and the
// tab a day was opened from (for the "‹ Calendar" link).
type EntryState = { y?: number; from?: Tab } | null;
const entry = (): EntryState => (typeof window.history.state === "object" ? window.history.state : null);

// The page's scroll position, read and set on the document (which every browser scrolls).
const scrollTop = () => document.documentElement.scrollTop;
const scrollTo = (y: number) => {
  document.documentElement.scrollTop = y;
};

// The Daily Planner (Bold focus): four tabs, a bar along the bottom on a phone and in the header on a laptop.
// Search and Settings open from the header, over whichever tab is showing.
export default function PlannerPage() {
  const day = useDay();
  const [tab, setTab] = useState<Tab>("today");
  const [calView, setCalView] = useState<CalendarView>("week");
  // The Calendar keeps its own week or month, so paging it doesn't move the day Today shows; null = the day shown.
  const [calDate, setCalDate] = useState<string | null>(null);
  const [plansView, setPlansView] = useState<PlansView>("all");
  const [linked, setLinked] = useState<{ list?: string; item?: string; archived?: boolean }>({});
  // The tab a day was opened from, for the link back to it on Today; null when Today was reached any other way.
  const [from, setFrom] = useState<Tab | null>(null);
  // Text another app shared to the planner (the manifest's share_target), put in Today's add box.
  const [shared, setShared] = useState<Shared>();
  // Search opens over whichever tab is showing; null when it's closed.
  const [search, setSearch] = useState<string | null>(null);
  // Settings opens over the tab too, with its own history entry (#settings) so a phone's Back closes it.
  const [settings, setSettings] = useState(false);
  const [theme, setTheme] = useTheme();
  // Counts the times Today was gone to, each of which opens it at now; null after Back, which restores the scroll instead.
  const [opened, setOpened] = useState<number | null>(1);
  // A phone's header drops to one line once the page is scrolled.
  const [slim, setSlim] = useState(false);
  const laptop = useLaptop();
  const [newTask, setNewTask] = useState<NewTaskStart | null>(null); // a laptop's New task window
  const [moment, setMoment] = useState<Moment | null>(null); // the plan or the end-of-day window, over today
  const [asking, setAsking] = useState(false); // "Why did this move?"
  // Where to scroll once the screen just moved to has rendered: the top for a new screen, the saved place after Back.
  const scrollAfter = useRef<number | null>(null);
  const [moved, setMoved] = useState(0);
  useDaypart();
  // Reminders and the focus alert run whichever tab is open.
  const reminders = useReminders(day.date === day.today ? day.todos : [], day.now, day.flash);
  useFocusAlert(day.focus);
  useSoundWhile(!!day.focus);
  const { date, setDate, today, reviewDue, message, setMessage, sync, syncStatus } = day;

  const show = (s: Screen) => {
    setSettings(s.overlay === "settings");
    setSearch((q) => (s.overlay === "search" ? (q ?? "") : null));
    if (s.tab) setTab(s.tab);
    if (s.cal) setCalView(s.cal);
    if (s.plans) setPlansView(s.plans);
  };
  const openAtNow = () => setOpened((n) => (n ?? 0) + 1);
  const goToday = () => {
    setDate(getTodayDate());
    openAtNow();
  };
  useEffect(() => {
    const onScroll = () => setSlim(scrollTop() > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const scrollSoon = (y: number) => {
    scrollAfter.current = y;
    setMoved((n) => n + 1);
  };
  useEffect(() => {
    if (scrollAfter.current === null) return;
    scrollTo(scrollAfter.current);
    scrollAfter.current = null;
  }, [moved, tab, plansView, calView, search, settings]);

  const overlayOpen = settings || search !== null;
  const here = hashOf(tab, calView, plansView);
  // Goes to a screen. A new history entry, so Back comes back here, unless `replace` or an overlay is open (the overlay's
  // entry becomes the new screen). Going from an overlay to the tab under it just closes the overlay.
  const go = (hash: string, opts: { replace?: boolean; from?: Tab; keepScroll?: boolean } = {}) => {
    if (overlayOpen && hash === here && !opts.from) return closeOverlay();
    const url = window.location.pathname + window.location.search + hash;
    const state = opts.from ? { from: opts.from } : null;
    if (opts.replace || overlayOpen) window.history.replaceState(state, "", url);
    else if (window.location.hash !== hash || opts.from) {
      window.history.replaceState({ ...entry(), y: scrollTop() }, "", window.location.href);
      window.history.pushState(state, "", url);
    }
    setFrom(opts.from ?? null);
    show(screenOf(hash));
    if (!opts.keepScroll) scrollSoon(0);
    openAtNow();
  };
  // Closes Search or Settings: Back, when they have their own entry, which also brings back the tab's scroll.
  const closeOverlay = () => {
    setOpened(null);
    show({}); // at once; Back's popstate then shows the same screen and its scroll
    const h = window.location.hash;
    if (h === "#settings" || h === "#search") window.history.back();
  };
  const openDay = (d: string, source?: Tab) => {
    setDate(d);
    go("", { from: source });
  };
  const openCalendar = (view: CalendarView, anchor: string | null) => {
    setCalDate(anchor);
    go(hashOf("calendar", view, plansView));
  };

  // A tapped notification: today, with the window it was about. "ended" has none: the strip at now asks.
  const act = (what: unknown) => {
    if (!CHECK_ACTS.some((a) => a === what)) return;
    setDate(getTodayDate());
    go("");
    setMoment(what === "night" ? "night" : what === "ended" ? null : "plan");
  };
  const latestAct = useRef(act);
  latestAct.current = act;
  useEffect(() => {
    const worker = navigator.serviceWorker; // missing without https
    if (!worker?.addEventListener) return;
    const onTold = (e: MessageEvent) => {
      // A notification's button changed something on the server; the sync's own event redraws the day.
      if (e.data?.plannerChanged) void syncPlanner([getTodayDate(), shiftDate(getTodayDate(), 1)], true);
      else latestAct.current(e.data?.plannerDo);
    };
    worker.addEventListener("message", onTold);
    return () => worker.removeEventListener("message", onTold);
  }, []);

  // Search and Goals link straight to a day (?date=) or a list item (?list=&item=), and the phone's Share menu
  // opens ?shared_title=&shared_text=&shared_url=. The parameters are cleared, so a later reload opens on the tab in the
  // address (Today without one). A reload with #search or #settings opens Today.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const list = q.get("list") ?? undefined;
    const item = q.get("item") ?? undefined;
    let hash = window.location.hash;
    if (screenOf(hash).overlay) hash = "";
    if (list || item) {
      setLinked({ list, item });
      hash = "#plans/lists";
    }
    const share = fromShare(q.get("shared_title"), q.get("shared_text"), q.get("shared_url"));
    const what = q.get("do");
    if (what === "night") setMoment("night");
    else if (what === "plan" || what === "replan") setMoment("plan");
    if (what) hash = "";
    if (share) setShared({ line: share, reading: sharedTextIn(q.get("shared_title"), q.get("shared_text")) });
    if ([...q.keys()].length || hash !== window.location.hash) window.history.replaceState(null, "", window.location.pathname + hash);
    show(screenOf(hash));
    setFrom(entry()?.from ?? null);
    const onPop = () => {
      setOpened(null);
      show(screenOf(window.location.hash));
      setFrom(entry()?.from ?? null);
      scrollSoon(entry()?.y ?? 0);
    };
    window.addEventListener("popstate", onPop);
    // The page puts the scroll back itself after Back, once the screen has rendered.
    const restoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.removeEventListener("popstate", onPop);
      window.history.scrollRestoration = restoration;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The keys' handler is set up once, so it reads this render's state and actions through a ref.
  const latest = useRef({ tab, calView, search, settings, date, go, closeOverlay, openCalendar, goToday });
  latest.current = { tab, calView, search, settings, date, go, closeOverlay, openCalendar, goToday };

  // ← → change the day (or the week, month or year in Calendar), T goes back to today (or this week), W, M and Y open the
  // week, month and year and, pressed again, go back to the day.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable], [role=dialog]"))) return;
      const { tab, calView, search, settings, date, go, closeOverlay, openCalendar, goToday } = latest.current;
      if (settings) {
        if (e.key === "Escape") closeOverlay();
        return;
      }
      if (search !== null) return;
      const step = (n: number) => {
        if (tab !== "calendar") return setDate((d) => d && shiftDate(d, n));
        setCalDate((d) => {
          const from = d ?? date;
          return from && (calView === "week" ? shiftDate(from, 7 * n) : shiftMonth(from, calView === "year" ? 12 * n : n));
        });
      };
      const open = (v: CalendarView) => {
        if (tab === "calendar" && calView === v) return go("");
        if (tab === "calendar") return go(hashOf("calendar", v, "all"), { replace: true, keepScroll: true });
        openCalendar(v, date);
      };
      if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "t") {
        if (tab === "calendar") setCalDate(getTodayDate());
        else goToday();
      } else if (e.key === "w") open("week");
      else if (e.key === "m") open("month");
      else if (e.key === "y") open("year");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setDate]);

  // On a phone, a sideways swipe across the date or the days strip goes to the next or previous day. A mouse drag doesn't.
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swipeProps = {
    onPointerDown: (e: ReactPointerEvent) => {
      swipe.current = e.pointerType === "mouse" ? null : { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: ReactPointerEvent) => {
      const s = swipe.current;
      swipe.current = null;
      if (!s) return;
      const dx = e.clientX - s.x;
      if (Math.abs(dx) >= 60 && Math.abs(dx) > 2 * Math.abs(e.clientY - s.y)) setDate((d) => d && shiftDate(d, dx < 0 ? 1 : -1));
    },
    onPointerCancel: () => {
      swipe.current = null;
    },
    style: { touchAction: "pan-y" as const },
  };

  // Tapping the tab that's open takes it back to its start: today, this week, all of Plans, the top of Stats.
  const again = (t: Tab) => {
    if (t === "today") goToday();
    if (t === "calendar") setCalDate(getTodayDate());
    if (t === "plans" && plansView !== "all") go("#plans", { replace: true });
    scrollSoon(0);
  };

  const label = date && today ? dayLabel(date, today) : null;
  const backTo = from && BACK_LABEL[from];
  const onDay = tab === "today" && !overlayOpen;
  // A phone's days strip already has today in it, three days either side.
  const inStrip = !!date && !!today && date >= shiftDate(today, -3) && date <= shiftDate(today, 3);
  const total = day.todos.length;
  const done = day.todos.filter((t) => t.completed).length;
  const iconButton = "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-xl lg:h-9 lg:w-9 lg:text-lg";
  const pressed = (on: boolean) => (on ? "bg-white text-ink" : "hover:bg-white/10");
  const tabButton = (t: (typeof TABS)[number], place: "bar" | "header") => {
    const current = tab === t.id && !overlayOpen;
    return (
      <button
        key={t.id}
        onClick={() => {
          if (current) return again(t.id);
          if (t.id === "calendar" && !(tab === "calendar" && overlayOpen)) setCalDate(date);
          go(hashOf(t.id, calView, plansView));
        }}
        aria-current={current ? "page" : undefined}
        className={`relative rounded-xl font-extrabold uppercase [font-stretch:110%] ${place === "bar" ? "flex flex-col items-center gap-0.5 px-1 pb-1.5 pt-2 text-[11px]" : "h-9 px-3 text-xs"} ${
          current ? (place === "bar" ? "bg-bf-s2 text-bf-ink" : "bg-[#2b2b31] text-white") : place === "bar" ? "text-bf-muted" : "text-white/60 hover:text-white"
        }`}
      >
        {place === "bar" && <Icon name={t.icon} className="text-lg" />}
        <span>{t.label}</span>
        {t.id === "plans" && reviewDue && <span aria-label="Weekly review is ready" className="absolute right-2 top-1 h-[7px] w-[7px] rounded-full bg-gold" />}
      </button>
    );
  };

  return (
    <main>
      <header className="sticky top-0 z-40 border-b border-[#232329] bg-ink text-white">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-1 px-1.5 lg:gap-2 lg:px-7">
          <AppSwitcher current="planner" compact />
          {onDay && label ? (
            <div data-testid="day-swipe" className="min-w-0 flex-1 select-none lg:min-w-44 lg:flex-none lg:pl-1" {...swipeProps}>
              <div className={`truncate font-bfm text-[11px] uppercase text-white/60 ${slim && !backTo ? "max-lg:hidden" : ""}`}>
                {backTo && (
                  <button onClick={() => window.history.back()} className="relative mr-2 font-bold text-gold before:absolute before:-inset-3">
                    ‹ {backTo}
                  </button>
                )}
                {label.kicker}
                {total > 0 && <span className="lg:hidden">{` · ${done}/${total} done`}</span>}
              </div>
              <div className="flex items-baseline gap-2.5">
                <h1 className={`truncate font-black uppercase leading-tight [font-stretch:125%] lg:text-xl lg:leading-tight ${slim || date !== today ? "text-[19px]" : "text-[22px]"}`}>{label.title}</h1>
                {slim && !backTo && total > 0 && <span className="shrink-0 font-bfm text-xs text-white/60 lg:hidden">{`${done}/${total} done`}</span>}
              </div>
            </div>
          ) : (
            <p className="min-w-0 flex-1 truncate text-[19px] font-black uppercase [font-stretch:125%] lg:pl-1 lg:text-xl">Planner</p>
          )}
          {onDay && (
            <>
              <button onClick={() => setDate((d) => d && shiftDate(d, -1))} aria-label="Previous day" className={`${iconButton} hover:bg-white/10 max-lg:hidden`}>
                <Icon name="chevronLeft" />
              </button>
              <button onClick={() => setDate((d) => d && shiftDate(d, 1))} aria-label="Next day" className={`${iconButton} hover:bg-white/10 max-lg:hidden`}>
                <Icon name="chevronRight" />
              </button>
              {date !== today && (
                <button onClick={goToday} aria-label="Go to today" className={`h-9 shrink-0 rounded-lg bg-white/10 px-2.5 text-[11px] font-extrabold uppercase lg:px-3 lg:text-xs ${inStrip ? "max-lg:hidden" : ""}`}>
                  Today
                </button>
              )}
              <span className="flex-1 max-lg:hidden" />
            </>
          )}
          {onDay && laptop && (
            <button onClick={() => setNewTask({})} className="mr-2 flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] bg-gold px-3.5 text-[13px] font-extrabold text-bf-ontag">
              <Icon name="plus" /> New task
            </button>
          )}
          <nav aria-label="Planner" className="mr-4 hidden gap-1 lg:flex">
            {TABS.map((t) => tabButton(t, "header"))}
          </nav>
          <button onClick={() => (search !== null ? closeOverlay() : go("#search"))} aria-label="Search the planner" aria-pressed={search !== null} className={`${iconButton} ${pressed(search !== null)}`}>
            <Icon name="search" />
          </button>
          <button onClick={() => (settings ? closeOverlay() : go("#settings"))} aria-label="Settings" aria-pressed={settings} className={`${iconButton} ${pressed(settings)}`}>
            <Icon name="sliders" />
          </button>
          <button
            onClick={sync}
            disabled={syncStatus === "syncing"}
            aria-label={syncStatus === "syncing" ? "Syncing" : syncStatus === "error" ? "Sync failed, try again" : syncStatus === "synced" ? "Synced" : "Sync now"}
            title="Sync with your other devices now"
            className={iconButton}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${syncStatus === "error" ? "bg-red-400" : syncStatus === "syncing" ? "animate-pulse bg-gold" : "bg-emerald-400"}`} />
          </button>
        </div>
      </header>
      {/* Scrolls away with the page, so the sticky header stays one line. From xl the left column has a calendar instead. */}
      {onDay && date && today && (
        <div className="bg-ink pb-2 text-white xl:hidden">
          <div className="mx-auto max-w-[1600px] px-1.5 lg:px-7" {...swipeProps}>
            <WeekStrip date={date} today={today} todos={day.todos} onPick={setDate} />
          </div>
        </div>
      )}

      {settings ? (
        <Settings day={day} reminders={reminders} onClose={closeOverlay} theme={theme} onTheme={setTheme} />
      ) : search !== null ? (
        <Search
          initialQuery={search}
          onClose={closeOverlay}
          onOpenDay={(d) => openDay(d)}
          onOpenGoals={(archived) => {
            setLinked({ archived });
            go("#plans/goals");
          }}
          onOpenItem={(list, item) => {
            setLinked({ list, item });
            go("#plans/lists");
          }}
        />
      ) : tab === "today" ? (
        <Today
          day={day}
          opened={opened}
          onMoment={setMoment}
          onWhy={() => setAsking(true)}
          shared={shared}
          reminders={reminders}
          onSearch={(q) => {
            go("#search");
            setSearch(q);
          }}
          onOpenEvents={() => go("#plans/events")}
          onNewTask={setNewTask}
        />
      ) : tab === "calendar" && date ? (
        <Calendar
          anchor={calDate ?? date}
          view={calView}
          now={day.now}
          onView={(v) => go(hashOf("calendar", v, plansView), { replace: true, keepScroll: true })}
          onAnchor={setCalDate}
          onOpenDay={(d) => openDay(d, "calendar")}
          flash={day.flash}
        />
      ) : tab === "plans" ? (
        <Plans
          view={plansView}
          onView={(v) => {
            setLinked({}); // a linked list item opens once
            day.refresh(); // a finished review clears the dot on the tab
            // The review is a screen of its own (Back leaves it); the sections are a switch on one screen.
            go(hashOf("plans", calView, v), v === "review" ? {} : { replace: true, keepScroll: plansView !== "review" });
          }}
          onOpenDay={(d) => openDay(d, "plans")}
          onOpenWeek={() => openCalendar("week", getTodayDate())}
          onMessage={day.flash}
          initialList={linked.list}
          initialItem={linked.item}
          initialArchived={linked.archived}
        />
      ) : (
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 pb-36 pt-3 lg:max-w-[1600px] lg:px-6 lg:pb-12">
          <h2 className="text-[26px] font-black uppercase [font-stretch:125%]">Stats</h2>
          <Stats onOpenReview={() => go("#plans/review")} onOpenToday={() => openDay(day.today ?? getTodayDate(), "stats")} onOpenGoals={() => go("#plans/goals")} />
        </div>
      )}

      {newTask && onDay && date && <NewTask date={date} start={newTask} onClose={() => setNewTask(null)} onAdded={() => day.refresh()} onMessage={day.flash} />}

      <nav aria-label="Planner tabs" className={`fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-[43] grid grid-cols-4 gap-1 rounded-[18px] bg-bf-s1 p-1.5 ring-1 ring-bf-s2 lg:hidden ${onDay ? "" : "shadow-lg"}`}>
        {TABS.map((t) => tabButton(t, "bar"))}
      </nav>

      {message && (
        <div role="status" className={`fixed ${onDay ? "bottom-[calc(9.25rem+env(safe-area-inset-bottom))]" : "bottom-[calc(5.5rem+env(safe-area-inset-bottom))]"} left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full bg-bf-ink px-4 py-2.5 text-sm font-bold text-bf-bg shadow-xl lg:bottom-6`}>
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
      {moment && date && date === today && day.now > 0 && (moment === "plan" ? <PlanWindow day={day} onClose={() => setMoment(null)} /> : moment === "week" ? <WeekWindow day={day} onClose={() => setMoment(null)} /> : <NightWindow day={day} onClose={() => setMoment(null)} />)}
      <WhyMoved day={day} open={asking} onOpen={setAsking} held={moment !== null} />
    </main>
  );
}
