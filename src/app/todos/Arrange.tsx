"use client";

import { moveBefore, moveBy, useListReorder } from "./useListReorder";

// A plain column of names to put in order: drag a row's handle (mouse, finger or pen), or focus it and
// press ↑ ↓. Used for lists and goals, whose tiles sit in a grid that can't be dragged through row by row.
export function Arrange({ label, rows, onOrder, onDone }: { label: string; rows: { id: string; name: string }[]; onOrder: (ids: string[]) => void; onDone: () => void }) {
  const ids = rows.map((r) => r.id);
  const reorder = useListReorder((id, before) => onOrder(moveBefore(ids, id, before)));
  return (
    <section aria-label={label} className="flex flex-col gap-2 rounded-[14px] bg-bf-s1 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="font-bfm text-[11px] text-bf-muted">Drag ⋮⋮ to move, or focus it and press ↑ ↓.</p>
        <button onClick={onDone} className="rounded-[10px] bg-bf-ink px-3 py-1.5 text-xs font-black uppercase text-bf-bg">
          Done
        </button>
      </div>
      <div ref={reorder.listRef}>
        <ul className="flex flex-col gap-1">
          {rows.flatMap((r) => {
            const lifted = reorder.drag?.id === r.id;
            const row = (
              <li
                key={r.id}
                data-reorder-id={r.id}
                style={lifted ? { transform: `translateY(${reorder.drag!.dy}px)` } : undefined}
                className={`flex items-center gap-2 rounded-[10px] bg-bf-s2 px-3 py-2 text-sm font-bold ${lifted ? "relative z-10 shadow-lg" : ""}`}
              >
                <span className="min-w-0 flex-1 break-words">{r.name}</span>
                <OrderHandle name={r.name} lifted={lifted} onStart={(e) => reorder.start(e, r.id)} onMoveBy={(by) => onOrder(moveBy(ids, r.id, by))} />
              </li>
            );
            return reorder.drag?.before === r.id ? [<DropLine key="drop" />, row] : [row];
          })}
          {reorder.drag && reorder.drag.before === null && <DropLine />}
        </ul>
      </div>
    </section>
  );
}

export const DropLine = () => <li aria-hidden data-testid="drop-line" className="-my-0.5 h-1 rounded-full bg-gold" />;

// The ⋮⋮ handle, the same as on a day's task rows.
export function OrderHandle({ name, lifted, onStart, onMoveBy }: { name: string; lifted: boolean; onStart: (e: React.PointerEvent) => void; onMoveBy: (by: number) => void }) {
  return (
    <button
      type="button"
      aria-label={`Drag to reorder ${name}`}
      title="Drag to reorder (or use ↑ ↓ on the keyboard)"
      onPointerDown={(e) => {
        e.stopPropagation();
        onStart(e);
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        onMoveBy(e.key === "ArrowUp" ? -1 : 1);
      }}
      className={`h-8 w-6 shrink-0 touch-none select-none text-bf-line ${lifted ? "cursor-grabbing" : "cursor-grab"}`}
    >
      ⋮⋮
    </button>
  );
}
