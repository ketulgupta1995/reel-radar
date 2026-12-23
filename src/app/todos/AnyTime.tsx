"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { Icon } from "./Icon";

const PULL = 40; // px the tray must be pulled to open or close

// The tasks without a time. On a phone, a bar that always stands above the tab bar; a tap or a pull up opens it into a tray
// over the dimmed timeline, and a pull down or a tap outside closes it. On a laptop, a panel at the top of the right column.
// The add box is always in the page (hidden while the tray is closed), so what's typed in it stays.
export function AnyTime({
  count,
  left,
  open,
  onOpen,
  onAdd,
  plan,
  tools,
  list,
  leftover,
  add,
}: {
  count: number;
  left: number; // tasks left from earlier, said on the bar when nothing else waits
  open: boolean;
  onOpen: (open: boolean) => void;
  onAdd: () => void; // the bar's +: opens the tray with the cursor in the add box
  plan: { can: boolean; open: boolean; toggle: () => void };
  tools: { open: boolean; toggle: () => void; panel: ReactNode };
  list: ReactNode;
  leftover: ReactNode;
  add: ReactNode;
}) {
  const [pulled, setPulled] = useState(0);
  const from = useRef<number | null>(null);
  const moved = useRef(false);
  const pull = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      moved.current = false;
      from.current = e.pointerType === "mouse" ? null : e.clientY;
    },
    onPointerMove: (e: ReactPointerEvent) => {
      if (from.current === null) return;
      const dy = e.clientY - from.current;
      if (Math.abs(dy) > 8) moved.current = true;
      setPulled(open ? Math.max(0, dy) : Math.max(-24, Math.min(0, dy)));
    },
    onPointerUp: (e: ReactPointerEvent) => {
      if (from.current === null) return;
      const dy = e.clientY - from.current;
      from.current = null;
      setPulled(0);
      if (open ? dy > PULL : dy < -PULL) onOpen(!open);
    },
    onPointerCancel: () => {
      from.current = null;
      setPulled(0);
    },
  };
  const title = count ? `Any time · ${count}` : open ? "Any time" : left ? `${left} left from earlier` : "Add a task";
  return (
    <>
      {open && <button aria-label="Close the tray" onClick={() => onOpen(false)} className="fixed inset-0 z-[41] bg-black/55 lg:hidden" />}
      <section
        aria-label="Any time"
        data-tray
        style={pulled ? { transform: `translateY(${pulled}px)` } : undefined}
        className={`bg-bf-s1 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-[42] max-lg:rounded-t-[22px] max-lg:border-t max-lg:border-bf-line max-lg:pb-[calc(5.1rem+env(safe-area-inset-bottom))] lg:rounded-2xl lg:px-3 lg:pb-3 lg:pt-1 ${open ? "bf-rise" : "max-lg:shadow-[0_-8px_24px_rgba(11,11,13,.14)]"} ${pulled ? "" : "transition-transform"}`}
      >
        <div data-testid="tray-handle" className="touch-none lg:touch-auto" {...pull}>
          <span aria-hidden className="mx-auto mt-1.5 block h-1 w-9 rounded bg-bf-line lg:hidden" />
          <div className={`flex min-h-11 items-center gap-2 py-0.5 pl-4 pr-2 lg:px-0 ${open ? "max-lg:pl-3" : ""}`}>
            <h2 className="min-w-0 flex-1 text-[15px] font-black uppercase [font-stretch:115%] lg:text-[13px]">
              <span className="max-lg:hidden">Any time{count ? ` · ${count}` : ""}</span>
              <button
                onClick={() => {
                  if (moved.current) return void (moved.current = false); // the tap that ends a pull
                  if (!open && !count && !left) onAdd();
                  else onOpen(!open);
                }}
                aria-expanded={open}
                className="flex min-h-11 w-full items-center gap-2 text-left uppercase lg:hidden"
              >
                {title}
                {(open || count > 0 || left > 0) && <Icon name={open ? "chevronDown" : "chevronUp"} className="text-lg text-bf-muted" />}
              </button>
            </h2>
            {plan.can && (
              <button onClick={plan.toggle} aria-expanded={plan.open} title="Place unscheduled tasks in your free time. You can change the plan before it's saved." className={`min-h-11 px-0.5 text-sm font-extrabold underline underline-offset-4 lg:text-[13px] ${open ? "" : "max-lg:hidden"}`}>
                Auto-plan
              </button>
            )}
            <button onClick={tools.toggle} aria-expanded={tools.open} aria-label="Day tools" title="Hours view, filter, templates and reminders" className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl text-xl ${tools.open ? "bg-bf-ink text-bf-bg" : ""} ${open ? "" : "max-lg:hidden"}`}>
              <Icon name="more" />
            </button>
            {!open && (
              <button onClick={onAdd} aria-label="New task" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-bf-ink text-xl text-bf-bg lg:hidden">
                <Icon name="plus" />
              </button>
            )}
          </div>
        </div>
        <div className={`flex-col gap-2 max-lg:px-3 lg:flex ${open ? "flex" : "hidden"}`}>
          <div className="flex max-h-[46vh] flex-col gap-2 overflow-y-auto overscroll-contain empty:hidden lg:max-h-none lg:overflow-visible">
            {tools.panel}
            {list}
            {leftover}
          </div>
          {add}
        </div>
      </section>
    </>
  );
}
