"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { placeMissing, saveMonth, typeBalance } from "@/lib/money/moneyActions";
import { balanceOf, dateOf, gaps, spendAccount, withBalance, type MoneyData } from "@/lib/money/moneyNow";
import { checkIn, heldBefore, monthPlan, typedAccounts } from "@/lib/money/moneyPlan";
import type { Holding } from "@/lib/money/savings";
import { categoryOf, holdingValue, monthOf, renewalPrompts, shiftMonth } from "@/lib/money/savingsMath";
import { MoneyIcon, type MoneyIconName } from "../MoneyIcon";
import { NoBalance } from "../NowParts";
import { MoneyShell } from "../shared";
import { Btn, Card, Chips, Field, Muted, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { dayMonth, dayName, longDay, monthName, rs } from "../format";
import { formatAmount, parseAmount } from "../savings/amount";
import { Amount } from "../savings/boxes";
import { Pairs, RenewalAsk } from "../savings/parts";

type Place = "home" | "me" | "saved" | "none";
const PLACES: { id: Place; label: string; icon?: MoneyIconName }[] = [
  { id: "home", label: "Family home", icon: "house" },
  { id: "me", label: "Me", icon: "me" },
  { id: "saved", label: "I moved it to savings", icon: "grow" },
  { id: "none", label: "Leave it as not recorded" },
];

// The weekly check-in: one number, the main bank balance, and where the money nobody recorded went. The first one of a
// month asks for every account.
export default function CheckInPage() {
  const { data, reload } = useMoney();
  if (!data) return <MoneyShell active="now" />;
  const c = checkIn(data);
  const month = c?.kind === "month";
  const n = c?.numbers ?? 1;
  return (
    <MoneyShell active="now" title={month ? `${monthName(monthOf(data.today))} check-in` : "Check-in"} kicker={month ? `All your accounts, about ${n > 8 ? 5 : 3} minutes` : `${longDay(data.today)}, one number`} back={{ href: "/money", label: "Now" }} wide={false}>
      {c ? <Form data={data} month={month} reload={reload} /> : <NoBalance data={data} onSaved={reload} />}
    </MoneyShell>
  );
}

function Form({ data, month, reload }: { data: MoneyData; month: boolean; reload: () => void }) {
  const router = useRouter();
  const [bankText, setBankText] = useState("");
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [put, setPut] = useState<Record<string, string>>({}); // how much of an account's change came from the bank
  const [place, setPlace] = useState<Place>("none");
  const [error, setError] = useState("");
  const { savings, today } = data;
  const now = monthOf(today);
  const account = spendAccount(savings, "bank")!;
  const was = account.balances?.filter((b) => dateOf(b.at) !== today).at(-1);
  const expected = balanceOf(data, "bank");
  const bank = bankText.trim() ? parseAmount(bankText) : null;

  const accounts = month ? typedAccounts(data) : [];
  const text = (h: Holding) => typed[h.id] ?? formatAmount(holdingValue(h, now, savings.snapshots));
  // Nothing to compare with the first time an account gets an amount.
  const isNew = (h: Holding) => heldBefore(data, h.id) <= 0;
  const change = (h: Holding) => (isNew(h) ? 0 : (parseAmount(text(h)) ?? heldBefore(data, h.id)) - heldBefore(data, h.id));
  // What a bank account gained or lost went from or to your main bank; with anything that has a price, only you know.
  const putText = (h: Holding) => put[h.id] ?? (categoryOf(h, savings.categories) === "bank" ? formatAmount(Math.abs(change(h))) : "");
  const moved = Object.fromEntries(accounts.filter((h) => Math.abs(change(h)) >= 1 && putText(h).trim()).map((h) => [h.id, (parseAmount(putText(h)) ?? 0) * Math.sign(change(h))]));

  // The same data with what is typed so far, so the rest of the page says what saving it will say.
  const values = Object.entries(moved).map(([id, value]) => ({ key: `moved:${id}:${now}`, value, at: data.now - 1, updatedAt: data.now }));
  const settings = { ...data.settings, values: [...data.settings.values.filter((v) => !values.some((x) => x.key === v.key)), ...values] };
  const next = bank === null ? null : withBalance({ ...data, settings }, bank);
  const gap = next && was ? gaps(next.data).at(-1) : undefined;
  const missing = gap && gap.missing >= 100 ? gap.missing : 0;
  const since = was ? dateOf(was.at) : "";

  const save = () => {
    if (bank === null) return setError("Type your main bank balance first, like 80,300.");
    const bad = accounts.find((h) => parseAmount(text(h)) === null || (putText(h).trim() && parseAmount(putText(h)) === null));
    if (bad) return setError(`${bad.name}: type an amount, like 3,90,000.`);
    if (month) saveMonth(Object.fromEntries(accounts.map((h) => [h.id, parseAmount(text(h))!])), moved);
    typeBalance("bank", bank);
    if (missing && place !== "none") placeMissing(place);
    router.push("/money");
  };

  return (
    <form className="space-y-4 lg:space-y-5" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Card label="Main bank">
        <Field
          label={month ? `${account.name}, main bank` : "What does your main bank show now?"}
          inputMode="decimal" autoFocus placeholder="₹" value={bankText} onChange={(v) => { setBankText(v); setError(""); }}
          error={bankText.trim() && bank === null ? "Type the amount, like 80,300." : undefined}
          note={`${was ? `${daysAgo(since, today)} it was ${rs(was.value)}.` : expected ? "" : "Your first one."} ${account.everyday === undefined ? "The whole balance, as your bank app shows it." : "Include the sweep-in FD, as your bank app does."}`.trim()}
        />
      </Card>
      {month && renewalPrompts(savings.holdings.filter((h) => !h.archivedMonth), now).map((p) => <RenewalAsk key={`${p.holdingId}:${p.date}`} prompt={p} onDone={reload} />)}
      {accounts.length > 0 && (
        <Card title="The rest">
          <Muted>Last month’s numbers are filled in. Change only what moved.</Muted>
          {accounts.map((h) => {
            const d = change(h);
            return (
              <div key={h.id} className="space-y-2">
                <Amount name={h.name} sub={isNew(h) ? "First time" : Math.abs(d) < 1 ? "Same as last month" : `Was ${rs(heldBefore(data, h.id))}`} value={text(h)} changed={Math.abs(d) >= 1} bad={parseAmount(text(h)) === null} onChange={(v) => { setTyped({ ...typed, [h.id]: v }); setError(""); }} />
                {Math.abs(d) >= 1 && (
                  <div className="rounded-xl bg-bf-s2/60 p-3">
                    <Field label={d > 0 ? "How much of that did you put in?" : "How much of that did you take out?"} inputMode="decimal" placeholder="0" value={putText(h)} onChange={(v) => { setPut({ ...put, [h.id]: v }); setError(""); }} note={categoryOf(h, savings.categories) === "bank" ? undefined : "Leave it blank if only the price moved."} />
                  </div>
                )}
              </div>
            );
          })}
        </Card>
      )}
      {gap && (
        <Card title={gap.to - gap.from <= 8 * 86400000 ? "What happened this week" : `Since ${dayMonth(since)}`}>
          <Pairs rows={[
            ["Payments and bills you recorded", rs(gap.left)],
            ...(gap.came > 0 ? [["Came in", rs(gap.came)] as [string, string]] : []),
            ...(missing ? [["Not recorded", rs(missing), "text-gold"] as [string, string, string]] : []),
          ]} />
          <div className="flex justify-between gap-3 border-t border-bf-line/60 pt-3.5 text-[15px]"><b>Left the bank in all</b><b className="tabular-nums">{rs(gap.left + missing)}</b></div>
          {gap.missing <= -100 && <Muted>{rs(-gap.missing)} more is there than expected: interest, a refund, or money someone sent. Nothing to do.</Muted>}
          {next?.salary && <Muted>It looks like your salary has come, so it’s counted.</Muted>}
        </Card>
      )}
      {missing > 0 && (
        <Card title={`Where did the ${rs(missing)} go?`}>
          <Muted>A guess is fine. {place === "saved" ? "Savings don’t count as spent." : "It counts as spent either way."}</Muted>
          <Chips label="Where did it go?" value={place} onChange={setPlace} options={PLACES.map((p) => ({ id: p.id, label: <span className="flex items-center gap-2">{p.icon && <MoneyIcon name={p.icon} size={18} />}{p.label}</span> }))} />
          <TextLink href="/money/import">Or import a statement to find it</TextLink>
        </Card>
      )}
      {month && next && <LastMonth data={next.data} />}
      {error && <p role="alert" className="text-sm text-bf-late">{error}</p>}
      <Btn look="main" wide type="submit">{month ? `Save ${monthName(now)}` : "Done for this week"}</Btn>
    </form>
  );
}

const daysAgo = (date: string, today: string) => {
  const days = Math.round((Date.parse(today) - Date.parse(date)) / 86400000);
  return days === 1 ? "Yesterday" : days <= 7 ? `Last ${dayName(date)}` : `On ${dayMonth(date)}`;
};

// The month that just ended, once its last days are known.
function LastMonth({ data }: { data: MoneyData }) {
  const p = monthPlan(data, shiftMonth(monthOf(data.today), -1));
  if (!p.spent || !p.salary || p.part) return null;
  const met = p.goal ? p.saved >= p.goal : null;
  return (
    <Card title={`Your ${monthName(p.month)}`} right={met !== null && <span className={`text-sm font-bold ${met ? "text-emerald-300" : "text-gold"}`}>{met ? "Goal met" : `${rs(p.goal! - p.saved)} under your goal`}</span>}>
      <Pairs rows={[["Salary", rs(p.salary)], ["Spent", `− ${rs(p.spent)}`]]} />
      <div className="flex justify-between gap-3 border-t border-bf-line/60 pt-3.5 text-[15px]"><b>Saved</b><b className={`tabular-nums ${p.saved < 0 ? "text-bf-late" : "text-emerald-300"}`}>{rs(p.saved)}</b></div>
      <Muted>Changes in share and fund prices are left out of this.</Muted>
    </Card>
  );
}
