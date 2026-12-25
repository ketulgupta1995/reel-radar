"use client";

import { useEffect, useState } from "react";
import { addSubtask, addTodo, DEFAULT_DURATION, loadTodos, normalizeRepeat, repeatsOn, setTodoMedia, syncPlanner, type Priority, type RepeatRule } from "@/lib/todos/todos";
import { activeLists, addTodoToList, useListsSync, type RememberList } from "@/lib/todos/lists";
import { deleteMedia, type MediaRef } from "@/lib/todos/media";
import { activeGoals, useGoals, useTags } from "@/lib/todos/plannerSettings";
import { parseQuickAdd } from "@/lib/todos/quickAdd";
import { quickAddChips } from "./AddBox";
import { ClockTimePicker } from "./ClockTimePicker";
import { Icon } from "./Icon";
import { RepeatPicker, repeatLabel } from "./RepeatPicker";
import { Attachments, BTN, FIELD, FOOT, PRIMARY, PRIORITIES, Section, TravelSelect, WIDE } from "./TaskDetails";
import { Window } from "./Window";
import { LengthSelect, fmtTime, getRelativeDateLabel, fromInputTime, toInputTime } from "./planner";

// What the window opens with: what was typed in the add box (its shorthand fills the fields in) and where it was going.
export type NewTaskStart = { text?: string; date?: string; goalId?: string };

// A laptop's large window for a new task, with every field a task has. Nothing is saved until Add task, apart from
// attachments, which upload as they're picked and are deleted again if the window is closed without adding.
export function NewTask({ date, start: from, onClose, onAdded, onMessage }: { date: string; start: NewTaskStart; onClose: () => void; onAdded: () => void; onMessage: (text: string) => void }) {
  const [first] = useState(() => parseQuickAdd(from.text ?? ""));
  const [text, setText] = useState(first.text);
  const [note, setNote] = useState("");
  const [steps, setSteps] = useState<string[]>([]);
  const [step, setStep] = useState("");
  const [media, setMedia] = useState<MediaRef[]>([]);
  const [day, setDay] = useState(first.date ?? from.date ?? date);
  const [time, setTime] = useState(first.start !== undefined ? toInputTime(first.start) : "");
  const [duration, setDuration] = useState(first.duration ?? DEFAULT_DURATION);
  const [travel, setTravel] = useState<number>();
  const [priority, setPriority] = useState<Priority | undefined>(first.priority);
  const [tag, setTag] = useState<string | undefined>(first.tag);
  const [repeat, setRepeat] = useState<RepeatRule | null>(first.repeat ?? (first.daily ? {} : null));
  const [due, setDue] = useState(first.due ?? "");
  const [goalId, setGoalId] = useState(from.goalId ?? "");
  const [listId, setListId] = useState("");
  const [lists, setLists] = useState<RememberList[]>([]);
  const [saving, setSaving] = useState(false);
  const tags = useTags();
  const goals = activeGoals(useGoals()).filter((g) => !g.doneAt);
  useEffect(() => setLists(activeLists()), []);
  useListsSync(() => setLists(activeLists()));
  const quick = parseQuickAdd(text);
  const chips = quickAddChips(quick);

  const cancel = () => {
    if (media.length) void deleteMedia(media.map((m) => m.id));
    onClose();
  };
  // Esc and a click beside the window don't throw away what has been filled in; Cancel and ✕ do.
  const leave = () => {
    if (!text.trim() && !note.trim() && !steps.length && !step.trim() && !media.length) onClose();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && document.querySelectorAll("[role=dialog]").length === 1) leave();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || saving) return;
    setSaving(true);
    // Shorthand typed in the title wins over the fields, as in the add box.
    const to = quick.date ?? day;
    const rule = quick.repeat ?? (quick.daily ? {} : repeat);
    const start = quick.start ?? fromInputTime(time);
    const name = quick.text || text.trim();
    // Another day's month may not be on this device yet: pull it, so the task lands in its latest copy.
    if (to !== date) await syncPlanner([to]);
    const before = new Set(loadTodos(to).map((t) => t.id));
    const schedule = start !== null ? { start, duration: quick.duration ?? duration } : undefined;
    const added = addTodo(name, to, quick.priority ?? priority, schedule, rule ?? false, note, quick.tag ?? tag, { due: quick.due ?? (due || undefined), goalId: goalId || undefined, travel }).find((t) => !before.has(t.id));
    if (added) {
      for (const s of [...steps, step]) addSubtask(added.id, s, to);
      if (media.length) setTodoMedia(added.id, media, to);
      const saved = loadTodos(to).find((t) => t.id === added.id);
      if (listId && saved) void addTodoToList(saved, listId).media;
    } else if (media.length) void deleteMedia(media.map((m) => m.id)); // a monthly task with nothing to do today
    onAdded();
    onClose();
    const kept = rule ? normalizeRepeat(rule) : null;
    if (kept?.monthDay && !repeatsOn({ ...kept, id: "", text: "", startDate: to }, to)) onMessage(`${repeatLabel(kept)}. Nothing to do until then.`);
    else onMessage(`Added “${name}” to ${getRelativeDateLabel(to)}${start !== null ? `, ${fmtTime(start)}` : ""}`);
  };

  return (
    <Window label="New task" onClose={leave}>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <input autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label="Title" placeholder="What do you need to do?" autoComplete="off" className="min-w-0 flex-1 bg-transparent text-2xl font-black leading-tight [font-stretch:110%] placeholder:text-bf-muted focus:outline-none" />
          <button type="button" onClick={cancel} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-bf-s2">
            <Icon name="x" />
          </button>
        </div>
        {chips.length > 0 && (
          <div data-testid="new-task-preview" className="-mt-2 flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <span key={c} className="rounded-lg bg-gold px-2 py-0.5 font-bfm text-xs font-bold text-bf-ontag">
                {c}
              </span>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-8">
          <div className="flex min-w-0 flex-col gap-4">
            <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Add a note" aria-label="Note" rows={3} className={`${FIELD} w-full resize-y font-normal`} />
            <Section label="Checklist">
              {steps.map((s, i) => (
                <div key={i} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 break-words">{s}</span>
                  <button type="button" onClick={() => setSteps((all) => all.filter((_, x) => x !== i))} aria-label={`Remove “${s}”`} className="px-1 text-bf-muted">
                    ✕
                  </button>
                </div>
              ))}
              <div className="flex gap-1.5">
                <input
                  value={step}
                  onChange={(e) => setStep(e.target.value)}
                  onKeyDown={(e) => {
                    // Enter adds the step, not the task.
                    if (e.key !== "Enter" || !step.trim()) return;
                    e.preventDefault();
                    setSteps((all) => [...all, step.trim()]);
                    setStep("");
                  }}
                  placeholder="Add a step"
                  aria-label="New checklist item"
                  className={`${FIELD} flex-1`}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!step.trim()) return;
                    setSteps((all) => [...all, step.trim()]);
                    setStep("");
                  }}
                  className={BTN}
                >
                  Add
                </button>
              </div>
            </Section>
            <Attachments media={media} onAdd={(m) => setMedia((all) => [...all, m])} onRemove={(m) => {
              setMedia((all) => all.filter((x) => x.id !== m.id));
              void deleteMedia([m.id]);
            }} />
            <Section label="Goal">
              <select value={goalId} onChange={(e) => setGoalId(e.target.value)} aria-label="Goal" className={FIELD}>
                <option value="">No goal</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </Section>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <Section label="Time">
              <div className="grid grid-cols-2 gap-2">
                <ClockTimePicker label="Starts" value={time} fallback="09:00" onChange={setTime} />
                <label data-field className="flex flex-col gap-0.5 rounded-xl px-3 py-2">
                  <span className="font-bfm text-xs uppercase tracking-wide text-bf-muted">Length</span>
                  <LengthSelect value={duration} disabled={!time && quick.start === undefined} onChange={setDuration} label="Length" className="bg-transparent text-sm font-semibold focus:outline-none disabled:text-bf-muted" />
                </label>
              </div>
              <TravelSelect value={travel} start={quick.start ?? fromInputTime(time) ?? undefined} disabled={!time && quick.start === undefined} onChange={setTravel} />
            </Section>
            <Section label="Priority">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Priority">
                {PRIORITIES.map((p) => (
                  <button key={p.label} type="button" aria-pressed={priority === p.id} onClick={() => setPriority(p.id)} className={priority === p.id ? PRIMARY : BTN}>
                    {p.label}
                  </button>
                ))}
              </div>
            </Section>
            <Section label="Tag">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tag">
                <button type="button" aria-pressed={!tag} onClick={() => setTag(undefined)} className={!tag ? PRIMARY : BTN}>
                  None
                </button>
                {tags.map((t) => (
                  <button key={t.id} type="button" aria-pressed={tag === t.id} onClick={() => setTag(t.id)} className={`flex items-center gap-1.5 ${tag === t.id ? PRIMARY : BTN}`}>
                    <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: t.color }} />
                    {t.label}
                  </button>
                ))}
              </div>
            </Section>
            <div className="grid grid-cols-2 gap-3">
              <Section label="Day">
                <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" className={FIELD} />
              </Section>
              <Section label="Deadline">
                <input type="date" value={repeat ? "" : due} disabled={!!repeat} onChange={(e) => setDue(e.target.value)} aria-label="Deadline" className={`${FIELD} disabled:opacity-40`} />
              </Section>
            </div>
            <Section label="Repeat">
              {repeat && <RepeatPicker value={repeat} date={day} onChange={setRepeat} />}
              <button type="button" onClick={() => setRepeat((r) => (r ? null : {}))} className={`${BTN} self-start`}>
                {repeat ? "Don't repeat" : "Make it repeat"}
              </button>
            </Section>
            {lists.length > 0 && (
              <Section label="Also add to a list">
                <select value={listId} onChange={(e) => setListId(e.target.value)} aria-label="List to add it to" className={FIELD}>
                  <option value="">No list</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.icon ?? "📌"} {l.name}
                    </option>
                  ))}
                </select>
              </Section>
            )}
          </div>
        </div>
        <div className={`flex gap-2 border-t border-bf-s2 pt-3.5 ${FOOT}`}>
          <button type="button" onClick={cancel} className={`${WIDE} bg-bf-s2`}>
            Cancel
          </button>
          <span className="flex-1" />
          <button type="submit" disabled={!text.trim() || saving} className={`${WIDE} bg-bf-ink text-bf-bg disabled:opacity-40`}>
            Add task
          </button>
        </div>
      </form>
    </Window>
  );
}
