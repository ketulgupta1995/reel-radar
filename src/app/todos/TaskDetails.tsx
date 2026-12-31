"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  addSubtask,
  backOn,
  copyTodoToDate,
  DEFAULT_DURATION,
  deleteSubtask,
  binTodo,
  getTodayDate,
  hideTodoUntil,
  loadAllTodos,
  loadDailyTasks,
  loadTodos,
  makeTodoDaily,
  moveTodoToDate,
  normalizeRepeat,
  postponeCount,
  scheduleTodo,
  setTodoDue,
  setTodoGoal,
  setTodoMedia,
  setTodoPriority,
  setTodoRepeat,
  setTodoTag,
  setTodoTravel,
  shiftDate,
  SLIPPING_AFTER,
  stopTodoDaily,
  syncPlanner,
  timesDone,
  toggleSubtask,
  updateTodo,
  type Priority,
  type Todo,
} from "@/lib/todos/todos";
import { computeTimeFit, suggestBlockLength } from "@/lib/todos/plannerInsights";
import { allTags, loadGoals, tagColor, useTags } from "@/lib/todos/plannerSettings";
import { STARTER_LISTS, activeLists, addList, addTodoToList, type RememberList } from "@/lib/todos/lists";
import { FILE_ACCEPT, MAX_ITEM_MEDIA, NOT_A_PHOTO, deleteMedia, fileMime, isPhoto, shrinkImage, uploadMedia, type MediaRef } from "@/lib/todos/media";
import { ClockTimePicker } from "./ClockTimePicker";
import { MediaStrip, VoiceButton } from "./media";
import { RepeatPicker } from "./RepeatPicker";
import { PLAIN, Window } from "./Window";
import { LengthSelect, fmtDuration, fmtTime, formatShortDate, getRelativeDateLabel, toInputTime, fromInputTime } from "./planner";
import { Icon } from "./Icon";

const NEW_LIST = "new";
const LABEL = "font-bfm text-[11px] uppercase tracking-[.06em] text-bf-muted";
export const FIELD = "min-w-0 rounded-lg bg-bf-s2 px-2 py-1.5 text-sm font-semibold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";
export const BTN = "rounded-lg bg-bf-s2 px-3 py-2 text-[13px] font-bold";
export const PRIMARY = "rounded-lg bg-bf-ink px-3 py-2 text-[13px] font-bold text-bf-bg";
// A window's buttons stay in sight on a short screen while the rest scrolls.
export const FOOT = "sticky -bottom-5 -mb-5 bg-bf-s1 pb-5";
export const WIDE = "inline-flex h-10 items-center rounded-lg px-4 text-sm font-extrabold";
export const PRIORITIES: { id: Priority | undefined; label: string }[] = [
  { id: undefined, label: "None" },
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
  { id: "low", label: "Low" },
];

export function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div data-section className="flex min-w-0 flex-col gap-1.5 border-t border-bf-s2 py-3">
      <span className={LABEL}>{label}</span>
      {children}
    </div>
  );
}

const TRAVEL = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180];
// Minutes to get there, for a task with a time.
export function TravelSelect({ value, start, disabled, onChange }: { value?: number; start?: number; disabled?: boolean; onChange: (minutes: number | undefined) => void }) {
  return (
    <label className="flex flex-wrap items-center gap-2 text-xs text-bf-muted">
      Travel time
      <select value={value ?? 0} disabled={disabled} onChange={(e) => onChange(Number(e.target.value) || undefined)} aria-label="Travel time" className={`${FIELD} disabled:opacity-40`}>
        <option value={0}>None</option>
        {[...new Set([...TRAVEL, ...(value ? [value] : [])])]
          .sort((a, b) => a - b)
          .map((n) => (
            <option key={n} value={n}>
              {fmtDuration(n)}
            </option>
          ))}
      </select>
      {!!value && start !== undefined && <strong className="text-bf-ink">Leave by {fmtTime(Math.max(0, start - value))}</strong>}
    </label>
  );
}

// Photos, voice notes and files, uploaded as they're picked. Whoever shows it keeps the refs and deletes a removed one's file.
export function Attachments({ media, onAdd, onRemove }: { media: MediaRef[]; onAdd: (ref: MediaRef) => void; onRemove: (m: MediaRef) => void }) {
  const photo = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const full = media.length >= MAX_ITEM_MEDIA;

  async function attach(upload: () => Promise<MediaRef>, doing: string) {
    setError("");
    setBusy(doing);
    try {
      onAdd(await upload());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy("");
    }
  }
  const chosen = (e: React.ChangeEvent<HTMLInputElement>, kind: "photo" | "file") => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (kind === "photo" && !isPhoto(f)) setError(NOT_A_PHOTO);
    else if (kind === "photo") void attach(async () => uploadMedia(await shrinkImage(f)), "Uploading photo…");
    else void attach(() => uploadMedia(f, undefined, { name: f.name, mime: fileMime(f) }), "Uploading file…");
  };

  return (
    <Section label={`Attachments${media.length ? ` · ${media.length}/${MAX_ITEM_MEDIA}` : ""}`}>
      {media.length > 0 && <MediaStrip media={media} onRemove={onRemove} />}
      <div className="flex flex-wrap items-start gap-1.5">
        <button type="button" onClick={() => photo.current?.click()} disabled={full || !!busy} className={`${BTN} disabled:opacity-40`}>
          <Icon name="camera" className="mr-1.5" />
          Photo
        </button>
        <button type="button" onClick={() => file.current?.click()} disabled={full || !!busy} className={`${BTN} disabled:opacity-40`}>
          <Icon name="clip" className="mr-1.5" />
          File
        </button>
        <VoiceButton disabled={full || !!busy} onRecorded={(blob, seconds) => void attach(() => uploadMedia(blob, seconds), "Saving voice note…")} />
      </div>
      <input ref={photo} type="file" accept="image/*" onChange={(e) => chosen(e, "photo")} className="hidden" data-testid="task-photo-input" />
      <input ref={file} type="file" accept={FILE_ACCEPT} onChange={(e) => chosen(e, "file")} className="hidden" data-testid="task-file-input" />
      {busy && <p className="text-xs text-bf-muted">{busy}</p>}
      {full && <p className="text-xs text-bf-muted">That&apos;s the most a task can hold ({MAX_ITEM_MEDIA}).</p>}
      {error && (
        <p role="alert" className="text-xs text-bf-late">
          {error}
        </p>
      )}
    </Section>
  );
}

// Everything about one task, in one place. `look`: a sheet from the bottom on a phone ("sheet"); on a laptop a task with a
// time opens in its place on the timeline ("inline") and any other in a large window ("window"). Each change saves at once.
export function TaskDetails({
  todo,
  date,
  look = "sheet",
  onClose,
  onChanged,
  onFocus,
  onHelp,
  onFinish,
  onMessage,
  onRemoved,
  onHidden,
}: {
  todo: Todo;
  date: string;
  look?: "sheet" | "window" | "inline";
  onClose: () => void;
  onChanged: () => void;
  onFocus: (t: Todo) => void;
  onHelp: (t: Todo) => void; // Help me start
  onFinish: (t: Todo) => void; // a laptop's Finish task
  onMessage: (text: string) => void;
  onRemoved: (todo: Todo, from: string, text: string) => void;
  onHidden: (todo: Todo, from: string, until: string) => void;
}) {
  const [text, setText] = useState(todo.text);
  const [note, setNote] = useState(todo.note ?? "");
  const [step, setStep] = useState("");
  const [sendTo, setSendTo] = useState(shiftDate(date, 1));
  const [until, setUntil] = useState("");
  const [lists, setLists] = useState<RememberList[]>([]);
  const [listId, setListId] = useState("");
  const [more, setMore] = useState(false); // inline: the goal, list and move fields
  const inlineRef = useRef<HTMLDivElement>(null);
  const tags = useTags();
  useEffect(() => setLists(activeLists()), []);
  useEffect(() => {
    setText(todo.text);
    setNote(todo.note ?? "");
  }, [todo.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A clock picker open inside closes first (heard on the way down, while it is still there).
      if (e.key === "Escape" && document.querySelectorAll("[role=dialog]").length === (look === "inline" ? 0 : 1)) onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, look]);
  useEffect(() => {
    if (look === "inline") inlineRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [look]);

  const change = (fn: () => unknown) => {
    fn();
    onChanged();
  };
  const daily = todo.dailyId ? loadDailyTasks().find((d) => d.id === todo.dailyId) : undefined;
  const repeat = daily ? normalizeRepeat(daily) : undefined;
  const goals = loadGoals().filter((g) => (!g.doneAt && !g.archivedAt) || g.id === todo.goalId);
  const tagChoices = todo.tag && !tags.some((t) => t.id === todo.tag) ? [...tags, allTags().find((t) => t.id === todo.tag)!].filter(Boolean) : tags;
  const duration = todo.duration ?? DEFAULT_DURATION;
  // The last 90 days' blocks say how long this kind of block really takes.
  const hint = useMemo(() => {
    if (todo.start === undefined || todo.completed) return null;
    const today = getTodayDate();
    return suggestBlockLength(computeTimeFit(loadAllTodos(), shiftDate(today, -90), today), todo.tag, duration);
  }, [todo.start, todo.completed, todo.tag, duration]);

  const saveText = () => {
    if (!text.trim()) {
      binTodo(todo.id, date);
      onChanged();
      onRemoved(todo, date, `Deleted “${todo.text}”`);
      onClose();
    } else if (text.trim() !== todo.text) change(() => updateTodo(todo.id, { text: text.trim() }, date));
  };
  const attach = (ref: MediaRef) => {
    const current = loadTodos(date).find((t) => t.id === todo.id);
    if (current) setTodoMedia(todo.id, [...(current.media ?? []), ref], date);
    else void deleteMedia([ref.id]); // the task went while uploading
    onChanged();
  };
  const detach = (m: MediaRef) => {
    setTodoMedia(todo.id, (todo.media ?? []).filter((x) => x.id !== m.id), date);
    void deleteMedia([m.id]);
    onChanged();
  };
  const remove = () => {
    binTodo(todo.id, date);
    onChanged();
    onRemoved(todo, date, `Deleted “${todo.text}”`);
    onClose();
  };
  // A copy goes in the list (steps still open go into its note); the task stays on its day.
  const toList = () => {
    const list = listId === NEW_LIST ? addList(STARTER_LISTS[1].name, STARTER_LISTS[1].icon) : lists.find((l) => l.id === listId);
    if (!list) return;
    void addTodoToList(todo, list.id).media.then(onChanged);
    setListId("");
    setLists(activeLists());
    onMessage(`Added “${todo.text}” to ${list.name}`);
  };
  const send = async (mode: "move" | "copy") => {
    // Pull the target day first, so the task lands in its latest copy.
    await syncPlanner([sendTo]);
    const schedule = todo.start !== undefined ? { start: todo.start, duration: todo.duration } : undefined;
    if (mode === "copy") copyTodoToDate(todo.id, date, sendTo, schedule);
    else if (moveTodoToDate(todo.id, date, sendTo, schedule) === null) {
      onMessage("Repeating tasks stay on their own day. Copy it instead.");
      return;
    }
    onChanged();
    const late = mode === "move" && todo.due && sendTo > todo.due ? `, past its ${formatShortDate(todo.due)} deadline` : "";
    onMessage(`${mode === "copy" ? "Copied" : "Moved"} to ${getRelativeDateLabel(sendTo)}${late}`);
    if (mode === "move") onClose();
  };

  const hide = async (day: string) => {
    // The day it comes back on may be in a month this device doesn't have yet.
    await syncPlanner([day]);
    if (!hideTodoUntil(todo.id, date, day)) return;
    onChanged();
    onHidden(todo, date, day);
    onClose();
  };

  const title = (
    <div className="flex items-start gap-2">
      <span aria-hidden className="mt-2 h-3 w-3 shrink-0 rounded-full" style={{ background: tagColor(todo.tag ?? "") }} />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={saveText}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        aria-label="Title"
        className={`min-w-0 flex-1 bg-transparent ${look === "inline" ? "text-xl" : "text-2xl"} font-black leading-tight [font-stretch:110%] focus:outline-none`}
      />
      <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-bf-s2">
        <Icon name="x" />
      </button>
    </div>
  );
  const noteBox = (
    <textarea
      value={note}
      onChange={(e) => setNote(e.target.value)}
      onBlur={() => note.trim() !== (todo.note ?? "") && change(() => updateTodo(todo.id, { note }, date))}
      placeholder="Add a note"
      aria-label="Note"
      rows={look === "sheet" ? 2 : 3}
      className={`${FIELD} w-full resize-y font-normal`}
    />
  );
  const help = () => {
    onHelp(todo);
    onClose();
  };
  const slips = !todo.completed && postponeCount(todo) >= SLIPPING_AFTER;
  const slipping = (
    slips && (
      <div className="rounded-xl bg-gold px-3 py-2.5 text-sm font-semibold text-bf-ontag">
        Postponed {postponeCount(todo)} times. Start with 10 minutes, break it down below, or drop it.
        <button onClick={help} className="ml-2 underline">
          Help me start
        </button>
        <button onClick={remove} className="ml-2 underline">
          Drop it
        </button>
      </div>
    )
  );
  const checklist = (
    <Section label="Checklist">
      {todo.subtasks?.map((s) => (
        <div key={s.id} className="flex items-center gap-2">
          <button onClick={() => change(() => toggleSubtask(todo.id, s.id, date))} aria-pressed={s.done} aria-label={`${s.done ? "Untick" : "Tick"} “${s.text}”`} className="text-lg leading-none">
            <Icon name={s.done ? "checklist" : "box"} />
          </button>
          <span className={`min-w-0 flex-1 break-words text-sm ${s.done ? "text-bf-muted line-through" : ""}`}>{s.text}</span>
          <button onClick={() => change(() => deleteSubtask(todo.id, s.id, date))} aria-label={`Remove “${s.text}”`} className="px-1 text-bf-muted">
            <Icon name="x" />
          </button>
        </div>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!step.trim()) return;
          change(() => addSubtask(todo.id, step.trim(), date));
          setStep("");
        }}
        className="flex gap-1.5"
      >
        <input value={step} onChange={(e) => setStep(e.target.value)} placeholder="Add a step" aria-label="New checklist item" className={`${FIELD} flex-1`} />
        <button type="submit" className={BTN}>
          Add
        </button>
      </form>
    </Section>
  );
  const attachments = (
    <Attachments media={todo.media ?? []} onAdd={attach} onRemove={detach} />
  );
  const time = (
    <Section label="Time">
      <div className="grid grid-cols-2 gap-2">
        <ClockTimePicker
          label="Starts"
          value={todo.start !== undefined ? toInputTime(todo.start) : ""}
          fallback="09:00"
          onChange={(v) => {
            const start = fromInputTime(v);
            change(() => scheduleTodo(todo.id, start === null ? undefined : { start, duration }, date));
          }}
        />
        <label data-field className="flex flex-col gap-0.5 rounded-xl bg-bf-s1 px-3 py-2">
          <span className="font-bfm text-xs uppercase tracking-wide text-bf-muted">Length</span>
          <LengthSelect
            value={duration}
            disabled={todo.start === undefined}
            onChange={(mins) => change(() => scheduleTodo(todo.id, { start: todo.start!, duration: mins }, date))}
            label="Length"
            className="bg-transparent text-sm font-semibold focus:outline-none disabled:text-bf-muted"
          />
        </label>
      </div>
      <TravelSelect value={todo.travel} start={todo.start} disabled={todo.start === undefined} onChange={(m) => change(() => setTodoTravel(todo.id, m, date))} />
      {hint && (
        <p className="text-xs text-bf-muted">
          Blocks like this {hint.overBy > 0 ? "usually run over" : "usually finish early"}: about {fmtDuration(hint.minutes)}.{" "}
          <button onClick={() => change(() => scheduleTodo(todo.id, { start: todo.start!, duration: hint.minutes }, date))} className="font-bold text-bf-ink underline">
            Use {fmtDuration(hint.minutes)}
          </button>
        </p>
      )}
    </Section>
  );
  const priority = (
    <Section label="Priority">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Priority">
        {PRIORITIES.map((p) => (
          <button key={p.label} aria-pressed={todo.priority === p.id} onClick={() => change(() => setTodoPriority(todo.id, p.id, date))} className={todo.priority === p.id ? PRIMARY : BTN}>
            {p.label}
          </button>
        ))}
      </div>
    </Section>
  );
  const tag = (
    <Section label="Tag">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tag">
        <button aria-pressed={!todo.tag} onClick={() => change(() => setTodoTag(todo.id, undefined, date))} className={!todo.tag ? PRIMARY : BTN}>
          None
        </button>
        {tagChoices.map((t) => (
          <button key={t.id} aria-pressed={todo.tag === t.id} onClick={() => change(() => setTodoTag(todo.id, t.id, date))} className={`flex items-center gap-1.5 ${todo.tag === t.id ? PRIMARY : BTN}`}>
            <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: t.color }} />
            {t.label}
          </button>
        ))}
      </div>
    </Section>
  );
  const repeats = (
    <Section label="Repeat">
      {repeat ? (
        <>
          <RepeatPicker value={repeat} date={date} onChange={(rule) => change(() => setTodoRepeat(todo.id, rule, date))} />
          {daily?.lastDone && (
            <p className="text-xs text-bf-muted">
              Last done {formatShortDate(daily.lastDone)} · back on {formatShortDate(backOn(daily))}
            </p>
          )}
          {daily?.timesPerWeek && (
            <p className="text-xs text-bf-muted">
              {timesDone(daily, date)} of {daily.timesPerWeek} this week
            </p>
          )}
          <button
            onClick={() => {
              change(() => stopTodoDaily(todo.id, date));
              onMessage("No longer repeats");
            }}
            className={`${BTN} self-start`}
          >
            Stop repeating
          </button>
        </>
      ) : (
        <button
          onClick={() => {
            change(() => makeTodoDaily(todo.id, date));
            onMessage("Repeats every day from now on");
          }}
          className={`${BTN} self-start`}
        >
          Make it repeat
        </button>
      )}
    </Section>
  );
  const deadline = (
    !todo.dailyId && (
      <Section label="Deadline">
        <div className="flex gap-1.5">
          <input type="date" value={todo.due ?? ""} onChange={(e) => change(() => setTodoDue(todo.id, e.target.value || undefined, date))} aria-label="Deadline" className={FIELD} />
          {todo.due && (
            <button onClick={() => change(() => setTodoDue(todo.id, undefined, date))} className={BTN}>
              Clear
            </button>
          )}
        </div>
        {todo.due && date > todo.due && <p className="text-xs font-semibold text-bf-late">Planned after its deadline.</p>}
      </Section>
    )
  );
  const goal = (
    <Section label="Goal">
      <select value={todo.goalId ?? ""} onChange={(e) => change(() => setTodoGoal(todo.id, e.target.value || undefined, date))} aria-label="Goal" className={`${FIELD} self-start`}>
        <option value="">No goal</option>
        {goals.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
    </Section>
  );
  const toAList = (
    <Section label="Add to a list">
      <div className="flex flex-wrap gap-1.5">
        <select value={listId} onChange={(e) => setListId(e.target.value)} aria-label="List to add it to" className={FIELD}>
          <option value="">Choose a list…</option>
          {lists.map((l) => (
            <option key={l.id} value={l.id}>
              {l.icon ? `${l.icon} ` : ""}{l.name}
            </option>
          ))}
          {!lists.length && <option value={NEW_LIST}>{STARTER_LISTS[1].icon} {STARTER_LISTS[1].name} (new)</option>}
        </select>
        <button onClick={toList} disabled={!listId} className={`${BTN} disabled:opacity-40`}>
          Add to list
        </button>
      </div>
      <p className="text-xs text-bf-muted">The task stays here too.</p>
    </Section>
  );
  const move = (
    <Section label="Move or copy">
      <div className="flex flex-wrap gap-1.5">
        <input type="date" value={sendTo} onChange={(e) => setSendTo(e.target.value)} aria-label="Day to move or copy to" className={FIELD} />
        <button onClick={() => send("move")} disabled={!sendTo || sendTo === date} className={`${BTN} disabled:opacity-40`}>
          Move
        </button>
        <button onClick={() => send("copy")} disabled={!sendTo} className={`${BTN} disabled:opacity-40`}>
          Copy
        </button>
      </div>
    </Section>
  );
  const soonest = shiftDate(date > getTodayDate() ? date : getTodayDate(), 1);
  const hideUntil = !todo.dailyId && !todo.completed && (
    <Section label="Hide until">
      <div className="flex flex-wrap gap-1.5">
        {([["1 week", 7], ["1 month", 30]] as const).map(([label, n]) => (
          <button key={n} onClick={() => void hide(shiftDate(soonest, n - 1))} className={BTN}>
            {label}
          </button>
        ))}
        <input type="date" min={soonest} value={until} onChange={(e) => setUntil(e.target.value)} aria-label="Day it comes back" className={FIELD} />
        <button onClick={() => void hide(until)} disabled={!until || until < soonest} className={`${BTN} disabled:opacity-40`}>
          Hide
        </button>
      </div>
      <p className="text-xs text-bf-muted">Out of sight until then, its deadline too.</p>
      {todo.due && until > todo.due && <p className="text-xs font-semibold text-bf-late">That&apos;s after its {formatShortDate(todo.due)} deadline, which will still show on the day.</p>}
    </Section>
  );
  const buttons = (
    <div className="flex flex-wrap gap-2 border-t border-bf-s2 pt-3">
      {!todo.completed && (
        <button
          onClick={() => {
            onFocus(todo);
            onClose();
          }}
          className={PRIMARY}
        >
          ▶ Start focus
        </button>
      )}
      <button onClick={remove} className={`${BTN} text-bf-late`}>
        Delete
      </button>
    </div>
  );

  if (look === "sheet")
    return (
      <div role="dialog" aria-label="Task details" className="fixed inset-0 z-50 flex">
        <button aria-label="Close details" onClick={onClose} className="absolute inset-0 bg-black/45" />
        <div className="relative mt-auto max-h-[88vh] w-full overflow-y-auto rounded-t-2xl bg-bf-bg px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 text-bf-ink">
          {title}
          <div className="mt-2">{noteBox}</div>
          {!todo.completed && !slips && (
            <button onClick={help} className={`${BTN} mt-2`}>
              Help me start
            </button>
          )}
          {slipping && <div className="mt-3">{slipping}</div>}
          {checklist}
          {attachments}
          {time}
          {priority}
          {tag}
          {repeats}
          {deadline}
          {goal}
          {toAList}
          {move}
          {hideUntil}
          {buttons}
        </div>
      </div>
    );

  const inline = look === "inline";
  const column = `flex min-w-0 flex-col ${inline ? "gap-3.5" : "gap-4"}`;
  const button = inline ? "inline-flex h-10 items-center rounded-lg px-3 text-[13px] font-extrabold" : WIDE;
  const footer = (
    <div className={`flex flex-wrap gap-2 border-t border-bf-s2 pt-3.5 ${inline ? "sticky bottom-0 -mb-3.5 rounded-b-2xl bg-bf-s1 pb-3.5" : FOOT}`}>
      <button onClick={remove} className={`${button} bg-bf-s2 text-bf-late`}>
        Delete
      </button>
      <span className="flex-1" />
      {inline && (
        <button onClick={() => setMore((m) => !m)} aria-expanded={more} className={`${button} underline underline-offset-4`}>
          {more ? "Less" : "Goal, list, move"}
        </button>
      )}
      {!todo.completed && !slips && (
        <button onClick={help} className={`${button} bg-bf-s2`}>
          Help me start
        </button>
      )}
      {!todo.completed && (
        <button
          onClick={() => {
            onFocus(todo);
            onClose();
          }}
          className={`${button} bg-bf-s2`}
        >
          ▶ Start focus
        </button>
      )}
      <button
        onClick={() => {
          onFinish(todo);
          onClose();
        }}
        className={`${button} bg-bf-ink text-bf-bg`}
      >
        {todo.completed ? "Mark not done" : "Finish task"}
      </button>
    </div>
  );
  // Side by side where there is room; a rule's own fields take the whole line.
  const repeatAndDeadline = (
    <div className={`flex flex-wrap gap-y-3.5 ${inline ? "gap-x-5" : "gap-x-10"} ${repeat ? "flex-col" : ""}`}>
      {repeats}
      {deadline}
    </div>
  );
  const body = (
    <div className={`grid grid-cols-2 ${inline ? "gap-5" : "gap-8"}`}>
      <div className={column}>
        {noteBox}
        {checklist}
        {attachments}
        {!inline && toAList}
      </div>
      <div className={column}>
        {time}
        {priority}
        {tag}
        {repeatAndDeadline}
        {!inline && goal}
        {!inline && move}
        {!inline && hideUntil}
      </div>
    </div>
  );
  if (inline)
    return (
      <div ref={inlineRef} role="region" aria-label="Task details" className={`flex scroll-mb-4 scroll-mt-20 flex-col gap-3.5 rounded-2xl bg-bf-s1 px-[18px] py-3.5 text-bf-ink ring-2 ring-bf-ink ${PLAIN}`}>
        {title}
        {slipping}
        {body}
        {more && (
          <div className="grid grid-cols-2 gap-5">
            <div className={column}>
              {goal}
              {toAList}
            </div>
            <div className={column}>
              {move}
              {hideUntil}
            </div>
          </div>
        )}
        {footer}
      </div>
    );
  return (
    <Window label="Task details" onClose={onClose}>
      <div className="flex flex-col gap-5">
        {title}
        {slipping}
        {body}
        {footer}
      </div>
    </Window>
  );
}
