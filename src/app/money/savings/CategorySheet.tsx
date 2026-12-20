"use client";

import { useState } from "react";
import { MAX_NAME } from "@/lib/savingsLimits";
import { removeCategory, saveCategory, type Holding, type SavingsCategory } from "@/lib/savings";
import { FIELD, Sheet } from "../shared";
import { MoneyIcon } from "../MoneyIcon";

const PALETTE = ["#f87171", "#fb923c", "#a3e635", "#2dd4bf", "#38bdf8", "#818cf8", "#e879f9", "#fb7185"];

// One category's name: edited as a draft, saved on Enter, blur or Escape; a rejected name reverts.
function NameField({ category, rename }: { category: SavingsCategory; rename: (c: SavingsCategory, value: string) => boolean }) {
  const [draft, setDraft] = useState(category.name);
  const commit = () => {
    if (!rename(category, draft)) setDraft(category.name);
  };
  return (
    <input
      aria-label={`Name of ${category.name}`}
      value={draft}
      maxLength={MAX_NAME}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        // The sheet closes on Escape without a blur, so save the name first.
        if (e.key === "Escape") commit();
      }}
      onBlur={commit}
      className={`${FIELD} min-w-0 flex-1`}
    />
  );
}

// Add, rename, reorder and remove categories. Each change is saved as it is made.
export function CategorySheet({
  categories,
  holdings,
  onClose,
  onChanged,
}: {
  categories: SavingsCategory[];
  holdings: Holding[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");

  const add = () => {
    if (!name.trim()) return setMessage("Give the category a name.");
    if (taken(name.trim())) return setMessage("There is already a category with that name.");
    saveCategory({ name: name.trim(), color: PALETTE[categories.length % PALETTE.length], order: categories.length });
    setName("");
    setMessage("");
    onChanged();
  };

  const taken = (value: string, except?: string) => categories.some((c) => c.id !== except && c.name.toLowerCase() === value.toLowerCase());

  // Returns whether the name was accepted; a blank, unchanged or duplicate name leaves the category as it is.
  const rename = (c: SavingsCategory, value: string): boolean => {
    const next = value.trim();
    if (!next) return false;
    if (next === c.name) return true;
    if (taken(next, c.id)) {
      setMessage("There is already a category with that name.");
      return false;
    }
    saveCategory({ ...c, name: next });
    setMessage("");
    onChanged();
    return true;
  };

  const move = (index: number, by: -1 | 1) => {
    const list = [...categories];
    [list[index], list[index + by]] = [list[index + by], list[index]];
    list.forEach((c, i) => {
      if (c.order !== i) saveCategory({ ...c, order: i });
    });
    onChanged();
  };

  const remove = (c: SavingsCategory) => {
    const count = holdings.filter((h) => h.categoryId === c.id).length;
    if (count > 0) return setMessage(`${c.name} still has ${count} holding${count === 1 ? "" : "s"}. Move or delete them first.`);
    if (!removeCategory(c.id)) return setMessage(`${c.name} is a built-in category. You can rename it, not remove it.`);
    setMessage("");
    onChanged();
  };

  return (
    <Sheet title="Categories" onClose={onClose}>
      <ul className="space-y-2">
        {categories.map((c, i) => (
          <li key={c.id} className="flex items-center gap-2">
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.color }} />
            <NameField key={c.name} category={c} rename={rename} />
            <button aria-label={`Move ${c.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="h-11 w-11 rounded-xl border border-bf-line/60 disabled:opacity-30">
              ↑
            </button>
            <button aria-label={`Move ${c.name} down`} disabled={i === categories.length - 1} onClick={() => move(i, 1)} className="h-11 w-11 rounded-xl border border-bf-line/60 disabled:opacity-30">
              ↓
            </button>
            <button aria-label={`Remove ${c.name}`} onClick={() => remove(c)} className="flex h-11 w-11 items-center justify-center rounded-xl border border-bf-line/60 text-red-300">
              <MoneyIcon name="close" size={18} />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2">
        <input aria-label="New category name" value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} placeholder="New category" className={`${FIELD} min-w-0 flex-1`} />
        <button onClick={add} className="min-h-11 rounded-xl bg-gold px-4 text-sm font-semibold text-bf-ontag">
          Add
        </button>
      </div>
      {message && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {message}
        </p>
      )}
    </Sheet>
  );
}
