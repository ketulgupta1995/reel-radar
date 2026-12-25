"use client";

import { answerTip } from "@/lib/money/moneyActions";
import { aboutYou, tips } from "@/lib/money/moneyTips";
import { TipRows } from "../NowParts";
import { MoneyShell, TO_MORE } from "../shared";
import { Btn, Card, Muted, Row, Rows } from "../ui";
import { useMoney } from "../useMoney";
import { TIP_ICON, sayTip } from "./words";

const SAID = { done: "Done", later: "Not now, back in a month", never: "Not for me" };

// Every suggestion: the open ones, the ones already answered, and the answers they were made from.
export default function SuggestionsPage() {
  const { data, reload } = useMoney();
  if (!data) return <MoneyShell active="suggestions" />;
  const { open, answered } = tips(data);
  return (
    <MoneyShell active="suggestions" title="Suggestions" kicker="Most urgent first" back={TO_MORE} wide={false}>
      <Card label="Worth doing">{open.length ? <TipRows data={data} /> : <Muted>Nothing to do right now. This looks again whenever your numbers change.</Muted>}</Card>
      {answered.length > 0 && (
        <Card title="Dealt with">
          <Rows>{answered.map(({ tip, answer }) => <Row key={tip.id} icon={TIP_ICON[tip.id].icon} title={sayTip(tip).title} sub={SAID[answer]} action={<Btn label={`Bring back: ${sayTip(tip).title}`} onClick={() => { answerTip(tip.id, null); reload(); }}>Bring back</Btn>} />)}</Rows>
        </Card>
      )}
      {aboutYou(data) && <Btn wide href="/money/suggestions/about">Change what you told the app</Btn>}
      <Muted>These come from simple rules on this device. The app never names a company, and nothing about you is sent to one. For a big decision, ask someone qualified too.</Muted>
    </MoneyShell>
  );
}
