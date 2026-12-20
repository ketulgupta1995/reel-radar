"use client";

import { MAX_BACKUP_CHARS } from "@/lib/savingsLimits";
import { useCallback, useEffect, useState } from "react";
import {
  CATEGORIES,
  ME,
  deleteAllMoney,
  exportMoney,
  exportMoneyCsv,
  loadSettings,
  peopleOf,
  removePerson,
  restoreMoney,
  savePerson,
  setValue,
  syncMoney,
  useMoneySync,
  valueOf,
  type MoneySettings,
  type Person,
} from "@/lib/money";
import { DEFAULT_TAX_SLAB, inflation, setInflation, setTaxSlab, taxSlab, taxSlabSet } from "@/lib/savings";
import { logout } from "@/components/LogoutButton";
import { Avatar, CARD, FIELD, MoneyShell } from "../shared";

const splitNames = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export default function MoneySettingsPage() {
  const [settings, setSettings] = useState<MoneySettings | null>(null);
  const reload = useCallback(() => setSettings(loadSettings()), []);

  useEffect(() => {
    reload();
    syncMoney().then((changed) => {
      if (changed) reload();
    });
  }, [reload]);
  useMoneySync(reload);

  if (!settings) {
    return <MoneyShell active="settings" />;
  }
  const people = peopleOf(settings);
  const [me, ...family] = people;

  return (
    <MoneyShell active="settings" wide={false}>
      <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">Settings</h1>
      <section className={CARD}>
        <h2 className="flex items-center gap-2 font-extrabold">
          <Avatar person={me} people={people} /> You
        </h2>
        <p className="mb-3 mt-1 text-sm text-bf-ink/60">
          Your name as it shows in Google Pay, so a payment a family member receives from you counts as paying them back. Separate several with commas.
        </p>
        <NamesField
          label="Your names in Google Pay"
          value={me.aliases.join(", ")}
          placeholder="Your full name"
          onSave={(v) => {
            savePerson({ id: ME, name: "Me", aliases: splitNames(v) });
            reload();
          }}
        />
      </section>

      <section className={CARD}>
        <h2 className="font-extrabold">Family</h2>
        <p className="mb-3 mt-1 text-sm text-bf-ink/60">
          People whose spending you pay back. Add every name they show up under in a statement, so the money you send them is matched.
        </p>
        <ul className="space-y-3">
          {family.map((p) => (
            <FamilyRow key={p.id} person={p} people={people} onChange={reload} />
          ))}
        </ul>
        <AddPerson onAdd={reload} />
      </section>

      <section className={CARD}>
        <h2 className="font-extrabold">Monthly money</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <AmountField label="Monthly income" value={valueOf(settings, "income")} onSave={(v) => setSettings(setValue("income", v))} />
          <AmountField label="Savings goal" value={valueOf(settings, "goal")} onSave={(v) => setSettings(setValue("goal", v))} />
          <AmountField label="Spending limit" value={valueOf(settings, "limit:total")} onSave={(v) => setSettings(setValue("limit:total", v))} />
        </div>
      </section>

      <section className={CARD}>
        <h2 className="font-extrabold">Savings tax</h2>
        <p className="mb-3 mt-1 text-sm text-bf-ink/60">
          Used for the after-tax FD numbers and the tax set aside from Free savings. Pick the slab you pay; 4% cess is added on top, so 30% is taxed at 31.2%.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="mb-1 block text-bf-ink/70">Tax slab</span>
            <select
              aria-label="Tax slab"
              value={taxSlab()}
              onChange={(e) => {
                setTaxSlab(Number(e.target.value));
                reload();
              }}
              className={`${FIELD} w-full bg-bf-s1`}
            >
              {SLABS.map((s) => (
                <option key={s} value={s}>
                  {s}% (+4% cess)
                </option>
              ))}
            </select>
            {!taxSlabSet() && <span className="mt-1 block text-xs text-bf-ink/60">Not confirmed yet, so {DEFAULT_TAX_SLAB}% is used.</span>}
          </label>
          <PercentField label="Inflation (% a year)" value={inflation()} max={20} onSave={(v) => { setInflation(v); reload(); }} />
        </div>
      </section>

      <section className={CARD}>
        <h2 className="font-extrabold">Limits by category</h2>
        <p className="mb-3 mt-1 text-sm text-bf-ink/60">Leave blank for no limit. These count everyone&apos;s spending, sisters included.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {CATEGORIES.map((c) => (
            <AmountField
              key={c.id}
              label={c.label}
              value={valueOf(settings, `limit:${c.id}`)}
              onSave={(v) => setSettings(setValue(`limit:${c.id}`, v))}
            />
          ))}
        </div>
      </section>

      <Backup onRestored={reload} />
      <DeleteAll onDeleted={reload} />
      {/* The site-wide Log out button is hidden on a phone, where Money's add buttons and tab bar sit. */}
      <button onClick={logout} className="w-full rounded-2xl bg-bf-s1 px-4 py-3 text-left font-extrabold text-bf-late lg:hidden">
        Log out
      </button>
    </MoneyShell>
  );
}

const SLABS = [0, 5, 10, 15, 20, 25, 30];

// A percent typed here and saved on blur; text that isn't a number from 0 to `max` goes back to the saved value.
function PercentField({ label, value, max, onSave }: { label: string; value: number; max: number; onSave: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-bf-ink/70">{label}</span>
      <input
        aria-label={label}
        inputMode="decimal"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))}
        onBlur={() => {
          const n = Number(text);
          if (text.trim() === "" || !Number.isFinite(n) || n > max) return setText(String(value));
          if (n !== value) onSave(n);
        }}
        className={`${FIELD} w-full`}
      />
    </label>
  );
}

const OUTLINE = "rounded-lg border border-bf-line px-4 py-2 text-sm text-bf-ink/80 hover:border-gold/40 hover:text-gold";

function readText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

function Backup({ onRestored }: { onRestored: () => void }) {
  const [message, setMessage] = useState("");
  const restore = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BACKUP_CHARS) return setMessage("That file is too big to be a Money backup.");
    try {
      const { txns, savings, skipped } = await restoreMoney(await readText(file));
      const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
      setMessage(`Restored ${plural(txns, "transaction")}${savings ? `, ${plural(savings, "savings record")}` : ""} and the settings from the backup${skipped ? ` (${skipped} skipped)` : ""}.`);
      onRestored();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Couldn't read that file.");
    }
  };
  return (
    <section className={CARD}>
      <h2 className="font-extrabold">Backup &amp; export</h2>
      <p className="mb-3 mt-1 text-sm text-bf-ink/60">
        A backup holds every transaction, family member, limit and learned category, and your savings holdings, monthly values, big expenses and monthly items. The CSV lists every transaction, for Excel or Google Sheets.
      </p>
      <div className="flex flex-wrap gap-2">
        <button onClick={exportMoney} className={OUTLINE}>
          Download backup (JSON)
        </button>
        <button onClick={exportMoneyCsv} className={OUTLINE}>
          Download transactions (CSV)
        </button>
        <label className={`${OUTLINE} cursor-pointer`}>
          Restore from backup
          <input
            aria-label="Backup file"
            type="file"
            accept="application/json,.json"
            onChange={(e) => {
              void restore(e.target.files?.[0]);
              e.target.value = "";
            }}
            className="sr-only"
          />
        </label>
      </div>
      <p className="mt-2 text-xs text-bf-ink/40">Restoring adds to what&apos;s here; nothing is deleted.</p>
      {message && (
        <p role="status" className="mt-3 text-sm text-bf-ink/70">
          {message}
        </p>
      )}
    </section>
  );
}

// Deleting everything takes a second click, since it can't be undone.
function DeleteAll({ onDeleted }: { onDeleted: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const run = async () => {
    setBusy(true);
    const ok = await deleteAllMoney();
    setBusy(false);
    setConfirming(false);
    setMessage(ok ? "All money data was deleted." : "Couldn't reach the server, so nothing was deleted. Try again when you're online.");
    onDeleted();
  };
  return (
    <section className={CARD}>
      <h2 className="font-extrabold text-red-300">Delete all data</h2>
      <p className="mb-3 mt-1 text-sm text-bf-ink/60">
        Removes every transaction, family member, limit, learned category and all your savings data (holdings, monthly values, big expenses, monthly items) from the Money app, on all your devices. This can&apos;t be undone.
      </p>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-red-300">Delete everything?</span>
          <button onClick={run} disabled={busy} className="rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-bf-ink disabled:opacity-40">
            {busy ? "Deleting…" : "Yes, delete everything"}
          </button>
          <button onClick={() => setConfirming(false)} disabled={busy} className="rounded-lg px-4 py-2 text-sm text-bf-ink/70 hover:text-bf-ink disabled:opacity-40">
            Cancel
          </button>
        </div>
      ) : (
        <button
          onClick={() => {
            setMessage("");
            setConfirming(true);
          }}
          className="rounded-lg border border-red-500/40 px-4 py-2 text-sm text-red-300 hover:bg-red-500/10"
        >
          Delete all money data
        </button>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm text-bf-ink/70">
          {message}
        </p>
      )}
    </section>
  );
}

// A rupee amount, saved when the field loses focus.
function AmountField({ label, value, onSave }: { label: string; value: number | undefined; onSave: (v: number | undefined) => void }) {
  const [text, setText] = useState(value ? String(value) : "");
  useEffect(() => setText(value ? String(value) : ""), [value]);
  return (
    <label className="block text-sm">
      <span className="mb-1 block text-bf-ink/70">{label}</span>
      <input
        aria-label={label}
        inputMode="decimal"
        placeholder="₹"
        value={text}
        onChange={(e) => setText(e.target.value.replace(/[^\d.]/g, ""))}
        onBlur={() => {
          const n = Number(text);
          if ((n || undefined) !== value) onSave(n > 0 ? n : undefined);
        }}
        className={`${FIELD} w-full`}
      />
    </label>
  );
}

function NamesField({ label, value, placeholder, onSave }: { label: string; value: string; placeholder: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      aria-label={label}
      placeholder={placeholder}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text !== value && onSave(text)}
      className={`${FIELD} w-full`}
    />
  );
}

function FamilyRow({ person, people, onChange }: { person: Person; people: Person[]; onChange: () => void }) {
  return (
    <li className="space-y-2 rounded-xl bg-bf-s2 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2.5 font-medium">
          <Avatar person={person} people={people} />
          {person.name}
        </span>
        <button
          onClick={() => {
            removePerson(person.id);
            onChange();
          }}
          aria-label={`Remove ${person.name}`}
          className="text-xs text-bf-ink/45 hover:text-red-400"
        >
          Remove
        </button>
      </div>
      <NamesField
        label={`${person.name}'s names in Google Pay`}
        value={person.aliases.join(", ")}
        placeholder="Names in Google Pay, comma separated"
        onSave={(v) => {
          savePerson({ ...person, aliases: splitNames(v) });
          onChange();
        }}
      />
    </li>
  );
}

function AddPerson({ onAdd }: { onAdd: () => void }) {
  const [name, setName] = useState("");
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    savePerson({ name, aliases: [name] });
    setName("");
    onAdd();
  };
  return (
    <form onSubmit={add} className="mt-3 flex gap-2">
      <input aria-label="Name" placeholder="Name, e.g. Priya Sharma" value={name} onChange={(e) => setName(e.target.value)} className={`${FIELD} min-w-0 flex-1`} />
      <button type="submit" disabled={!name.trim()} className="rounded-xl bg-gold px-4 py-2 text-sm font-semibold text-bf-ontag disabled:opacity-40">
        Add
      </button>
    </form>
  );
}
