// Short words and rows for payments, people and categories, shared by Money's screens.
import type { ReactNode } from "react";
import { CATEGORIES, ME, isImported, isTheirs, peopleOf, unnamed, type CategoryId, type MoneySettings, type Person, type Txn } from "@/lib/money/money";
import { FAMILY, whoOf } from "@/lib/money/moneyPlan";
import { balanceOf, sources, spendAccount, type MoneyData } from "@/lib/money/moneyNow";
import { MoneyIcon, type MoneyIconName } from "./MoneyIcon";
import { Chips, Row, type Tone } from "./ui";
import { clock, dayMonth, inr, listed, moment } from "./format";

const SHORT: Partial<Record<CategoryId, string>> = { food: "Food", entertainment: "Fun", family: "Money sent", personal: "Personal", bills: "Bills" };
export const categoryName = (id: CategoryId) => SHORT[id] ?? CATEGORIES.find((c) => c.id === id)?.label.split(" ")[0] ?? "Other";

export const firstName = (p: Person | undefined) => (!p ? "Removed person" : p.id === ME ? "Me" : p.name.split(" ")[0]);
export const nameOf = (people: Person[], id: string) => firstName(people.find((p) => p.id === id));
export const whoName = (people: Person[], who: string) => (who === FAMILY ? "Family" : nameOf(people, who)); // of whoOf()
// Whom it was for in the spreadsheet: empty when it isn't spending, and a member's own payment says so.
export const forSheet = (settings: MoneySettings) => (t: Txn) => {
  const people = peopleOf(settings);
  if (isTheirs(t)) return `${nameOf(people, t.personId)}’s own`;
  return !counted(t) || t.kind === "income" || (t.unknown && t.home === undefined) ? "" : whoName(people, whoOf({ settings }, t));
};
// What a payment is called: whom it went to, or for one typed without a name its note or category.
export const titleOf = (t: Txn) => (!isImported(t) && !t.unknown && unnamed(t) ? t.note || categoryName(t.category) : t.payee);
export const APP = { gpay: "Google Pay", paytm: "Paytm", icici: "ICICI Bank" } as const;
export const howPaid = (t: Txn) => (t.source === "cash" ? "cash" : t.source === "manual" ? "bank account" : APP[t.source]);

// Your own statements, and how far each reaches. On ICICI's is everything the apps paid, so an app that is no further isn't here.
export const statements = (data: MoneyData) => sources(data);
// "Statement is up to 10 January", else when the balance was typed.
export function reach(data: MoneyData): string {
  const list = statements(data);
  if (list.length === 1) return `Statement is up to ${dayMonth(list[0].upTo)}`;
  if (list.length) return listed(list.map((s, i) => `${APP[s.app]} ${i ? "" : "is up "}to ${dayMonth(s.upTo)}`));
  const bank = balanceOf(data, "bank");
  return bank ? `Balance typed ${moment(bank.at, data.today)}` : "Import a statement or type your balance";
}

// The "Paid with" choices. Cash is offered once it has been counted (Accounts > Cash); before that it has nothing to come off.
export const paidWith = (data: MoneyData): { id: Txn["source"]; label: string }[] => [
  { id: "manual", label: "Bank account" },
  { id: "gpay", label: APP.gpay },
  { id: "paytm", label: APP.paytm },
  ...(spendAccount(data.savings, "cash") ? [{ id: "cash" as const, label: "Cash" }] : []),
];
// What your last typed payment was paid with.
export const lastPaidWith = ({ txns }: MoneyData): Txn["source"] =>
  txns.filter((t) => !isImported(t) && !t.unknown && !t.cashOut).sort((a, b) => b.updatedAt - a.updatedAt)[0]?.source ?? "manual";

export const incoming = (t: Txn) => t.kind === "refund" || t.kind === "income" || (t.kind === "transfer" && t.dir === "in");
export const counted = (t: Txn) => t.kind !== "transfer" && !isTheirs(t);

export const iconOf = (t: Txn): MoneyIconName | CategoryId => (t.kind === "settlement" ? "family" : t.kind === "transfer" ? (t.saved ? "grow" : t.cashOut ? "cash" : "other") : t.kind === "income" ? "cash" : t.unknown ? "alert" : t.category);
export const whyNot = (t: Txn) => (counted(t) ? undefined : t.saved ? "moved to savings, not counted" : t.cashOut ? "cash you took out, not counted" : "not counted");

// What a payment was, in a few words: "Meera, 9:12 PM, Google Pay".
export function about(t: Txn, settings: MoneySettings, start?: string): string {
  const people = peopleOf(settings);
  const who = whoOf({ settings }, t);
  const spent = counted(t) && t.kind !== "income";
  const what = !counted(t) ? whyNot(t) : t.kind === "settlement" ? "money sent" : t.kind === "spend" ? (t.oneOff && !t.unknown ? "one-off" : undefined) : t.kind;
  return [start, isTheirs(t) ? `${nameOf(people, t.personId)}’s own` : spent && !(t.unknown && t.home === undefined) && titleOf(t) !== whoName(people, who) ? whoName(people, who) : undefined, t.time && clock(t.time), what, t.unknown ? "no record" : howPaid(t), titleOf(t) === t.note ? undefined : t.note].filter(Boolean).join(", ");
}

export const toneOf = (t: Txn): Tone => (!counted(t) ? "muted" : incoming(t) ? "good" : "ink");
export const amountOf = (t: Txn) => `${counted(t) && incoming(t) ? "+" : ""}${inr(t.amount)}`;

export const TxnRow = ({ t, sub, onOpen }: { t: Txn; sub: string; onOpen?: () => void }) => <Row icon={iconOf(t)} title={titleOf(t)} sub={sub} value={amountOf(t)} tone={toneOf(t)} onClick={onOpen} />;

export const editable = (t: Txn) => !isImported(t); // a typed one can be corrected in full; a statement's own facts stay

// Whom a payment can be for: the family as a whole, one member, or you.
export const whoOptions = (people: Person[]): { id: string; label: string; icon?: MoneyIconName }[] => [{ id: FAMILY, label: "Family", icon: "house" }, ...people.filter((p) => p.id !== ME).map((p) => ({ id: p.id, label: firstName(p) })), { id: ME, label: "Me", icon: "me" }];
export const WhoFor = ({ people, value, onChange, all }: { people: Person[]; value: string; onChange: (who: string) => void; all?: string }) => (
  <Chips label="Who it was for" value={value} onChange={onChange} options={[...(all ? [{ id: all, label: "Everyone" as ReactNode }] : []), ...whoOptions(people).map(({ id, label, icon }) => ({ id, label: <span className="flex items-center gap-2">{icon && <MoneyIcon name={icon} size={18} />}{label}</span> as ReactNode }))]} />
);

export function CategoryTiles({ value, onChange, all, onMore }: { value: CategoryId; onChange: (c: CategoryId) => void; all: boolean; onMore: () => void }) {
  const first: CategoryId[] = ["groceries", "bills", "shopping", "education", "food", "health", "transport"];
  const shown = all ? CATEGORIES.map((c) => c.id) : first.includes(value) ? first : [value, ...first.slice(0, 6)];
  const look = (on: boolean) => `flex min-h-[58px] flex-col items-center justify-center gap-1 rounded-2xl px-1 text-xs font-bold ${on ? "bg-gold text-bf-ontag" : "bg-bf-s2 text-bf-ink hover:text-gold"}`;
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
