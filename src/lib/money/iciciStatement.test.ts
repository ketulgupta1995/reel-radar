// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { iciciXlsx, upiRemarks, type FakeBankRow } from "@/test/iciciXlsx";
import { bank, pay, val } from "@/test/money";
import { parseStatement } from "./gpayStatement";
import { readRemarks } from "./iciciStatement";
import { ME, planImport, type MoneySettings, type Person } from "./money";
import { bankMove, joinTyped, partMonth, sources, statementGaps, typedLumps, typedTwins, type MoneyData } from "./moneyNow";

const ROWS: FakeBankRow[] = [
  ["01/12/2026", upiRemarks("BLINKIT", "600000000001"), 238, 0],
  ["05/12/2026", "NEFT-ABCDN001-ALPHA BROKING LIMITED-CUST ALPHA-000000000000-DEMO0000", 0, 5200.5],
  ["06/12/2026", "UPI/GOOGLE \nIND/XXents@axisban/UPI/AXIS BANK/600000000002/AXIf7a1", 0, 1],
  ["08/12/2026", "TRF TO FD no. 042400000000", 50000, 0],
  ["09/12/2026", "BIL/INFT/FLY0000001/CC BillPay-0000/Self", 6758, 0],
  ["10/12/2026", "BIL/NEFT/IN00000000000001/Asha Demo/IDBI BANK", 6000, 0],
  ["11/12/2026", "ATM/CASH WDL/11-12-26/PUNE", 2000, 0],
  ["12/12/2026", "000000000000:Int.Pd:30-09-2026 to 30-12-2026", 0, 262.5],
];
const settings = (people: Person[] = []): MoneySettings => ({ people, values: [], rules: [], months: [] });
const person = (id: string, name: string, ...aliases: string[]): Person => ({ id, name, aliases, updatedAt: 1 });

describe("an ICICI statement", () => {
  it("is read: who, when, how much, and that its balances add up", async () => {
    const st = await parseStatement(await iciciXlsx(ROWS));
    expect(st).toMatchObject({ app: "icici", holder: "ASHA DEMO", period: { from: "2026-12-01", to: "2026-12-20" }, adds: true });
    expect(st.rows.map((r) => [r.date.slice(8), r.direction, r.name, r.amount])).toEqual([
      ["01", "out", "BLINKIT", 238], ["05", "in", "ALPHA BROKING LIMITED", 5200.5], ["06", "in", "GOOGLE IND", 1], ["08", "out", "Fixed deposit", 50000],
      ["09", "out", "Credit card bill", 6758], ["10", "out", "Asha Demo", 6000], ["11", "out", "Cash taken out", 2000], ["12", "in", "Savings interest", 262.5],
    ]);
    expect(st.rows[0].upi).toBe("600000000001"); // the number Google Pay prints too
    expect(st.rows[2].upi).toBe("600000000002");
    expect(new Set(st.rows.map((r) => r.upi)).size).toBe(8);
  });
  it("may run newest first, and says where a row is missing", async () => {
    expect((await parseStatement(await iciciXlsx(ROWS, { newestFirst: true }))).adds).toBe(true);
    const short = await parseStatement(await iciciXlsx(ROWS, { skip: 3 }));
    expect(short).toMatchObject({ adds: false, breakAt: "2026-12-09" });
  });
  it("keeps a payment that came back apart, and brings nothing twice when imported again", async () => {
    const paid: FakeBankRow = ["02/12/2026", upiRemarks("CAB", "600000000005"), 90, 0];
    const back: FakeBankRow = ["02/12/2026", upiRemarks("CAB", "600000000005"), 0, 90];
    const first = planImport((await parseStatement(await iciciXlsx([...ROWS, paid, back]))).rows, ME, settings(), new Set(), "icici").map((r) => r.txn);
    expect(first.slice(-2).map((t) => [t.id, t.kind])).toEqual([["gpay:600000000005", "spend"], ["gpay:600000000005:back", "refund"]]);
    const longer = await parseStatement(await iciciXlsx([...ROWS, paid, back, ["14/12/2026", upiRemarks("TEA", "600000000006"), 20, 0]]));
    const again = planImport(longer.rows, ME, settings(), new Set(first.map((t) => t.id)), "icici");
    expect(again.filter((r) => !r.duplicate).map((r) => r.txn.payee)).toEqual(["TEA"]);
  });
  it("says what is wrong with another file", async () => {
    const other = new JSZip();
    other.file("xl/worksheets/sheet1.xml", "<worksheet><sheetData><row><c r=\"A1\"><v>1</v></c></row></sheetData></worksheet>");
    await expect(parseStatement(await other.generateAsync({ type: "uint8array" }))).rejects.toThrow("isn’t an ICICI");
    await expect(parseStatement(await iciciXlsx([]))).rejects.toThrow("No payments found");
    await expect(parseStatement(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1]))).rejects.toThrow("save it as .xlsx");
    await expect(parseStatement(new Uint8Array([0x50, 0x4b, 3, 4, 9, 9]))).rejects.toThrow("damaged");
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    big.set([0x50, 0x4b, 3, 4]);
    await expect(parseStatement(big)).rejects.toThrow("too large");
  });
  it("names a payment from its codes", () => {
    expect(readRemarks("VPS/CORNER STORE/202612091200/600000000009/PUNE", "out").name).toBe("CORNER STORE");
    expect(readRemarks("123456789", "out").name).toBe("123456789");
    expect(readRemarks("LIN/CORNER STORE/202612091200/600000000009/PUNE", "out").name).toBe("CORNER STORE");
    expect(readRemarks("UPI/600000000009/BH1/XX.abc@demo/AXIS BANK", "out").name).toBe("AXIS BANK"); // no name given
    expect(readRemarks("UPI/DTAX/tax@demo/CRN1/BANK/600000000010/IC1", "out")).toMatchObject({ what: "tax", upi: "600000000010" });
    expect(readRemarks("GIB/000/DTAX/1", "out")).toMatchObject({ what: "tax", name: "Tax payment" });
    expect(readRemarks("IMB/INFT/000000000001/Self", "out")).toMatchObject({ what: "self", name: "Your own account" });
    expect(readRemarks("NEFT-AB12-DEMO WORKS-DEC 26 PAYROLL1", "in")).toMatchObject({ what: "salary", name: "DEMO WORKS" });
    expect(readRemarks("FD CLOSURE PROCEEDS 1", "in")).toMatchObject({ what: "fd", name: "Fixed deposit closed" });
  });
});

describe("its payments", () => {
  it("count as what they are", async () => {
    const st = await parseStatement(await iciciXlsx([...ROWS, ["13/12/2026", upiRemarks("Meera Shar", "600000000003"), 500, 0]]));
    const people = [person(ME, "Me", "Asha Demo"), person("meera", "Meera Sharma")];
    const txns = planImport(st.rows, ME, settings(people), new Set(), "icici").map((r) => r.txn);
    expect(txns.map((t) => [t.kind, t.category, bankMove(t)])).toEqual([
      ["spend", "groceries", -238], ["transfer", "other", 5200.5], ["income", "other", 1], ["transfer", "other", 0], ["spend", "bills", -6758],
      ["transfer", "family", -6000], ["transfer", "other", -2000], ["income", "other", 262.5], ["settlement", "family", -500],
    ]);
    expect(txns[1].saved).toBe(true); // back from a broker
    expect(txns[6].cashOut).toBe(true);
    expect(txns[0].time).toBeUndefined();
    expect(txns[8].personId).toBe("meera");
  });
  const icici = (date: string, payee: string, amount: number, extra = {}) => pay(date, payee, amount, { id: `gpay:${payee}`, source: "icici", ...extra });
  it("meet the ones you typed, whatever you called them", () => {
    const sent = pay("2026-12-05", "Meera", 500, { kind: "settlement", personId: "meera", category: "family", time: "10:41" });
    const interest = pay("2026-12-10", "Interest", 18000, { kind: "income" });
    const slip = pay("2026-12-12", "Payment", 1500);
    const found = [icici("2026-12-05", "MEERA VIKR", 500.4), icici("2026-12-11", "Savings interest", 18240, { kind: "income" }), icici("2026-12-12", "Cab", 1540), icici("2026-12-12", "Other", 90)];
    const twins = typedTwins(found, [sent, interest, slip]);
    expect([...twins.values()]).toEqual([sent, interest, slip]);
    expect(joinTyped(found[0], sent)).toMatchObject({ kind: "settlement", personId: "meera", amount: 500.4, time: "10:41", typed: { amount: 500 } });
  });
  it("meet several typed as one", () => {
    const typed = pay("2026-12-28", "Scooter", 9142);
    const [card, upi, near] = [icici("2026-12-30", "Card", 6758), icici("2026-12-28", "Garage", 2384), icici("2026-12-28", "Tea", 42)];
    expect([...typedLumps([near, card, upi], [typed], new Map())].map(([id, x]) => [id, x.payee]).sort()).toEqual([[card.id, "Scooter"], [upi.id, "Scooter"]]);
    expect(typedLumps([near, upi], [typed], new Map()).size).toBe(0);
    expect(typedLumps([card, upi], [typed], new Map([["x", typed]])).size).toBe(0);
  });
  it("stop an app's statement from being asked for, as far as the bank's reaches", () => {
    const data = { settings: { ...settings(), values: [val("cover:gpay:me:2026-12", 1), val("cover:icici:me:2026-12", 20)] }, savings: { holdings: [bank([])], recurring: [], expenses: [] }, txns: [], today: "2026-12-29", now: 0 } as unknown as MoneyData;
    expect(sources(data).map((s) => s.app)).toEqual(["icici"]);
    expect(statementGaps(data).map((s) => [s.app, s.days])).toEqual([["icici", 9]]);
  });
  it("make a month from before Start fresh whole again", () => {
    const at = new Date("2026-12-28T00:00").getTime();
    const values = [val("spend:from", 1, { at }), val("cover:icici:me:2026-07", 31), val("cover:icici:me:2026-08", 20)];
    expect(["2026-07", "2026-08", "2026-12"].map((m) => partMonth({ settings: { ...settings(), values } }, m))).toEqual([false, true, false]);
  });
});
