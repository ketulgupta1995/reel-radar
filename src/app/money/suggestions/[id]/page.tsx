"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { answerTip, saveAbout } from "@/lib/money/moneyActions";
import type { MoneyData } from "@/lib/money/moneyNow";
import { aboutYou, tips, type About, type Answer } from "@/lib/money/moneyTips";
import { MoneyIcon } from "../../MoneyIcon";
import { MoneyShell } from "../../shared";
import { Btn, Card, Chips, Muted } from "../../ui";
import { useMoney } from "../../useMoney";
import { TIP_ICON, sayTip } from "../words";

// One suggestion: why it matters for you, what to do, and what you say to it. "about" is the questions behind them all.
export default function SuggestionPage() {
  const { data } = useMoney();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  if (!data) return <MoneyShell active="suggestions" />;
  if (id === "about") return <Questions data={data} onDone={() => router.push("/money/suggestions")} />;

  const { open, answered } = tips(data);
  const at = open.findIndex((t) => t.id === id);
  const tip = open[at] ?? answered.find((a) => a.tip.id === id)?.tip;
  const back = { href: "/money", label: "Now" };
  if (!tip) return <MoneyShell active="suggestions" title="All done" back={back} wide={false}><Card label="Nothing here"><Muted>This suggestion no longer applies to you.</Muted><Btn href="/money/suggestions">See the others</Btn></Card></MoneyShell>;
  const said = sayTip(tip);
  const { icon, tone } = TIP_ICON[tip.id];
  const answer = (a: Answer) => { answerTip(tip.id, a); router.push("/money"); };
  return (
    <MoneyShell active="suggestions" title={said.title} kicker={at === 0 ? "Most urgent" : "Suggestion"} back={back} wide={false}>
      <Card label="Why"><p className="flex gap-3 text-[15px]"><span className={tone}><MoneyIcon name={icon} size={24} /></span><span>{said.why}</span></p></Card>
      <Card title="What to do">
        <ol className="space-y-4">
          {said.steps.map((s, i) => (
            <li key={s.title} className="flex gap-3">
              <span aria-hidden className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-lg bg-bf-s2 text-sm font-extrabold">{i + 1}</span>
              <div className="text-[15px]"><b>{s.title}</b><Muted>{s.sub}</Muted></div>
            </li>
          ))}
        </ol>
      </Card>
      <Muted>The app never names a company, and nothing about you is sent to one.</Muted>
      <Btn look="main" wide onClick={() => answer("done")}>{said.done}</Btn>
      <div className="grid grid-cols-2 gap-2"><Btn onClick={() => answer("later")}>Not now</Btn><Btn onClick={() => answer("never")}>Not for me</Btn></div>
    </MoneyShell>
  );
}

const upTo = (n: number) => Array.from({ length: n + 1 }, (_, i) => ({ id: String(i), label: i === 0 ? "None" : String(i) }));
const YES = [{ id: "1", label: "Yes" }, { id: "0", label: "No" }];
const ASK: { key: keyof About; label: string; options: { id: string; label: string }[] }[] = [
  { key: "spouse", label: "Does your husband or wife depend on your pay?", options: YES },
  { key: "parents", label: "How many parents do?", options: upTo(4) },
  { key: "siblings", label: "How many brothers and sisters?", options: upTo(5) },
  { key: "children", label: "How many children?", options: upTo(5) },
  { key: "health", label: "Does the family have health insurance of its own?", options: YES },
  { key: "term", label: "Do you have term life insurance?", options: YES },
];

function Questions({ data, onDone }: { data: MoneyData; onDone: () => void }) {
  const [said, setSaid] = useState<Partial<About>>(() => aboutYou(data) ?? {});
  const ready = ASK.every((q) => said[q.key] !== undefined);
  return (
    <MoneyShell active="suggestions" title="About your family" kicker="Six quick questions" back={{ href: "/money/suggestions", label: "Suggestions" }} wide={false}>
      <Card label="Questions">
        {ASK.map((q) => (
          <div key={q.key} className="space-y-2.5">
            <h2 className="text-[15px] font-bold">{q.label}</h2>
            <Chips label={q.label} value={said[q.key]?.toString()} onChange={(v) => setSaid({ ...said, [q.key]: Number(v) })} options={q.options} />
          </div>
        ))}
        <Muted>Cover from your job alone counts as No: it ends when the job does.</Muted>
      </Card>
      <Btn look="main" wide disabled={!ready} onClick={() => { saveAbout(said as About); onDone(); }}>Save</Btn>
      <Muted>Kept with the rest of your Money data, encrypted. Nothing is sent to anyone.</Muted>
    </MoneyShell>
  );
}
