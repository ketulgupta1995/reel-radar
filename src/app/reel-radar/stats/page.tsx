"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { MovieStats, Period, PersonRow, computeStats, yearsOf } from "@/lib/reel-radar/movieStats";
import { Format, Region } from "@/lib/reel-radar/taste";
import { Segment, chipClass } from "../ui";
import { useLaptop, useMovies } from "../movies";

// Stats: a slim look at what's been watched, by year or all time.

const fmt = (n: number) => n.toLocaleString("en-IN");

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-bf-s1 p-3.5">
      <div className="font-bfm text-[11px] tracking-widest text-bf-muted">{label}</div>
      <div className="mt-1 text-[28px] font-black leading-none tracking-tight lg:text-[34px]">{value}</div>
    </div>
  );
}

function Genres({ rows }: { rows: MovieStats["genres"] }) {
  const max = Math.max(1, ...rows.map((r) => Math.max(r.loved, r.disliked)));
  return (
    <section aria-label="Genres" className="rounded-2xl bg-bf-s1 p-4">
      <h2 className="text-sm font-extrabold">Loved vs didn&apos;t like, by genre</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-[13px] text-bf-muted">React to a few titles to see this.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.id} className="grid grid-cols-[1fr_96px_1fr] items-center gap-2 text-xs">
              <div className="flex justify-end">
                <div className="h-3 rounded-l bg-bf-late" style={{ width: `${(r.disliked / max) * 100}%` }} />
              </div>
              <div className="text-center font-bold">
                {r.name}
                <span className="sr-only">
                  : {r.loved} loved, {r.disliked} didn&apos;t like
                </span>
              </div>
              <div>
                <div className="h-3 rounded-r bg-gold" style={{ width: `${(r.loved / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 flex justify-between font-bfm text-[11px] text-bf-muted">
        <span>DIDN&apos;T LIKE</span>
        <span>LOVED</span>
      </div>
    </section>
  );
}

function People({ label, rows }: { label: string; rows: PersonRow[] }) {
  return (
    <section aria-label={label} className="rounded-2xl bg-bf-s1 p-4">
      <h2 className="text-sm font-extrabold">{label}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-[13px] text-bf-muted">Nobody shows up twice yet.</p>
      ) : (
        <ul className="mt-2 flex flex-col">
          {rows.map((p) => (
            <li key={p.id} className="flex items-center justify-between border-b border-bf-line py-2 text-[13px] last:border-0">
              <Link href={`/reel-radar/person/${p.id}`} className="font-bold hover:underline">
                {p.name}
              </Link>
              <span className="font-bfm text-xs text-bf-muted">{p.count} LOVED</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Stats() {
  const { state, today } = useMovies();
  const laptop = useLaptop();
  const year = today.slice(0, 4);
  const [period, setPeriod] = useState<Period | null>(null);
  const [format, setFormat] = useState<Format>("both");
  const [region, setRegion] = useState<Region>("all");
  const shown = period ?? year;
  const years = useMemo(() => {
    const ys = yearsOf(state.watched);
    return ys.includes(year) ? ys : [year, ...ys];
  }, [state.watched, year]);
  const s = useMemo(() => computeStats(state.watched, shown, format, region), [state.watched, shown, format, region]);

  const regionSplit = (
    <section aria-label="Indian vs global" className="rounded-2xl bg-bf-s1 p-4">
      <h2 className="text-sm font-extrabold">Indian vs global</h2>
      <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-bf-s2">
        <div className="bg-gold" style={{ width: `${s.indianPct}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-xs">
        <span>
          <b>{s.indianPct}%</b> Indian · {s.lovedIndianPct}% loved
        </span>
        <span>
          <b>{100 - s.indianPct}%</b> global · {s.lovedGlobalPct}% loved
        </span>
      </div>
    </section>
  );
  const genres = <Genres rows={s.genres} />;
  const directors = <People label="Directors you love" rows={s.directors} />;
  const actors = <People label="Actors you love" rows={s.actors} />;

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-3 px-4 pb-6 pt-3 lg:px-8 lg:pt-7">
      <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Stats</h1>
      <div className="flex gap-2 overflow-x-auto" role="group" aria-label="Period">
        {years.map((y) => (
          <button key={y} onClick={() => setPeriod(y)} aria-pressed={shown === y} className={chipClass(shown === y)}>
            {y}
          </button>
        ))}
        <button onClick={() => setPeriod("all")} aria-pressed={shown === "all"} className={chipClass(shown === "all")}>
          All time
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        <Segment label="Format" value={format} onPick={setFormat} options={[["both", "All"], ["movie", "Movies"], ["tv", "Series"]]} />
        <Segment label="Region" value={region} onPick={setRegion} options={[["all", "All"], ["in", "Indian"], ["global", "Global"]]} />
      </div>

      {s.persona && (
        <section aria-label="Persona" className="rounded-2xl bg-gold p-4 text-bf-ontag">
          <div className="font-bfm text-[11px] tracking-widest opacity-75">YOUR TASTE</div>
          <div className="mt-1 text-2xl font-black tracking-tight">{s.persona.name}</div>
          <p className="mt-1 text-[13px] font-semibold">{s.persona.line}</p>
        </section>
      )}

      <div className="grid grid-cols-3 gap-2">
        <Tile label="TITLES" value={fmt(s.count)} />
        <Tile label="HOURS" value={`~${fmt(s.hours)}`} />
        <Tile label="LOVED" value={`${s.lovedPct}%`} />
      </div>
      {shown === "all" && s.undated > 0 && (
        <p className="font-bfm text-[11px] text-bf-muted">{fmt(s.undated)} WITH NO WATCH DATE COUNT ONLY IN ALL TIME</p>
      )}

      {s.count === 0 ? (
        <p className="py-8 text-center text-sm text-bf-muted">Nothing watched {shown === "all" ? "yet" : `in ${shown}`}.</p>
      ) : laptop ? (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-3">
            {genres}
            {regionSplit}
          </div>
          <div className="flex flex-col gap-3">
            {directors}
            {actors}
          </div>
        </div>
      ) : (
        <>
          {genres}
          {regionSplit}
          {directors}
          {actors}
        </>
      )}
    </main>
  );
}
