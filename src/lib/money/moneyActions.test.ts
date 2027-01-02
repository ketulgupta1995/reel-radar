// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { SALARY_BANK, TODAY, VALUES, endPage, meera, savedSavings, savedSettings, savedTxns, savedValue, seedMoney } from "@/test/moneyPage";
import { at, bank, big, pay, upi, val } from "@/test/money";
import { CASH_ID } from "./savings";
import { answerTip, explainMissing, finishSetup, loadMoneyData, pastImports, placeMissing, saveAbout, saveImport, saveMonth, typeBalance, undoImport } from "./moneyActions";
import { balanceOf, freeToSpend, gaps, unrecorded } from "./moneyNow";
import { answerTo, aboutYou } from "./moneyTips";

afterEach(endPage);
const due = [val("income", 120000), val("salaryDay", 1), val("salary:2026-11", 120000)];
const held = () => balanceOf(loadMoneyData(), "bank")!.value;

describe("the salary", () => {
  const seed = (balances: [string, number][], txns = [] as ReturnType<typeof upi>[]) => seedMoney({ today: "2026-12-03", values: due, txns, savings: { holdings: [bank(balances)] } });
  it("is taken as come when the balance you type jumps by about as much", () => {
    seed([["2026-12-02", 9000]]);
    typeBalance("bank", 125000);
    expect(savedValue("salary:2026-12")).toBe(120000);
    expect(freeToSpend(loadMoneyData()).free).toBe(125000);
    seed([["2026-12-02", 9000]]);
    typeBalance("bank", 12000);
    expect(savedValue("salary:2026-12")).toBeUndefined();
  });
});

it("does nothing without an account to type into, or money that is missing", () => {
  seedMoney({ savings: { holdings: [] } });
  typeBalance("bank", 100);
  explainMissing("cash");
  expect(savedSavings().holdings).toEqual([]);
  expect(savedTxns()).toEqual([]);
});

it("keeps cash as its own count when you already count it", () => {
  seedMoney({ savings: { holdings: [bank([["2026-12-10", 5000], [TODAY, 4000]]), { id: CASH_ID, name: "Cash", categoryId: "other", spend: "cash", balances: [{ at: at("2026-12-09"), value: 100 }], updatedAt: 1 }] } });
  explainMissing("cash");
  expect(savedSavings().holdings[1].balances).toHaveLength(1);
  expect(balanceOf(loadMoneyData(), "cash")!.value).toBe(1100); // the cash taken out joins what was counted
});

it("takes cash payments off the bank until cash has been counted", () => {
  const txns = [pay("2026-12-12", "Cash", 300, { source: "cash" }), pay("2026-12-20", "Cash", 50, { source: "cash" })];
  const banks = bank([["2026-12-10", 5000], [TODAY, 4000]]);
  seedMoney({ txns, savings: { holdings: [banks] } });
  expect(unrecorded(loadMoneyData())!.missing).toBe(650);
  expect(savedTxns().map((t) => t.source)).toEqual(["cash", "cash"]); // what is stored stays
  const cash = { id: CASH_ID, name: "Cash", categoryId: "other", spend: "cash" as const, balances: [{ at: at("2026-12-15"), value: 100 }], updatedAt: 1 };
  seedMoney({ txns, savings: { holdings: [banks, cash] } });
  expect(unrecorded(loadMoneyData())!.missing).toBe(700); // the one after the count came out of the cash
  expect(balanceOf(loadMoneyData(), "cash")!.value).toBe(50);
});

describe("an import", () => {
  const typed = pay("2026-12-05", "Veg", 158, { note: "party", time: "10:00", category: "groceries" });
  const input = (more = {}) => ({ app: "gpay" as const, person: "me", txns: [upi("2026-12-06", "Shop", 158, { id: "gpay:1", time: "09:00" }), upi("2026-12-07", "Cafe", 50, { id: "gpay:2" })], moved: [], same: new Map([["gpay:1", typed]]), period: { from: "2026-11-20", to: "2026-12-10" }, ...more });

  it("joins a typed payment and gives it back when undone", () => {
    seedMoney({ txns: [typed], values: [...VALUES, val("cover:gpay:me:2026-12", 3)] });
    const batch = saveImport(input());
    expect(savedTxns()).toHaveLength(2);
    expect(savedValue("cover:gpay:me:2026-12")).toBe(10);
    expect(savedValue("cover:gpay:me:2026-11")).toBeUndefined(); // it starts on the 20th: a hole before it
    expect(pastImports([...savedTxns(), upi("2026-12-01", "Odd", 1, { batch: "nonsense" })])).toEqual([{ batch, app: "gpay", person: "me", at: Date.now(), count: 2 }]);
    expect(undoImport(batch)).toBe(2);
    expect(savedTxns()).toMatchObject([{ id: typed.id, payee: "Veg", date: "2026-12-05", note: "party", time: "10:00", source: "manual" }]);
    expect(savedTxns()[0].batch).toBeUndefined();
    expect(savedValue("cover:gpay:me:2026-12")).toBe(3);
  });
  it("covers whole months between its dates", () => {
    seedMoney();
    const batch = saveImport(input({ same: new Map(), period: { from: "2026-10-01", to: "2026-12-10" } }));
    expect(["10", "11", "12"].map((m) => savedValue(`cover:gpay:me:2026-${m}`))).toEqual([31, 30, 10]);
    undoImport(batch);
    expect(savedValue("cover:gpay:me:2026-10")).toBeUndefined();
  });
  it("takes the place of unknown spending for the same days", () => {
    seedMoney({ savings: { holdings: [bank([["2026-12-04", 5000], ["2026-12-20", 4000]])] } });
    explainMissing("unknown");
    expect(savedTxns()).toMatchObject([{ unknown: true, amount: 1000 }]);
    saveImport(input({ same: new Map() }));
    expect(savedTxns().find((t) => t.unknown)!.amount).toBe(792); // 1,000 − 208
    saveImport(input({ txns: [upi("2026-12-08", "Tailor", 792, { id: "gpay:9" })], same: new Map(), period: undefined }));
    expect(savedTxns().some((t) => t.unknown)).toBe(false);
  });
});

describe("the first questions", () => {
  it("set up a new account, the salary and what is kept", () => {
    seedMoney({ values: [], savings: { holdings: [], expenses: [big("Trip", 60000, "2027-05")] } });
    finishSetup({ accountName: " City Bank ", day: 1, income: 90000, kept: 20000 });
    expect(savedSavings().holdings).toMatchObject([{ name: "City Bank", spend: "bank" }]);
    expect(["setup:money", "income", "salaryDay", "salary:2026-12"].map(savedValue)).toEqual([1, 90000, 1, 90000]);
    expect(savedSavings().expenses[0]).toMatchObject({ kept: 20000, keptMonth: "2026-12" });
  });
  it("can use an account you have, and be skipped", () => {
    seedMoney({ values: [], savings: { holdings: [{ ...SALARY_BANK, spend: undefined }] } });
    finishSetup({ accountId: "bank-1" });
    expect(savedSavings().holdings[0].spend).toBe("bank");
    seedMoney({ values: [], savings: { holdings: [] } });
    finishSetup({});
    expect(savedSettings().values.map((v) => v.key)).toEqual(["setup:money"]);
  });
});

describe("what nobody recorded, and a month's values", () => {
  const two = { holdings: [bank([["2026-12-20", 50000], [TODAY, 45000]])] };
  it("places what left without a record, so nothing is missing any more", () => {
    seedMoney({ savings: two });
    placeMissing("home");
    expect(savedTxns()).toMatchObject([{ payee: "Not recorded", amount: 5000, kind: "spend", unknown: true, home: true, date: TODAY }]);
    expect(gaps(loadMoneyData())[0].missing).toBe(0);
    placeMissing("me"); // nothing left to place
    expect(savedTxns()).toHaveLength(1);
    localStorage.clear();
    seedMoney({ savings: two });
    placeMissing("saved");
    expect(savedTxns()).toMatchObject([{ payee: "Moved to savings", kind: "transfer", saved: true, dir: "out" }]);
    expect(gaps(loadMoneyData())[0].missing).toBe(0);
  });
  it("saves every account, and what of it came from the bank", () => {
    seedMoney({ savings: { holdings: [SALARY_BANK, { id: "fund", name: "Fund", categoryId: "mutual-funds", updatedAt: 1 }] }, values: [...VALUES, val("moved:old:2026-12", 5)] });
    saveMonth({ fund: 91000 }, { fund: 3000, old: 0 });
    expect(savedSavings().snapshots).toMatchObject([{ id: "fund:2026-12", value: 91000 }]);
    expect(savedValue("moved:fund:2026-12")).toBe(3000);
    expect(loadMoneyData().settings.values.some((v) => v.key === "moved:old:2026-12" && v.value > 0)).toBe(false);
    expect(balanceOf(loadMoneyData(), "bank")!.value).toBe(77000);
    typeBalance("bank", 77000); // the balance typed right after already shows it
    expect(balanceOf(loadMoneyData(), "bank")!.value).toBe(77000);
    saveMonth({}, {});
    expect(savedSavings().snapshots).toHaveLength(2);
  });
});

it("remembers what you said about a suggestion and your family", () => {
  seedMoney();
  answerTip("health", "later");
  expect(answerTo(loadMoneyData(), "health")).toBe("later");
  answerTip("health", null);
  expect(answerTo(loadMoneyData(), "health")).toBeNull();
  saveAbout({ spouse: 0, parents: 1, siblings: 0, children: 2, health: 0, term: 1 });
  expect(aboutYou(loadMoneyData())).toEqual({ spouse: 0, parents: 1, siblings: 0, children: 2, health: 0, term: 1 });
});
