// Short words and rows for payments, people and categories, shared by Money's screens.
import { CATEGORIES, ME, isImported, type CategoryId, type Person, type Txn } from "@/lib/money/money";
import { MoneyIcon, type MoneyIconName } from "./MoneyIcon";
import { Row, type Tone } from "./ui";
import { clock, inr } from "./format";

const SHORT: Partial<Record<CategoryId, string>> = { food: "Food", entertainment: "Fun", family: "Family", personal: "Personal", bills: "Bills" };
export const categoryName = (id: CategoryId) => SHORT[id] ?? CATEGORIES.find((c) => c.id === id)?.label.split(" ")[0] ?? "Other";

export const firstName = (p: Person | undefined) => (!p ? "Removed person" : p.id === ME ? "Me" : p.name.split(" ")[0]);
export const nameOf = (people: Person[], id: string) => firstName(people.find((p) => p.id === id));
export const APP = { gpay: "Google Pay", paytm: "Paytm" } as const;
export const howPaid = (t: Txn) => (t.source === "cash" ? "cash" : t.source === "manual" ? "typed in" : APP[t.source]);

export const incoming = (t: Txn) => t.kind === "refund" || t.kind === "income" || (t.kind === "transfer" && t.dir === "in");
export const counted = (t: Txn) => t.kind === "spend" || t.kind === "refund" || t.kind === "income";

export const iconOf = (t: Txn): MoneyIconName | CategoryId => (t.kind === "settlement" ? "family" : t.kind === "transfer" ? (t.saved ? "grow" : t.cashOut ? "cash" : "other") : t.kind === "income" ? "cash" : t.unknown ? "alert" : t.category);
const WHY: Partial<Record<Txn["kind"], string>> = { settlement: "paid back, not counted again", transfer: "not counted" };
export const whyNot = (t: Txn) => (t.saved ? "moved to savings, not counted" : t.cashOut ? "cash you took out, not counted" : WHY[t.kind]);

// What a payment was, in a few words: "Me, 9:12 PM, Google Pay".
export function about(t: Txn, people: Person[], start?: string): string {
  const what = !counted(t) ? whyNot(t) : t.kind === "spend" ? (t.oneOff && !t.unknown ? "one-off" : undefined) : t.kind;
  return [start, counted(t) && (people.length > 1 || !start) ? nameOf(people, t.personId) : undefined, t.time && clock(t.time), what, t.unknown ? "no record" : howPaid(t), t.note].filter(Boolean).join(", ");
}

export const toneOf = (t: Txn): Tone => (!counted(t) ? "muted" : incoming(t) ? "good" : "ink");
export const amountOf = (t: Txn) => `${counted(t) && incoming(t) ? "+" : ""}${inr(t.amount)}`;

export const TxnRow = ({ t, sub, onOpen }: { t: Txn; sub: string; onOpen?: () => void }) => <Row icon={iconOf(t)} title={t.payee} sub={sub} value={amountOf(t)} tone={toneOf(t)} onClick={onOpen} />;

export const editable = (t: Txn) => !isImported(t); // a typed one can be corrected in full; a statement's own facts stay

// Whom a payment was for: the family home everyone shares, or just you.
export const WhoFor = ({ home, onChange }: { home: boolean; onChange: (home: boolean) => void }) => (
  <div role="group" aria-label="Who is it for?" className="space-y-2">
    <p className="text-[13px] text-bf-muted">Who is it for?</p>
    <div className="grid grid-cols-2 gap-2">
      {([[true, "Family home", "house"], [false, "Me", "me"]] as const).map(([id, label, icon]) => (
        <button key={label} type="button" aria-pressed={home === id} onClick={() => onChange(id)} className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl text-sm font-extrabold ${home === id ? "bg-bf-ink text-bf-bg" : "bg-bf-s2 text-bf-ink hover:text-gold"}`}>
          <MoneyIcon name={icon} size={18} /> {label}
        </button>
      ))}
    </div>
  </div>
);

export function CategoryTiles({ value, onChange, all, onMore }: { value: CategoryId; onChange: (c: CategoryId) => void; all: boolean; onMore: () => void }) {
  const first: CategoryId[] = ["groceries", "bills", "shopping", "education", "food", "health", "transport"];
  const shown = all ? CATEGORIES.map((c) => c.id) : first.includes(value) ? first : [value, ...first.slice(0, 6)];
  const look = (on: boolean) => `flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-bold ${on ? "bg-bf-ink text-bf-bg" : "bg-bf-s2 text-bf-ink hover:text-gold"}`;
  return (
    <div role="group" aria-label="Category" className="grid grid-cols-4 gap-2">
      {shown.map((id) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)} className={look(id === value)}>
          <MoneyIcon name={id} />
          {categoryName(id)}
        </button>
      ))}
      {!all && (
        <button type="button" onClick={onMore} className={look(false)}>
          <MoneyIcon name="other" />
          More
        </button>
      )}
    </div>
  );
}
