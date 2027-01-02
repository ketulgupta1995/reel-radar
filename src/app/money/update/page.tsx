"use client";

import { monthOf, shiftMonth } from "@/lib/money/savingsMath";
import { balanceOf, spendAccount, type MoneyData } from "@/lib/money/moneyNow";
import { toRecord } from "@/lib/money/moneyPlan";
import { catchUp } from "@/lib/money/moneySpend";
import { MoneyShell, TO_MORE } from "../shared";
import { Btn, Need } from "../ui";
import { useMoney } from "../useMoney";
import { dayMonth, moment, monthName, rs } from "../format";
import { reach, statements } from "../words";

// Keep the numbers right: the bank statement, what only you can answer, and once a month the other accounts.
export default function UpdatePage() {
  const { data } = useMoney();
  if (!data) return <MoneyShell active="update" />;
  const record = toRecord(data);
  const now = monthOf(data.today);
  const has = statements(data).length > 0;
  const bank = balanceOf(data, "bank");
  return (
    <MoneyShell active="update" title="Update your money" kicker="Only what is missing asks for you" back={TO_MORE} wide={false}>
      <Need icon="import" title="Bank statement" sub={has ? reach(data) : "ICICI, Google Pay or Paytm, read on this device"}>
        <Btn look="main" wide href="/money/import">{has ? "Import the rest" : "Import a statement"}</Btn>
      </Need>
      <Questions data={data} />
      {record && (
        <Need icon={record.waiting ? "grow" : "check"} title="Funds and other accounts" sub={record.waiting ? `Once a month. ${monthName(now)} is still to record` : `Done for ${monthName(now)}. Next on ${dayMonth(`${shiftMonth(now, 1)}-01`)}`}>
          <Btn wide href="/money/savings/update">{record.waiting ? `Record ${monthName(now)}` : `Change ${monthName(now)}’s amounts`}</Btn>
        </Need>
      )}
      <Need icon="bank" title="No statement at hand?" sub={bank ? `Type your bank balance instead. It was last typed ${moment(bank.at, data.today)}` : "Type your bank balance instead. One number is enough"}>
        <Btn wide href="/money/balance">{spendAccount(data.savings, "bank") ? "Type the balance" : "Pick your account"}</Btn>
      </Need>
    </MoneyShell>
  );
}

const Questions = ({ data }: { data: MoneyData }) => (
  <>
    {catchUp(data).map((i) => {
      if (i.id === "sort") return <Need key={i.id} icon="other" title={`${i.payees} name${i.payees === 1 ? "" : "s"} without a category`} sub={`${rs(i.total)} in all, one question at a time`}><Btn wide href="/money/sort">Sort {i.payees === 1 ? "it" : "them"}</Btn></Need>;
      if (i.id === "payday") return <Need key={i.id} icon="cash" title="When does your salary come?" sub="Then a new balance shows whether it has come"><Btn wide href="/money/plan">Set the day</Btn></Need>;
      const { missing } = i.gap;
      return missing > 0 ? (
        <Need key={i.id} icon="alert" title={`${rs(missing)} isn’t recorded`} sub="It left the bank without a payment here"><Btn wide href="/money/balance">Say where it went</Btn></Need>
      ) : (
        <Need key={i.id} icon="alert" title={`${rs(-missing)} more than expected`} sub="Money came in that isn’t recorded"><Btn wide href="/money/balance">Look</Btn></Need>
      );
    })}
  </>
);
