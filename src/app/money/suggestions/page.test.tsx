// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { TODAY, VALUES, button, card, endPage, openPage, savedValue, seedMoney } from "@/test/moneyPage";
import { bank, val } from "@/test/money";
import type { Txn } from "@/lib/money/money";
import SuggestionPage from "./[id]/page";
import SuggestionsPage from "./page";

const push = vi.fn();
let id = "";
vi.mock("next/navigation", () => ({ usePathname: () => "/money/suggestions", useRouter: () => ({ push }), useParams: () => ({ id }) }));
beforeEach(() => push.mockReset());
afterEach(endPage);

const about = (a: Partial<Record<string, number>> = {}) => Object.entries({ spouse: 1, parents: 2, siblings: 1, children: 0, health: 0, term: 0, ...a }).map(([k, v]) => val(`about:${k}`, v!));
const money = (value: number, more = {}) => ({ holdings: [bank([[TODAY, value]], { bank: "City Bank", ...more })], snapshots: [{ id: "bank-1:2026-12", holdingId: "bank-1", month: "2026-12", value, updatedAt: 1 }] });
const PLAN = [...VALUES, val("goal", 20000)]; // 1,00,000 a month to spend
const open = (which: string, values = [...PLAN, ...about()], bankHas = 200000, txns: Txn[] = []) => {
  id = which;
  seedMoney({ values, savings: money(bankHas), txns });
  return openPage(<SuggestionPage />);
};
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const steps = () => card("What to do").getAllByRole("listitem").map((x) => x.querySelector("b")!.textContent);

describe("the questions", () => {
  it("need every answer before they save, and show what was said later", () => {
    const { unmount } = open("about", PLAN);
    expect(title()).toBe("About your family");
    const save = button("Save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const pick = (question: string, answer: string) => fireEvent.click(within(screen.getByRole("group", { name: question })).getByRole("button", { name: answer }));
    pick("Does your husband or wife depend on your pay?", "Yes");
    pick("How many parents do?", "2");
    pick("How many brothers and sisters?", "None");
    pick("How many children?", "1");
    pick("Does the family have health insurance of its own?", "No");
    expect(save.disabled).toBe(true);
    pick("Do you have term life insurance?", "No");
    fireEvent.click(save);
    expect(["spouse", "parents", "siblings", "children", "health", "term"].map((k) => savedValue(`about:${k}`))).toEqual([1, 2, 0, 1, 0, 0]);
    expect(push).toHaveBeenCalledWith("/money/suggestions");
    unmount();
    openPage(<SuggestionPage />);
    expect(within(screen.getByRole("group", { name: "How many parents do?" })).getByRole("button", { name: "2" }).getAttribute("aria-pressed")).toBe("true");
  });
});

describe("one suggestion", () => {
  it("says why health insurance matters for this family, and what to do", () => {
    open("health");
    expect(title()).toBe("Get health insurance");
    expect(screen.getByText("Most urgent")).toBeTruthy();
    expect(card("Why").getByText(/nobody in the family has health cover/)).toBeTruthy();
    expect(steps()).toEqual(["One policy for you and your husband or wife", "A separate one for your parents", "Ask about brothers and sisters", "Tell them about any illness"]);
    fireEvent.click(button("Done, we’re covered"));
    expect(savedValue("tip:health")).toBe(1);
    expect(push).toHaveBeenCalledWith("/money");
  });

  it("fits someone alone, or with one parent and a child", () => {
    const { unmount } = open("health", [...PLAN, ...about({ spouse: 0, parents: 0, siblings: 0 })]);
    expect(card("Why").getByText(/you have no health cover/)).toBeTruthy();
    expect(steps()).toEqual(["One policy for you", "Tell them about any illness"]);
    expect(button("Done, I’m covered")).toBeTruthy();
    unmount();
    localStorage.clear();
    open("health", [...PLAN, ...about({ spouse: 0, parents: 1, siblings: 0, children: 1 })]);
    expect(steps().slice(0, 2)).toEqual(["One policy for you and your child", "A separate one for your parent"]);
  });

  it("works out term cover from your pay", () => {
    open("term");
    expect(title()).toBe("Get term insurance");
    expect(steps()[0]).toBe("Look at ₹1.5 crore to ₹2.25 crore of cover"); // 10 and 15 years of 14.4 lakh, to the nearest 25 lakh
    fireEvent.click(button("Not now"));
    expect(savedValue("tip:term")).toBe(2);
  });

  it("asks for six months of spending in reach", () => {
    open("safety");
    expect(title()).toBe("Build a safety fund");
    expect(steps()[0]).toBe("Aim for ₹6,00,000");
    fireEvent.click(button("Not for me"));
    expect(savedValue("tip:safety")).toBe(3);
  });

  it("warns about one bank holding more than the cover, and offers a little growth once the rest is done", () => {
    const covered = [...PLAN, ...about({ health: 1, term: 1 })];
    const { unmount } = open("banks", covered, 900000);
    expect(title()).toBe("Spread your deposits");
    expect(card("Why").getByText(/City Bank holds ₹4\.0 L more than that/)).toBeTruthy();
    unmount();
    localStorage.clear();
    open("invest", covered, 900000);
    expect(title()).toBe("Let a small part grow more");
    expect(screen.getByText("Suggestion")).toBeTruthy();
  });

  it("says when it no longer applies", () => {
    open("health", [...PLAN, ...about({ health: 1 })]);
    expect(title()).toBe("All done");
    expect(screen.getByRole("link", { name: "See the others" }).getAttribute("href")).toBe("/money/suggestions");
  });
});

describe("the list", () => {
  it("has the open ones, the ones dealt with, and brings one back", () => {
    seedMoney({ values: [...PLAN, ...about(), val("tip:health", 1), val("tip:term", 3)], savings: money(50000) });
    openPage(<SuggestionsPage />);
    expect(card("Worth doing").getAllByRole("listitem").map((x) => x.textContent)).toEqual(["Build a safety fundLess than a month of spending is in the bankSee why"]);
    expect(card("Dealt with").getAllByRole("listitem").map((x) => x.textContent)).toEqual(["Get health insuranceDoneBring back", "Get term insuranceNot for meBring back"]);
    fireEvent.click(button("Bring back: Get health insurance"));
    expect(savedValue("tip:health")).toBeUndefined();
    expect(card("Worth doing").getByText("Get health insurance")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Change what you told the app" }).getAttribute("href")).toBe("/money/suggestions/about");
  });

  it("says when there is nothing to do", () => {
    seedMoney({ values: [...VALUES, ...about({ health: 1, term: 1 })], savings: { holdings: [] } });
    openPage(<SuggestionsPage />);
    expect(card("Worth doing").getByText(/Nothing to do right now/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Dealt with" })).toBeNull();
  });
});
