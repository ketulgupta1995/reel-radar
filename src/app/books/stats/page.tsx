"use client";

import { useCallback, useEffect, useState } from "react";
import { ShelfBook, loadListening, loadShelf, syncBooks, useBooksSync } from "@/lib/books/booksDoc";
import { linkPlanner, plannerLinked } from "@/lib/books/booksPlanner";
import { ListeningStats, STREAK_MIN_SECONDS, listeningStats } from "@/lib/books/listeningStats";
import { coverOf } from "@/lib/books/bookCovers";
import { BookCover } from "../BookCover";

const LABEL = "font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-ink/45";
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const dateLabel = (ms: number) => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

// How much you listen: today, the week, a streak, the last two weeks, and the books you finished. The
// numbers come from the synced books doc, so every device's listening counts.
export default function BooksStatsPage() {
  const [stats, setStats] = useState<ListeningStats | null>(null);
  const [finished, setFinished] = useState<ShelfBook[]>([]);
  const [linked, setLinked] = useState(false);
  const [linkNote, setLinkNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [covers, setCovers] = useState<Record<string, string>>({}); // blob URLs of covers read on this device
  useEffect(() => {
    let live = true;
    const urls: string[] = [];
    for (const b of finished) {
      void coverOf(b.entry.id).then((blob) => {
        if (!blob || !live) return;
        const url = URL.createObjectURL(blob);
        urls.push(url);
        setCovers((c) => ({ ...c, [b.entry.id]: url }));
      });
    }
    return () => {
      live = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [finished]);

  const refresh = useCallback(() => {
    setStats(listeningStats(loadListening(), new Date()));
    setFinished(loadShelf().finished);
  }, []);

  // Read after mount, so the first render matches the prerendered page; then pick up other devices.
  useEffect(() => {
    refresh();
    setLinked(plannerLinked());
    void syncBooks().then(refresh);
  }, [refresh]);
  useBooksSync(refresh);

  async function toggle() {
    setBusy(true);
    const problem = await linkPlanner(!linked);
    if (problem) setLinkNote(problem);
    else {
      setLinked(!linked);
      setLinkNote(linked ? "Not counted in the Planner any more. Its Listening item and history stay there." : "Your listening minutes now appear in the Planner's day log as Listening.");
    }
    setBusy(false);
  }

  const year = new Date().getFullYear();
  const thisYear = finished.filter((b) => new Date(b.finishedAt!).getFullYear() === year).length;
  const streakMin = STREAK_MIN_SECONDS / 60;
  const most = Math.max(streakMin, ...(stats?.days.map((d) => d.minutes) ?? []));

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 pb-10 pt-3 lg:px-8 lg:pt-7">
      <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Listening</h1>

      {stats && (
        <>
          <section aria-label="Totals" className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {[
                ["Today", plural(stats.today, "min")],
                ["Streak", plural(stats.streak, "day")],
              ].map(([label, value]) => (
                <div key={label} className="rounded-2xl bg-bf-s1 p-4">
                  <p className={LABEL}>{label}</p>
                  <p className="mt-1 text-[34px] font-black leading-none tracking-tight">{value}</p>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                ["Last 7 days", plural(stats.week, "min")],
                ["All time", `${stats.total} h`],
              ].map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-2 rounded-xl bg-bf-s1 px-4 py-3">
                  <p className={LABEL}>{label}</p>
                  <p className="text-base font-black">{value}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-2xl bg-bf-s1 p-4">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className={LABEL}>Last 14 days</h2>
              <span className="text-xs text-bf-ink/55">Longest streak: {plural(stats.best, "day")}</span>
            </div>
            <div className="relative">
              {/* The streak line: a day counts from STREAK_MIN_SECONDS. */}
              <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-32">
                <div className="absolute inset-x-0 border-t border-dashed border-gold/50" style={{ bottom: `${(streakMin / most) * 100}%` }}>
                  <span className="absolute -top-4 right-0 font-bfm text-[11px] text-gold/80">{streakMin} min</span>
                </div>
              </div>
              <ol className="flex h-32 items-end gap-1" aria-label="Minutes per day">
                {stats.days.map((d) => (
                  <li key={d.key} className="flex h-full flex-1 flex-col items-center justify-end">
                    <span className="sr-only">{`${d.date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${plural(d.minutes, "minute")}`}</span>
                    <span
                      aria-hidden
                      className={`w-full rounded-t ${d.minutes >= streakMin ? "bg-gold" : d.minutes ? "bg-gold/45" : "bg-bf-s2"}`}
                      style={{ height: `${Math.max(4, (d.minutes / most) * 100)}%` }}
                    />
                  </li>
                ))}
              </ol>
              <ol aria-hidden className="mt-1 flex gap-1">
                {stats.days.map((d) => (
                  <li key={d.key} className="flex-1 text-center font-bfm text-[11px] text-bf-ink/45">
                    {d.date.toLocaleDateString(undefined, { weekday: "narrow" })}
                  </li>
                ))}
              </ol>
            </div>
            <p className="text-xs text-bf-ink/55">A day counts toward the streak from {streakMin} minutes.</p>
          </section>
        </>
      )}

      <section className="space-y-3 rounded-2xl bg-bf-s1 p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className={LABEL}>Books finished</h2>
          <span className="text-sm">
            {plural(thisYear, "book")} this year{finished.length > thisYear ? `, ${finished.length} in all` : ""}.
          </span>
        </div>
        {finished.length > 0 && (
          <ul className="grid grid-cols-4 gap-3 sm:grid-cols-6" aria-label="Finished books">
            {finished.map((b) => (
              <li key={b.entry.id} className="min-w-0">
                <BookCover title={b.entry.title} src={covers[b.entry.id]} />
                <span className="mt-1 block truncate text-xs font-semibold">{b.entry.title}</span>
                <span className="block font-bfm text-[11px] text-bf-ink/55">{dateLabel(b.finishedAt!)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Planner" className="space-y-2 rounded-2xl bg-bf-s1 p-4">
        <label className="flex min-h-11 items-center gap-3">
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-extrabold">Count listening in the Planner&apos;s day log (on this device)</span>
            <span className="block text-xs text-bf-ink/55">A Listening item (minutes) fills itself in when you stop. Give it a target there to make it a habit.</span>
          </span>
          <input type="checkbox" checked={linked} disabled={busy} onChange={() => void toggle()} className="h-5 w-5 shrink-0 accent-gold" />
        </label>
        {linkNote && (
          <p className="text-sm" aria-live="polite">
            {linkNote}
          </p>
        )}
      </section>
    </main>
  );
}
