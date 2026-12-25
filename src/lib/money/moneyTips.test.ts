import { describe, expect, it } from "vitest";
import { at, bank, data, pay, val } from "@/test/money";
import { aboutYou, answerTo, monthlyNeed, tips, type TipId } from "./moneyTips";
import type { Holding, Snapshot } from "./savings";

const T = "2026-12-24";
const categories = ["fd", "bank", "mutual-funds"].map((id, order) => ({ id, name: id, color: "", order, updatedAt: 0 }));
const h = (id: string, categoryId: string): Holding => ({ id, name: id, categoryId, updatedAt: 1 });
const snap = (id: string, value: number): Snapshot => ({ id: `${id}:2026-12`, holdingId: id, month: "2026-12", value, updatedAt: 1 });
const about = (a: Partial<Record<"spouse" | "parents" | "siblings" | "children" | "health" | "term", number>>) => ["spouse", "parents", "siblings", "children", "health", "term"].map((k) => val(`about:${k}`, a[k as "spouse"] ?? 0));
const plan = [val("income", 100000), val("goal", 40000)];
const build = (values: ReturnType<typeof val>[], amounts: Record<string, number> = {}) =>
  data(T, { settings: { values }, savings: { categories, holdings: [bank([]), h("Other bank", "bank"), h("Fund", "mutual-funds")], snapshots: Object.entries(amounts).map(([id, v]) => snap(id, v)) } });
const open = (d: ReturnType<typeof build>) => tips(d).open.map((t) => t.id);

describe("suggestions", () => {
  it("ask about the family first, and hold back what depends on it", () => {
    expect(aboutYou(build([]))).toBeNull();
    expect(open(build(plan))).toEqual(["about"]);
  });
  it("come in order: health, life cover, a safety fund, one bank with too much", () => {
    const d = build([...plan, ...about({ spouse: 1, parents: 1 })], { Fund: 5000, "Other bank": 100000 });
    expect(tips(d).open).toMatchObject([{ id: "health", people: 3 }, { id: "term", people: 2, low: 12500000, high: 17500000 }, { id: "safety", need: 360000 }]);
    expect(open(build([...plan, ...about({ health: 1, term: 0 })], { "Other bank": 800000 }))).toEqual(["banks", "invest"]); // nobody depends on you: no life cover
    expect(tips(build([...plan, ...about({ health: 1 })], { "Other bank": 800000 })).open[0]).toMatchObject({ bank: "Other bank", over: 300000 });
  });
  it("keep investing for after the ones that protect you", () => {
    const rich = { "Other bank": 800000 };
    const needs = [...plan, ...about({ spouse: 1 })];
    expect(open(build(needs, rich))).toEqual(["health", "term", "banks"]);
    const later = (id: TipId) => val(`tip:${id}`, 2, { at: at("2027-01-20") });
    expect(open(build([...needs, later("health"), val("tip:term", 1)], rich))).toEqual(["banks"]); // put off isn't done
    expect(open(build([...needs, val("tip:health", 1), val("tip:term", 3), later("banks")], rich))).toEqual(["invest"]);
    expect(open(build([...plan, ...about({ health: 1 })], { "Other bank": 400000, Fund: 900000 }))).toEqual([]); // most of it isn't in deposits
  });
  it("remember an answer, and Not now for a while", () => {
    const said = (value: number, day: string) => answerTo(build([val("tip:banks", value, { at: at(day) })]), "banks");
    expect(said(1, "2026-01-01")).toBe("done");
    expect(said(3, "2026-01-01")).toBe("never");
    expect(said(2, "2026-12-30")).toBe("later");
    expect(said(2, "2026-12-20")).toBeNull();
    expect(said(9, "2026-12-20")).toBeNull();
    expect(answerTo(build([]), "banks")).toBeNull();
    expect(tips(build([...plan, val("tip:about", 3)])).answered).toEqual([{ tip: { id: "about" }, answer: "never" }]);
  });
});

it("knows what a month costs from the plan, else from the months before", () => {
  expect(monthlyNeed(build(plan))).toBe(60000);
  expect(monthlyNeed(data(T, { txns: [pay("2026-11-03", "Shop", 3000), pay("2026-10-03", "Shop", 1000)] }))).toBe(2000);
  expect(monthlyNeed(data(T))).toBe(0);
});
