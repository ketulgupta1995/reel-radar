"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { monthLabel, type GrowthRow, type GrowthTable as Table } from "@/lib/savingsMath";
import { inr } from "../shared";
import { Pct } from "./parts";

const CELL = "whitespace-nowrap border-t border-bf-line/40 px-2.5 py-2.5 text-right";
const STICKY = "sticky left-0 min-w-[6.5rem] bg-bf-s1 text-left";

/**
 * Months across, value plus ▲/▼ % in each cell. `expandable` lets a category open to show its
 * holdings (the full table); without it the rows are the categories only (the overview).
 */
export function GrowthTable({ table, expandable = false, stacked = false }: { table: Table; expandable?: boolean; stacked?: boolean }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setOpen((s) => (s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set(s).add(id)));
  const last = table.months.length - 1;

  const cells = (row: GrowthRow, bold = false, plain = false) =>
    row.cells.map((c) => (
      <td key={c.month} className={`${CELL} ${bold ? "font-bold" : ""} ${plain ? "text-xs text-bf-ink/75" : ""}`}>
        {inr(c.value)}
        {!plain && (
          <small className={`text-xs font-normal ${stacked ? "block" : "ml-1.5"}`}>
            <Pct change={c.change} />
          </small>
        )}
      </td>
    ));

  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={expandable ? "Growth by holding, scrolls sideways" : "Growth by category, scrolls sideways"}>
      <table className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr>
            <th scope="col" className={`${STICKY} px-2.5 py-2 text-[11px] font-medium text-bf-ink/60`}>
              {expandable ? "Holding" : "Category"}
            </th>
            {table.months.map((m, i) => (
              <th key={m} scope="col" className={`px-2.5 py-2 text-right text-[11px] font-medium ${i === last ? "text-gold" : "text-bf-ink/60"}`}>
                {monthLabel(m)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr data-row="total">
            <th scope="row" className={`${CELL} ${STICKY} font-bold`}>
              Total
            </th>
            {cells(table.total, true)}
          </tr>
          {table.groups.map((g) => {
            const isOpen = open.has(g.id);
            return (
              <Fragment key={g.id}>
                <tr data-row={g.id}>
                  <th scope="row" className={`${CELL} ${STICKY} font-normal`}>
                    {expandable ? (
                      <button onClick={() => toggle(g.id)} aria-expanded={isOpen} className="flex min-h-11 items-center gap-1.5 text-left">
                        <span aria-hidden className="text-bf-ink/60">
                          {isOpen ? "▾" : "▸"}
                        </span>
                        {g.name}
                      </button>
                    ) : (
                      <>
                        <span aria-hidden className="mr-2 inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: g.color }} />
                        {g.name}
                      </>
                    )}
                  </th>
                  {cells(g)}
                </tr>
                {expandable &&
                  isOpen &&
                  g.holdings.map((h) => (
                    <tr key={h.id} data-row={h.id}>
                      <th scope="row" className={`${CELL} ${STICKY} pl-6 text-xs font-normal text-bf-ink/75`}>
                        <Link href={`/money/savings/holding/${h.id}`} className="hover:text-gold">
                          {h.name}
                        </Link>
                      </th>
                      {cells(h, false, true)}
                    </tr>
                  ))}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
