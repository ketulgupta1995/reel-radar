"use client";

import { useEffect, useState } from "react";
import { logout } from "@/components/LogoutButton";
import { exportPlanner, importPlanner } from "@/lib/todos/plannerBackup";
import { SOUNDS, saveFocusSound, useFocusSound } from "@/lib/todos/focusSound";
import { DEFAULT_CHECKS, REMINDER_LEADS, validChecks } from "@/lib/todos/reminders";
import { BIN_DAYS, loadBin, restoreFromBin, syncBin, type BinItem } from "@/lib/todos/todos";
import {
  MAX_LOG_ITEMS,
  MAX_TAGS,
  addLogItem,
  addTag,
  moveLogItem,
  removeLogItem,
  removeTag,
  renameLogItem,
  renameTag,
  setLogRemind,
  setLogTarget,
  setLogItemKind,
  setWaterGoal,
  WATER_ID,
  useLogItems,
  useTags,
  useWaterGoal,
  useWaterRemindAt,
  type LogItemDef,
  type LogTarget,
  type TagDef,
} from "@/lib/todos/plannerSettings";
import { WEEK_ORDER, dayList, targetLabel } from "@/lib/todos/plannerHabits";
import { fmtTime, formatDate, fromInputTime, toInputTime } from "./planner";
import { Templates, type Reminders } from "./Tools";
import type { ThemeChoice } from "./theme";
import type { Day } from "./useDay";
import { CalendarLink } from "./CalendarLink";
import { GoogleConnect } from "./GoogleConnect";

export type SettingsView = "appearance" | "log" | "tags" | "templates" | "reminders" | "focus" | "calendar" | "sync" | "backup" | "bin";

type Screen = { id: SettingsView; title: string; sub: string };
const GROUPS: { title: string | null; screens: Screen[] }[] = [
  { title: null, screens: [{ id: "appearance", title: "Appearance", sub: "System, light or dark" }] },
  {
    title: "Your day",
    screens: [
      { id: "log", title: "Habits & day log", sub: "The ticks and counts on Today, with targets and reminder times" },
      { id: "tags", title: "Tags", sub: "Names, up to 8" },
      { id: "templates", title: "Day templates", sub: "Save a day's layout, add it to another" },
      { id: "reminders", title: "Reminders", sub: "Before each block, for habits, and when the planner asks" },
      { id: "focus", title: "Focus sounds", sub: "Rain or white noise while you focus" },
      { id: "calendar", title: "Google Calendar", sub: "Your events on the timeline, read only" },
    ],
  },
  {
    title: "Your data",
    screens: [
      { id: "sync", title: "Sync", sub: "Your other devices" },
      { id: "backup", title: "Backup", sub: "Export or import a file" },
      { id: "bin", title: "Bin", sub: `Deleted tasks, kept ${BIN_DAYS} days` },
    ],
  },
];
const SCREENS = GROUPS.flatMap((g) => g.screens);

const FIELD = "min-w-0 rounded-lg bg-bf-s2 px-2.5 py-1.5 text-sm font-semibold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";
const PRIMARY = "shrink-0 rounded-[10px] bg-bf-ink px-3.5 py-2 text-xs font-black uppercase text-bf-bg disabled:opacity-40";
const PANEL = "rounded-[16px] bg-bf-s1 p-3.5";
const NOTE = "mt-2.5 font-bfm text-[11px] text-bf-muted";

const SYNC_TEXT = { idle: "Up to date when this tab opens or comes back into view", syncing: "Syncing…", synced: "Synced", error: "Couldn't reach the server. Changes stay on this device until the next sync." };

// Settings, opened from the header's gear on every tab. On a phone it's a full screen: a menu, each item its own
// screen, with ‹ to go back. From lg the menu stays on the left and the chosen screen shows beside it.
export function Settings({ day, reminders, onClose, theme, onTheme }: { day: Day; reminders: Reminders; onClose: () => void; theme: ThemeChoice; onTheme: (t: ThemeChoice) => void }) {
  const [view, setView] = useState<SettingsView | null>(null);
  const screen = SCREENS.find((s) => s.id === (view ?? "appearance"))!;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 pb-36 pt-3 lg:px-6 lg:pb-12">
      <div className="flex items-center gap-3">
        <button onClick={view ? () => setView(null) : onClose} className="self-start font-bfm text-xs text-bf-muted lg:hidden">
          {view ? "‹ Settings" : "‹ Back"}
        </button>
        <h2 className={`text-[26px] font-black uppercase [font-stretch:125%] ${view ? "max-lg:hidden" : ""}`}>Settings</h2>
      </div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:gap-6">
        <nav aria-label="Settings screens" className={`flex flex-col gap-3 lg:w-64 lg:shrink-0 ${view ? "max-lg:hidden" : ""}`}>
          {GROUPS.map((g) => (
            <section key={g.title ?? "top"} aria-label={g.title ?? undefined} className="flex flex-col gap-1.5">
              {g.title && <h3 className="px-1 font-bfm text-[11px] font-bold uppercase text-bf-muted">{g.title}</h3>}
              <ul className="flex flex-col gap-1.5">
                {g.screens.map((s) => (
                  <li key={s.id}>
                    <button onClick={() => setView(s.id)} aria-current={screen.id === s.id ? "true" : undefined} className={`flex w-full items-center gap-3 rounded-[14px] px-3.5 py-3 text-left ${screen.id === s.id ? "bg-bf-s1 lg:ring-2 lg:ring-bf-ink" : "bg-bf-s1"}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[15px] font-extrabold">{s.title}</span>
                        <span className="block font-bfm text-[11px] text-bf-muted">{s.id === "sync" ? SYNC_TEXT[day.syncStatus] : s.sub}</span>
                      </span>
                      {s.id === "sync" && <SyncDot status={day.syncStatus} />}
                      {s.id === "reminders" && <span className="font-bfm text-[11px] font-bold">{reminders.lead === null ? "Off" : leadLabel(reminders.lead)}</span>}
                      <span aria-hidden className="text-bf-muted">
                        ›
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {/* The site-wide Log out button is hidden here on a phone, behind the tab bar. */}
          <button onClick={logout} className="flex w-full items-center rounded-[14px] bg-bf-s1 px-3.5 py-3 text-left text-[15px] font-extrabold text-bf-late lg:hidden">
            Log out
          </button>
        </nav>
        <div className={`flex min-w-0 flex-1 flex-col gap-3 lg:max-w-2xl ${view ? "" : "max-lg:hidden"}`}>
          <h2 className="text-[26px] font-black uppercase [font-stretch:125%] lg:text-[20px]">{screen.title}</h2>
          {screen.id === "appearance" && <Appearance theme={theme} onTheme={onTheme} />}
          {screen.id === "log" && <LogItems onMessage={day.flash} remindersOn={reminders.lead !== null} />}
          {screen.id === "tags" && <Tags onMessage={day.flash} />}
          {screen.id === "templates" && day.date && (
            <>
              <p className="font-bfm text-[11px] text-bf-muted">Saving and applying use the day open on Today: {formatDate(day.date)}.</p>
              <Templates date={day.date} onApplied={() => day.refresh()} onMessage={day.flash} />
            </>
          )}
          {screen.id === "reminders" && <ReminderScreen reminders={reminders} />}
          {screen.id === "focus" && <FocusSounds />}
          {screen.id === "calendar" && (
            <div className="flex flex-col gap-3">
              <GoogleConnect />
              <CalendarLink />
            </div>
          )}
          {screen.id === "backup" && <Backup day={day} />}
          {screen.id === "bin" && <Bin day={day} />}
          {screen.id === "sync" && <SyncScreen day={day} />}
        </div>
      </div>
    </div>
  );
}

const THEMES: { id: ThemeChoice; label: string; sub: string; swatch: string }[] = [
  { id: "system", label: "System", sub: "Follows this device", swatch: "bg-[linear-gradient(135deg,#f3f3ef_50%,#0d0d0f_50%)]" },
  { id: "light", label: "Light", sub: "Always light", swatch: "bg-[#f3f3ef]" },
  { id: "dark", label: "Dark", sub: "Always dark", swatch: "bg-[#0d0d0f]" },
];

function Appearance({ theme, onTheme }: { theme: ThemeChoice; onTheme: (t: ThemeChoice) => void }) {
  return (
    <section className={PANEL}>
      <div role="group" aria-label="Theme" className="grid grid-cols-3 gap-2">
        {THEMES.map((t) => (
          <button key={t.id} onClick={() => onTheme(t.id)} aria-pressed={theme === t.id} className={`flex flex-col items-center gap-2 rounded-[14px] bg-bf-s2 p-3 ${theme === t.id ? "ring-2 ring-bf-ink" : ""}`}>
            <span aria-hidden className={`h-12 w-full rounded-lg ring-1 ring-bf-line ${t.swatch}`} />
            <span className="text-sm font-extrabold">{t.label}</span>
          </button>
        ))}
      </div>
      <p className={NOTE}>Only for the planner, and only on this device. System follows the device&apos;s light or dark setting.</p>
    </section>
  );
}

function SyncDot({ status }: { status: Day["syncStatus"] }) {
  return <span aria-hidden className={`h-2.5 w-2.5 rounded-full ${status === "error" ? "bg-bf-late" : status === "syncing" ? "animate-pulse bg-gold" : "bg-emerald-500"}`} />;
}

const leadLabel = (m: number) => (m === 0 ? "At start" : `${m} min before`);

function ReminderScreen({ reminders }: { reminders: Reminders }) {
  const { checks, changeChecks } = reminders;
  const setTime = (key: "morning" | "night", value: string) => {
    const at = fromInputTime(value);
    const next = { ...checks!, [key]: at };
    if (at !== null && validChecks(next)) changeChecks(next);
  };
  const options: [string, string][] = [["", "Off"], ...REMINDER_LEADS.map((m): [string, string] => [String(m), leadLabel(m)])];
  return (
    <section className={PANEL}>
      <div role="group" aria-label="Reminders" className="flex flex-wrap gap-1.5">
        {options.map(([value, label]) => {
          const on = (reminders.lead === null ? "" : String(reminders.lead)) === value;
          return (
            <button key={label} onClick={() => reminders.change(value)} aria-pressed={on} className={`rounded-[10px] px-3 py-2 text-xs font-extrabold ${on ? "bg-bf-ink text-bf-bg" : "bg-bf-s2"}`}>
              {label}
            </button>
          );
        })}
      </div>
      <p className={NOTE}>A notification on this device before each time block, and at a habit&apos;s own time if it isn&apos;t done (set it in Habits &amp; day log). Once push is set up on the server, it arrives even with the app closed; otherwise only while the planner is open. It&apos;s set per device.</p>
      <div className="mt-4 border-t border-bf-line pt-3">
        <h3 className="text-sm font-black">The planner asks</h3>
        <div role="group" aria-label="The planner asks" className="mt-2 flex gap-1.5">
          {[true, false].map((want) => (
            <button key={String(want)} onClick={() => changeChecks(want ? (checks ?? DEFAULT_CHECKS) : null)} aria-pressed={!!checks === want} className={`rounded-[10px] px-3 py-2 text-xs font-extrabold ${!!checks === want ? "bg-bf-ink text-bf-bg" : "bg-bf-s2"}`}>
              {want ? "On" : "Off"}
            </button>
          ))}
        </div>
        {checks && (
          <div className="mt-2.5 flex flex-wrap gap-3 text-xs font-semibold">
            {(["morning", "night"] as const).map((key) => (
              <label key={key} className="flex flex-col gap-1">
                {key === "morning" ? "Plan the day at" : "Sort out what's left at"}
                <input type="time" value={toInputTime(checks[key])} onChange={(e) => setTime(key, e.target.value)} className="rounded-lg bg-bf-s2 px-2 py-1.5 text-sm font-bold" />
              </label>
            ))}
          </div>
        )}
        <p className={NOTE}>Between those times it also asks when a block ends unticked, and offers to re-plan when two or more weren&apos;t done: at most about 7 notifications a day, none during a calendar event. They need reminders on; the line on Today shows either way.</p>
      </div>
    </section>
  );
}

function FocusSounds() {
  const sound = useFocusSound();
  const chip = (on: boolean) => `rounded-[10px] px-3 py-2 text-xs font-extrabold ${on ? "bg-bf-ink text-bf-bg" : "bg-bf-s2"}`;
  return (
    <section className={PANEL}>
      <div role="group" aria-label="Focus sounds" className="flex gap-1.5">
        {[true, false].map((want) => (
          <button key={String(want)} onClick={() => saveFocusSound({ kind: want && sound.kind === "quiet" ? "rain" : sound.kind, on: want })} aria-pressed={sound.on === want} className={chip(sound.on === want)}>
            {want ? "On" : "Off"}
          </button>
        ))}
      </div>
      {sound.on && (
        <div role="group" aria-label="Sound" className="mt-3 flex flex-wrap gap-1.5">
          {SOUNDS.filter((s) => s.id !== "quiet").map((s) => (
            <button key={s.id} onClick={() => saveFocusSound({ on: true, kind: s.id })} aria-pressed={sound.kind === s.id} className={chip(sound.kind === s.id)}>
              {s.label}
            </button>
          ))}
        </div>
      )}
      <p className={NOTE}>Plays from Start focus until you stop or finish. The focus screen then has buttons to change it or make it quiet. It&apos;s set per device.</p>
    </section>
  );
}

function Backup({ day }: { day: Day }) {
  const exportNow = async () => {
    const { synced } = await exportPlanner();
    day.flash(synced ? "Backup saved" : "Couldn't reach the server, so the backup only has this device's copy");
  };
  const importFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const r = await importPlanner(file);
      day.refresh();
      day.flash(
        `Imported ${r.todos} ${r.todos === 1 ? "todo" : "todos"} across ${r.days} ${r.days === 1 ? "day" : "days"}` +
          (r.daily ? ` + ${r.daily} daily ${r.daily === 1 ? "task" : "tasks"}` : "") +
          (r.logs ? ` + ${r.logs} day ${r.logs === 1 ? "log" : "logs"}` : "") +
          (r.lists || r.items ? ` + ${r.items} list ${r.items === 1 ? "item" : "items"}` : "") +
          (r.templates ? ` + ${r.templates} ${r.templates === 1 ? "template" : "templates"}` : "") +
          (r.goals ? ` + ${r.goals} ${r.goals === 1 ? "goal" : "goals"}` : "")
      );
    } catch (err) {
      day.flash(err instanceof Error ? err.message : "Could not import that file");
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <section className={PANEL}>
        <button onClick={exportNow} className={PRIMARY}>
          Export
        </button>
        <p className={NOTE}>Downloads every day, daily task, day log, list, tag, template and goal. It pulls the latest from the server first. Photos and voice notes stay on the server.</p>
      </section>
      <section className={PANEL}>
        <input type="file" accept=".json" onChange={importFile} className="hidden" id="bf-import-file" aria-label="Backup file to import" />
        <label htmlFor="bf-import-file" className={`${PRIMARY} inline-block cursor-pointer`}>
          Import
        </label>
        <p className={NOTE}>Adds what&apos;s in a planner backup, older ones included. Nothing here is deleted.</p>
      </section>
    </div>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;
const ago = (ms: number) => {
  const days = Math.floor(ms / DAY_MS);
  if (days >= 1) return `${days}d ago`;
  const hours = Math.floor(ms / 3600000);
  return hours >= 1 ? `${hours}h ago` : "just now";
};

// Tasks deleted in the last BIN_DAYS days, newest first, each with a Restore button. The bin is
// pulled from the server on opening, so tasks deleted on another device show up too.
function Bin({ day }: { day: Day }) {
  const [items, setItems] = useState<BinItem[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setItems(loadBin());
    syncBin().then((changed) => {
      if (changed && !cancelled) setItems(loadBin());
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const restore = async (item: BinItem) => {
    setBusy(item.todo.id);
    const back = await restoreFromBin(item.todo.id);
    setBusy(null);
    setItems(loadBin());
    day.refresh();
    if (back) day.flash(`Restored “${back.todo.text}” to ${formatDate(back.date)}`);
  };
  const now = Date.now();
  return (
    <section className={PANEL}>
      {items.length ? (
        <ul aria-label="Deleted tasks" className="flex flex-col gap-1.5">
          {items.map((item) => {
            const left = Math.max(1, Math.ceil((item.deletedAt + BIN_DAYS * DAY_MS - now) / DAY_MS));
            return (
              <li key={item.todo.id} className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className={`block truncate text-sm font-bold ${item.todo.completed ? "text-bf-muted line-through" : ""}`}>{item.todo.text}</span>
                  <span className="block font-bfm text-[11px] text-bf-muted">
                    {formatDate(item.date)} · deleted {ago(now - item.deletedAt)} · gone in {left}d
                  </span>
                </span>
                <button onClick={() => restore(item)} disabled={busy !== null} aria-label={`Restore ${item.todo.text}`} className={PRIMARY}>
                  Restore
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm font-bold text-bf-muted">The bin is empty.</p>
      )}
      <p className={NOTE}>Deleted, dropped and cleared tasks wait here for {BIN_DAYS} days, then go for good. Restore puts a task back on its day.</p>
    </section>
  );
}

function SyncScreen({ day }: { day: Day }) {
  return (
    <section className={PANEL}>
      <div role="status" className="flex items-center gap-2 text-sm font-bold">
        <SyncDot status={day.syncStatus} />
        {SYNC_TEXT[day.syncStatus]}
      </div>
      <button onClick={day.sync} disabled={day.syncStatus === "syncing"} className={`${PRIMARY} mt-3`}>
        Sync now
      </button>
      <p className={NOTE}>Changes are saved on this device at once and sent in small batches. The planner also picks up other devices&apos; changes when this tab comes back into view.</p>
    </section>
  );
}

function RenameField({ label, name, onRename }: { label: string; name: string; onRename: (value: string) => string | null }) {
  const [value, setValue] = useState(label);
  const commit = () => {
    if (value.trim() === label) return;
    if (onRename(value)) setValue(label);
  };
  return (
    <input
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      aria-label={name}
      className={`${FIELD} flex-1`}
    />
  );
}

function Tags({ onMessage }: { onMessage: (text: string) => void }) {
  const tags = useTags();
  const [name, setName] = useState("");
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = addTag(name);
    if (problem) onMessage(problem);
    else setName("");
  };
  const rename = (t: TagDef) => (value: string) => {
    const problem = renameTag(t.id, value);
    if (problem) onMessage(problem);
    return problem;
  };
  return (
    <section className={PANEL}>
      <ul className="flex flex-col gap-1.5">
        {tags.map((t) => (
          <li key={t.id + t.label} className="flex items-center gap-2">
            <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: t.color }} />
            <RenameField label={t.label} name={`Rename ${t.label}`} onRename={rename(t)} />
            <button onClick={() => removeTag(t.id)} aria-label={`Remove ${t.label}`} className="shrink-0 text-xs font-bold text-bf-muted">
              Remove
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-2.5 flex gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New tag" aria-label="New tag" className={`${FIELD} flex-1`} />
        <button type="submit" disabled={tags.length >= MAX_TAGS} className={PRIMARY}>
          Add
        </button>
      </form>
      <p className={NOTE}>
        Up to {MAX_TAGS} tags, so their colours stay easy to tell apart. A removed tag stays on old tasks and in stats. In the add box, type it as #{(tags[0]?.label ?? "work").toLowerCase().replace(/\s+/g, "")}.
      </p>
    </section>
  );
}

function LogItems({ onMessage, remindersOn }: { onMessage: (text: string) => void; remindersOn: boolean }) {
  const items = useLogItems();
  const timed = items.some((i) => i.remindAt !== undefined);
  const waterAt = useWaterRemindAt();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Track>("tick");
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = kind === "min" ? addLogItem(name, "number", "min") : addLogItem(name, kind);
    if (problem) onMessage(problem);
    else setName("");
  };
  const rename = (item: LogItemDef) => (value: string) => {
    const problem = renameLogItem(item.id, value);
    if (problem) onMessage(problem);
    return problem;
  };
  const [targeting, setTargeting] = useState<string | null>(null);
  const arrow = "grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-bf-s2 text-sm font-bold disabled:opacity-25";
  return (
    <section className={PANEL}>
      <WaterGoal onMessage={onMessage} />
      <div className="mb-2.5 ml-[54px]">
        <RemindAt label="Water" value={waterAt} onChange={(at) => setLogRemind(WATER_ID, at)} className="bg-bf-s2" />
      </div>
      {!remindersOn && (timed || waterAt !== undefined) && <p className="mb-2.5 text-xs font-bold text-bf-late">Reminders are off on this device. Turn them on in Settings › Reminders.</p>}
      <ul className="flex flex-col gap-1.5">
        {items.map((item, i) => (
          <li key={item.id + item.label + JSON.stringify(item.target ?? null)} className="flex flex-col gap-1">
            <div className="flex items-center gap-1.5">
              <span className="w-12 shrink-0 font-bfm text-[10.5px] font-bold uppercase text-bf-muted">{item.kind === "tick" ? "Tick" : (item.unit ?? "Number")}</span>
              <RenameField label={item.label} name={`Rename ${item.label}`} onRename={rename(item)} />
              <button onClick={() => moveLogItem(item.id, -1)} disabled={i === 0} aria-label={`Move ${item.label} up`} className={arrow}>
                ↑
              </button>
              <button onClick={() => moveLogItem(item.id, 1)} disabled={i === items.length - 1} aria-label={`Move ${item.label} down`} className={arrow}>
                ↓
              </button>
              <button onClick={() => removeLogItem(item.id)} aria-label={`Remove ${item.label}`} className="shrink-0 px-1 text-xs font-bold text-bf-muted">
                Remove
              </button>
            </div>
            {targeting === item.id ? (
              <TargetEditor item={item} onDone={() => setTargeting(null)} onMessage={onMessage} />
            ) : (
              <button onClick={() => setTargeting(item.id)} aria-label={`Target for ${item.label}`} className="ml-[54px] self-start font-bfm text-[11px] text-bf-muted underline-offset-2 hover:underline">
                {item.target ? `Target: ${targetLabel(item)}` : item.remindAt === undefined ? "+ Target or time" : "+ Target"}
                {item.remindAt !== undefined && <span> · reminds at {fmtTime(item.remindAt)}</span>}
              </button>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-2.5 flex flex-wrap gap-1.5">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New item" aria-label="New log item" className={`${FIELD} flex-1 basis-32`} />
        <select value={kind} onChange={(e) => setKind(e.target.value as Track)} aria-label="Kind of item" className={FIELD}>
          {TRACKS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <button type="submit" disabled={items.length >= MAX_LOG_ITEMS} className={PRIMARY}>
          Add
        </button>
      </form>
      <p className={NOTE}>
        Tick items are done or not each day; minutes and number items take a count, such as steps. Tap an item&apos;s target to change it, or to switch the item between a tick, minutes and a number (days logged the old way stay in the log but stop counting). A target turns an item into a habit: chosen days or times a week for a tick, at least or at most a day for a number. A day only counts towards the streak when it meets the target. Give an item a time to be reminded then if it isn&apos;t done yet; it needs Reminders on. A removed item leaves Today but keeps its history in Stats.
      </p>
    </section>
  );
}

function WaterGoal({ onMessage }: { onMessage: (text: string) => void }) {
  const goal = useWaterGoal();
  const [value, setValue] = useState("");
  useEffect(() => setValue(String(goal / 1000)), [goal]);
  const commit = () => {
    const litres = parseFloat(value);
    if (Number.isFinite(litres) && litres * 1000 === goal) return;
    const problem = Number.isFinite(litres) ? setWaterGoal(litres * 1000) : "Give the goal in litres";
    if (problem) {
      onMessage(problem);
      setValue(String(goal / 1000));
    }
  };
  return (
    <label className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold">
      <span className="w-12 shrink-0 font-bfm text-[10.5px] font-bold uppercase text-bf-muted">💧</span>
      <span className="flex-1">Water goal</span>
      <input
        type="number"
        inputMode="decimal"
        min="0.25"
        max="10"
        step="0.25"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        aria-label="Water goal in litres"
        className={`${FIELD} w-20`}
      />
      <span className="text-bf-muted">L a day</span>
    </label>
  );
}

// An optional time to be reminded about a habit that isn't done yet.
function RemindAt({ label, value, onChange, className }: { label: string; value: number | undefined; onChange: (at: number | undefined) => void; className: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-bf-muted">
      <label className="flex items-center gap-1.5">
        Remind me at
        <input type="time" value={value === undefined ? "" : toInputTime(value)} onChange={(e) => onChange(fromInputTime(e.target.value) ?? undefined)} aria-label={`Reminder time for ${label}`} className={`${FIELD} ${className}`} />
      </label>
      {value !== undefined && (
        <button onClick={() => onChange(undefined)} aria-label={`No reminder for ${label}`} className="px-1">
          Clear
        </button>
      )}
    </div>
  );
}

const DAY_LETTER = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// How an item is tracked, as the add form and the editor offer it: minutes are a number in "min".
type Track = "tick" | "min" | "number";
const TRACKS: [Track, string][] = [
  ["tick", "Tick"],
  ["min", "Minutes"],
  ["number", "Number"],
];
const trackOf = (item: LogItemDef): Track => (item.kind === "tick" ? "tick" : item.unit === "min" ? "min" : "number");

// Pick how an item is tracked (tick, minutes or a number with its unit) and its target: for a tick, chosen
// weekdays or N times a week; for a number, at least or at most N a day, optionally on chosen weekdays.
function TargetEditor({ item, onDone, onMessage }: { item: LogItemDef; onDone: () => void; onMessage: (text: string) => void }) {
  const t = item.target;
  type Kind = "none" | LogTarget["kind"];
  const [track, setTrack] = useState<Track>(trackOf(item));
  const [unit, setUnit] = useState(item.kind === "number" && item.unit !== "min" ? (item.unit ?? "") : "");
  const [kind, setKind] = useState<Kind>(t?.kind ?? "none");
  const [n, setN] = useState(t && t.n !== undefined ? String(t.n) : "");
  const [days, setDays] = useState<number[]>(t && t.kind !== "week" ? (t.days ?? []) : []);
  const [remindAt, setRemindAt] = useState(item.remindAt);
  const isTick = track === "tick";
  const options: [Kind, string][] = isTick
    ? [["none", "No target"], ["daily", "On chosen days"], ["week", "Times a week"]]
    : [["none", "No target"], ["daily", "At least, a day"], ["atMost", "At most, a day"]];
  const needsN = kind === "week" || (!isTick && kind !== "none");
  const showDays = kind === "atMost" || kind === "daily";
  const shownUnit = track === "min" ? "min" : track === "number" ? unit.trim() : "";
  const changeTrack = (next: Track) => {
    setTrack(next);
    // Keep the target's kind where the new track has it (a daily target fits both).
    if ((next === "tick" && kind === "atMost") || (next !== "tick" && kind === "week")) setKind("none");
  };
  const save = () => {
    const count = parseInt(n, 10);
    const target: LogTarget | undefined =
      kind === "none" ? undefined : kind === "week" ? { kind, n: count } : { kind, ...(needsN ? { n: count } : {}), ...(days.length ? { days } : {}) } as LogTarget;
    const problem = (track !== trackOf(item) || (track === "number" && (item.unit ?? "") !== unit.trim()) ? setLogItemKind(item.id, isTick ? "tick" : "number", shownUnit) : null) ?? setLogTarget(item.id, target);
    if (problem) return onMessage(problem);
    setLogRemind(item.id, kind === "atMost" ? undefined : remindAt);
    onDone();
  };
  const toggle = (d: number) => setDays((now) => (now.includes(d) ? now.filter((x) => x !== d) : [...now, d]));
  return (
    <div role="group" aria-label={`Target for ${item.label}`} className="ml-[54px] flex flex-col gap-1.5 rounded-lg bg-bf-s2 p-2">
      {!item.from && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-bf-muted">Track as</span>
          <select value={track} onChange={(e) => changeTrack(e.target.value as Track)} aria-label={`How to track ${item.label}`} className={`${FIELD} bg-bf-s1`}>
            {TRACKS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {track === "number" && <input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={12} placeholder="unit, e.g. pages" aria-label={`Unit for ${item.label}`} className={`${FIELD} w-32 bg-bf-s1`} />}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} aria-label={`Kind of target for ${item.label}`} className={`${FIELD} bg-bf-s1`}>
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {needsN && (
          <input
            type="number"
            inputMode="numeric"
            min={kind === "atMost" ? 0 : 1}
            max={kind === "week" ? 7 : undefined}
            value={n}
            onChange={(e) => setN(e.target.value)}
            aria-label={kind === "week" ? `Times a week for ${item.label}` : `Amount for ${item.label}`}
            className={`${FIELD} w-24 bg-bf-s1`}
          />
        )}
        {needsN && shownUnit && kind !== "week" && <span className="text-xs text-bf-muted">{shownUnit}</span>}
      </div>
      {showDays && (
        <div role="group" aria-label={`Days for ${item.label}`} className="flex flex-wrap gap-1">
          {WEEK_ORDER.map((d) => (
            <button key={d} onClick={() => toggle(d)} aria-pressed={days.includes(d)} className={`rounded-md px-2 py-1 text-xs font-bold ${days.includes(d) ? "bg-bf-ink text-bf-bg" : "bg-bf-s1 text-bf-muted"}`}>
              {DAY_LETTER[d]}
            </button>
          ))}
          <span className="self-center font-bfm text-[10.5px] text-bf-muted">{days.length && days.length < 7 ? dayList(days) : "every day"}</span>
        </div>
      )}
      {/* An at-most habit has nothing to do, so nothing to be reminded of. */}
      {kind !== "atMost" && <RemindAt label={item.label} value={remindAt} onChange={setRemindAt} className="bg-bf-s1" />}
      <div className="flex gap-2">
        <button onClick={save} className={PRIMARY}>
          Save
        </button>
        <button onClick={onDone} className="text-xs font-bold text-bf-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}
