// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { button, card, endPage, meera, openPage, savedSettings, savedTxns, savedValue, seedMoney } from "@/test/moneyPage";
import { pay, upi, val } from "@/test/money";
import { ME, loadAllTxns } from "@/lib/money/money";
import { loadMoneyAsks } from "@/lib/todos/push";
import { forSheet } from "../words";
import MoneySettingsPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/settings" }));
const push = vi.hoisted(() => ({ enable: vi.fn(), stop: vi.fn() }));
vi.mock("@/lib/todos/push", async (real) => ({ ...(await real<typeof import("@/lib/todos/push")>()), enablePush: push.enable, stopPush: push.stop, disablePush: vi.fn() }));
afterEach(() => {
  push.enable.mockReset();
  push.stop.mockReset();
  vi.restoreAllMocks();
  endPage();
});

const type = (label: string, value: string) => {
  const input = screen.getByLabelText(label);
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const said = () => screen.getByRole("status").textContent;

describe("amounts", () => {
  it("saves the salary, its day, limits and the goal, and clears them", () => {
    seedMoney({ values: [] });
    openPage(<MoneySettingsPage />);
    type("Salary", "65,000");
    pick("Comes on", "28");
    type("Spending limit", "30000");
    type("Total to reach", "50,00,000");
    expect(["income", "salaryDay", "limit:total", "target"].map(savedValue)).toEqual([65000, 28, 30000, 5000000]);
    expect(card("Your plan").getByText("₹50 lakh")).toBeTruthy();
    expect(card("Category limits").getByText(/None yet/)).toBeTruthy();
    pick("Add a limit", "food");
    type("Food", "6,000");
    expect(savedValue("limit:food")).toBe(6000);
    type("Spending limit", "lots");
    expect(screen.getByText(/Type an amount, like/)).toBeTruthy();
    type("Spending limit", "");
    pick("Comes on", "");
    expect([savedValue("limit:total"), savedValue("salaryDay")]).toEqual([undefined, undefined]);
  });

  it("says what saving first leaves for the family and for you", () => {
    seedMoney();
    openPage(<MoneySettingsPage />);
    const plan = card("Your plan");
    expect(plan.getByText("Salary less what you save is what a month can spend.")).toBeTruthy();
    type("Save each month", "60,000");
    expect(plan.getByText("That leaves ₹60,000 a month to spend.")).toBeTruthy();
    expect(plan.queryByLabelText("Spending limit")).toBeNull(); // the plan takes its place
    type("Family each month", "40,000");
    expect(plan.getByText("That leaves ₹60,000 a month to spend: ₹40,000 for the family and ₹20,000 for you.")).toBeTruthy();
    type("Family each month", "70,000");
    expect(plan.getByRole("alert").textContent).toContain("more than the month can spend");
    expect([savedValue("goal"), savedValue("budget:home")]).toEqual([60000, 70000]);
  });

  it("asks you to confirm the tax slab, and takes inflation", () => {
    seedMoney();
    openPage(<MoneySettingsPage />);
    fireEvent.click(button(/30% is a guess/));
    expect(savedValue("taxSlab")).toBe(30);
    expect(screen.queryByRole("button", { name: /is a guess/ })).toBeNull();
    pick("Tax slab", "0");
    expect(savedValue("taxSlab")).toBe(0);
    type("Inflation (%)", "55");
    expect(screen.getByText("A number from 0 to 20.")).toBeTruthy();
    const box = screen.getByLabelText("Inflation (%)");
    fireEvent.change(box, { target: { value: "6.5" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(savedValue("inflation")).toBe(6.5);
  });
});

it("keeps your names and family", () => {
  seedMoney();
  openPage(<MoneySettingsPage />);
  type("Your names in statements", "Arjun Demo, ARJUN D");
  expect(savedSettings().people[0]).toMatchObject({ id: ME, aliases: ["Arjun Demo", "ARJUN D"] });
  fireEvent.click(button("Add a person"));
  fireEvent.submit(screen.getByLabelText(/Full name/).closest("form")!);
  fireEvent.change(screen.getByLabelText(/Full name/), { target: { value: "Meera Demo" } });
  fireEvent.click(button("Add"));
  type("Meera Demo", "Meera Demo, MEERA D");
  expect(savedSettings().people[1].aliases).toEqual(["Meera Demo", "MEERA D"]);
  fireEvent.click(button("Remove Meera"));
  fireEvent.click(button("Remove"));
  expect(screen.queryByLabelText("Meera Demo")).toBeNull();
});

it("lists what it has learned and forgets one", () => {
  seedMoney({ rules: [{ payee: "cafe", category: "food", updatedAt: 1 }, { payee: "zed funds", category: "other", kind: "transfer", saved: true, updatedAt: 1 }] });
  openPage(<MoneySettingsPage />);
  expect(screen.getByText("2 payees have a category, and 1 is never counted as spending.")).toBeTruthy();
  fireEvent.click(button("See and change"));
  const s = within(screen.getByRole("dialog"));
  expect(s.getAllByRole("listitem")).toHaveLength(2);
  fireEvent.change(s.getByLabelText("Find a payee"), { target: { value: "caf" } });
  expect(s.getAllByRole("listitem")).toHaveLength(1);
  fireEvent.click(s.getByRole("button", { name: "Forget cafe" }));
  expect(savedSettings().rules.map((r) => r.payee)).toEqual(["zed funds"]);
});

describe("reminders", () => {
  const sw = (name = "Bills due tomorrow") => screen.getByRole("switch", { name });
  const allow = (permission: string, asked = permission) => vi.stubGlobal("Notification", Object.assign(vi.fn(), { permission, requestPermission: vi.fn(async () => asked) }));

  it("turns one on and off", async () => {
    allow("default", "granted");
    push.enable.mockResolvedValue(true);
    seedMoney();
    openPage(<MoneySettingsPage />);
    fireEvent.click(sw());
    await waitFor(() => expect(push.enable).toHaveBeenCalled());
    expect(loadMoneyAsks()).toEqual({ statements: false, balance: false, bills: true });
    fireEvent.click(sw());
    await waitFor(() => expect(push.stop).toHaveBeenCalled());
    expect(loadMoneyAsks().bills).toBe(false);
  });
  it("says why it can't", async () => {
    vi.stubGlobal("Notification", undefined);
    seedMoney();
    openPage(<MoneySettingsPage />);
    fireEvent.click(sw());
    expect((await screen.findByRole("alert")).textContent).toContain("can’t show notifications");
    allow("denied");
    fireEvent.click(sw());
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("blocked"));
    allow("granted");
    push.enable.mockResolvedValue(false);
    fireEvent.click(sw("Import statements"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Couldn’t turn it on"));
    expect(loadMoneyAsks().statements).toBe(false);
  });
  it("refreshes the server's copy when one is on", async () => {
    allow("granted");
    push.enable.mockResolvedValue(true);
    localStorage.setItem("reel-radar-money-reminders", JSON.stringify({ statements: true, balance: false, bills: false }));
    seedMoney();
    openPage(<MoneySettingsPage />);
    await waitFor(() => expect(push.enable).toHaveBeenCalledTimes(1));
    expect(sw("Import statements").getAttribute("aria-checked")).toBe("true");
  });
});

describe("your data", () => {
  const file = (text: string, size?: number) => {
    const f = new File([text], "money.json");
    if (size) Object.defineProperty(f, "size", { value: size });
    fireEvent.change(screen.getByLabelText("Backup file"), { target: { files: [f] } });
  };

  it("says in the spreadsheet whom each payment was for", () => {
    const settings = { people: [meera], values: [], rules: [], months: [] };
    const forWhom = forSheet(settings);
    expect([
      pay("2026-12-01", "Basket", 10, { category: "groceries" }),
      pay("2026-12-01", "Shoes", 10, { member: meera.id }),
      pay("2026-12-01", "Lunch", 10),
      pay("2026-12-01", "Meera", 10, { kind: "settlement", personId: meera.id }),
      pay("2026-12-01", "Job", 10, { kind: "income" }),
      pay("2026-12-01", "Fund", 10, { kind: "transfer", saved: true }),
      pay("2026-12-01", "Not recorded", 10, { unknown: true }),
      upi("2026-12-01", "Tea Stall", 10, { personId: meera.id }),
    ].map(forWhom)).toEqual(["Family", "Meera", "Me", "Meera", "", "", "", "Meera’s own"]);
  });

  it("downloads a backup and a CSV, and restores the backup", async () => {
    seedMoney({ people: [meera], values: [val("raise", 0)], txns: [pay("2026-12-05", "Tea Stall", 120)] });
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn((b: Blob) => (blobs.push(b), "blob:x")), revokeObjectURL: vi.fn() }));
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    openPage(<MoneySettingsPage />);
    fireEvent.click(button("Download a backup"));
    fireEvent.click(button("Download payments for Excel"));
    expect(names).toEqual(["money-backup-2026-12-24.json", "money-transactions-2026-12-24.csv"]);
    const text = await new Response(await blobs[0].arrayBuffer()).text();
    const backup = JSON.parse(text);
    localStorage.clear();
    file(text);
    await waitFor(() => expect(said()).toBe("Restored 1 payment, 1 savings record and the settings."));
    expect(savedTxns()).toHaveLength(1);
    expect(savedValue("raise")).toBe(0); // "no raise" is an answer, so a restore keeps it
    file(JSON.stringify({ ...backup, savings: { holdings: [{ id: "", name: "bad" }] } }));
    await waitFor(() => expect(said()).toBe("Restored 1 payment and the settings (1 skipped)."));
    file("not json");
    await waitFor(() => expect(said()).toMatch(/valid JSON/));
    file("{}", 40_000_000);
    expect(said()).toMatch(/too big/);
    fireEvent.change(screen.getByLabelText("Backup file"), { target: { files: [] } });
    vi.spyOn(FileReader.prototype, "readAsText").mockImplementation(function (this: FileReader) {
      setTimeout(() => this.onerror?.(new ProgressEvent("error") as ProgressEvent<FileReader>));
    });
    file("{}");
    await waitFor(() => expect(said()).toBe("Couldn’t read that file."));
  });

  it("deletes everything only after a question, and nothing while offline", async () => {
    seedMoney({ txns: [pay("2026-12-05", "Tea Stall", 120)] });
    const { unmount } = openPage(<MoneySettingsPage />);
    fireEvent.click(button("Delete all money data"));
    fireEvent.click(button("Keep it"));
    expect(loadAllTxns()).toHaveLength(1);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const wipe = () => { fireEvent.click(button("Delete all money data")); fireEvent.click(button("Delete everything")); };
    wipe();
    await waitFor(() => expect(said()).toMatch(/nothing was deleted/));
    expect(loadAllTxns()).toHaveLength(1);
    unmount();
    openPage(<MoneySettingsPage />);
    wipe();
    await waitFor(() => expect(said()).toBe("All money data was deleted."));
    expect(loadAllTxns()).toEqual([]);
    expect(savedValue("income")).toBeUndefined();
  });

  it("logs out from here", async () => {
    seedMoney();
    const { fetch } = openPage(<MoneySettingsPage />);
    const loc = window.location;
    const to = { href: "" };
    Object.defineProperty(window, "location", { value: to, configurable: true, writable: true });
    fireEvent.click(screen.getAllByRole("button", { name: "Log out" })[0]);
    await waitFor(() => expect(to.href).toBe("/login"));
    expect(fetch.mock.calls.map((c) => String(c[0]))).toContain("/api/auth/logout");
    Object.defineProperty(window, "location", { value: loc, configurable: true, writable: true });
  });
});
