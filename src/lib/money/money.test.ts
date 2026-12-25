// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { routeFetch, requests } from "@/test/pages";
import { SYNC_EVENT } from "@/lib/sync";
import type { StatementRow } from "@/lib/money/gpayStatement";
import { MAX_NAME } from "@/lib/money/savingsLimits";
import { loadSavings, saveHolding, saveSnapshots, cleanSavings, type Holding } from "@/lib/money/savings";
import {
  ME,
  addAlias,
  addTxn,
  allMonths,
  balances,
  guessOwner,
  categorize,
  categoryMatches,
  categoryOf,
  currentMonth,
  deleteAllMoney,
  deleteTxn,
  fileUnder,
  importTxns,
  lastPayments,
  loadAllTxns,
  loadMonth,
  loadSettings,
  matchPerson,
  mergeSettings,
  moneyBackup,
  moneyCsv,
  peopleOf,
  planImport,
  removePerson,
  restoreMoney,
  reviewQueue,
  savePerson,
  setRule,
  removeRule,
  kindLabel,
  setValue,
  shiftMonth,
  summarize,
  syncMoney,
  updateTxn,
  useMoneySync,
  valueOf,
  type MoneySettings,
  type Txn,
} from "./money";

const txn = (id: string, extra: Partial<Txn> = {}): Txn => ({
  id,
  date: "2026-10-05",
  amount: 100,
  payee: id,
  category: "other",
  kind: "spend",
  personId: ME,
  source: "manual",
  updatedAt: 1,
  ...extra,
});

const row = (name: string, amount: number, extra: Partial<StatementRow> = {}): StatementRow => ({
  date: "2026-10-05",
  time: "10:00",
  direction: "out",
  name,
  upi: name.replace(/\W/g, ""),
  account: "ICICI Bank 1234",
  amount,
  ...extra,
});

const settingsWith = (extra: Partial<MoneySettings> = {}): MoneySettings => ({ people: [], values: [], rules: [], months: [], ...extra });

describe("categories", () => {
  it("guesses a category from the payee's name", () => {
    expect(categorize("SWARAJ DRY CLEANERS", [])).toBe("personal");
    expect(categorize("Smart Bazaar Pune FRAH", [])).toBe("groceries");
    expect(categorize("BHARATI VIDYAPEETH MEDICAL FOUNDATION", [])).toBe("health");
    expect(categorize("Rajwadi Chai", [])).toBe("food");
    expect(categorize("SHRI DEVI HOSPITALITY SERVICES", [])).toBe("food");
    expect(categorize("Deenanath M Hospital", [])).toBe("health");
    expect(categorize("S K AUTO CARE", [])).toBe("transport");
    expect(categorize("BOOKMYSHOW", [])).toBe("entertainment");
    expect(categorize("Smartphone shop", [])).toBe("other"); // "mart" only matches at a word start
  });

  it("uses a learned rule first", () => {
    setRule("Rajwadi Chai", "family");
    setRule("Rajwadi  chai!", "family"); // the same payee and category: nothing to save
    setRule("   ", "food");
    expect(loadSettings().rules).toHaveLength(1);
    expect(categorize("RAJWADI CHAI", loadSettings().rules)).toBe("family");
    expect(categoryOf("nope" as never).id).toBe("other");
  });

  it("lists every category a payee's name matches", () => {
    expect(categoryMatches("SHRI DEVI HOSPITALITY SERVICES")).toEqual(["food", "health"]);
    expect(categoryMatches("Rajwadi Chai")).toEqual(["food"]);
    expect(categoryMatches("Ramesh Kumar")).toEqual([]);
  });
});

describe("review", () => {
  const imported = (id: string, extra: Partial<Txn> = {}) => txn(id, { source: "gpay", ...extra });

  it("queues imported spending that's still Other or could be more than one category", () => {
    const txns = [
      imported("x1", { payee: "Ramesh Kumar", amount: 200 }),
      imported("x2", { payee: "RAMESH  KUMAR", amount: 300, date: "2026-10-09" }),
      imported("x3", { payee: "Ramesh Kumar", amount: 50, kind: "refund" }),
      imported("h", { payee: "Shri Devi Hospitality", amount: 900, category: "food" }),
      imported("c", { payee: "Rajwadi Chai", amount: 90, category: "food" }), // one clear match
      imported("t", { payee: "Some Bank", amount: 5000, kind: "transfer" }), // not spending
      imported("r", { payee: "Known Shop", amount: 70 }), // has a rule
      txn("m", { payee: "By hand", amount: 40 }), // logged by hand
      txn("cash", { payee: "Cash", amount: 40, source: "cash" }),
      imported("e", { payee: "!!!", amount: 10 }), // no name to learn
    ];
    const queue = reviewQueue(txns, [{ payee: "known shop", category: "shopping", updatedAt: 1 }]);
    expect(queue.map((i) => [i.payee, i.total, i.txns.length, i.choices])).toEqual([
      ["Shri Devi Hospitality", 900, 1, ["food", "health"]],
      ["Ramesh Kumar", 450, 3, []],
    ]);
  });

  it("files a payee's spending under a category and remembers it", () => {
    importTxns([imported("a", { payee: "Ramesh Kumar" }), imported("b", { payee: "Ramesh Kumar", date: "2026-09-03" }), imported("c", { payee: "Other Guy" })]);
    const [item] = reviewQueue(loadAllTxns(), []).filter((i) => i.payee === "Ramesh Kumar");
    fileUnder(item, "groceries");
    expect(Object.fromEntries(loadAllTxns().map((t) => [t.id, t.category]))).toEqual({ a: "groceries", b: "groceries", c: "other" });
    expect(reviewQueue(loadAllTxns(), loadSettings().rules).map((i) => i.payee)).toEqual(["Other Guy"]);

    // Keeping it as Other changes no transaction, but takes it off the list.
    const before = loadAllTxns().find((t) => t.id === "c")!.updatedAt;
    fileUnder(reviewQueue(loadAllTxns(), loadSettings().rules)[0], "other");
    expect(loadAllTxns().find((t) => t.id === "c")!.updatedAt).toBe(before);
    expect(reviewQueue(loadAllTxns(), loadSettings().rules)).toEqual([]);
  });
});

describe("people", () => {
  it("keeps you first and lets others be added, renamed and removed", () => {
    expect(peopleOf(loadSettings()).map((p) => p.name)).toEqual(["Me"]);
    const priya = savePerson({ name: " Priya ", aliases: ["Priya Sharma", "Priya Sharma", " "] });
    savePerson({ id: ME, name: "Me", aliases: ["Arjun Sharma"] });
    expect(peopleOf(loadSettings()).map((p) => [p.name, p.aliases])).toEqual([
      ["Me", ["Arjun Sharma"]],
      ["Priya", ["Priya Sharma"]],
    ]);
    removePerson(ME);
    removePerson(priya.id);
    expect(peopleOf(loadSettings()).map((p) => p.id)).toEqual([ME]);
  });

  it("learns a new statement name for someone, but not one that is already theirs or yours", () => {
    const priya = savePerson({ name: "Priya", aliases: ["Priya Sharma"] });
    savePerson({ id: ME, name: "Me", aliases: ["Arjun Sharma"] });
    addAlias(priya.id, "PRIYA R SHARMA");
    addAlias(priya.id, "Arjun Sharma");
    addAlias(priya.id, "  ");
    addAlias("gone", "Someone");
    addAlias(ME, "Someone");
    addAlias(priya.id, "Desai Anita");
    expect(peopleOf(loadSettings()).map((p) => p.aliases)).toEqual([["Arjun Sharma"], ["Priya Sharma", "Desai Anita"]]);
  });

  it("matches a statement name when every word of an alias is in it", () => {
    const people = peopleOf(
      settingsWith({
        people: [
          { id: ME, name: "Me", aliases: ["Arjun Sharma"], updatedAt: 1 },
          { id: "s", name: "Meera", aliases: ["Meera Sharma"], updatedAt: 1 },
        ],
      })
    );
    expect(matchPerson("MEERA VIKRAM SHARMA", people)?.id).toBe("s");
    expect(matchPerson("meera", people)?.id).toBe("s"); // by name
    expect(matchPerson("ARJUN R SHARMA", people)?.id).toBe(ME);
    expect(matchPerson("ME ENTERPRISES", people)).toBeUndefined(); // not by the "Me" placeholder
    expect(matchPerson("Vikram Sharma", people)).toBeUndefined();
  });
});

describe("values", () => {
  it("sets and clears limits", () => {
    setValue("limit:total", 20000);
    setValue("income", 50000);
    expect(valueOf(loadSettings(), "limit:total")).toBe(20000);
    setValue("limit:total", undefined);
    setValue("income", 0);
    expect(loadSettings().values).toEqual([]);
  });
});

describe("transactions", () => {
  it("adds, edits, moves between months and deletes", () => {
    const t = addTxn({ date: "2026-10-05", amount: 50, payee: "Chai", category: "food", kind: "spend", personId: ME });
    expect(loadMonth("2026-10")).toEqual([t]);
    expect(loadSettings().months).toEqual(["2026-10"]);

    const edited = updateTxn(t, { amount: 60 });
    expect(loadMonth("2026-10").map((x) => x.amount)).toEqual([60]);

    const moved = updateTxn(edited, { date: "2026-09-30" });
    expect(loadMonth("2026-10")).toEqual([]);
    expect(loadMonth("2026-09")).toEqual([moved]);
    expect(allMonths()).toEqual(["2026-09", "2026-10"]);

    deleteTxn(moved);
    expect(loadAllTxns()).toEqual([]);
  });

  it("stamps the time on one added for today only", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 5, 9, 7));
    try {
      expect(addTxn({ date: "2026-10-05", amount: 50, payee: "Chai", category: "food", kind: "spend", personId: ME }).time).toBe("09:07");
      expect(addTxn({ date: "2026-10-04", amount: 50, payee: "Chai", category: "food", kind: "spend", personId: ME }).time).toBeUndefined();
      expect(addTxn({ date: "2026-10-05", time: "08:00", amount: 50, payee: "Chai", category: "food", kind: "spend", personId: ME }).time).toBe("08:00");
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists newest first and finds months only this browser has", () => {
    localStorage.setItem("reel-radar-money-2026-08", JSON.stringify({ items: [txn("old", { date: "2026-08-01" })] }));
    importTxns([txn("a", { date: "2026-10-01" }), txn("b", { date: "2026-10-01", time: "09:00" }), txn("c", { date: "2026-10-20" })]);
    expect(loadAllTxns().map((t) => t.id)).toEqual(["c", "b", "a", "old"]);
    localStorage.setItem("reel-radar-money-settings", "{bad json");
    expect(loadSettings()).toEqual(settingsWith());
  });
});

describe("planImport", () => {
  const settings = settingsWith({
    people: [
      { id: ME, name: "Me", aliases: ["Arjun Sharma"], updatedAt: 1 },
      { id: "k", name: "Priya", aliases: ["Priya Sharma"], updatedAt: 1 },
      { id: "s", name: "Meera", aliases: ["Meera Sharma"], updatedAt: 1 },
    ],
    rules: [{ payee: "desai anita", category: "family", updatedAt: 1 }],
  });

  it("sorts your statement into spending, paying back, refunds and income", () => {
    const plan = planImport(
      [
        row("BLINKIT", 158),
        row("Priya Sharma", 19000),
        row("Meesho Technologies", 498),
        row("Meesho Technologies", 498, { direction: "in", upi: "refund" }),
        row("Employer Pvt Ltd", 50000, { direction: "in" }),
        row("Desai Anita", 300),
        row("Meera Sharma", 100, { direction: "in" }),
      ],
      ME,
      settings,
      new Set(["gpay:BLINKIT"])
    );
    expect(plan.map((r) => [r.txn.payee, r.txn.kind, r.txn.personId, r.txn.category, r.duplicate])).toEqual([
      ["BLINKIT", "spend", ME, "groceries", true],
      ["Priya Sharma", "settlement", "k", "family", false],
      ["Meesho Technologies", "spend", ME, "shopping", false],
      ["Meesho Technologies", "refund", ME, "shopping", false],
      ["Employer Pvt Ltd", "income", ME, "other", false],
      ["Desai Anita", "spend", ME, "family", false],
      ["Meera Sharma", "transfer", ME, "family", false],
    ]);
    expect(plan[0].txn).toMatchObject({ id: "gpay:BLINKIT", date: "2026-10-05", time: "10:00", amount: 158, source: "gpay" });
  });

  it("logs a sister's statement as her spending, and money from you as paid back", () => {
    const plan = planImport(
      [row("Zomato", 400), row("Arjun Sharma", 2000, { direction: "in" }), row("Meera Sharma", 50), row("Arjun Sharma", 20)],
      "k",
      settings,
      new Set()
    );
    expect(plan.map((r) => [r.txn.kind, r.txn.personId])).toEqual([
      ["spend", "k"],
      ["settlement", "k"],
      ["transfer", "k"],
      ["transfer", "k"],
    ]);
    expect(planImport([row("Zomato", 400)], "k", settings, new Set(), "paytm")[0].txn).toMatchObject({ id: "gpay:Zomato", source: "paytm" });
  });
});

describe("what a payee's payments are", () => {
  it("is remembered, used by the next import, and forgotten", () => {
    setRule("Demo Fund", "other", { kind: "transfer", saved: true });
    setRule("Demo Fund", "other"); // the kind stays when only the category is said
    setRule("Old Friend", "other", { kind: "transfer" });
    expect(loadSettings().rules).toMatchObject([{ payee: "demo fund", kind: "transfer", saved: true }, { payee: "old friend", kind: "transfer" }]);
    const [out, back, friend] = planImport([row("Demo Fund", 5000), row("Demo Fund", 20, { direction: "in", upi: "in" }), row("Old Friend", 5)], ME, loadSettings(), new Set()).map((r) => r.txn);
    expect(out).toMatchObject({ kind: "transfer", saved: true, dir: "out" });
    expect(back.saved).toBeUndefined();
    expect(friend).toMatchObject({ kind: "transfer", dir: "out" });
    setRule("Demo Fund", "food", {});
    expect(loadSettings().rules.find((r) => r.payee === "demo fund")).toEqual({ payee: "demo fund", category: "food", updatedAt: expect.any(Number) });
    removeRule("demo fund");
    expect(loadSettings().rules.map((r) => r.payee)).toEqual(["old friend"]);
  });
  it("has a word for each", () => {
    expect([kindLabel({ kind: "transfer", saved: true }), kindLabel({ kind: "transfer" }), kindLabel({ kind: "odd" as never })]).toEqual(["Moved to savings", "Don’t count", "odd"]);
  });
});

describe("summaries", () => {
  const txns = [
    txn("a", { amount: 500, category: "food" }),
    txn("b", { amount: 200, category: "food", kind: "refund" }),
    txn("c", { amount: 1000, category: "shopping", personId: "k" }),
    txn("d", { amount: 600, kind: "settlement", personId: "k" }),
    txn("e", { amount: 3000, kind: "income" }),
    txn("f", { amount: 900, kind: "income", personId: "k" }),
    txn("g", { amount: 70, kind: "transfer" }),
    txn("h", { amount: 400, personId: "s", date: "2026-09-01" }),
    txn("i", { amount: 500, personId: "s", kind: "settlement", date: "2026-09-02" }),
  ];

  it("totals a month by category and person", () => {
    const s = summarize(txns, "2026-10", settingsWith({ values: [{ key: "income", value: 40000, updatedAt: 1 }] }));
    expect(s).toEqual({ spent: 1300, cash: 0, income: 43000, saved: 41700, byCategory: { food: 300, shopping: 1000 }, byPerson: { [ME]: 300, k: 1000 }, paidTo: { k: 600 } });
    expect(summarize(txns, "2026-09", settingsWith()).paidTo).toEqual({ s: 500 });
  });

  it("counts what was paid in cash", () => {
    const s = summarize([txn("a", { amount: 250, source: "cash" }), txn("b", { amount: 50, source: "cash", kind: "refund" }), txn("c", { amount: 900 })], "2026-10", settingsWith());
    expect(s).toMatchObject({ spent: 1100, cash: 200 });
  });

  it("finds the last payment to each family member and what they've spent since", () => {
    const k = (id: string, extra: Partial<Txn>) => txn(id, { personId: "k", ...extra });
    expect(
      lastPayments([
        k("old pay", { amount: 900, kind: "settlement", date: "2026-09-10" }),
        k("before", { amount: 300, date: "2026-10-12", time: "09:00" }),
        k("no time", { amount: 50, date: "2026-10-12" }),
        k("pay 1", { amount: 1000, kind: "settlement", date: "2026-10-12", time: "10:00" }),
        k("pay 2", { amount: 500, kind: "settlement", date: "2026-10-12", time: "15:30" }),
        k("after", { amount: 400, date: "2026-10-12", time: "18:00" }),
        k("refund", { amount: 100, kind: "refund", date: "2026-10-20" }),
        k("later", { amount: 250, date: "2026-10-25" }),
        txn("s spent", { personId: "s", amount: 70 }),
        txn("mine", { amount: 999, kind: "settlement" }),
      ])
    ).toEqual({ k: { date: "2026-10-12", time: "15:30", amount: 1500, spentSince: 550 } });
  });

  it("works out what you owe each family member since you last paid them", () => {
    expect(balances(txns)).toEqual({ k: 0, s: 0 }); // each was paid after what they spent
    const k = (id: string, extra: Partial<Txn>) => txn(id, { personId: "k", ...extra });
    expect(
      balances([
        k("before", { amount: 9364, date: "2026-10-03" }),
        k("pay", { amount: 19000, kind: "settlement", date: "2026-10-09", time: "12:27" }),
        k("after", { amount: 8600, date: "2026-10-20" }),
        k("refund", { amount: 11, kind: "refund", date: "2026-10-21" }),
        txn("never paid", { personId: "n", amount: 300 }),
        txn("refund", { personId: "n", amount: 50, kind: "refund" }),
        txn("mine", { amount: 999 }),
      ])
    ).toEqual({ k: 8589, n: 250 });
  });

  it("guesses whose statement it is from its email", () => {
    const people = peopleOf(
      settingsWith({
        people: [
          { id: ME, name: "Me", aliases: ["Arjun Sharma"], updatedAt: 1 },
          { id: "k", name: "Priya Sharma", aliases: [], updatedAt: 1 },
          { id: "x", name: "Al", aliases: [], updatedAt: 1 }, // too short to trust
        ],
      })
    );
    expect(guessOwner("priyasharmapune@gmail.com", people)?.id).toBe("k");
    expect(guessOwner("Arjun.Sharma1990@gmail.com", people)?.id).toBe(ME);
    expect(guessOwner("alpha@gmail.com", people)).toBeUndefined();
    expect(guessOwner("me@gmail.com", people)).toBeUndefined(); // "Me" isn't a statement name
    expect(guessOwner(undefined, people)).toBeUndefined();
    // A Paytm statement without an email: by the holder's name.
    expect(guessOwner(undefined, people, "PRIYA VIKRAM SHARMA")?.id).toBe("k");
    expect(guessOwner("null", people, "ARJUN SHARMA")?.id).toBe(ME);
    expect(guessOwner(undefined, people, "Someone Else")).toBeUndefined();
  });
});

describe("backup", () => {
  it("writes transactions as CSV, oldest first, quoting where needed", () => {
    const people = [{ id: ME, name: "Me", aliases: [], updatedAt: 0 }, { id: "k", name: "Priya Sharma", aliases: [], updatedAt: 0 }];
    const csv = moneyCsv(
      [
        txn("b", { date: "2026-10-06", payee: 'Joe\'s "Cafe", Pune', category: "food", kind: "refund", amount: 40, personId: "k", note: "line\nbreak" }),
        txn("a", { time: "09:05", amount: 120.5, source: "cash", personId: "gone" }),
        txn("c", { kind: "x" as never }),
      ].reverse().reverse(),
      people
    );
    expect(csv.split("\r\n")).toEqual([
      "Date,Time,Type,Amount,Spending,Category,Payee,Whose,Note,Source",
      "2026-10-05,,x,100,0,Other,c,Me,,manual",
      "2026-10-05,09:05,Spent,120.5,120.5,Other,a,Removed person,,cash",
      '2026-10-06,,Refund,40,-40,Food & dining,"Joe\'s ""Cafe"", Pune",Priya Sharma,"line\nbreak",manual',
    ]);
  });

  it("keeps only sound extra fields of a restored payment", async () => {
    routeFetch();
    const good = { saved: true, cashOut: true, dir: "out", oneOff: true, offLimit: true, sorted: true, home: false, unknown: true, owedAfter: 5, batch: "gpay:me:1", typed: { id: "x", payee: "Y", source: "manual", category: "food" } };
    const bad = { saved: 1, cashOut: "y", dir: "up", oneOff: 0, offLimit: "x", sorted: 1, home: "me", unknown: null, owedAfter: -5, batch: "b".repeat(200), typed: { id: 1 } };
    await restoreMoney(JSON.stringify({ app: "money", version: 2, settings: settingsWith({ people: [{ id: 1 }, null] as never, values: [{ key: "income", value: 5, updatedAt: 1 }, { key: "goal", value: "x" }] as never, rules: [{ payee: "a", category: "food", kind: "odd", updatedAt: 1 }] as never }), txns: [{ ...txn("good"), ...good }, { ...txn("bad"), ...bad }] }));
    const by = Object.fromEntries(loadAllTxns().map((t) => [t.id, t]));
    expect(by.good).toMatchObject(good);
    expect(loadSettings()).toMatchObject({ people: [], values: [{ key: "income", value: 5 }], rules: [] });
    for (const k of Object.keys(bad)) expect(by.bad).not.toHaveProperty(k);
  });

  it("restores a backup into what's here, without deleting anything", async () => {
    routeFetch();
    setRule("Old Shop", "food");
    importTxns([txn("keep", { amount: 1 }), txn("both", { amount: 2, payee: "here" })]);
    const backup = {
      app: "money",
      version: 1,
      settings: settingsWith({ rules: [{ payee: "new shop", category: "shopping", updatedAt: 5 }], months: ["2026-09"] }),
      txns: [txn("both", { amount: 3, payee: "backup" }), txn("sept", { date: "2026-09-02" }), { id: "bad", date: "soon", amount: 1, kind: "spend" }, null],
    };
    expect(await restoreMoney(JSON.stringify(backup))).toEqual({ txns: 2, savings: 0, skipped: 0 });
    expect(Object.fromEntries(loadAllTxns().map((t) => [t.id, t.payee]))).toEqual({ keep: "keep", both: "backup", sept: "sept" });
    expect(loadSettings().rules.map((r) => r.payee).sort()).toEqual(["new shop", "old shop"]);
    expect(moneyBackup()).toMatchObject({ app: "money", version: 2, txns: expect.any(Array), settings: { months: ["2026-09", "2026-10"] } });

    // Settings that aren't in the right shape are left out; the transactions still come in.
    expect(await restoreMoney(JSON.stringify({ app: "money", settings: { rules: "nope" }, txns: [txn("x")] }))).toEqual({ txns: 1, savings: 0, skipped: 0 });
    expect(loadSettings().rules).toHaveLength(2);
    expect(await restoreMoney(JSON.stringify({ app: "money", txns: [] }))).toEqual({ txns: 0, savings: 0, skipped: 0 });
  });

  it("round-trips the savings data and merges it, newer record winning, deleting nothing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-10T10:00:00Z"));
    routeFetch();
    const bank = saveHolding({ name: "Sample Bank", categoryId: "bank" });
    saveSnapshots("2026-10", { [bank.id]: 1000 });
    const backup = JSON.parse(JSON.stringify(moneyBackup()));
    expect(backup.version).toBe(2);
    expect(backup.savings.holdings).toHaveLength(1);

    // A different device state: the holding edited later here, an extra one only here.
    vi.setSystemTime(Date.now() + 1000);
    saveHolding({ ...bank, name: "Renamed later" });
    const extra = saveHolding({ name: "Only here", categoryId: "gold" });
    expect(await restoreMoney(JSON.stringify(backup))).toEqual({ txns: 0, savings: 2, skipped: 0 });
    const names = Object.fromEntries(loadSavings().holdings.map((h) => [h.id, h.name]));
    expect(names).toEqual({ [bank.id]: "Renamed later", [extra.id]: "Only here" });
    expect(loadSavings().snapshots).toHaveLength(1);

    // An older local copy loses to the backup's newer record.
    vi.setSystemTime(Date.now() + 1000);
    backup.savings.holdings[0] = { ...backup.savings.holdings[0], name: "From backup", updatedAt: Date.now() };
    await restoreMoney(JSON.stringify(backup));
    expect(loadSavings().holdings.find((h) => h.id === bank.id)?.name).toBe("From backup");
    vi.useRealTimers();
  });

  it("still restores a version 1 backup, which has no savings", async () => {
    routeFetch();
    saveHolding({ name: "Keep me", categoryId: "bank" });
    expect(await restoreMoney(JSON.stringify({ app: "money", version: 1, settings: settingsWith(), txns: [txn("a")] }))).toEqual({ txns: 1, savings: 0, skipped: 0 });
    expect(loadSavings().holdings.map((h) => h.name)).toEqual(["Keep me"]);
  });

  it("drops malformed savings records and keeps the rest", () => {
    const good: Holding = { id: "h1", name: "Good", categoryId: "bank", updatedAt: 5 };
    const { doc, count, skipped } = cleanSavings({
      categories: [{ id: "c1", name: "Mine", color: "#abcdef", order: 1, updatedAt: 1 }, { id: "c2", name: "Bad colour", color: "red", order: 1, updatedAt: 1 }, { id: "<b>", name: "x", color: "#abcdef", order: 1, updatedAt: 1 }],
      holdings: [
        good,
        { ...good, id: "h1", name: "Duplicate id" },
        { ...good, id: "h2", name: "x".repeat(101), categoryId: "bad category!" },
        { ...good, id: "h3", categoryId: "no-such-category" },
        { ...good, id: "h4", rate: Infinity },
        { ...good, id: "h5", archivedMonth: "2026-13" },
        { ...good, id: "h6", updatedAt: "now" },
        { ...good, id: "h7", fd: { deposit: 1, start: "2026-02-30", compounding: "yearly", payout: "cumulative", autoRenew: false, rates: [] } },
        { ...good, id: "h8", fd: { deposit: 100, start: "2026-02-03", termMonths: 12, compounding: "weekly", payout: "cumulative", autoRenew: false, rates: [] } },
        { ...good, id: "h9", fd: { deposit: 100, start: "2026-02-03", termMonths: 12, compounding: "yearly", payout: "cumulative", autoRenew: true, rates: [{ from: "2026-02-03", rate: 7, confirmed: true }] }, extra: "ignored", __proto__: { x: 1 } },
        null,
        "text",
      ],
      snapshots: [
        { id: "h1:2026-10", holdingId: "h1", month: "2026-10", value: 10, updatedAt: 1 },
        { id: "h1:2026-10x", holdingId: "h1", month: "2026-10", value: 10, updatedAt: 1 },
        { id: "gone:2026-10", holdingId: "gone", month: "2026-10", value: 10, updatedAt: 1 },
        { id: "h1:2026-11", holdingId: "h1", month: "2026-11", value: -5, updatedAt: 1 },
        { id: "h1:2026-12", holdingId: "h1", month: "2026-12", value: 1e15, updatedAt: 1 },
      ],
      expenses: [
        { id: "e1", name: "Car", amount: 5000, due: "2027-03", yearly: false, note: "n", paidOn: "2026-10-01", updatedAt: 1 },
        { id: "e2", name: "Bad", amount: 5000, due: "2027-3", yearly: false, updatedAt: 1 },
        { id: "e3", name: "Bad note", amount: 5, due: "2027-03", yearly: false, note: 7, updatedAt: 1 },
      ],
      recurring: [
        { id: "r1", name: "SIP", amount: 500, day: 5, kind: "saving", startMonth: "2026-01", category: "other", updatedAt: 1 },
        { id: "r2", name: "Rent", amount: 500, day: 32, kind: "expense", startMonth: "2026-01", updatedAt: 1 },
        { id: "r3", name: "Rent", amount: 500, day: 5, kind: "gift", startMonth: "2026-01", updatedAt: 1 },
        { id: "r4", name: "Rent", amount: 500, day: 5, kind: "expense", startMonth: "2026-01", category: "nope", updatedAt: 1 },
      ],
      ticks: [
        { id: "r1:2026-10", state: "paid", updatedAt: 1 },
        { id: "r1:2026-10", state: "unpaid", updatedAt: 1 },
        { id: "r1:2026-1", state: "paid", updatedAt: 1 },
        { id: "r1:2026-11", state: "maybe", updatedAt: 1 },
      ],
    });
    expect(doc.categories.map((c) => c.id)).toEqual(["c1"]);
    expect(doc.holdings.map((h) => h.id)).toEqual(["h1", "h3", "h9"]);
    expect(Object.keys(doc.holdings[2]).sort()).toEqual(["categoryId", "fd", "id", "name", "updatedAt"]);
    expect(doc.snapshots.map((s) => s.id)).toEqual(["h1:2026-10"]);
    expect(doc.expenses.map((e) => e.id)).toEqual(["e1"]);
    expect(doc.recurring.map((r) => r.id)).toEqual(["r1"]);
    expect(doc.ticks.map((t) => t.id)).toEqual(["r1:2026-10"]);
    expect(count).toBe(8);
    expect(skipped).toBe(23);
    expect(cleanSavings("nope").count).toBe(0);
    expect(cleanSavings({ holdings: "x" }).count).toBe(0);
  });

  it("keeps a holding with an unknown category and its snapshots, and truncates long text", async () => {
    routeFetch();
    const backup = {
      app: "money",
      version: 2,
      txns: [],
      savings: {
        holdings: [{ id: "h1", name: "N".repeat(150), bank: "B".repeat(150), categoryId: "removed-elsewhere", updatedAt: 1 }],
        snapshots: [{ id: "h1:2026-10", holdingId: "h1", month: "2026-10", value: 5, updatedAt: 1 }],
        expenses: [{ id: "e1", name: "E", amount: 1, due: "2027-01", yearly: false, note: "n".repeat(900), updatedAt: 1 }],
        recurring: [{ id: "r1", name: "R".repeat(300), match: "m".repeat(300), amount: 1, day: 1, kind: "expense", startMonth: "2026-01", updatedAt: 1 }],
      },
    };
    expect(await restoreMoney(JSON.stringify(backup))).toEqual({ txns: 0, savings: 4, skipped: 0 });
    const d = loadSavings();
    expect(d.holdings[0]).toMatchObject({ categoryId: "removed-elsewhere" });
    expect(d.holdings[0].name).toHaveLength(MAX_NAME);
    expect(d.holdings[0].bank).toHaveLength(MAX_NAME);
    expect(d.snapshots).toHaveLength(1);
    expect(d.expenses[0].note).toHaveLength(500);
    expect(d.recurring[0].name).toHaveLength(MAX_NAME);
    expect(d.recurring[0].match).toHaveLength(MAX_NAME);
  });

  it("keeps a snapshot whose holding is already here, and clamps future timestamps to now", () => {
    saveHolding({ id: "local", name: "Local", categoryId: "bank" });
    const { doc, skipped } = cleanSavings({
      snapshots: [{ id: "local:2026-10", holdingId: "local", month: "2026-10", value: 5, updatedAt: Date.now() + 10 * 86_400_000 }],
    });
    expect(doc.snapshots).toHaveLength(1);
    expect(doc.snapshots[0].updatedAt).toBeLessThanOrEqual(Date.now());
    expect(skipped).toBe(0);
  });

  it("caps the size of a backup", async () => {
    await expect(restoreMoney(" ".repeat(30_000_001))).rejects.toThrow("too big");
  });

  it("refuses files that aren't a Money backup", async () => {
    await expect(restoreMoney("{oops")).rejects.toThrow("That file isn't valid JSON.");
    await expect(restoreMoney(JSON.stringify({ app: "planner", txns: [] }))).rejects.toThrow("Not a Money backup file.");
    await expect(restoreMoney("null")).rejects.toThrow("Not a Money backup file.");
  });
});

describe("dates", () => {
  it("steps months across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(currentMonth()).toMatch(/^\d{4}-\d{2}$/);
  });
});

describe("sync", () => {
  it("merges settings three ways", () => {
    const base = settingsWith({ months: ["2026-09"], values: [{ key: "income", value: 1, updatedAt: 1 }] });
    const local = settingsWith({ months: ["2026-09", "2026-10"], values: [{ key: "income", value: 2, updatedAt: 3 }] });
    const server = settingsWith({ months: ["2026-08", "2026-09"], values: [{ key: "income", value: 5, updatedAt: 2 }] });
    expect(mergeSettings(local, server, base)).toEqual(settingsWith({ months: ["2026-08", "2026-09", "2026-10"], values: [{ key: "income", value: 2, updatedAt: 3 }] }));
  });

  it("pulls months another device added", async () => {
    const server = settingsWith({ months: ["2026-07"] });
    const fetch = routeFetch({
      "/api/sync": (url: URL, init?: RequestInit) => {
        if (init?.method === "POST") return { etag: '"p"' };
        const keys = url.searchParams.get("keys")!;
        return keys.startsWith("money-settings")
          ? { docs: { "money-settings": { etag: '"s"', data: server } } }
          : { docs: { "money-2026-07": { etag: '"m"', data: { items: [txn("x", { date: "2026-07-03" })] } } } };
      },
    });
    expect(await syncMoney()).toBe(true);
    expect(loadMonth("2026-07").map((t) => t.id)).toEqual(["x"]);
    expect(requests(fetch, "/api/sync").map((r) => r.url.searchParams.get("keys"))).toEqual(["money-settings", "money-2026-07"]);
    expect(await syncMoney()).toBe(false); // synced a moment ago
  });

  it("says when the server can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await syncMoney(true)).toBeNull();
  });

  it("deletes everything, here and on the server", async () => {
    const fetch = routeFetch();
    addTxn({ date: "2026-09-02", amount: 50, payee: "Cafe", category: "food", kind: "spend", personId: ME });
    addTxn({ date: "2026-10-05", amount: 80, payee: "Auto", category: "transport", kind: "spend", personId: ME });
    savePerson({ name: "Priya", aliases: ["Priya"] });
    setValue("income", 50000);
    setRule("Cafe", "food");
    saveHolding({ name: "Sample Bank", categoryId: "bank" });

    expect(await deleteAllMoney()).toBe(true);
    expect(loadSavings().holdings).toEqual([]);
    expect(loadAllTxns()).toEqual([]);
    expect(loadSettings()).toEqual(settingsWith({}));
    const pushed = requests(fetch, "/api/sync")
      .filter((r) => r.init?.method === "POST")
      .map((r) => JSON.parse(r.init!.body as string));
    expect(Object.fromEntries(pushed.map((p) => [p.key, p.data]))).toEqual({
      "money-settings": settingsWith({}),
      "money-savings": { categories: [], holdings: [], snapshots: [], expenses: [], recurring: [], ticks: [] },
      "money-2026-09": { items: [] },
      "money-2026-10": { items: [] },
    });
  });

  it("deletes a savings record that only the server had", async () => {
    const serverDoc = { categories: [], holdings: [{ id: "far", name: "Far away", categoryId: "bank", updatedAt: 1 }], snapshots: [], expenses: [], recurring: [], ticks: [] };
    const fetch = routeFetch({
      "/api/sync": (url: URL, init?: RequestInit) =>
        init?.method === "POST"
          ? { etag: '"p"' }
          : { docs: Object.fromEntries(url.searchParams.get("keys")!.split(",").map((k) => k.split(":")[0]).map((k) => [k, { etag: '"s"', data: k === "money-savings" ? serverDoc : k === "money-settings" ? settingsWith() : { items: [] } }])) },
    });
    expect(await deleteAllMoney()).toBe(true);
    expect(loadSavings().holdings).toEqual([]);
    const pushed = requests(fetch, "/api/sync").filter((r) => r.init?.method === "POST").map((r) => JSON.parse(r.init!.body as string));
    expect(pushed.find((p) => p.key === "money-savings")?.data.holdings).toEqual([]);
  });

  it("deletes nothing when offline", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    addTxn({ date: "2026-10-05", amount: 80, payee: "Auto", category: "transport", kind: "spend", personId: ME });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    saveHolding({ name: "Sample Bank", categoryId: "bank" });
    expect(await deleteAllMoney()).toBe(false);
    expect(loadAllTxns()).toHaveLength(1);
    expect(loadSavings().holdings).toHaveLength(1);
  });

  it("reloads when another device's money docs arrive", () => {
    const onChange = vi.fn();
    const { unmount } = renderHook(() => useMoneySync(onChange));
    act(() => {
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: ["planner-daily"] } }));
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: ["money-2026-10"] } }));
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    unmount();
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: ["money-settings"] } }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
