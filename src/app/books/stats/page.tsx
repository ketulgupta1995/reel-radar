"use client";

import { useCallback, useEffect, useState } from "react";
import { ShelfBook, loadListening, loadShelf, syncBooks, useBooksSync } from "@/lib/booksDoc";
import { linkPlanner, plannerLinked } from "@/lib/booksPlanner";
import { ListeningStats, STREAK_MIN_SECONDS, listeningStats } from "@/lib/listeningStats";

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
  const most = Math.max(1, ...(stats?.days.map((d) => d.minutes) ?? []));

  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 pb-10 pt-3 lg:px-8 lg:pt-7">
      <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Listening</h1>

      {stats && (
        <>
          <section aria-label="Totals" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Today", plural(stats.today, "min")],
              ["Last 7 days", plural(stats.week, "min")],
              ["Streak", plural(stats.streak, "day")],
              ["All time", `${stats.total} h`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl bg-bf-s1 p-4">
                <p className={LABEL}>{label}</p>
                <p className="mt-1 text-2xl font-black">{value}</p>
              </div>
            ))}
          </section>
          <p className="text-xs text-bf-ink/55">
            A day counts toward the streak from {STREAK_MIN_SECONDS / 60} minutes. Longest streak: {plural(stats.best, "day")}.
          </p>

          <section className="space-y-3 rounded-2xl bg-bf-s1 p-4">
            <h2 className={LABEL}>Last 14 days</h2>
            <ol className="flex h-32 items-end gap-1" aria-label="Minutes per day">
              {stats.days.map((d) => (
                <li key={d.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <span className="sr-only">{`${d.date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${plural(d.minutes, "minute")}`}</span>
                  <span
                    aria-hidden
                    className={`w-full rounded-t ${d.minutes ? "bg-gold" : "bg-bf-s2"}`}
                    style={{ height: `${Math.max(4, (d.minutes / most) * 100)}%` }}
                  />
                  <span aria-hidden className="font-bfm text-[11px] text-bf-ink/45">
                    {d.date.toLocaleDateString(undefined, { weekday: "narrow" })}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      <section className="space-y-2 rounded-2xl bg-bf-s1 p-4">
        <h2 className={LABEL}>Books finished</h2>
        <p className="text-sm">
          {plural(thisYear, "book")} this year{finished.length > thisYear ? `, ${finished.length} in all` : ""}.
        </p>
        {finished.length > 0 && (
          <ul className="space-y-1 text-sm" aria-label="Finished books">
            {finished.map((b) => (
              <li key={b.entry.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate">{b.entry.title}</span>
                <span className="shrink-0 text-bf-ink/55">{dateLabel(b.finishedAt!)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2 rounded-2xl bg-bf-s1 p-4">
        <h2 className={LABEL}>Planner</h2>
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" checked={linked} disabled={busy} onChange={() => void toggle()} className="h-4 w-4 accent-gold" />
          Count listening in the Planner&apos;s day log (on this device)
        </label>
        <p className="text-xs text-bf-ink/55">
          Adds a Listening item (minutes) that fills itself in when you stop listening. Give it a target in the Planner to make it a habit.
        </p>
        {linkNote && (
          <p className="text-sm" aria-live="polite">
            {linkNote}
          </p>
        )}
      </section>
    </main>
  );
}
