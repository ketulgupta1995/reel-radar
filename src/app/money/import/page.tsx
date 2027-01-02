"use client";

import { useEffect, useState, type ReactNode } from "react";
import { parseStatement, type Statement } from "@/lib/money/gpayStatement";
import { ME, guessOwner, loadAllTxns, loadSettings, matchPerson, monthOf, peopleOf, reviewQueue, syncMoney } from "@/lib/money/money";
import { loadMoneyData, pastImports, undoImport } from "@/lib/money/moneyActions";
import { sources, type MoneyData } from "@/lib/money/moneyNow";
import { takeShared } from "@/lib/money/sharedFiles";
import { daysInMonth } from "@/lib/money/savingsMath";
import { MoneyIcon } from "../MoneyIcon";
import { MoneyShell, TO_MORE } from "../shared";
import { Bar, Btn, COLORS, Card, Chips, LineLink, Muted, Rows, TextLink } from "../ui";
import { useMoney } from "../useMoney";
import { day, moment, monthName, rs } from "../format";
import { APP, firstName, nameOf } from "../words";
import { Check, type Saved } from "./Check";
import { Look } from "./Look";

function readBytes(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

const OTHER = "someone-else";
type Trouble = "offline" | "unreadable" | "owner" | "short";
// The file being looked at. `data`: what was here when it was read (after a sync), which it is compared with.
type Step = { trouble?: Trouble; message?: string; statement?: Statement; owner: string; guess?: string; data?: MoneyData };

// Your own statements are imported. Anyone else's is only looked at (Look): no sync, nothing kept.
export default function ImportPage() {
  const { data, reload } = useMoney();
  const [owner, setOwner] = useState(ME);
  const [files, setFiles] = useState<File[]>([]);
  const [step, setStep] = useState<Step | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<(Saved & { ids: Set<string> })[]>([]);
  const [undone, setUndone] = useState("");
  const [dragging, setDragging] = useState(false);
  const [shareNote, setShareNote] = useState("");

  // Read the first of `list`. Payments already imported on another device must be known first, so it syncs; `anyway` skips that. `sure`: you said whose it is.
  const read = async (list: File[], person = owner, { anyway = false, sure = false } = {}) => {
    setFiles(list);
    setStep(null);
    setUndone("");
    if (!list.length) return;
    setBusy(true);
    try {
      if (person === ME && !anyway && (await syncMoney()) === null) return setStep({ trouble: "offline", owner: person });
      const statement = await parseStatement(await readBytes(list[0]));
      const now = loadMoneyData();
      const everyone = peopleOf(now.settings);
      // Someone else's email or name at the top, or a payment to the very person it is meant to belong to.
      const looks = guessOwner(statement.email, everyone, statement.holder);
      const own = statement.rows.find((r) => matchPerson(r.name, [everyone[0]]));
      const next: Step = { statement, owner: person, data: now };
      if (!sure && person === ME && looks && looks.id !== ME) setStep({ ...next, trouble: "owner", guess: looks.id, message: `The name at the top is ${statement.holder ?? looks.name}, but you picked “Mine”.` });
      else if (!sure && person !== ME && looks?.id === ME) setStep({ ...next, trouble: "owner", guess: ME, message: "Your name is at the top. Only your own statements are added to your spending." });
      else if (!sure && person === ME && !looks && own) setStep({ ...next, trouble: "owner", message: `It has a payment with ${own.name}, so it’s probably someone else’s.` });
      else setStep(checkTotal(next));
    } catch (err) {
      setStep({ trouble: "unreadable", owner: person, message: err instanceof Error ? err.message : undefined });
    } finally {
      setBusy(false);
    }
  };
  // Statements from the phone's Share menu: ?shared=<how many are waiting>&left=<how many were refused>. The address is cleared at once.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (!q.has("shared")) return;
    window.history.replaceState(null, "", window.location.pathname);
    if (Number(q.get("left")) > 0) setShareNote("Some files were left out. Share up to 5 statements at a time, each under 10 MB.");
    if (!Number(q.get("shared"))) return setShareNote((n) => n || "The shared file didn’t come through. Pick it here instead.");
    void takeShared().then((list) => (list.length ? read(list) : setShareNote("The shared file didn’t come through. Pick it here instead.")));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <MoneyShell active="import" />;
  const people = peopleOf(data.settings);
  const whose = (id: string) => (id === ME ? "your" : id === OTHER ? "someone else’s" : `${nameOf(people, id)}’s`);
  const next = () => read(files.slice(1), owner);
  const pick = (list: FileList | null) => list?.length && void read([...list]);
  const onSaved = (s: Saved) => {
    setSaved([...saved, { ...s, ids: new Set(loadAllTxns().filter((t) => t.batch === s.batch).map((t) => t.id)) }]);
    reload();
    void next();
  };

  if (step?.statement && !step.trouble && step.data) {
    return (
      <MoneyShell active="import">
        <TextLink onClick={() => void read([])}>‹ Import</TextLink>
        {step.owner === ME ? (
          <Check key={files.length} statement={step.statement} data={step.data} more={files.length - 1} onSaved={onSaved} onCancel={() => void next()} />
        ) : (
          <Look key={files.length} statement={step.statement} person={step.owner} whose={step.owner === OTHER ? "Someone else’s" : whose(step.owner)} data={step.data} more={files.length - 1} onClose={() => void next()} />
        )}
      </MoneyShell>
    );
  }

  const month = monthOf(data.today);
  const today = Number(data.today.slice(8));
  const past = pastImports(data.txns).slice(0, 8);
  const imported = new Set(saved.flatMap((s) => [...s.ids]));
  const sort = reviewQueue(data.txns.filter((t) => imported.has(t.id)), data.settings.rules, data.settings.values).length;
  const count = saved.reduce((n, s) => n + s.count, 0);
  const cancel = <Btn onClick={() => void next()}>{files.length > 1 ? "Skip this file" : "Cancel"}</Btn>;
  return (
    <MoneyShell active="import" title="Import" kicker="ICICI, Google Pay and Paytm" back={TO_MORE}>
      {saved.length > 0 && !step && (
        <Card label="Imported">
          <p role="status" className="flex gap-3 text-[15px]"><span className="text-emerald-300"><MoneyIcon name="check" /></span> Saved {count} payment{count === 1 ? "" : "s"}.</p>
          <div className="flex flex-wrap gap-2">
            <Btn href="/money">Back to Now</Btn>
            <Btn href={`/money/month?month=${saved.at(-1)!.month}`}>See {monthName(saved.at(-1)!.month)}</Btn>
          </div>
        </Card>
      )}
      {saved.length > 0 && !step && sort > 0 && <LineLink href="/money/sort" icon="other" tone="gold" title={`${sort} payee${sort === 1 ? "" : "s"} to sort`} sub="So your categories are right" value="Sort" valueTone="gold" />}
      {shareNote && !step && <p role="alert" className="text-sm text-bf-late">{shareNote}</p>}
      {undone && <p role="status" className="text-sm text-emerald-300">{undone}</p>}

      {step?.trouble === "offline" && (
        <Problem title="You’re offline" text="We can’t check for payments already imported on your other devices. Your file is kept until you’re back.">
          <Btn look="main" onClick={() => void read(files)}>Try again</Btn>
          <Btn onClick={() => void read(files, owner, { anyway: true })}>Go on anyway</Btn>
          {cancel}
        </Problem>
      )}
      {step?.trouble === "unreadable" && (
        <Problem title="This isn’t a statement we can read" text={`${step.message ? `${step.message} ` : ""}It has to be an ICICI Excel file or a Google Pay or Paytm PDF.`}>
          <PickFile onPick={pick}>Pick another file</PickFile>
          {cancel}
        </Problem>
      )}
      {step?.trouble === "owner" && (
        <Problem title={step.guess ? `This looks like ${whose(step.guess)} statement` : `This may not be ${whose(step.owner)} statement`} text={step.message!}>
          {step.guess === ME ? <Btn look="main" onClick={() => { setOwner(ME); void read(files, ME, { sure: true }); }}>It’s mine, import it</Btn> : <Btn look="main" onClick={() => setStep(checkTotal({ ...step, owner: step.guess ?? OTHER }))}>Just look at it</Btn>}
          <Btn onClick={() => setStep(checkTotal(step))}>{step.owner === ME ? "It’s mine, import it" : "Just look at it"}</Btn>
          {cancel}
        </Problem>
      )}
      {step?.trouble === "short" && (
        <Problem title={step.message!.split("|")[0]} text={step.message!.split("|")[1]}>
          <Btn onClick={() => setStep({ ...step, trouble: undefined })}>{step.owner === ME ? "Import anyway" : "Look anyway"}</Btn>
          {cancel}
        </Problem>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <div className="space-y-4 lg:space-y-5">
          <Card title="Whose statement?">
            <Chips label="Whose statement?" value={owner} onChange={setOwner} options={[...people.map((p) => ({ id: p.id, label: p.id === ME ? "Mine" : firstName(p) })), { id: OTHER, label: "Someone else" }]} />
            <Muted>{owner === ME ? "It also reads the name inside the file and tells you if it doesn’t match." : "You can look at where their money went. Nothing from it is saved or added to your spending."}</Muted>
            {owner === ME && people.length > 1 && !people[0].aliases.length && <Muted>Add your own name in Settings, so your own statements are recognised.</Muted>}
          </Card>
          <label
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); pick(e.dataTransfer.files); }}
            className={`flex min-h-[170px] cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed p-4 text-center focus-within:border-gold ${dragging ? "border-gold bg-gold/10" : "border-bf-line hover:border-gold"}`}
          >
            <MoneyIcon name="file" size={30} />
            <span className="font-extrabold">{busy ? "Reading…" : "Pick an ICICI, Google Pay or Paytm statement"}</span>
            <span className="text-sm text-bf-muted">Read on this device, never uploaded</span>
            <FileInput label="Statements" onPick={pick} disabled={busy} />
          </label>
        </div>
        <div className="space-y-4 lg:space-y-5">
          <Coverage data={data} month={month} today={today} />
          <Card title="How to get the file">
            <Muted><b className="text-bf-ink">ICICI Bank:</b> in net banking, open the account’s detailed statement and download it as Excel. If it ends in .xls, save it as .xlsx in Google Sheets or Excel first. It has everything that went through the account, so you don’t need the other two.</Muted>
            <Muted><b className="text-bf-ink">Google Pay:</b> your profile, then Statement.</Muted>
            <Muted><b className="text-bf-ink">Paytm:</b> Balance &amp; History, then Download Statement.</Muted>
            <Muted><b className="text-bf-ink">On a phone:</b> share the file to My Apps, and it opens here.</Muted>
            <Muted>Older months work too, so you can fill in past spending. A family member can send you theirs, and you can look at it here without saving it.</Muted>
          </Card>
          {past.length > 0 && (
            <Card title="Imported the wrong one?">
              <Muted>Every import can be taken back in one go.</Muted>
              <Rows>
                {past.map((b) => (
                  <li key={b.batch} className="flex items-center justify-between gap-3 py-1 text-[15px]">
                    <span><b>{APP[b.app]}</b>{b.person === ME ? "" : `, ${nameOf(people, b.person)}`}<span className="block text-[13px] text-bf-muted">{moment(b.at, data.today)}, {b.count} payment{b.count === 1 ? "" : "s"}</span></span>
                    <button type="button" aria-label={`Undo ${APP[b.app]} ${moment(b.at, data.today)}`} onClick={() => { const n = undoImport(b.batch); setSaved(saved.filter((s) => s.batch !== b.batch)); setUndone(`Took back ${n} payment${n === 1 ? "" : "s"}.`); reload(); }} className="min-h-[44px] px-2 font-bold text-gold hover:underline">Undo</button>
                  </li>
                ))}
              </Rows>
            </Card>
          )}
        </div>
      </div>
    </MoneyShell>
  );
}

// The statement prints what was sent in all; less than that read means a payment may be missing.
function checkTotal(step: Step): Step {
  const { sent, rows, breakAt } = step.statement!;
  if (breakAt) return { ...step, trouble: "short", message: `The balances don’t add up|The one on ${day(breakAt)} doesn’t follow from the one before, so a payment may be missing from the file.` };
  const found = rows.filter((r) => r.direction === "out").reduce((n, r) => n + r.amount, 0);
  if (sent === undefined || Math.abs(sent - found) < 0.01) return { ...step, trouble: undefined };
  const off = Math.abs(sent - found);
  return { ...step, trouble: "short", message: `The total is ${rs(off)} ${found < sent ? "short" : "over"}|The statement says ${rs(sent)} sent, but ${rs(found)} was read. ${found < sent ? "One payment may be missing." : "One payment may be read twice."}` };
}

const FileInput = ({ label, onPick, disabled }: { label: string; onPick: (f: FileList | null) => void; disabled?: boolean }) => (
  <input aria-label={label} type="file" multiple accept="application/pdf,.pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx,.xls" disabled={disabled} className="sr-only" onChange={(e) => { onPick(e.target.files); e.target.value = ""; }} />
);
const PickFile = ({ onPick, children }: { onPick: (f: FileList | null) => void; children: string }) => (
  <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-xl bg-gold px-4 text-sm font-black text-bf-ontag">
    {children}
    <FileInput label={children} onPick={onPick} />
  </label>
);

const Problem = ({ title, text, children }: { title: string; text: string; children: ReactNode }) => (
  <Card label={title} tone="late">
    <div role="alert" className="flex gap-3">
      <span className="text-bf-late"><MoneyIcon name="alert" size={22} /></span>
      <div><b>{title}</b><Muted>{text}</Muted></div>
    </div>
    <div className="flex flex-wrap gap-2">{children}</div>
  </Card>
);

function Coverage({ data, month, today }: { data: MoneyData; month: string; today: number }) {
  const people = peopleOf(loadSettings());
  const list = sources(data);
  if (!list.length) return null;
  return (
    <Card title={`${monthName(month)} so far`}>
      {list.map((s) => {
        const upTo = monthOf(s.upTo) === month ? Number(s.upTo.slice(8)) : 0;
        const behind = today - upTo >= 7;
        return (
          <div key={s.key} className="space-y-1.5">
            <div className="flex justify-between gap-3 text-sm">
              <b>{APP[s.app]}, {s.person === ME ? "you" : nameOf(people, s.person)}</b>
              <span className={behind ? "text-bf-late" : "text-bf-muted"}>up to {day(s.upTo)}</span>
            </div>
            <Bar value={upTo} max={daysInMonth(month)} color={behind ? COLORS.late : COLORS.free} label={`${APP[s.app]} imported up to day ${upTo} of ${daysInMonth(month)}`} />
          </div>
        );
      })}
    </Card>
  );
}
