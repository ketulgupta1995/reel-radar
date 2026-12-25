"use client";

// The building blocks of Money's screens: cards, rows, choices, switches, fields and buttons.

import { useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import Link from "next/link";
import { MoneyIcon, type MoneyIconName } from "./MoneyIcon";
import { rs } from "./format";
import type { CategoryId } from "@/lib/money/money";
import { parseAmount } from "./savings/amount";

export type Tone = "ink" | "muted" | "soft" | "gold" | "good" | "late";
export const TONE: Record<Tone, string> = { ink: "text-bf-ink", muted: "text-bf-muted", soft: "text-bf-ink/85", gold: "text-gold", good: "text-emerald-300", late: "text-bf-late" };

const BTN = "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold disabled:opacity-45";
export const LOOK = {
  main: `${BTN} min-h-[52px] bg-gold font-black text-bf-ontag hover:bg-gold/90`,
  plain: `${BTN} bg-bf-s2 text-bf-ink hover:bg-bf-line/60`,
  raised: `${BTN} bg-bf-line/60 text-bf-ink hover:bg-bf-line`, // on a tile, which is bf-s2 itself
  danger: `${BTN} bg-bf-s2 text-bf-late hover:bg-bf-line/60`,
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
    <span className={`relative flex min-h-[44px] min-w-0 items-center gap-2 rounded-xl px-3.5 text-sm font-extrabold focus-within:outline focus-within:outline-2 focus-within:outline-gold ${on ? "bg-bf-ink text-bf-bg" : "bg-bf-s2 text-bf-ink"}`}>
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

// One line that opens something: a card of its own.
export const LineLink = ({ href, icon, tone = "ink", title, sub, value, valueTone = "muted" }: { href: string; icon: MoneyIconName | CategoryId; tone?: Tone; title: ReactNode; sub?: ReactNode; value?: ReactNode; valueTone?: Tone }) => (
  <Link href={href} className="flex min-h-[56px] items-center gap-3 rounded-2xl bg-bf-s1 px-4 py-3 text-[15px] hover:bg-bf-s2">
    <span className={TONE[tone]}><MoneyIcon name={icon} /></span>
    <span className="min-w-0 flex-1">
      <span className="block break-words font-bold">{title}</span>
      {sub && <span className="block text-[13px] text-bf-muted">{sub}</span>}
    </span>
    {value !== undefined && <span className={`shrink-0 text-sm font-bold tabular-nums ${TONE[valueTone]}`}>{value}</span>}
    <MoneyIcon name="next" size={18} className="text-bf-muted" />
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
    <section aria-label={label ?? title} className={`flex min-w-0 flex-col gap-3.5 rounded-2xl bg-bf-s1 p-[18px] ${edge}`}>
      {title && (
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[19px] font-extrabold leading-tight">{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export const Rows = ({ children, label }: { children: ReactNode; label?: string }) => (
  <ul aria-label={label} className="divide-y divide-bf-line/60">
    {children}
  </ul>
);

export const IconTile = ({ name, tone = "ink" }: { name: MoneyIconName | CategoryId; tone?: Tone }) => (
  <span aria-hidden className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-bf-s2 ${TONE[tone]}`}>
    <MoneyIcon name={name} />
  </span>
);

// A line in a list: an icon, a name with a smaller line under it, an amount, and maybe a button. With `href` or
// `onClick` the name opens something, and its press area covers the row (not the button).
export function Row({ icon, dot, title, sub, value, tone = "ink", action, href, onClick, label }: { icon?: MoneyIconName | CategoryId; dot?: string; title: ReactNode; sub?: ReactNode; value?: ReactNode; tone?: Tone; action?: ReactNode; href?: string; onClick?: () => void; label?: string }) {
  const press = "text-left font-bold after:absolute after:inset-0 hover:text-gold";
  return (
    <li className="relative flex items-center gap-3 py-2.5">
      {icon && <IconTile name={icon} />}
      {dot && <span aria-hidden className={`mt-1 h-3 w-3 shrink-0 self-start rounded ${dot}`} />}
      <div className="min-w-0 flex-1 text-[15px]">
        <div className="break-words font-bold">
          {href ? <Link href={href} aria-label={label} className={press}>{title}</Link> : onClick ? <button type="button" onClick={onClick} aria-label={label} className={press}>{title}</button> : title}
        </div>
        {sub && <div className="text-[13px] text-bf-muted">{sub}</div>}
      </div>
      {value !== undefined && <span className={`shrink-0 text-[15px] font-extrabold tabular-nums ${TONE[tone]}`}>{value}</span>}
      {action && <span className="relative z-10 shrink-0">{action}</span>}
    </li>
  );
}

// Something waiting for an answer: an icon, what it is, and the button that deals with it.
export const Need = ({ icon, tone, title, sub, action }: { icon: MoneyIconName; tone: string; title: ReactNode; sub: ReactNode; action: ReactNode }) => (
  <li className="flex flex-wrap items-center gap-3 rounded-xl bg-bf-s2 p-3">
    <span className={tone}>
      <MoneyIcon name={icon} size={22} />
    </span>
    <div className="min-w-0 flex-[1_1_150px]">
      <div className="text-[15px] font-bold">{title}</div>
      <div className="text-[13px] text-bf-muted">{sub}</div>
    </div>
    {action}
  </li>
);

export const Tile = ({ label, value, sub, tone = "ink" }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone }) => (
  <div className="min-w-0 rounded-xl bg-bf-s2 p-3">
    <div className="text-[13px] text-bf-muted">{label}</div>
    <div className={`text-lg font-extrabold tabular-nums ${TONE[tone]}`}>{value}</div>
    {sub && <div className="text-[13px] text-bf-muted">{sub}</div>}
  </div>
);

export const Muted = ({ children }: { children: ReactNode }) => <p className="text-sm text-bf-muted">{children}</p>;
export const Kicker = ({ children }: { children: ReactNode }) => <p className="text-[15px] text-bf-muted">{children}</p>;
export const Big = ({ children, tone = "ink", size = "md" }: { children: ReactNode; tone?: Tone; size?: "md" | "lg" }) => (
  <div className={`break-words font-black leading-none tracking-tight tabular-nums [font-stretch:112%] ${size === "lg" ? "text-[60px] max-[374px]:text-[48px] lg:text-[96px]" : "text-[40px]"} ${TONE[tone]}`}>{children}</div>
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
          className={`min-h-[44px] rounded-xl px-3.5 text-sm font-extrabold ${o.id === value ? "bg-bf-ink text-bf-bg" : `${on === "s2" ? "bg-bf-line/60" : "bg-bf-s2"} text-bf-ink hover:text-gold`}`}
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
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-bf-s2 p-1">
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)} className={`min-h-[44px] rounded-xl px-2 text-sm font-extrabold ${o.id === value ? "bg-bf-ink text-bf-bg" : "text-bf-ink hover:text-gold"}`}>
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
        <div className="text-[15px] font-bold">{label}</div>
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

export const INPUT = "h-[46px] w-full rounded-xl border border-bf-line/60 bg-bf-s2 px-3 text-base font-bold text-bf-ink outline-none placeholder:font-normal placeholder:text-bf-muted focus:border-gold";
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
export const COLORS = { bills: "bg-sky-300", family: "bg-pink-300", kept: "bg-emerald-300", grey: "bg-bf-muted/60", free: "bg-gold", have: "bg-bf-ink", late: "bg-bf-late" };

// One bar cut into parts, each as wide as its amount.
export function SplitBar({ parts, tall = false, label }: { parts: Part[]; tall?: boolean; label: string }) {
  const shown = parts.filter((p) => p.value > 0);
  return (
    <div role="img" aria-label={`${label}: ${shown.map((p) => `${p.label} ${rs(p.value)}`).join(", ")}`} className={`flex gap-[3px] ${tall ? "h-7" : "h-4"}`}>
      {shown.map((p) => (
        <span key={p.label} className={`min-w-[4px] rounded ${p.color}`} style={{ flex: `${p.value} 1 0` }} />
      ))}
    </div>
  );
}

// A bar filled to `value` of `max`, with a white line at `mark`.
export function Bar({ value, max, mark, color = COLORS.free, label }: { value: number; max: number; mark?: number; color?: string; label: string }) {
  const at = (n: number) => `${max > 0 ? Math.min(100, Math.max(0, (n / max) * 100)) : 0}%`;
  return (
    <div role="img" aria-label={label} className="relative h-2.5 rounded-full bg-bf-ink/10">
      <div className={`h-full rounded-full ${color}`} style={{ width: at(value) }} />
      {mark !== undefined && mark > 0 && <span className="absolute -top-1 h-[18px] w-[3px] -translate-x-1/2 rounded bg-bf-ink" style={{ left: at(mark) }} />}
    </div>
  );
}

// A question answered in place: the delete buttons use it, so nothing goes on one tap.
export function Confirm({ children, question, yes, onYes, look = "danger" }: { children: ReactNode; question: string; yes: string; onYes: () => void; look?: Look }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Btn look={look} wide onClick={() => setAsking(true)}>{children}</Btn>;
  return (
    <div role="alertdialog" aria-label={question} className="space-y-3 rounded-xl bg-bf-s2 p-3">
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
