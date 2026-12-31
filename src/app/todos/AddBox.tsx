"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { fromSpeech, parseQuickAdd, type QuickAdd } from "@/lib/todos/quickAdd";
import { SHARED_TEXT_KEY, articleUrlIn, type SharedText } from "@/lib/books/articleUrl";
import { addTodo, DEFAULT_DURATION, getTodayDate, normalizeRepeat, repeatsOn, shiftDate, syncPlanner, weekday, type Priority, type RepeatRule } from "@/lib/todos/todos";
import { activeLists, addItem, parseQuickItem, useListsSync, type RememberList } from "@/lib/todos/lists";
import { activeGoals, tagLabel, useGoals, useTags, type TagDef } from "@/lib/todos/plannerSettings";
import { Icon, type IconName } from "./Icon";
import { RepeatPicker, repeatLabel } from "./RepeatPicker";
import { DAY_NAMES, LengthSelect, fmtDuration, fmtTime, formatShortDate, fromInputTime, getRelativeDateLabel } from "./planner";

// Where a new entry goes: the day shown, or another day picked for something shared (`date`), on its own or as a
// step towards a goal, or a list.
export type Destination = { kind: "day"; date?: string } | { kind: "goal"; id: string } | { kind: "list"; id: string };
const encode = (d: Destination) => (d.kind === "day" ? (d.date ? `day:${d.date}` : "day") : `${d.kind}:${d.id}`);
const decode = (v: string): Destination => {
  const [kind, id] = v.split(":") as ["day" | "goal" | "list", string];
  if (kind === "day") return id ? { kind, date: id } : { kind };
  return { kind, id };
};

// What another app shared: one short line for the add box, and the whole text when Books could read it aloud.
export type Shared = { line: string; reading: SharedText | null };

// The one add box, at the foot of the Any time tray: the shorthand and its preview as everywhere in the planner, plus where
// it goes.
export function AddBox({
  date,
  destination,
  onDestination,
  inputRef,
  onAdded,
  onMessage,
  prefill,
  onMore,
}: {
  date: string;
  destination: Destination;
  onDestination: (d: Destination) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  onAdded: () => void;
  onMessage: (text: string) => void;
  prefill?: Shared; // text another app shared into the planner, waiting for a destination
  onMore?: (start: { text: string; date?: string; goalId?: string }) => void; // a laptop's More options: the large window
}) {
  const [text, setText] = useState("");
  // Something shared waits in the "Where should this go?" sheet until a place is picked or the sheet is closed.
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    if (!prefill) return;
    setText(prefill.line);
    setChoosing(true);
  }, [prefill]);
  const choose = (d: Destination) => {
    onDestination(d);
    setChoosing(false);
    inputRef.current?.focus();
  };
  // A day picked for a share is the day shown when it is that day.
  const otherDay = destination.kind === "day" && destination.date && destination.date !== date ? destination.date : undefined;
  const voice = useVoice((heard) => setText((t) => (t.trim() ? `${t.trim()} ${heard}` : heard)), onMessage);
  const [more, setMore] = useState(false);
  const [opts, setOpts] = useState<Options>(NO_OPTIONS);
  const tags = useTags();
  const goals = activeGoals(useGoals()).filter((g) => !g.doneAt);
  const [lists, setLists] = useState<RememberList[]>([]);
  useEffect(() => setLists(activeLists()), []);
  useListsSync(() => setLists(activeLists()));
  const toList = destination.kind === "list";
  const quick = useMemo(() => parseQuickAdd(text), [text]);
  const chips = toList ? [] : quickAddChips(quick);
  const item = toList ? parseQuickItem(text) : null;

  const openMore = () => {
    if (!onMore) return setMore((m) => !m);
    onMore({ text, date: otherDay, goalId: destination.kind === "goal" ? destination.id : undefined });
    setText("");
    onDestination({ kind: "day" });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setText("");
    inputRef.current?.focus();
    if (destination.kind === "list") {
      const list = lists.find((l) => l.id === destination.id);
      const { text: name, link, price } = parseQuickItem(text);
      addItem(destination.id, name || text.trim(), { ...(link ? { link } : {}), ...(price !== undefined ? { price } : {}) });
      onMessage(`Added to ${list?.name ?? "the list"}`);
      return;
    }
    // Shorthand in the text wins over the options, as in the current add box.
    const q = parseQuickAdd(text);
    const to = q.date ?? otherDay ?? date;
    if (otherDay) onDestination({ kind: "day" }); // a day picked for a share is for that one task
    const repeat: RepeatRule | false = q.repeat ?? (q.daily ? {} : opts.repeat ?? false);
    const start = q.start ?? fromInputTime(opts.time);
    const schedule = start !== null ? { start, duration: q.duration ?? opts.duration } : undefined;
    const { priority, tag, due, note } = opts;
    setOpts((o) => ({ ...NO_OPTIONS, priority: o.priority, tag: o.tag, duration: o.duration })); // priority, tag and length stay
    // Another day's month may not be on this device yet: pull it, so the task lands in its latest copy.
    if (to !== date) await syncPlanner([to]);
    addTodo(q.text || text.trim(), to, q.priority ?? priority, schedule, repeat, note, q.tag ?? tag, { due: q.due ?? (due || undefined), goalId: destination.kind === "goal" ? destination.id : undefined });
    onAdded();
    const rule = repeat ? normalizeRepeat(repeat) : null;
    if (rule?.monthDay && !repeatsOn({ ...rule, id: "", text: "", startDate: to }, to)) onMessage(`${repeatLabel(rule)}. Nothing to do until then.`);
    else if (to !== date) onMessage(`Added to ${DAY_NAMES[weekday(to)]}, ${formatShortDate(to)}`);
    else if (destination.kind === "goal") onMessage(`Added a step for ${goals.find((g) => g.id === destination.id)?.name ?? "the goal"}`);
  };

  return (
    <form onSubmit={submit} className="group flex flex-col gap-2">
      <div className="flex min-h-[52px] items-center rounded-2xl border-2 border-bf-ink bg-bf-s1 pl-3.5 pr-1 lg:min-h-[42px] lg:rounded-xl lg:pl-3">
        <Icon name="plus" className="mr-2.5 text-lg" />
        <input
          ref={inputRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Add a task"
          placeholder={toList ? "Add to the list, like Headphones ₹2,999" : `Add a task${date === getTodayDate() && !otherDay ? "" : ` to ${getRelativeDateLabel(otherDay ?? date)}`}, like gym 6pm`}
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent py-2.5 text-base font-semibold text-bf-ink placeholder:text-[15px] placeholder:font-medium placeholder:text-bf-muted focus:outline-none lg:py-1.5 lg:text-sm lg:placeholder:text-sm"
        />
        {voice.supported && (
          <button
            type="button"
            onClick={voice.toggle}
            aria-pressed={voice.listening}
            aria-label={voice.listening ? "Stop listening" : "Say a task"}
            title={voice.listening ? "Listening… tap to stop" : "Say a task, e.g. call bank tomorrow 4pm 15 minutes"}
            className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl lg:h-9 lg:w-9 ${voice.listening ? "animate-pulse bg-bf-late text-bf-bg" : ""}`}
          >
            <Icon name="mic" className="text-lg" />
          </button>
        )}
        <button type="submit" className={`h-10 shrink-0 rounded-lg lg:h-8 lg:rounded-lg bg-bf-ink px-3.5 text-[13px] font-extrabold text-bf-bg ${text.trim() ? "" : "hidden"}`}>
          Add
        </button>
      </div>
      {/* Where it goes, the options and the shorthand come up while the box is in use. */}
      <div className={`flex-wrap items-center gap-1.5 text-xs group-focus-within:flex ${text.trim() || more || encode(destination) !== "day" ? "flex" : "hidden"}`}>
        <label className="flex items-center gap-1.5 text-bf-muted">
          to
          <select
            value={encode(destination)}
            onChange={(e) => onDestination(decode(e.target.value))}
            aria-label="Add to"
            className="max-w-[14rem] rounded-lg bg-bf-s2 px-2 py-1 font-bfd text-xs font-bold text-bf-ink focus:outline-none"
          >
            <option value="day">{getRelativeDateLabel(date)}</option>
            {otherDay && <option value={`day:${otherDay}`}>{getRelativeDateLabel(otherDay)}</option>}
            {goals.length > 0 && (
              <optgroup label="A step towards a goal">
                {goals.map((g) => (
                  <option key={g.id} value={`goal:${g.id}`}>
                    Goal · {g.name}
                  </option>
                ))}
              </optgroup>
            )}
            {lists.length > 0 && (
              <optgroup label="A list">
                {lists.map((l) => (
                  <option key={l.id} value={`list:${l.id}`}>
                    List · {l.icon ? `${l.icon} ` : ""}
                    {l.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        {!toList && (
          <button type="button" onClick={openMore} aria-expanded={onMore ? undefined : more} className="rounded-lg px-1.5 py-1 text-bf-ink underline">
            More options
          </button>
        )}
        <span data-testid="quick-add-preview" className="flex flex-wrap items-center gap-1.5">
          <QuickAddChips chips={chips} />
          {item && (item.price !== undefined || item.link) && (
            <span className={CHIP}>
              {item.price !== undefined ? `₹${item.price.toLocaleString("en-IN")}` : ""}
              {item.price !== undefined && item.link ? " · " : ""}
              {item.link && <Icon name="link" className="mr-1" />}
              {item.link ? "link" : ""}
            </span>
          )}
          {!text.trim() && !toList && <span className="font-bfm text-bf-muted">6pm · 45m · #work · !high · fri · by fri · daily</span>}
        </span>
      </div>
      {more && !toList && <MoreOptions date={date} opts={opts} onChange={setOpts} tags={tags} />}
      {choosing && <ShareSheet text={text} reading={prefill?.reading ?? null} date={date} goals={goals} lists={lists} onChoose={choose} onClose={() => choose(destination)} />}
    </form>
  );
}

const PLACE = "flex w-full items-center gap-2 rounded-xl bg-bf-s1 px-3 py-3 text-left text-sm font-bold text-bf-ink";

// What another app shared, and the places it can go: the day shown, tomorrow, a picked day, a goal or a list.
// Picking one only chooses the add box's destination; the text stays in the box to edit before Add. A shared
// web link or text can instead go to Books, to be read aloud (a full page load to /books?article=, or to /books with the
// text left in sessionStorage).
function ShareSheet({
  text,
  reading,
  date,
  goals,
  lists,
  onChoose,
  onClose,
}: {
  text: string;
  reading: SharedText | null;
  date: string;
  goals: { id: string; name: string }[];
  lists: RememberList[];
  onChoose: (d: Destination) => void;
  onClose: () => void;
}) {
  const tomorrow = shiftDate(getTodayDate(), 1);
  const day = (d: string): Destination => (d === date ? { kind: "day" } : { kind: "day", date: d });
  const link = articleUrlIn(text);
  // Drawn at the top of the planner: the add box sits in the tray, which stands under the tab bar.
  return createPortal(
    <div role="dialog" aria-label="Where should this go?" className="fixed inset-0 z-50 flex">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/45" />
      <div className="relative mx-auto mt-auto max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-bf-bg px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 text-bf-ink sm:mb-auto sm:rounded-2xl">
        <div className="flex items-start gap-2">
          <h2 className="flex-1 text-xl font-black [font-stretch:110%]">Where should this go?</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-bf-s2">
            <Icon name="x" />
          </button>
        </div>
        <p data-testid="shared-text" className="mt-1 line-clamp-3 break-words font-bfm text-[13px] text-bf-muted">
          {text}
        </p>
        {link && (
          <a href={`/books?article=${encodeURIComponent(link)}`} className={`${PLACE} mt-3`}>
            <Icon name="book" className="text-bf-muted" />
            Read aloud in Books
          </a>
        )}
        {reading && (
          <a href="/books" onClick={() => sessionStorage.setItem(SHARED_TEXT_KEY, JSON.stringify(reading))} className={`${PLACE} ${link ? "mt-1.5" : "mt-3"}`}>
            <Icon name="book" className="text-bf-muted" />
            Read this text aloud in Books
          </a>
        )}
        <div className="mt-3 flex flex-col gap-1.5">
          <button type="button" onClick={() => onChoose({ kind: "day" })} className={PLACE}>
            <Icon name="calendar" className="text-bf-muted" />
            {getRelativeDateLabel(date)}
          </button>
          {tomorrow !== date && (
            <button type="button" onClick={() => onChoose(day(tomorrow))} className={PLACE}>
              <Icon name="calendar" className="text-bf-muted" />
              Tomorrow
            </button>
          )}
          <label className={PLACE}>
            <Icon name="calendar" className="text-bf-muted" />
            <span className="flex-1">Pick a day</span>
            <input type="date" aria-label="Pick a day" onChange={(e) => e.target.value && onChoose(day(e.target.value))} className="rounded-lg bg-bf-s2 px-2 py-1 text-xs font-bold text-bf-ink focus:outline-none" />
          </label>
        </div>
        {goals.length > 0 && (
          <>
            <h3 className="mt-4 font-bfm text-xs uppercase text-bf-muted">A step towards a goal</h3>
            <div className="mt-1.5 flex flex-col gap-1.5">
              {goals.map((g) => (
                <button key={g.id} type="button" onClick={() => onChoose({ kind: "goal", id: g.id })} className={PLACE}>
                  <Icon name="target" className="text-bf-muted" />
                  {g.name}
                </button>
              ))}
            </div>
          </>
        )}
        {lists.length > 0 && (
          <>
            <h3 className="mt-4 font-bfm text-xs uppercase text-bf-muted">A list</h3>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {lists.map((l) => (
                <button key={l.id} type="button" onClick={() => onChoose({ kind: "list", id: l.id })} className={PLACE}>
                  {l.icon ? <span aria-hidden>{l.icon}</span> : <Icon name="checklist" className="text-bf-muted" />}
                  <span className="min-w-0 truncate">{l.name}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>,
    document.querySelector(".bf") ?? document.body
  );
}

type Options = { priority?: Priority; tag?: string; time: string; duration: number; repeat?: RepeatRule; due: string; note: string };
const NO_OPTIONS: Options = { time: "", duration: DEFAULT_DURATION, due: "", note: "" };
const OPT = "rounded-lg bg-bf-s2 px-2 py-1.5 text-xs font-bold text-bf-ink focus:outline-none focus:ring-2 focus:ring-bf-ink";

// The add box's options, for what the shorthand doesn't cover or for anyone who'd rather pick.
function MoreOptions({ date, opts, onChange, tags }: { date: string; opts: Options; onChange: (o: Options) => void; tags: TagDef[] }) {
  const set = (o: Partial<Options>) => onChange({ ...opts, ...o });
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-bf-s2/60 p-2.5">
      <div className="flex flex-wrap gap-1.5">
        <select value={opts.priority ?? ""} onChange={(e) => set({ priority: (e.target.value || undefined) as Priority | undefined })} aria-label="Priority" className={OPT}>
          <option value="">No priority</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select value={opts.tag ?? ""} onChange={(e) => set({ tag: e.target.value || undefined })} aria-label="Tag" className={OPT}>
          <option value="">No tag</option>
          {tags.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <input type="time" value={opts.time} onChange={(e) => set({ time: e.target.value })} aria-label="Start time" className={OPT} />
        <LengthSelect value={opts.duration} onChange={(duration) => set({ duration })} label="Length" className={OPT} />
        <label className="flex items-center gap-1 text-xs text-bf-muted">
          due
          <input type="date" value={opts.due} disabled={!!opts.repeat} onChange={(e) => set({ due: e.target.value })} aria-label="Deadline" className={`${OPT} disabled:opacity-40`} />
        </label>
        <button type="button" aria-pressed={!!opts.repeat} onClick={() => set({ repeat: opts.repeat ? undefined : {}, due: "" })} className={opts.repeat ? `${OPT} bg-bf-ink text-bf-bg` : OPT}>
          <Icon name="repeat" className="mr-1.5" />
          Repeat
        </button>
      </div>
      {opts.repeat && <RepeatPicker value={opts.repeat} date={date} onChange={(repeat) => set({ repeat })} />}
      <textarea value={opts.note} onChange={(e) => set({ note: e.target.value })} placeholder="A note (optional)" aria-label="Note" rows={2} className={`${OPT} resize-y font-normal`} />
    </div>
  );
}

const longDay = (date: string) => `${DAY_NAMES[weekday(date)]}, ${formatShortDate(date)}`;

const CHIP = "rounded-lg bg-bf-s2 px-2 py-0.5 font-bfm font-bold";

// What the shorthand in the add box will set, one chip each.
export type QuickAddChip = { icon?: IconName; text: string };
export function quickAddChips(quick: QuickAdd): QuickAddChip[] {
  const chips: QuickAddChip[] = [];
  if (quick.start !== undefined) chips.push({ icon: "clock", text: `${fmtTime(quick.start)}${quick.duration ? ` · ${fmtDuration(quick.duration)}` : ""}` });
  else if (quick.duration) chips.push({ icon: "clock", text: `${fmtDuration(quick.duration)} (add a time to schedule it)` });
  if (quick.priority) chips.push({ icon: "flag", text: `${quick.priority[0].toUpperCase()}${quick.priority.slice(1)}` });
  if (quick.tag) chips.push({ text: `# ${tagLabel(quick.tag)}` });
  if (quick.date) chips.push({ icon: "calendar", text: longDay(quick.date) });
  if (quick.due && !quick.repeat && !quick.daily) chips.push({ icon: "due", text: `Due ${longDay(quick.due)}` });
  if (quick.repeat) chips.push({ icon: "repeat", text: repeatLabel(quick.repeat) });
  else if (quick.daily) chips.push({ icon: "repeat", text: "Every day" });
  return chips;
}

export const QuickAddChips = ({ chips }: { chips: QuickAddChip[] }) => (
  <>
    {chips.map((c) => (
      <span key={`${c.icon}-${c.text}`} className={CHIP}>
        {c.icon && <Icon name={c.icon} className="mr-1" />}
        {c.text}
      </span>
    ))}
  </>
);

// The browser's speech recognition (Chrome, Edge, Safari; Chrome sends the audio to Google to transcribe).
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type RecognitionCtor = new () => Recognition;
const recognitionCtor = (): RecognitionCtor | undefined => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

// One spoken phrase into the add box, as shorthand (fromSpeech). Read after the first render, so the button
// never changes what the server rendered; browsers without speech recognition get no button.
function useVoice(onHeard: (text: string) => void, onMessage: (text: string) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const heard = useRef({ onHeard, onMessage });
  heard.current = { onHeard, onMessage };
  useEffect(() => setSupported(!!recognitionCtor()), []);
  useEffect(() => () => rec.current?.stop(), []);
  const toggle = () => {
    if (rec.current) return rec.current.stop();
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const r = new Ctor();
    r.lang = navigator.language || "en-IN";
    r.interimResults = false;
    r.continuous = false;
    r.onresult = (e) => {
      const said = Array.from(e.results)
        .filter((res) => res.isFinal)
        .map((res) => res[0]?.transcript ?? "")
        .join(" ");
      const text = fromSpeech(said);
      if (text) heard.current.onHeard(text);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") heard.current.onMessage("Allow the microphone to add tasks by voice");
      else if (e.error === "no-speech") heard.current.onMessage("Didn't hear anything. Tap the mic and try again");
      else if (e.error !== "aborted") heard.current.onMessage("Voice input stopped. Try again or type it");
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      rec.current = null;
      setListening(false);
    }
  };
  return { supported, listening, toggle };
}
