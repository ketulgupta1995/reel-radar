"use client";

import { useMemo, useState } from "react";
import { loadDailyTasks, type DayLog, type Todo } from "@/lib/todos/todos";
import { loadGoals, tagColor, tagLabel, useLogItems, useWaterGoal } from "@/lib/todos/plannerSettings";
import { waterItem } from "@/lib/todos/plannerHabits";
import { nextYear, reviewYear, yearsWithData } from "@/lib/todos/yearReview";
import { fmtDuration, formatShortDate } from "./planner";
import { Card, TableToggle, Tiles } from "./StatsParts";

const plural = (n: number, one: string) => `${n.toLocaleString("en-IN")} ${one}${n === 1 ? "" : "s"}`;
const monthName = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString("en-US", { month: "short" });

// The year on one page: what got done, the habits that held, why things slid, and what to take into the next year.
export function YearSection({ days, logs, today, onOpenGoals }: { days: Record<string, Todo[]>; logs: Record<string, DayLog>; today: string; onOpenGoals: () => void }) {
  const items = useLogItems();
  const water = useWaterGoal();
  const years = useMemo(() => yearsWithData({ days, logs }, today), [days, logs, today]);
  const [picked, setPicked] = useState<string | null>(null);
  const year = picked ?? years[0];
  const r = useMemo(() => (year ? reviewYear(year, { days, logs, daily: loadDailyTasks(), items: [waterItem(water), ...items], goals: loadGoals() }, today) : null), [year, days, logs, items, water, today]);
  if (!r) return <p className="rounded-[16px] border-2 border-dashed border-bf-line p-10 text-center text-sm text-bf-muted">Nothing here yet. Your year fills in as you use the planner.</p>;
  const most = Math.max(1, ...r.months.map((m) => m.done));
  const next = nextYear(year, today);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-[26px] font-black [font-stretch:115%]">Your {year}</h2>
          <p className="font-bfm text-[11px] text-bf-muted">
            {formatShortDate(r.from)} – {formatShortDate(r.to)}
          </p>
        </div>
        {years.length > 1 && (
          <div role="group" aria-label="Year" className="flex rounded-[12px] bg-bf-s1 p-1 text-xs font-extrabold">
            {years.map((y) => (
              <button key={y} onClick={() => setPicked(y)} aria-pressed={y === year} className={`rounded-[9px] px-2.5 py-1.5 ${y === year ? "bg-bf-ink text-bf-bg" : "text-bf-muted"}`}>
                {y}
              </button>
            ))}
          </div>
        )}
      </div>
      <Tiles
        label="Year summary"
        tiles={[
          { label: "Tasks done", value: r.done.toLocaleString("en-IN"), sub: `of ${r.total.toLocaleString("en-IN")} planned` },
          { label: "Active days", value: String(r.activeDays), sub: "with something done" },
          { label: "Focused", value: r.focusedMinutes ? fmtDuration(r.focusedMinutes) : "0h", sub: "with the focus timer" },
          { label: "Best day", value: r.bestDay ? String(r.bestDay.done) : "–", sub: r.bestDay ? `done on ${formatShortDate(r.bestDay.date)}` : "nothing done yet" },
        ]}
      />
      <div className="grid gap-3 lg:grid-cols-2">
        <Card title="Month by month" sub="Tasks done">
          <div className="flex h-32 items-end gap-1.5">
            {r.months.map((m) => (
              <div key={m.month} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
                <span className="mb-1 font-bfm text-[11px] tabular-nums text-bf-muted">{m.done}</span>
                <div className="w-full max-w-[2.5rem] rounded-t bg-bf-ink" style={{ height: `${Math.max(1, Math.round((m.done / most) * 80))}px` }} />
                <span className="mt-1.5 font-bfm text-[10px] text-bf-muted">{monthName(m.month)}</span>
              </div>
            ))}
          </div>
          <TableToggle head={["Month", "Done"]} rows={r.months.map((m) => [monthName(m.month), m.done])} />
          {r.tags.length > 0 && (
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm font-bold">
              {r.tags.map((t) => (
                <span key={t.tag} className="inline-flex items-center gap-1.5">
                  <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: tagColor(t.tag) }} />
                  {tagLabel(t.tag)} <span className="font-bfm text-xs text-bf-muted">{t.done}</span>
                </span>
              ))}
            </p>
          )}
        </Card>
        <Card title="Best habits" sub="How often each target was met">
          {r.habits.length ? (
            <ol className="flex flex-col gap-2">
              {r.habits.slice(0, 5).map((h) => (
                <li key={h.item.id} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 break-words font-bold">{h.item.label}</span>
                  <span className="shrink-0 font-bfm text-xs tabular-nums text-bf-muted">
                    {h.rate}% · best run {plural(h.best.n, h.best.unit)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-bf-muted">Give a habit a target in Settings › Habits &amp; day log to see it here.</p>
          )}
        </Card>
        <Card title="Why things slid" sub={r.moved ? `Put off ${plural(r.moved, "time")}` : undefined}>
          {r.whys.length > 0 && (
            <ol className="flex flex-col gap-2">
              {r.whys.slice(0, 4).map((w) => (
                <li key={w.id} className="flex justify-between gap-3 text-sm">
                  <span className="font-bold">{w.label}</span>
                  <span className="font-bfm text-xs tabular-nums text-bf-muted">{plural(w.n, "time")}</span>
                </li>
              ))}
            </ol>
          )}
          {!r.whys.length && <p className="text-sm text-bf-muted">{r.moved ? "No reasons given yet." : "Nothing was put off."}</p>}
          {r.mostMoved && (
            <p className="mt-3 break-words text-sm text-bf-muted">
              Moved most: “{r.mostMoved.text}”, {plural(r.mostMoved.times, "time")}
              {r.mostMoved.done ? ", and done in the end" : ""}.
            </p>
          )}
        </Card>
        <Card title="Goals reached">
          {r.goals.length ? (
            <ul className="flex flex-col gap-1.5 text-sm font-bold">
              {r.goals.map((g) => (
                <li key={g.id} className="break-words">
                  {g.name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-bf-muted">None marked as reached.</p>
          )}
        </Card>
      </div>
      {(next || r.ideas.length > 0) && (
        <Card title={next ? `For ${next}` : "What it says"}>
          {r.ideas.length > 0 ? (
            <ul className="flex list-disc flex-col gap-2 pl-4 text-sm">
              {r.ideas.map((i) => (
                <li key={i} className="break-words">
                  {i}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-bf-muted">Not enough to go on yet. Answering “Why did this move?” helps most.</p>
          )}
          {next && (
            <button onClick={onOpenGoals} className="mt-3 rounded-[10px] bg-bf-ink px-3.5 py-2 text-[13px] font-extrabold text-bf-bg">
              Plan goals for {next}
            </button>
          )}
        </Card>
      )}
    </div>
  );
}
