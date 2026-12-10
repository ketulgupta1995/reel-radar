// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { routeFetch, requests } from "@/test/pages";
import { SYNC_EVENT } from "@/lib/sync";
import { fyInterest } from "@/lib/savingsMath";


vi.mock("@/lib/sync", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sync")>();
  return { ...actual, markDirty: vi.fn(actual.markDirty) };
});

import { markDirty } from "@/lib/sync";
import {
  BUILT_IN_CATEGORIES,
  archiveHolding,
  deleteExpense,
  deleteHolding,
  editSnapshots,
  deleteRecurring,
  confirmFdRate,
  inflation,
  loadSavings,
  renewHolding,
  unarchiveHolding,
  mergeSavings,
  payExpense,
  unpayExpense,
  removeCategory,
  saveCategory,
  saveExpense,
  saveHolding,
  saveRecurring,
  saveSnapshots,
  setInflation,
  setTaxSlab,
  setTick,
  syncSavings,
  taxSlab,
  taxSlabSet,
  useSavingsSync,
  type Holding,
  type SavingsDoc,
} from "./savings";

const doc = (extra: Partial<SavingsDoc> = {}): SavingsDoc => ({ categories: [], holdings: [], snapshots: [], expenses: [], recurring: [], ticks: [], ...extra });
const holding = (id: string, updatedAt: number, extra: Partial<Holding> = {}): Holding => ({ id, name: id, categoryId: "bank", updatedAt, ...extra });
const holdingInput = { name: "Sample Bank", categoryId: "bank" };

beforeEach(() => vi.mocked(markDirty).mockClear());

describe("mergeSavings", () => {
  it("keeps edits to different records from two devices", () => {
    const base = doc({ holdings: [holding("a", 1), holding("b", 1)] });
    const local = doc({ holdings: [holding("a", 2, { name: "A2" }), holding("b", 1)] });
    const server = doc({ holdings: [holding("a", 1), holding("b", 2, { name: "B2" })] });
    expect(mergeSavings(local, server, base).holdings.map((h) => h.name)).toEqual(["A2", "B2"]);
  });

  it("lets the newest edit win on the same record", () => {
    const base = doc({ holdings: [holding("a", 1)] });
    const local = doc({ holdings: [holding("a", 5, { name: "mine" })] });
    const server = doc({ holdings: [holding("a", 3, { name: "theirs" })] });
    expect(mergeSavings(local, server, base).holdings[0].name).toBe("mine");
    expect(mergeSavings(server, local, base).holdings[0].name).toBe("mine");
  });

  it("carries a delete on one side over", () => {
    const base = doc({ holdings: [holding("a", 1), holding("b", 1)] });
    const local = doc({ holdings: [holding("a", 1)] });
    const server = doc({ holdings: [holding("a", 1), holding("b", 1)] });
    expect(mergeSavings(local, server, base).holdings.map((h) => h.id)).toEqual(["a"]);
  });

  it("reads missing lists as empty, and merges every list", () => {
    const old = { holdings: [holding("a", 1)] } as SavingsDoc;
    const merged = mergeSavings(old, doc({ ticks: [{ id: "r:2026-10", state: "paid", updatedAt: 1 }] }));
    expect(merged.holdings).toHaveLength(1);
    expect(merged.ticks).toHaveLength(1);
    expect(merged.snapshots).toEqual([]);
  });
});

describe("categories", () => {
  it("reads the built-ins when the doc has none", () => {
    expect(loadSavings().categories).toEqual(BUILT_IN_CATEGORIES);
    expect(BUILT_IN_CATEGORIES.map((c) => c.name)).toEqual(["FD", "Bank", "Shares", "Mutual funds", "PF / PPF", "Gold", "Other"]);
    expect(localStorage.getItem("reel-radar-money-savings")).toBeNull();
  });

  it("stores a built-in only once it's changed, and still reads the rest", () => {
    saveCategory({ id: "fd", name: "Fixed deposits", color: "#f6c453", order: 0 });
    const { categories } = loadSavings();
    expect(categories).toHaveLength(7);
    expect(categories[0].name).toBe("Fixed deposits");
    expect(JSON.parse(localStorage.getItem("reel-radar-money-savings")!).categories).toHaveLength(1);
  });

  it("adds a custom category and removes it when empty", () => {
    const c = saveCategory({ name: "Crypto", color: "#fff", order: 9 });
    expect(loadSavings().categories.at(-1)?.name).toBe("Crypto");
    expect(removeCategory(c.id)).toBe(true);
    expect(loadSavings().categories).toHaveLength(7);
  });

  it("refuses to remove a category that has holdings, or a built-in", () => {
    const c = saveCategory({ name: "Crypto", color: "#fff", order: 9 });
    saveHolding({ ...holdingInput, categoryId: c.id });
    vi.mocked(markDirty).mockClear();
    expect(removeCategory(c.id)).toBe(false);
    expect(removeCategory("fd")).toBe(false);
    expect(loadSavings().categories.some((x) => x.id === c.id)).toBe(true);
    expect(markDirty).not.toHaveBeenCalled();
  });
});

describe("write helpers", () => {
  it("deleting a holding takes its snapshots with it", () => {
    const a = saveHolding(holdingInput);
    const b = saveHolding({ name: "Other", categoryId: "bank" });
    saveSnapshots("2026-10", { [a.id]: 100, [b.id]: 200 });
    deleteHolding(a.id);
    const d = loadSavings();
    expect(d.holdings.map((h) => h.id)).toEqual([b.id]);
    expect(d.snapshots.map((s) => s.id)).toEqual([`${b.id}:2026-10`]);
  });

  it("saves snapshots by holding and month, replacing an earlier value", () => {
    saveSnapshots("2026-10", { h: 100 });
    saveSnapshots("2026-10", { h: 150 });
    expect(loadSavings().snapshots).toMatchObject([{ id: "h:2026-10", holdingId: "h", month: "2026-10", value: 150 }]);
  });

  it("fills and clears many months in one write", () => {
    saveSnapshots("2026-10", { h: 100, g: 5 });
    vi.mocked(markDirty).mockClear();
    editSnapshots([
      { holdingId: "h", month: "2026-01", value: 40 },
      { holdingId: "h", month: "2026-10", value: 120 },
      { holdingId: "g", month: "2026-10", value: null },
    ]);
    expect(markDirty).toHaveBeenCalledTimes(1);
    const list = loadSavings().snapshots.map((s) => [s.id, s.value]).sort();
    expect(list).toEqual([["h:2026-01", 40], ["h:2026-10", 120]]);
    editSnapshots([]);
    expect(markDirty).toHaveBeenCalledTimes(1);
  });

  it("archives a holding for a month, keeping its history", () => {
    const h = saveHolding(holdingInput);
    saveSnapshots("2026-10", { [h.id]: 5 });
    archiveHolding(h.id, "2026-11");
    expect(loadSavings().holdings[0].archivedMonth).toBe("2026-11");
    archiveHolding(h.id);
    expect(loadSavings().holdings[0].archivedMonth).toMatch(/^\d{4}-\d{2}$/);
    expect(loadSavings().snapshots).toHaveLength(1);
  });

  it("saves and deletes expenses, recurring items and ticks", () => {
    const e = saveExpense({ name: "Car service", amount: 9000, due: "2027-02", yearly: true });
    const r = saveRecurring({ name: "Rent", amount: 20000, day: 5, kind: "expense", startMonth: "2026-10" });
    setTick(r.id, "2026-10", "paid");
    setTick(r.id, "2026-10", "unpaid");
    let d = loadSavings();
    expect(d.expenses).toHaveLength(1);
    expect(d.recurring).toHaveLength(1);
    expect(d.ticks).toMatchObject([{ id: `${r.id}:2026-10`, state: "unpaid" }]);
    deleteExpense(e.id);
    deleteRecurring(r.id);
    d = loadSavings();
    expect(d.expenses).toEqual([]);
    expect(d.recurring).toEqual([]);
  });

  it("pays an expense: sets paidOn, and a yearly one adds next year's, in one write", () => {
    const trip = saveExpense({ name: "Trip", amount: 5000, due: "2027-02", yearly: false });
    const ins = saveExpense({ name: "Insurance", amount: 18500, due: "2027-03", yearly: true, note: "car" });
    vi.mocked(markDirty).mockClear();
    expect(payExpense(trip.id, "2026-12-09")).toBe(true);
    expect(markDirty).toHaveBeenCalledTimes(1);
    expect(loadSavings().expenses).toHaveLength(2);
    expect(payExpense(ins.id, "2027-03-02")).toBe(true);
    const list = loadSavings().expenses;
    expect(list).toHaveLength(3);
    expect(list.find((e) => e.id === ins.id)).toMatchObject({ paidOn: "2027-03-02" });
    expect(list.find((e) => e.id !== trip.id && e.id !== ins.id)).toMatchObject({ name: "Insurance", amount: 18500, due: "2028-03", yearly: true, note: "car" });
    expect(list.find((e) => e.id === trip.id)!.paidOn).toBe("2026-12-09");
    // already paid or missing: nothing changes
    vi.mocked(markDirty).mockClear();
    expect(payExpense(ins.id, "2027-03-03")).toBe(false);
    expect(payExpense("missing", "2027-03-03")).toBe(false);
    expect(markDirty).not.toHaveBeenCalled();
    expect(loadSavings().expenses).toHaveLength(3);
  });

  it("paying the same yearly item on two devices before a sync leaves one next-year copy", () => {
    const ins = saveExpense({ name: "Insurance", amount: 18500, due: "2027-03", yearly: true });
    const base = loadSavings();
    expect(payExpense(ins.id, "2027-03-02")).toBe(true);
    const a = loadSavings();
    localStorage.setItem("reel-radar-money-savings", JSON.stringify(base));
    expect(payExpense(ins.id, "2027-03-03")).toBe(true);
    const b = loadSavings();
    const merged = mergeSavings(a, b, base).expenses;
    expect(merged).toHaveLength(2);
    expect(merged.filter((e) => !e.paidOn)).toMatchObject([{ id: `${ins.id}:2028-03`, due: "2028-03" }]);
    // the next year's copy chains from the same root
    localStorage.setItem("reel-radar-money-savings", JSON.stringify({ ...a, expenses: merged }));
    payExpense(`${ins.id}:2028-03`, "2028-03-01");
    expect(loadSavings().expenses.map((e) => e.id).sort()).toEqual([ins.id, `${ins.id}:2028-03`, `${ins.id}:2029-03`].sort());
  });

  it("paying a copy whose due was moved back 12 months still creates a follow-on", () => {
    const e = saveExpense({ id: "r:2027-03", name: "Insurance", amount: 100, due: "2026-03", yearly: true });
    expect(payExpense(e.id, "2026-03-02")).toBe(true);
    const list = loadSavings().expenses;
    expect(list).toHaveLength(2);
    expect(list.find((x) => x.id === e.id)!.paidOn).toBe("2026-03-02");
    expect(list.find((x) => !x.paidOn)).toMatchObject({ due: "2027-03", yearly: true });
  });

  it("undoes Paid: clears paidOn and drops an unpaid follow-on, but keeps a paid one", () => {
    const ins = saveExpense({ name: "Insurance", amount: 100, due: "2027-03", yearly: true });
    const trip = saveExpense({ name: "Trip", amount: 5, due: "2027-02", yearly: false });
    payExpense(ins.id, "2027-03-02");
    payExpense(trip.id, "2027-02-02");
    expect(unpayExpense(ins.id)).toBe(true);
    expect(loadSavings().expenses.find((e) => e.id === ins.id)!.paidOn).toBeUndefined();
    expect(loadSavings().expenses.filter((e) => e.name === "Insurance")).toHaveLength(1);
    expect(unpayExpense(trip.id)).toBe(true);
    expect(loadSavings().expenses).toHaveLength(2);
    // a follow-on that was paid stays
    payExpense(ins.id, "2027-03-02");
    payExpense(`${ins.id}:2028-03`, "2028-03-02");
    unpayExpense(ins.id);
    expect(loadSavings().expenses.some((e) => e.id === `${ins.id}:2028-03`)).toBe(true);
    // not paid, or missing
    expect(unpayExpense(ins.id)).toBe(false);
    expect(unpayExpense("missing")).toBe(false);
  });

  it("skips the write and markDirty when nothing changes", () => {
    saveHolding(holdingInput);
    vi.mocked(markDirty).mockClear();
    const before = localStorage.getItem("reel-radar-money-savings");
    archiveHolding("missing");
    deleteHolding("missing");
    deleteExpense("missing");
    deleteRecurring("missing");
    saveSnapshots("2026-10", {});
    expect(markDirty).not.toHaveBeenCalled();
    expect(localStorage.getItem("reel-radar-money-savings")).toBe(before);
  });

  it("deleting a recurring item drops its ticks", () => {
    const r = saveRecurring({ name: "Rent", amount: 1, day: 1, kind: "expense", startMonth: "2026-10" });
    const q = saveRecurring({ name: "SIP", amount: 1, day: 1, kind: "saving", startMonth: "2026-10" });
    setTick(r.id, "2026-10", "paid");
    setTick(q.id, "2026-10", "paid");
    deleteRecurring(r.id);
    expect(loadSavings().ticks.map((t) => t.id)).toEqual([`${q.id}:2026-10`]);
  });

  it("marks the doc dirty once per helper call", () => {
    const h = saveHolding(holdingInput);
    const e = saveExpense({ name: "E", amount: 1, due: "2027-01", yearly: false });
    const r = saveRecurring({ name: "R", amount: 1, day: 1, kind: "saving", startMonth: "2026-10" });
    const calls: (() => void)[] = [
      () => saveCategory({ name: "X", color: "#000", order: 1 }),
      () => saveHolding(holdingInput),
      () => archiveHolding(h.id),
      () => saveSnapshots("2026-10", { a: 1, b: 2, c: 3 }),
      () => saveExpense({ name: "E2", amount: 1, due: "2027-01", yearly: false }),
      () => deleteExpense(e.id),
      () => saveRecurring({ name: "R2", amount: 1, day: 1, kind: "saving", startMonth: "2026-10" }),
      () => setTick(r.id, "2026-10", "paid"),
      () => deleteRecurring(r.id),
      () => deleteHolding(h.id),
    ];
    for (const call of calls) {
      vi.mocked(markDirty).mockClear();
      call();
      expect(markDirty).toHaveBeenCalledTimes(1);
      expect(markDirty).toHaveBeenCalledWith("money-savings");
    }
  });
});

describe("settings values", () => {
  it("reads 30 and 5 until set, and stores a 0", () => {
    expect([taxSlab(), inflation(), taxSlabSet()]).toEqual([30, 5, false]);
    setTaxSlab(0);
    setInflation(0);
    expect([taxSlab(), inflation(), taxSlabSet()]).toEqual([0, 0, true]);
    setTaxSlab(45);
    setInflation(99);
    expect([taxSlab(), inflation()]).toEqual([30, 20]);
    setTaxSlab(-5);
    expect(taxSlab()).toBe(0);
    setTaxSlab(20);
    setInflation(6.5);
    expect([taxSlab(), inflation()]).toEqual([20, 6.5]);
  });
});

describe("sync", () => {
  it("pulls and pushes the savings doc and the settings", async () => {
    const server = doc({ holdings: [holding("s", 1)] });
    const fetch = routeFetch({
      "/api/sync": (_url: URL, init?: RequestInit) => (init?.method === "POST" ? { etag: '"p"' } : { docs: { "money-savings": { etag: '"s"', data: server } } }),
    });
    expect(await syncSavings()).toBe(true);
    expect(loadSavings().holdings.map((h) => h.id)).toEqual(["s"]);
    expect(requests(fetch, "/api/sync").map((r) => r.url.searchParams.get("keys"))).toEqual(["money-savings,money-settings"]);
    expect(await syncSavings()).toBe(false);
  });

  it("says when the server can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await syncSavings(true)).toBeNull();
  });

  it("reloads when another device's savings arrive", () => {
    const onChange = vi.fn();
    const { unmount } = renderHook(() => useSavingsSync(onChange));
    act(() => {
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: ["money-2026-01"] } }));
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: ["money-settings"] } }));
      window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: ["money-savings"] } }));
    });
    expect(onChange).toHaveBeenCalledTimes(2);
    unmount();
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: { keys: ["money-savings"] } }));
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});

describe("FD renewal helpers", () => {
  const terms = { deposit: 321560, start: "2026-06-01", termMonths: 12, compounding: "quarterly" as const, payout: "cumulative" as const, autoRenew: false, rates: [{ from: "2026-06-01", rate: 7, confirmed: true }] };

  it("adds a confirmed rate entry to the FD", () => {
    const h = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms });
    vi.mocked(markDirty).mockClear();
    confirmFdRate(h.id, "2027-06-01", 6.5);
    expect(loadSavings().holdings[0].fd!.rates.at(-1)).toEqual({ from: "2027-06-01", rate: 6.5, confirmed: true });
    expect(markDirty).toHaveBeenCalledTimes(1);
    confirmFdRate("nope", "2027-06-01", 1); // unknown id and non-FDs are left alone
    const plain = saveHolding(holdingInput);
    confirmFdRate(plain.id, "2027-06-01", 1);
    expect(loadSavings().holdings.find((x) => x.id === plain.id)!.fd).toBeUndefined();
  });

  it("renews a matured FD: new FD from the end value, old one archived last month, one write", () => {
    const old = saveHolding({ name: "SBI FD", categoryId: "fd", bank: "SBI", fd: terms });
    vi.mocked(markDirty).mockClear();
    const next = renewHolding(old.id, "2027-07-10")!;
    expect(markDirty).toHaveBeenCalledTimes(1);
    const d = loadSavings();
    expect(d.holdings.find((x) => x.id === old.id)!.archivedMonth).toBe("2027-06");
    expect(d.holdings.find((x) => x.id === next.id)!.fd).toMatchObject({ start: "2027-06-01", deposit: 344666.99 });
    expect(d.snapshots.find((s) => s.id === `${next.id}:2027-07`)!.value).toBeGreaterThan(344666.99); // its value today, a month on
    // Already renewed (archived), or unknown: nothing happens.
    expect(renewHolding(old.id, "2027-07-10")).toBeNull();
    expect(renewHolding("nope", "2027-07-10")).toBeNull();
    const auto = saveHolding({ name: "Auto", categoryId: "fd", fd: { ...terms, autoRenew: true } });
    expect(renewHolding(auto.id, "2027-07-10")).toBeNull(); // not matured
  });

  it("renews late: this month's snapshot is the value today, and a typed rate is kept", () => {
    const old = saveHolding({ name: "SBI FD", categoryId: "fd", fd: terms });
    const next = renewHolding(old.id, "2027-09-01", 6.5)!;
    const snap = loadSavings().snapshots.find((s) => s.id === `${next.id}:2027-09`)!;
    expect(snap.value).toBeGreaterThan(344666.99);
    expect(snap.value).toBeLessThan(351000); // about three months at 6.5%
    expect(next.fd!.rates).toEqual([{ from: "2027-06-01", rate: 6.5, confirmed: true }]);
    expect(loadSavings().holdings.find((h) => h.id === old.id)).toMatchObject({ archivedMonth: "2027-08", renewedTo: next.id });
  });

  it("keeps interest up to maturity when renewed in the maturity month, with no double count", () => {
    const old = saveHolding({ name: "SBI FD", categoryId: "fd", fd: { ...terms, start: "2026-06-15" } });
    const before = fyInterest(loadSavings().holdings, [], "2027-06-20");
    const next = renewHolding(old.id, "2027-06-20")!;
    const after = fyInterest(loadSavings().holdings, [], "2027-06-20");
    expect(next.fd!.start).toBe("2027-06-15");
    // The old FD still counts its interest to maturity (April 1 to June 15)...
    const oldOnly = fyInterest(loadSavings().holdings.filter((h) => h.id === old.id), [], "2027-06-20").fd;
    expect(oldOnly).toBeCloseTo(before.fd, 6);
    // ...and the new one adds only the five days since (no double count).
    expect(after.fd - oldOnly).toBeGreaterThan(0);
    expect(after.fd - oldOnly).toBeLessThan(400);
  });

  it("doesn't double count if a renewed FD is switched to auto-renew", () => {
    const old = saveHolding({ name: "SBI FD", categoryId: "fd", fd: { ...terms, start: "2026-06-15" } });
    renewHolding(old.id, "2027-06-20");
    const o = loadSavings().holdings.find((h) => h.id === old.id)!;
    const before = fyInterest([o], [], "2027-09-01").fd;
    const switched = { ...o, fd: { ...o.fd!, autoRenew: true } };
    // Archived as of last month (2027-05) again applies: nothing after the archive month.
    expect(fyInterest([switched], [], "2027-09-01").fd).toBeLessThan(before);
    expect(fyInterest([switched], [], "2027-09-01").fd).toBeCloseTo(fyInterest([{ ...switched, renewedTo: undefined }], [], "2027-09-01").fd, 6);
  });

  it("unarchives a holding", () => {
    const h = saveHolding({ ...holdingInput, archivedMonth: "2026-05" });
    const other = saveHolding({ name: "Other", categoryId: "bank" });
    unarchiveHolding(h.id);
    unarchiveHolding(other.id);
    expect(loadSavings().holdings.find((x) => x.id === h.id)!.archivedMonth).toBeUndefined();
  });
});
