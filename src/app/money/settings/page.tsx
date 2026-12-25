"use client";

import { useEffect, useState } from "react";
import { CATEGORIES, ME, categoryOf, deleteAllMoney, exportMoney, exportMoneyCsv, kindLabel, peopleOf, removePerson, removeRule, restoreMoney, savePerson, setValue, valueOf, type CategoryId, type Person } from "@/lib/money";
import type { MoneyData } from "@/lib/moneyNow";
import { enablePush, loadMoneyAsks, loadReminderLead, saveMoneyAsks, stopPush } from "@/lib/push";
import { monthPlan } from "@/lib/moneyPlan";
import { monthOf } from "@/lib/savingsMath";
import { NO_MONEY_ASKS, type MoneyAsks } from "@/lib/reminders";
import { MAX_BACKUP_CHARS } from "@/lib/savingsLimits";
import { DEFAULT_TAX_SLAB, setInflation, setTaxSlab } from "@/lib/savings";
import { logout } from "@/components/LogoutButton";
import { MoneyShell, Sheet, TO_MORE } from "../shared";
import { AmountField, Btn, Card, Confirm, Field, LOOK, Muted, Row, Rows, SelectField, Switch } from "../ui";
import { chooseHide, hideChosen, useMoney } from "../useMoney";
import { ordinal, rs, worded } from "../format";
import { categoryName } from "../words";

type Part = { data: MoneyData; reload: () => void };
const SLABS = [0, 5, 10, 15, 20, 25, 30];
const names = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export default function MoneySettingsPage() {
  const { data, reload } = useMoney();
  if (!data) return <MoneyShell active="settings" />;
  const p = { data, reload };
  return (
    <MoneyShell active="settings" title="Settings" kicker="Money" back={TO_MORE} right={<span className="hidden lg:block"><Btn look="danger" onClick={logout}>Log out</Btn></span>}>
      <div className="gap-5 lg:columns-3 [&>*]:mb-4 [&>*]:break-inside-avoid lg:[&>*]:mb-5">
        <Goals {...p} />
        <Limits {...p} />
        <Taxes {...p} />
        <Family {...p} />
        <Learned {...p} />
        <Privacy reload={reload} />
        <Reminders />
        <YourData reload={reload} />
      </div>
      <span className="lg:hidden"><Btn look="danger" wide onClick={logout}>Log out</Btn></span>
    </MoneyShell>
  );
}

function Goals({ data, reload }: Part) {
  const amount = (label: string, key: string, note?: string) => <AmountField label={label} note={note} value={valueOf(data.settings, key)} onSave={(n) => { setValue(key, n); reload(); }} />;
  const { budget, home, me } = monthPlan(data, monthOf(data.today));
  const goal = valueOf(data.settings, "goal");
  return (
    <Card title="Your plan">
      <div className="grid grid-cols-2 gap-2">
        {amount("Total to reach", "target", valueOf(data.settings, "target") ? worded(valueOf(data.settings, "target")!) : undefined)}
        {amount("Save each month", "goal")}
        {amount("Salary", "income")}
        <SelectField label="Comes on" value={String(valueOf(data.settings, "salaryDay") ?? "")} onChange={(v) => { setValue("salaryDay", v ? Number(v) : undefined); reload(); }}>
          <option value="">Not set</option>
          {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{ordinal(i + 1)}</option>)}
        </SelectField>
        {amount("Family home each month", "budget:home")}
        {!goal && amount("Spending limit", "limit:total")}
      </div>
      <Muted>{!budget ? "Salary less what you save is what a month can spend." : `That leaves ${rs(budget)} a month to spend${home.budget !== undefined && me.budget !== undefined ? `: ${rs(home.budget)} for the family home and ${rs(me.budget)} for you` : ""}.`}</Muted>
      {budget !== null && home.budget !== undefined && me.budget === undefined && <p role="alert" className="text-[13px] text-bf-late">The family home’s amount is more than the month can spend.</p>}
    </Card>
  );
}

function Limits({ data, reload }: Part) {
  const [added, setAdded] = useState<CategoryId[]>([]);
  const set = CATEGORIES.filter((c) => valueOf(data.settings, `limit:${c.id}`) || added.includes(c.id));
  const rest = CATEGORIES.filter((c) => !set.includes(c));
  return (
    <Card title="Category limits">
      {set.length ? (
        <div className="grid grid-cols-2 gap-2">{set.map((c) => <AmountField key={c.id} label={categoryName(c.id)} value={valueOf(data.settings, `limit:${c.id}`)} onSave={(n) => { setValue(`limit:${c.id}`, n); reload(); }} />)}</div>
      ) : (
        <Muted>None yet. A limit here counts everyone’s spending in that category.</Muted>
      )}
      {rest.length > 0 && (
        <SelectField label="Add a limit" value="" onChange={(v) => setAdded([...added, v as CategoryId])}>
          <option value="">Pick a category</option>
          {rest.map((c) => <option key={c.id} value={c.id}>{categoryName(c.id)}</option>)}
        </SelectField>
      )}
    </Card>
  );
}

function Taxes({ data, reload }: Part) {
  const slab = valueOf(data.settings, "taxSlab");
  const inflation = valueOf(data.settings, "inflation") ?? 5;
  return (
    <Card title="Tax and inflation">
      <div className="grid grid-cols-2 gap-2">
        <SelectField label="Tax slab" value={String(slab ?? DEFAULT_TAX_SLAB)} onChange={(v) => { setTaxSlab(Number(v)); reload(); }}>
          {SLABS.map((s) => <option key={s} value={s}>{s}%</option>)}
        </SelectField>
        <Saved label="Inflation (%)" value={String(inflation)} inputMode="decimal" bad={(v) => (v.trim() !== "" && Number(v) >= 0 && Number(v) <= 20 ? "" : "A number from 0 to 20.")} onSave={(v) => { setInflation(Number(v)); reload(); }} />
      </div>
      <Muted>Plus 4% cess on the tax.</Muted>
      {slab === undefined && <Btn wide onClick={() => { setTaxSlab(DEFAULT_TAX_SLAB); reload(); }}>{DEFAULT_TAX_SLAB}% is a guess. Yes, it’s right</Btn>}
    </Card>
  );
}

// Text saved when you leave the box or press Enter.
function Saved({ label, value, onSave, bad, note, inputMode }: { label: string; value: string; onSave: (v: string) => void; bad?: (v: string) => string; note?: string; inputMode?: "decimal" }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
  const save = () => {
    if (draft === null) return;
    const wrong = bad?.(draft);
    if (wrong) return setError(wrong);
    setError("");
    setDraft(null);
    if (draft !== value) onSave(draft);
  };
  return <Field label={label} note={note} error={error || undefined} inputMode={inputMode} value={draft ?? value} onChange={setDraft} onBlur={save} onKeyDown={(e) => e.key === "Enter" && save()} />;
}

function Family({ data, reload }: Part) {
  const [adding, setAdding] = useState<string | null>(null);
  const [me, ...family] = peopleOf(data.settings);
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adding?.trim()) return;
    savePerson({ name: adding.trim(), aliases: [adding.trim()] });
    setAdding(null);
    reload();
  };
  return (
    <Card title="You and family">
      <Saved label="Your names in statements" value={me.aliases.join(", ")} note="Separate several with commas" onSave={(v) => { savePerson({ id: ME, name: "Me", aliases: names(v) }); reload(); }} />
      {family.map((p) => <PersonBox key={p.id} person={p} reload={reload} />)}
      {adding === null ? (
        <Btn wide onClick={() => setAdding("")}>Add a person</Btn>
      ) : (
        <form onSubmit={add} className="flex items-end gap-2">
          <div className="flex-1"><Field label="Full name, as statements show it" autoFocus value={adding} maxLength={80} onChange={setAdding} /></div>
          <Btn type="submit" disabled={!adding.trim()}>Add</Btn>
        </form>
      )}
      <Muted>People whose spending you pay back. Add every name they show up under, so money you send them is matched.</Muted>
    </Card>
  );
}

const PersonBox = ({ person, reload }: { person: Person; reload: () => void }) => (
  <div className="space-y-2">
    <Saved label={person.name} value={person.aliases.join(", ")} onSave={(v) => { savePerson({ ...person, aliases: names(v) }); reload(); }} />
    <Confirm question={`Remove ${person.name}? Their payments stay, but you won’t see what you owe them.`} yes="Remove" onYes={() => { removePerson(person.id); reload(); }}>Remove {person.name.split(" ")[0]}</Confirm>
  </div>
);

function Learned({ data, reload }: Part) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const rules = data.settings.rules;
  const never = rules.filter((r) => r.kind && r.kind !== "spend").length;
  const shown = rules.filter((r) => r.payee.toLowerCase().includes(find.trim().toLowerCase())).sort((a, b) => a.payee.localeCompare(b.payee));
  return (
    <Card title="What it has learned">
      <Muted>{rules.length ? `${rules.length} payee${rules.length === 1 ? " has" : "s have"} a category${never ? `, and ${never} ${never === 1 ? "is" : "are"} never counted as spending` : ""}.` : "Nothing yet. When you file a payment, its payee is remembered."}</Muted>
      {rules.length > 0 && <Btn wide onClick={() => setOpen(true)}>See and change</Btn>}
      {open && (
        <Sheet title="What it has learned" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            <Field label="Find a payee" value={find} onChange={setFind} />
            <Muted>Forget one, and the next payment to it is asked about again. Payments already here stay as they are.</Muted>
            <Rows>{shown.map((r) => <Row key={r.payee} icon={r.category} title={r.payee} sub={r.kind && r.kind !== "spend" ? kindLabel({ kind: r.kind, saved: r.saved }) : categoryOf(r.category).label} action={<Btn label={`Forget ${r.payee}`} onClick={() => { removeRule(r.payee); reload(); }}>Forget</Btn>} />)}</Rows>
          </div>
        </Sheet>
      )}
    </Card>
  );
}

function Privacy({ reload }: { reload: () => void }) {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(hideChosen()), []);
  return <Card title="Privacy"><Switch label="Hide amounts until tapped" note="For when others can see your screen" on={on} onChange={(v) => { chooseHide(v); setOn(v); reload(); }} /></Card>;
}

const ASKS: { id: keyof MoneyAsks; label: string; note?: string }[] = [
  { id: "statements", label: "Import statements", note: "On the 1st" },
  { id: "balance", label: "Type your bank balance", note: "Every Sunday" },
  { id: "bills", label: "Bills due tomorrow" },
];

function Reminders() {
  const [asks, setAsks] = useState<MoneyAsks>(NO_MONEY_ASKS);
  const [said, setSaid] = useState("");
  useEffect(() => {
    const saved = loadMoneyAsks();
    setAsks(saved);
    // Keeps the server's copy current (time zone, a subscription the browser replaced).
    if (Object.values(saved).some(Boolean) && typeof Notification !== "undefined" && Notification.permission === "granted") void enablePush(loadReminderLead());
  }, []);
  const change = async (id: keyof MoneyAsks, on: boolean) => {
    setSaid("");
    if (on) {
      if (typeof Notification === "undefined") return setSaid("This browser can’t show notifications.");
      const allowed = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (allowed !== "granted") return setSaid("Notifications are blocked for this site. Allow them in the browser’s settings first.");
    }
    const next = { ...asks, [id]: on };
    saveMoneyAsks(next);
    setAsks(next);
    if (!on) return void stopPush();
    if (!(await enablePush(loadReminderLead()))) {
      saveMoneyAsks(asks);
      setAsks(asks);
      setSaid("Couldn’t turn it on: reminders with the app closed aren’t set up, or you’re offline.");
    }
  };
  return (
    <Card title="Reminders">
      {ASKS.map((a) => <Switch key={a.id} label={a.label} note={a.note} on={asks[a.id]} onChange={(on) => void change(a.id, on)} />)}
      {said && <p role="alert" className="text-sm text-bf-late">{said}</p>}
      <Muted>At 9 in the morning, on this device. Reminders never show amounts.</Muted>
    </Card>
  );
}

const readText = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function YourData({ reload }: { reload: () => void }) {
  const [said, setSaid] = useState("");
  const [busy, setBusy] = useState(false);
  const restore = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BACKUP_CHARS) return setSaid("That file is too big to be a Money backup.");
    try {
      const { txns, savings, skipped } = await restoreMoney(await readText(file));
      setSaid(`Restored ${many(txns, "payment")}${savings ? `, ${many(savings, "savings record")}` : ""} and the settings${skipped ? ` (${skipped} skipped)` : ""}.`);
      reload();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : "Couldn’t read that file.");
    }
  };
  const wipe = async () => {
    setBusy(true);
    const ok = await deleteAllMoney();
    setBusy(false);
    setSaid(ok ? "All money data was deleted." : "Couldn’t reach the server, so nothing was deleted. Try again when you’re online.");
    reload();
  };
  return (
    <Card title="Your data">
      <Btn wide onClick={exportMoney}>Download a backup</Btn>
      <Btn wide onClick={exportMoneyCsv}>Download payments for Excel</Btn>
      <label className={`${LOOK.plain} w-full cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-gold`}>
        Restore a backup
        <input aria-label="Backup file" type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <Muted>Restoring adds to what’s here; nothing is deleted. The files aren’t encrypted, so keep them somewhere safe.</Muted>
      {busy ? <Muted>Deleting…</Muted> : <Confirm question="Delete every payment, account, bill, limit and family member, on all your devices? This can’t be undone. Download a backup first." yes="Delete everything" onYes={() => void wipe()}>Delete all money data</Confirm>}
      {said && <p role="status" className="text-sm">{said}</p>}
    </Card>
  );
}
