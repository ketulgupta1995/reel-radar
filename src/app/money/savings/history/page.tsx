"use client";

import { useEffect, useState } from "react";
import { savingAccounts, type MoneyData } from "@/lib/money/moneyNow";
import { editSnapshots, type Holding, type Snapshot } from "@/lib/money/savings";
import { categoryOf, holdingValue, monthOf, shareTotal, shiftMonth, withFdValues } from "@/lib/money/savingsMath";
import { MoneyShell } from "../../shared";
import { Btn, Card, Muted } from "../../ui";
import { useLaptop, useMoney } from "../../useMoney";
import { monthName, monthShort, monthYear, rs } from "../../format";
import { formatAmount, parseAmount } from "../amount";
import { Amount, BOX, Fixed, Total } from "../boxes";
import { plus } from "../parts";

type Column = { id: string; name: string; holdings: Holding[] };
type Cell = { own: boolean; value: number; fixed: boolean };
const counts = (h: Holding, m: string) => !h.archivedMonth || m <= h.archivedMonth;

// Fill in or correct any month. A column is a kind of saving (a typed total is shared between its accounts as they stood)
// or, with "Show each", one account. An empty box uses the month before; an FD's is worked out.
export default function PastMonthsPage() {
  const { data, reload } = useMoney();
  const laptop = useLaptop();
  const [each, setEach] = useState(false);
  const [typed, setTyped] = useState<Record<string, string>>({}); // `${column}|${month}` -> what the box says now
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [picked, setPicked] = useState("");
  const [rows, setRows] = useState(0);
  useEffect(() => {
    const m = new URLSearchParams(window.location.search).get("month");
    if (m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m)) setPicked(m);
    if (new URLSearchParams(window.location.search).get("each")) setEach(true);
  }, []);
  if (!data) return <MoneyShell active="future" />;

  const now = monthOf(data.today);
  const month = picked && picked <= now ? picked : now;
  const grid = gridOf(data, each, typed);
  const changes = grid.changed.length;
  const change = (key: string, text: string) => {
    setTyped({ ...typed, [key]: text });
    setError("");
    setSaved("");
  };
  const save = () => {
    const wrong = grid.changed.find((k) => grid.cellsOf(k) === null);
    if (wrong) {
      const [id, m] = wrong.split("|");
      return setError(`${grid.columns.find((c) => c.id === id)!.name}, ${monthYear(m)}: type an amount like 3,21,560, or leave it empty.`);
    }
    editSnapshots(grid.changed.flatMap((k) => grid.cellsOf(k)!));
    setTyped({});
    setSaved(`Saved ${changes} change${changes === 1 ? "" : "s"}.`);
    reload();
  };
  const cancel = () => {
    setTyped({});
    setError("");
  };
  const toggle = <Btn wide={!laptop} disabled={changes > 0} onClick={() => setEach(!each)}>{each ? "Show one total for each kind" : "Show each fund and account"}</Btn>;
  const status = (
    <>
      {error && <p role="alert" className="text-sm text-bf-late">{error}</p>}
      {saved && <p role="status" className="text-sm text-emerald-300">{saved}</p>}
    </>
  );
  const box = (c: Column, m: string) => {
    const key = `${c.id}|${m}`;
    const cell = grid.cell(c, m);
    const changed = grid.changed.includes(key);
    return { key, cell, changed, bad: changed && grid.cellsOf(key) === null, text: typed[key] ?? (cell.own ? formatAmount(cell.value) : ""), hint: cell.value ? formatAmount(cell.value) : "" };
  };
  const back = { href: "/money/savings", label: "Money" };
  if (!grid.columns.length) return <MoneyShell active="future" title="Past months" back={back}><Card label="Nothing to fill in"><Muted>Add an account first, then fill in what it was worth in earlier months.</Muted><Btn href="/money/accounts">Open Accounts</Btn></Card></MoneyShell>;

  if (laptop) {
    const shown = rows || Math.max(8, Number(now.slice(5)));
    const months = Array.from({ length: shown }, (_, i) => shiftMonth(now, -i));
    const oldest = months.at(-1)!;
    const more = Number(oldest.slice(5)) - 1 || 12; // the rest of that year, else the whole year before
    const cell = "border-t border-bf-line/60 px-2 py-1.5";
    return (
      <MoneyShell active="future" title="Past months" kicker="Fill in or correct any month" back={back} right={<><Btn onClick={cancel} disabled={!changes}>Cancel</Btn><Btn look="main" onClick={save} disabled={!changes}>{changes ? `Save ${changes} change${changes === 1 ? "" : "s"}` : "Save"}</Btn></>}>
        {status}
        <Card label="Past months">
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-bf-muted">
            <span className="flex items-center gap-2"><i aria-hidden className="h-4 w-6 rounded border border-gold bg-bf-s2" />Changed, not saved yet</span>
            <span className="flex items-center gap-2"><i aria-hidden className="h-4 w-6 rounded border border-dashed border-bf-muted" />Not typed in, so it uses the month before</span>
            <span>Fixed deposits are worked out for you.</span>
          </div>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Past months, scrolls sideways">
            <table className="w-full text-[15px] tabular-nums">
              <thead className="text-[13px] text-bf-muted">
                <tr><th scope="col" className="sticky left-0 bg-bf-s1 px-2 pb-2 text-left font-semibold">Month</th>{grid.columns.map((c) => <th key={c.id} scope="col" className="min-w-[8rem] px-2 pb-2 text-right font-semibold">{c.name}</th>)}<th scope="col" className="px-2 pb-2 text-right font-semibold">Total</th><th scope="col" className="px-2 pb-2 text-right font-semibold">Change</th></tr>
              </thead>
              <tbody>
                {months.map((m) => {
                  const d = grid.total(m) - grid.total(shiftMonth(m, -1));
                  return (
                    <tr key={m} data-month={m}>
                      <th scope="row" className={`${cell} sticky left-0 whitespace-nowrap bg-bf-s1 text-left font-bold`}>{monthShort(m)} {m.slice(0, 4)}</th>
                      {grid.columns.map((c) => {
                        const b = box(c, m);
                        if (!c.holdings.some((h) => counts(h, m))) return <td key={c.id} className={`${cell} text-right text-[13px] text-bf-muted`}>archived</td>;
                        if (b.cell.fixed) return <td key={c.id} className={`${cell} text-right font-semibold text-bf-muted`}>{b.cell.value ? rs(b.cell.value) : "–"}</td>;
                        return (
                          <td key={c.id} className={cell}>
                            <input aria-label={`${c.name}, ${monthYear(m)}`} aria-invalid={b.bad} inputMode="decimal" value={b.text} placeholder={b.hint} onChange={(e) => change(b.key, e.target.value)} className={`${BOX} ${b.bad ? "border-bf-late" : b.changed ? "border-gold" : b.cell.own ? "border-bf-line/60" : "border-dashed border-bf-muted !bg-transparent"}`} />
                          </td>
                        );
                      })}
                      <td data-testid={`total-${m}`} className={`${cell} whitespace-nowrap text-right font-extrabold`}>{rs(grid.total(m))}</td>
                      <td className={`${cell} whitespace-nowrap text-right font-bold ${d < 0 ? "text-bf-late" : d > 0 ? "text-emerald-300" : "text-bf-muted"}`}>{Math.abs(d) >= 1 ? plus(d) : "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-2">
            {toggle}
            <Btn onClick={() => setRows(shown + more)}>{more === 12 ? `Add months before ${oldest.slice(0, 4)}` : `Show January to ${monthName(shiftMonth(oldest, -1))}`}</Btn>
          </div>
          {!each && <Muted>A total you type is shared between that kind’s accounts in proportion to what each held.</Muted>}
        </Card>
        <Muted>Looking for old payments? Import that month’s ICICI, Google Pay or Paytm statement and it fills in the spending side.</Muted>
      </MoneyShell>
    );
  }

  const year = month.slice(0, 4);
  const late = Number(month.slice(5)) > 6;
  const go = (m: string) => setPicked(m > now ? now : m);
  const prev = shiftMonth(month, -1);
  const half = Array.from({ length: 6 }, (_, i) => `${year}-${String(i + (late ? 7 : 1)).padStart(2, "0")}`);
  const other = `${year}-${late ? "06" : "07"}`;
  return (
    <MoneyShell active="future" title="Past months" back={back} wide={false}>
      <div className="flex items-center justify-between gap-2">
        <Btn label={`Go to ${Number(year) - 1}`} onClick={() => go(`${Number(year) - 1}-12`)}>‹ {Number(year) - 1}</Btn>
        <b>{year}</b>
        <span className="flex gap-2">
          <Btn disabled={other > now} onClick={() => go(other)}>{late ? "Jan to Jun" : "Jul to Dec"}</Btn>
          {year < now.slice(0, 4) && <Btn label={`Go to ${Number(year) + 1}`} onClick={() => go(`${Number(year) + 1}-01`)}>{Number(year) + 1} ›</Btn>}
        </span>
      </div>
      <div role="group" aria-label="Month" className="grid grid-cols-6 gap-1.5">
        {half.map((m) => <button key={m} type="button" aria-pressed={m === month} aria-label={monthYear(m)} disabled={m > now} onClick={() => go(m)} className={`min-h-[44px] rounded-2xl text-sm font-extrabold disabled:opacity-35 ${m === month ? "bg-gold text-bf-ontag" : "bg-bf-s1 text-bf-ink"}`}>{monthShort(m)}</button>)}
      </div>
      <Card title={monthYear(month)} right={changes > 0 && <span className="text-[13px] text-gold">{changes} change{changes === 1 ? "" : "s"}</span>}>
        {grid.columns.filter((c) => c.holdings.some((h) => counts(h, month))).map((c) => {
          const b = box(c, month);
          return b.cell.fixed ? <Fixed key={c.id} name={c.name} sub="Worked out for you" value={rs(b.cell.value)} /> : <Amount key={c.id} name={c.name} sub={`${monthName(prev)} ${rs(grid.cell(c, prev).value)}`} value={b.text} placeholder={b.hint} changed={b.changed} bad={b.bad} onChange={(v) => change(b.key, v)} />;
        })}
        <Total value={grid.total(month)} change={grid.total(month) - grid.total(prev)} on={monthName(prev)} />
        {toggle}
      </Card>
      <Muted>{each ? "" : "A total you type is shared between that kind’s accounts in proportion to what each held. "}Leave a box empty and it uses the month before. For old payments, import that month’s statement instead.</Muted>
      {status}
      <Btn look="main" wide disabled={!changes} onClick={save}>{grid.changed.some((k) => !k.endsWith(month)) ? `Save ${changes} changes` : `Save ${monthName(month)}`}</Btn>
    </MoneyShell>
  );
}

// The columns, what each box holds with the unsaved typing applied, and which boxes changed.
function gridOf(data: MoneyData, each: boolean, typed: Record<string, string>) {
  const { categories, snapshots } = data.savings;
  const accounts = savingAccounts(data);
  const worth = (c: { holdings: Holding[] }) => c.holdings.reduce((n, h) => n + holdingValue(h, monthOf(data.today), snapshots), 0);
  const kinds = categories.map((c) => ({ id: c.id, name: c.name, holdings: accounts.filter((h) => categoryOf(h, categories) === c.id) })).filter((c) => c.holdings.length).sort((a, b) => worth(b) - worth(a)); // the largest first
  const columns: Column[] = each ? kinds.flatMap((c) => c.holdings.map((h) => ({ id: h.id, name: h.name, holdings: [h] }))) : kinds;
  const own = new Map(snapshots.filter((s) => s.updatedAt > 0).map((s) => [s.id, s]));
  // An FD is worked out, so it has a box only when you look at each account and typed its value once.
  const boxed = (c: Column, m: string) => c.holdings.filter((h) => counts(h, m) && (!h.fd || (each && own.has(`${h.id}:${m}`))));
  const at = (list: Holding[], m: string, from: Snapshot[]) => list.reduce((n, h) => n + holdingValue(h, m, from), 0);

  const cellsOf = (key: string): { holdingId: string; month: string; value: number | null }[] | null => {
    const [id, m] = key.split("|");
    const c = columns.find((x) => x.id === id);
    if (!c) return [];
    const list = boxed(c, m);
    const text = typed[key];
    if (!text.trim()) return list.filter((h) => own.has(`${h.id}:${m}`)).map((h) => ({ holdingId: h.id, month: m, value: null }));
    const total = parseAmount(text);
    const rest = total === null ? -1 : total - at(c.holdings.filter((h) => counts(h, m) && !list.includes(h)), m, snapshots);
    if (rest < 0) return null;
    const parts = shareTotal(rest, list.map((h) => holdingValue(h, m, snapshots)));
    return list.map((h, i) => ({ holdingId: h.id, month: m, value: parts[i] }));
  };
  const isOwn = (c: Column, m: string) => boxed(c, m).some((h) => own.has(`${h.id}:${m}`));
  const changed = Object.keys(typed).filter((key) => {
    const [id, m] = key.split("|");
    const c = columns.find((x) => x.id === id);
    if (!c) return false;
    const was = isOwn(c, m) ? formatAmount(at(c.holdings, m, snapshots)) : "";
    const n = parseAmount(typed[key]);
    return n === null || !was ? typed[key].trim() !== was : formatAmount(n) !== was;
  });
  const edits = changed.flatMap((k) => cellsOf(k) ?? []);
  const touched = new Set(edits.map((e) => `${e.holdingId}:${e.month}`));
  const kept = [...snapshots.filter((s) => !touched.has(s.id)), ...edits.flatMap((e) => (e.value === null ? [] : [{ id: `${e.holdingId}:${e.month}`, holdingId: e.holdingId, month: e.month, value: e.value, updatedAt: 1 }]))];
  const pending = withFdValues(accounts, kept, data.today);
  return {
    columns,
    changed,
    cellsOf,
    cell: (c: Column, m: string): Cell => ({ own: isOwn(c, m), value: at(c.holdings, m, pending), fixed: !boxed(c, m).length }),
    total: (m: string) => at(accounts, m, pending),
  };
}
