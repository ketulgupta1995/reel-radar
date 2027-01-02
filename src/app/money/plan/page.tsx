"use client";

import { setValue, valueOf } from "@/lib/money/money";
import type { MoneyData } from "@/lib/money/moneyNow";
import { monthPlan } from "@/lib/money/moneyPlan";
import { monthOf } from "@/lib/money/savingsMath";
import { MoneyShell, TO_MORE } from "../shared";
import { AmountField, Btn, COLORS, Card, Legend, Muted, SelectField, SplitBar } from "../ui";
import { useMoney } from "../useMoney";
import { ordinal, rs, worded } from "../format";

// The few amounts everything else follows from: the target, the salary, what to save, and whose the rest is.
export default function PlanPage() {
  const { data, reload } = useMoney();
  if (!data) return <MoneyShell active="plan" />;
  const target = valueOf(data.settings, "target");
  const amount = (label: string, key: string, note?: string, placeholder?: string) => <AmountField label={label} note={note} placeholder={placeholder} value={valueOf(data.settings, key)} onSave={(n) => { setValue(key, n); reload(); }} />;
  return (
    <MoneyShell active="plan" title="Your plan" kicker="What everything else follows from" back={TO_MORE} wide={false}>
      <Card label="The amounts">
        {amount("Target, the total you want to reach", "target", target ? worded(target) : undefined, "1,00,00,000")}
        <div className="grid grid-cols-2 gap-2.5">
          {amount("Salary", "income")}
          <SelectField label="Comes on" value={String(valueOf(data.settings, "salaryDay") ?? "")} onChange={(v) => { setValue("salaryDay", v ? Number(v) : undefined); reload(); }}>
            <option value="">Not set</option>
            {Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{ordinal(i + 1)}</option>)}
          </SelectField>
        </div>
        {amount("Save each month", "goal")}
        {!valueOf(data.settings, "goal") && amount("Or a spending limit for the month", "limit:total")}
        {amount("Family each month", "budget:home", "Groceries, bills, classes. What is left is for you")}
        <Muted>Each is saved when you leave its box.</Muted>
      </Card>
      <EachMonth data={data} />
      <Btn wide href="/money/what-if">Try a what if</Btn>
    </MoneyShell>
  );
}

function EachMonth({ data }: { data: MoneyData }) {
  const { budget, goal, home, me } = monthPlan(data, monthOf(data.today));
  if (!budget) return <Card title="So each month"><Muted>Salary less what you save is what a month can spend. Fill in both to see it.</Muted></Card>;
  const saves = { label: "Save", value: goal ?? 0, color: COLORS.kept };
  const parts = [...(saves.value ? [saves] : []), ...(home.budget !== undefined && me.budget !== undefined ? [{ label: "Family", value: home.budget, color: COLORS.bills }, { label: "You", value: me.budget, color: COLORS.spend }] : [{ label: "To spend", value: budget, color: COLORS.free }])];
  return (
    <Card title="So each month">
      <SplitBar label="Each month" parts={parts} />
      <Legend parts={parts} />
      {home.budget !== undefined && me.budget === undefined && <p role="alert" className="text-[13px] text-bf-late">The family’s amount is more than the {rs(budget)} a month can spend.</p>}
    </Card>
  );
}
