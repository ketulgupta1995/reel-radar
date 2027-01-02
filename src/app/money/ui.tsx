"use client";

// The building blocks of Money's screens: cards, rows, choices, switches, fields and buttons.

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import Link from "next/link";
import { MoneyIcon, type MoneyIconName } from "./MoneyIcon";
import { PAINT, paintOf, type Paint } from "./colors";
import { rs } from "./format";
import type { CategoryId } from "@/lib/money/money";
import { parseAmount } from "./savings/amount";

export type Tone = "ink" | "muted" | "soft" | "gold" | "good" | "late";
export const TONE: Record<Tone, string> = { ink: "text-bf-ink", muted: "text-bf-muted", soft: "text-bf-ink/85", gold: "text-gold", good: "text-emerald-300", late: "text-bf-late" };

const BTN = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full px-4 text-[15px] font-bold disabled:opacity-45";
export const LOOK = {
  main: `${BTN} min-h-[50px] bg-gold text-bf-ontag hover:bg-gold/90`,
  plain: `${BTN} bg-bf-s2 text-bf-ink hover:bg-bf-line/60`,
  raised: `${BTN} bg-bf-line/60 text-bf-ink hover:bg-bf-line`, // on a tile, which is bf-s2 itself
  danger: `${BTN} bg-bf-late/15 text-bf-late hover:bg-bf-late/25`,
};
export type Look = keyof typeof LOOK;

export function Btn({ look = "plain", wide, onClick, href, disabled, children, type = "button", label }: { look?: Look; wide?: boolean; onClick?: () => void; href?: string; disabled?: boolean; children: ReactNode; type?: "button" | "submit"; label?: string }) {
  const className = `${LOOK[look]} ${wide ? "w-full" : ""}`;
  if (href) return <Link href={href} aria-label={label} className={className}>{children}</Link>;
  return (
    <button type={type} onClick={onClick} disabled={disabled} aria-label={label} className={className}>
      {children}
    </button>
  );
}

// A choice in a small space: the picked option written on a button, with the browser's own list (or calendar) behind it.
export function Pick({ label, shown, icon, on = false, children, ...input }: { label: string; shown: ReactNode; icon?: MoneyIconName; on?: boolean; children?: ReactNode } & ({ value: string; onPick: (v: string) => void; date?: boolean; max?: string })) {
  const { value, onPick, date, max } = input;
  const cover = "absolute inset-0 h-full w-full cursor-pointer appearance-none text-base opacity-0";
  return (
    <span className={`relative flex min-h-[44px] min-w-0 items-center gap-2 rounded-full px-3.5 text-sm font-bold focus-within:outline focus-within:outline-2 focus-within:outline-gold ${on ? "bg-gold text-bf-ontag" : "bg-bf-s2 text-bf-ink"}`}>
      {icon && <MoneyIcon name={icon} size={18} />}
      <span aria-hidden className="min-w-0 flex-1 truncate">{shown}</span>
      <MoneyIcon name="next" size={14} className="rotate-90 opacity-60" />
      {date ? (
        <input type="date" aria-label={label} value={value} max={max} onChange={(e) => onPick(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the browser opens it itself */ } }} className={cover} />
      ) : (
        <select aria-label={label} value={value} onChange={(e) => onPick(e.target.value)} className={`${cover} bg-bf-s1 text-bf-ink`}>{children}</select>
      )}
    </span>
  );
}

// The gold line that asks for something: an icon, what it is, and the page that deals with it.
export const NoteLink = ({ href, icon, title, sub }: { href: string; icon: MoneyIconName; title: ReactNode; sub?: ReactNode }) => (
  <Link href={href} className="flex min-h-[64px] items-center gap-4 rounded-[22px] bg-mn-note px-[18px] py-3 hover:bg-mn-dim/60">
    <MoneyIcon name={icon} size={22} className="text-gold" />
    <span className="min-w-0 flex-1">
      <span className="block break-words text-base font-bold">{title}</span>
      {sub && <span className="block text-[13px] text-bf-ink/75">{sub}</span>}
    </span>
    <MoneyIcon name="next" size={18} className="text-gold" />
  </Link>
);

const LINK = "-my-3 inline-flex min-h-[44px] items-center text-sm font-bold text-gold hover:underline";
export function TextLink({ href, onClick, children, label }: { href?: string; onClick?: () => void; children: ReactNode; label?: string }) {
  if (href) return <Link href={href} aria-label={label} className={LINK}>{children}</Link>;
  return (
    <button type="button" onClick={onClick} aria-label={label} className={LINK}>
      {children}
    </button>
  );
}

// A card, and a landmark when it has a title. `tone` draws an outline, for something that needs an answer.
export function Card({ title, right, children, tone, label }: { title?: string; right?: ReactNode; children: ReactNode; tone?: "gold" | "late"; label?: string }) {
  const edge = tone === "gold" ? "border border-gold" : tone === "late" ? "border border-bf-late" : "";
  return (
    <section aria-label={label ?? title} className={`flex min-w-0 flex-col gap-3.5 rounded-[22px] bg-bf-s1 p-[18px] ${edge}`}>
      {title && (
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold leading-tight">{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

// `lines`: a line under each, for sums.
export const Rows = ({ children, label, lines = false }: { children: ReactNode; label?: string; lines?: boolean }) => (
  <ul aria-label={label} className={lines ? "divide-y divide-bf-line/60" : ""}>
    {children}
  </ul>
);

// The round icon in front of a row, in the colour that thing always has.
export const IconTile = ({ name, paint }: { name: MoneyIconName | CategoryId; paint?: Paint }) => (
  <span aria-hidden className={`flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full text-bf-ontag ${PAINT[paint ?? paintOf(name)].bg}`}>
    <MoneyIcon name={name} />
  </span>
);

// A line in a list: an icon, a name with a smaller line under it, an amount, and maybe a button. With `href` or
// `onClick` the name opens something, and its press area covers the row (not the button); an arrow says so when nothing else is there.
export function Row({ icon, paint, dot, title, sub, value, tone = "ink", action, href, onClick, label }: { icon?: MoneyIconName | CategoryId; paint?: Paint; dot?: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; tone?: Tone; action?: ReactNode; href?: string; onClick?: () => void; label?: string }) {
  const press = "text-left font-bold after:absolute after:inset-0 hover:text-gold";
  return (
    <li className="relative flex items-center gap-3 py-2.5">
      {icon && <IconTile name={icon} paint={paint} />}
      {dot && <span aria-hidden className={`mt-1 h-3 w-3 shrink-0 self-start rounded ${dot}`} />}
      <div className="min-w-0 flex-1 text-[15px]">
        <div className="break-words font-bold">
          {href ? <Link href={href} aria-label={label} className={press}>{title}</Link> : onClick ? <button type="button" onClick={onClick} aria-label={label} className={press}>{title}</button> : title}
        </div>
        {sub && <div className="text-[13px] text-bf-muted">{sub}</div>}
      </div>
      {value !== undefined && <span className={`shrink-0 text-[15px] font-bold tabular-nums ${TONE[tone]}`}>{value}</span>}
      {value === undefined && !action && (href || onClick) && <MoneyIcon name="next" size={18} className="text-bf-muted" />}
      {action && <span className="relative z-10 shrink-0">{action}</span>}
    </li>
  );
}

// Something waiting for an answer, as a card: an icon, what it is, and what can be done about it.
export const Need = ({ icon, paint, title, sub, children }: { icon: MoneyIconName | CategoryId; paint?: Paint; title: string; sub?: ReactNode; children?: ReactNode }) => (
  <Card label={title}>
    <div className="flex items-center gap-3">
      <IconTile name={icon} paint={paint} />
      <div className="min-w-0 flex-1"><h2 className="break-words text-base font-bold">{title}</h2>{sub && <p className="text-[13px] text-bf-muted">{sub}</p>}</div>
    </div>
    {children}
  </Card>
);

export const Tile = ({ label, value, sub, tone = "ink" }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone }) => (
  <div className="min-w-0 rounded-2xl bg-bf-s2 p-3">
    <div className="text-[13px] text-bf-muted">{label}</div>
    <div className={`text-lg font-bold tabular-nums ${TONE[tone]}`}>{value}</div>
    {sub && <div className="text-[13px] text-bf-muted">{sub}</div>}
  </div>
);

export const Muted = ({ children }: { children: ReactNode }) => <p className="text-sm text-bf-muted">{children}</p>;
export const Kicker = ({ children }: { children: ReactNode }) => <p className="text-[15px] text-bf-muted">{children}</p>;
export const Big = ({ children, tone = "ink" }: { children: ReactNode; tone?: Tone }) => (
  <div className={`break-words text-[38px] font-extrabold leading-tight tracking-tight tabular-nums lg:text-[44px] ${TONE[tone]}`}>{children}</div>
);

// Choices where one is picked. `label` names the group.
export function Chips<T extends string>({ label, options, value, onChange, on = "s1" }: { label: string; options: { id: T; label: ReactNode }[]; value: T | undefined; onChange: (id: T) => void; on?: "s1" | "s2" }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
          className={`min-h-[44px] rounded-full px-4 text-[15px] font-bold ${o.id === value ? "bg-gold text-bf-ontag" : `${on === "s2" ? "bg-bf-line/60" : "bg-bf-s2"} text-bf-ink hover:text-gold`}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// Two halves of one control ("I spent it" | "Can I afford it?").
export function Segments<T extends string>({ label, options, value, onChange }: { label: string; options: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-bf-s2 p-1">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} className={`min-h-[44px] whitespace-nowrap rounded-full px-4 text-[15px] font-bold ${o.id === value ? "bg-gold text-bf-ontag" : "text-bf-ink hover:text-gold"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, note, on, onChange }: { label: string; note?: ReactNode; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="flex min-h-[44px] items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-[15px] font-semibold">{label}</div>
        {note && <div className="text-[13px] text-bf-muted">{note}</div>}
      </div>
      <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="flex h-11 w-[52px] shrink-0 items-center">
        <span className={`block h-[30px] w-[52px] rounded-full p-1 transition-colors ${on ? "bg-gold" : "bg-bf-line"}`}>
          <span className={`block h-[22px] w-[22px] rounded-full transition-transform ${on ? "translate-x-[22px] bg-bf-ontag" : "bg-bf-ink"}`} />
        </span>
      </button>
    </div>
  );
}

export const INPUT = "h-[50px] w-full rounded-[14px] border border-bf-line bg-bf-bg px-3.5 text-base font-bold text-bf-ink outline-none placeholder:font-normal placeholder:text-bf-muted focus:border-gold";
type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & { label: string; note?: ReactNode; error?: string; value: string; onChange: (v: string) => void };
export function Field({ label, note, error, onChange, ...input }: FieldProps) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] text-bf-muted">
        {label}
      </label>
      <input {...input} id={id} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={note || error ? `${id}-n` : undefined} className={INPUT} />
      {(error || note) && (
        <span id={`${id}-n`} role={error ? "alert" : undefined} className={`text-[13px] ${error ? "text-bf-late" : "text-bf-muted"}`}>
          {error || note}
        </span>
      )}
    </div>
  );
}

// A rupee amount: saved when you leave the box or press Enter, put back when it isn't an amount.
export function AmountField({ label, note, value, onSave, placeholder }: { label: string; note?: ReactNode; value: number | undefined; onSave: (n: number | undefined) => void; placeholder?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const save = () => {
    if (draft === null) return;
    const n = draft.trim() ? parseAmount(draft) : undefined;
    if (n === null) return setBad(true);
    setDraft(null);
    setBad(false);
    if (n !== value) onSave(n);
  };
  return <Field label={label} note={note} error={bad ? "Type an amount, like 65,000." : undefined} inputMode="decimal" placeholder={placeholder} value={draft ?? (value === undefined ? "" : value.toLocaleString("en-IN"))} onChange={setDraft} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} />;
}

export type Part = { label: string; value: number; color: string };
export const COLORS = { bills: PAINT.blue.bg, family: PAINT.pink.bg, kept: PAINT.mint.bg, grey: PAINT.ash.bg, free: PAINT.gold.bg, spend: PAINT.orange.bg, have: "bg-bf-ink", late: "bg-bf-late" };

// One bar cut into parts, each as wide as its amount; what is over goes unfilled up to `max`.
export function SplitBar({ parts, label, max }: { parts: Part[]; label: string; max?: number }) {
  const shown = parts.filter((p) => p.value > 0);
  const rest = (max ?? 0) - shown.reduce((n, p) => n + p.value, 0);
  return (
    <div role="img" aria-label={`${label}: ${shown.map((p) => `${p.label} ${rs(p.value)}`).join(", ")}`} className="flex h-3 gap-[2px] overflow-hidden rounded-full bg-bf-line/60">
      {shown.map((p) => (
        <span key={p.label} className={`min-w-[4px] ${p.color}`} style={{ flex: `${p.value} 1 0` }} />
      ))}
      {rest > 0 && <span style={{ flex: `${rest} 1 0` }} />}
    </div>
  );
}
// What the colours of a bar or ring are, with their amounts.
export const Legend = ({ parts }: { parts: Part[] }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
    {parts.map((p) => <li key={p.label} className="flex items-center gap-1.5"><span aria-hidden className={`h-2.5 w-2.5 rounded-full ${p.color}`} /><span className="text-bf-muted">{p.label}</span> <b className="tabular-nums">{rs(p.value)}</b></li>)}
  </ul>
);

// A bar filled to `value` of `max`.
export function Bar({ value, max, color = COLORS.free, label }: { value: number; max: number; color?: string; label: string }) {
  return (
    <div role="img" aria-label={label} className="h-3 overflow-hidden rounded-full bg-bf-line/60">
      <div className={`h-full rounded-full ${color}`} style={{ width: `${max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0}%` }} />
    </div>
  );
}

// A question answered in place: the delete buttons use it, so nothing goes on one tap.
export function Confirm({ children, question, yes, onYes, look = "danger" }: { children: ReactNode; question: string; yes: string; onYes: () => void; look?: Look }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Btn look={look} wide onClick={() => setAsking(true)}>{children}</Btn>;
  return (
    <div role="alertdialog" aria-label={question} className="space-y-3 rounded-2xl bg-bf-s2 p-3">
      <p className="text-sm">{question}</p>
      <div className="grid grid-cols-2 gap-2">
        <Btn look="raised" onClick={() => { setAsking(false); onYes(); }}>{yes}</Btn>
        <Btn look="raised" onClick={() => setAsking(false)}>Keep it</Btn>
      </div>
    </div>
  );
}

export const SelectField = ({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) => {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] text-bf-muted">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>
        {children}
      </select>
    </div>
  );
};
