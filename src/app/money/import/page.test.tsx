// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { VALUES, button, card, endPage, goTo, meera, openPage, savedSettings, savedTxns, savedValue, seedMoney } from "@/test/moneyPage";
import { bank, pay, upi, val } from "@/test/money";
import { firstPageHeader, gpayPdf, makePdf, paytmPdf, rowText, type FakeRow } from "@/test/gpayPdf";
import { iciciXlsx, upiRemarks } from "@/test/iciciXlsx";
import { ME, isTheirs, savePerson } from "@/lib/money/money";
import ImportPage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/money/import" }));
afterEach(() => {
  vi.restoreAllMocks();
  endPage();
});

const row = (day: string, name: string, upiId: string, amount: string, more: Partial<FakeRow> = {}): FakeRow => ({ day: `${day} Oct, 2026`, time: "02:02 PM", name, upi: upiId, amount, ...more });
const blinkit = row("09", "BLINKIT", "101", "158");
const canteen = row("10", "Canteen", "102", "30");
const pdf = (bytes: Uint8Array, name = "s.pdf") => new File([bytes], name, { type: "application/pdf" });
const upload = (...files: Uint8Array[]) => fireEvent.change(screen.getByLabelText("Statements"), { target: { files: files.map((b) => pdf(b)) } });
const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const save = async (n: number) => fireEvent.click(await screen.findByRole("button", { name: new RegExp(`^Save ${n} new payment`) }));
const oct = () => savedTxns("2026-10");
const ended = () => screen.findByRole("region", { name: "Imported" });

describe("a statement", () => {
  it("says what it brings, asks about new names, saves, and can be undone", async () => {
    seedMoney({ txns: [upi("2026-10-01", "Old", 5, { id: "gpay:100" })] });
    openPage(<ImportPage />);
    upload(gpayPdf([row("01", "Old", "100", "5"), blinkit, canteen, row("12", "Ramesh Kumar", "103", "500"), row("13", "Alpha Securities", "104", "2,000")]));
    await waitFor(() => expect(title()).toBe("2 payments need you"));
    const brings = card("What this statement brings");
    expect(brings.getByText("Your Google Pay, 1 Oct to 31 Oct")).toBeTruthy();
    expect(brings.getByText("Already here").parentElement!.textContent).toContain("1");
    expect(brings.getByText(/Matches the total printed/)).toBeTruthy();
    const ask = card("What are these?");
    fireEvent.click(within(ask.getByRole("group", { name: "What is Ramesh Kumar?" })).getByRole("button", { name: "More" }));
    fireEvent.click(within(ask.getByRole("group", { name: "What is Ramesh Kumar?" })).getByRole("button", { name: "Personal" }));
    fireEvent.click(within(ask.getByRole("group", { name: "What is Alpha Securities?" })).getByRole("button", { name: "Moved to savings" }));
    expect(title()).toBe("Ready to save");
    await save(4);
    expect((await ended()).textContent).toContain("Saved 4 payments.");
    expect(screen.getByRole("link", { name: "See October" }).getAttribute("href")).toBe("/money/month?month=2026-10");
    expect(oct().find((t) => t.payee === "Ramesh Kumar")).toMatchObject({ category: "personal", kind: "spend", source: "gpay" });
    expect(oct().find((t) => t.payee === "Alpha Securities")).toMatchObject({ kind: "transfer", saved: true });
    expect(savedSettings().rules.map((r) => r.payee).sort()).toEqual(["alpha securities", "ramesh kumar"]);
    expect(savedValue("cover:gpay:me:2026-10")).toBe(31);
    expect(card("December so far").getByText("up to 31 Oct")).toBeTruthy();
    fireEvent.click(button(/^Undo Google Pay/));
    expect(screen.getByText("Took back 4 payments.")).toBeTruthy();
    expect(oct().map((t) => t.payee)).toEqual(["Old"]);
  });

  it("leaves unanswered names for later, and offers them after saving", async () => {
    seedMoney();
    openPage(<ImportPage />);
    upload(gpayPdf([row("12", "Ramesh Kumar", "103", "500")]));
    await save(1);
    await ended();
    expect(screen.getByRole("link", { name: /^1 name without a category/ }).getAttribute("href")).toBe("/money/sort");
  });

  it("asks whether a payment is the one you typed", async () => {
    seedMoney({ txns: [pay("2026-10-09", "Veg", 158, { note: "for party", category: "food" }), pay("2026-10-10", "Lunch", 30)] });
    openPage(<ImportPage />);
    upload(gpayPdf([blinkit, canteen]));
    const twins = await screen.findByRole("region", { name: "Same payment?" });
    expect(twins.textContent).toContain("You typed “Veg, for party, ₹158” that day.");
    fireEvent.click(within(within(twins).getByRole("group", { name: "Is Canteen the one you typed?" })).getByRole("button", { name: "Two payments" }));
    await save(2);
    await ended();
    expect(oct()).toHaveLength(3); // Veg became BLINKIT, Lunch and Canteen both stay
    expect(oct().find((t) => t.id === "gpay:101")).toMatchObject({ note: "for party", category: "food" });
  });

  it("changes any row in the full list, and remembers what you changed", async () => {
    seedMoney({ people: [meera] });
    openPage(<ImportPage />);
    upload(gpayPdf([blinkit, canteen, row("11", "Anita Rao", "105", "900")]));
    fireEvent.click(await screen.findByRole("button", { name: "See and change all 3" }));
    fireEvent.click(screen.getByLabelText("Include Canteen ₹30"));
    fireEvent.change(screen.getByLabelText("Category for BLINKIT"), { target: { value: "health" } });
    fireEvent.change(screen.getByLabelText("Type for Anita Rao"), { target: { value: "settlement" } });
    fireEvent.change(screen.getByLabelText("Who Anita Rao is"), { target: { value: "meera" } });
    await save(2);
    await ended();
    expect(oct().map((t) => [t.payee, t.kind, t.personId])).toEqual(expect.arrayContaining([["BLINKIT", "spend", ME], ["Anita Rao", "settlement", "meera"]]));
    expect(savedSettings().rules).toMatchObject([{ payee: "blinkit", category: "health" }]);
    expect(savedSettings().people.find((p) => p.id === "meera")!.aliases).toContain("Anita Rao");
  });

  it("says how much of the missing money it finds", async () => {
    seedMoney({ savings: { holdings: [bank([["2026-10-05", 10000], ["2026-10-20", 9500]])] } });
    openPage(<ImportPage />);
    upload(gpayPdf([blinkit]));
    const brings = await screen.findByRole("region", { name: "What this statement brings" });
    expect(brings.textContent).toContain("Finds ₹158 of the missing ₹500. ₹342 is still without a record.");
  });
});

describe("whose it is", () => {
  const nothingKept = () => {
    expect(oct()).toEqual([]);
    expect(savedSettings().rules).toEqual([]);
    expect(savedSettings().values.some((v) => v.key.startsWith("cover:"))).toBe(false);
  };

  it("only looks at someone else's: totals, categories and the biggest, with nothing saved", async () => {
    seedMoney({ people: [meera] });
    const { fetch } = openPage(<ImportPage />);
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const calls = fetch.mock.calls.length;
    fireEvent.click(button("Meera"));
    expect(screen.getByText(/Nothing from it is saved/)).toBeTruthy();
    const small = Array.from({ length: 5 }, (_, i) => row("15", `Canteen ${i}`, `20${i}`, "10"));
    upload(gpayPdf([blinkit, canteen, row("11", "BLINKIT", "103", "58", { dir: "Received from" }), row("12", "Arjun Demo", "104", "2,000", { dir: "Received from" }), row("13", "Alpha Store", "105", "700"), ...small]));
    await waitFor(() => expect(title()).toBe("Meera’s statement"));
    expect(screen.getByRole("status").textContent).toBe("Only looking. Nothing is saved or added to your spending.");
    expect(card("Spent").getByText("₹880")).toBeTruthy(); // the refund is off, the money from you isn't counted
    expect(card("Spent").getByText("9 payments")).toBeTruthy();
    expect(card("Where it went").getAllByRole("listitem")[0].textContent).toBe("Shopping1 payment₹700");
    expect(card("Biggest payments").getAllByRole("listitem")).toHaveLength(5);
    fireEvent.click(button("See all 9"));
    expect(card("Every payment").getAllByRole("listitem")).toHaveLength(9);
    fireEvent.click(button("Only the biggest"));
    fireEvent.click(button("Close and forget it"));
    await waitFor(() => expect(title()).toBe("Import a statement"));
    expect(screen.queryByText("Alpha Store")).toBeNull();
    nothingKept();
    expect(fetch.mock.calls.length).toBe(calls);
  });

  it("looks at one from nobody you know, and warns when it is really yours", async () => {
    seedMoney({ people: [{ ...meera, aliases: [] }] });
    openPage(<ImportPage />);
    fireEvent.click(button("Someone else"));
    const pdfOf = () => paytmPdf([{ day: "31 Oct", time: "8:17 PM", details: "Paid to Tea Stall", ref: "630445833061", amount: "130" }]);
    upload(pdfOf());
    await waitFor(() => expect(title()).toBe("Someone else’s statement"));
    fireEvent.click(button("‹ Import"));
    await waitFor(() => expect(title()).toBe("Import a statement"));
    nothingKept();
  });

  it("imports it after all when you say it is yours", async () => {
    seedMoney({ people: [meera] });
    savePerson({ id: ME, name: "Me", aliases: ["Meera Vikram Sharma"] });
    openPage(<ImportPage />);
    fireEvent.click(button("Someone else"));
    upload(paytmPdf([{ day: "31 Oct", time: "8:17 PM", details: "Paid to Tea Stall", ref: "630445833061", amount: "130" }]));
    const c = await screen.findByRole("region", { name: "This looks like your statement" });
    fireEvent.click(within(c).getByRole("button", { name: "It’s mine, import it" }));
    await save(1);
    await ended();
    expect(oct()[0]).toMatchObject({ personId: ME, source: "paytm" });
  });

  it("notices a name at the top that isn't yours, and only looks", async () => {
    seedMoney({ people: [{ ...meera, aliases: ["Meera Vikram Sharma"] }] });
    openPage(<ImportPage />);
    upload(paytmPdf([{ day: "31 Oct", time: "8:17 PM", details: "Paid to Tea Stall", ref: "630445833061", amount: "130" }]));
    const c = await screen.findByRole("region", { name: "This looks like Meera’s statement" });
    fireEvent.click(within(c).getByRole("button", { name: "Just look at it" }));
    await waitFor(() => expect(title()).toBe("Meera’s statement"));
    fireEvent.click(button("Close and forget it"));
    await waitFor(() => expect(title()).toBe("Import a statement"));
    nothingKept();
  });

  it("notices a payment to its own owner, and lets you keep it", async () => {
    seedMoney({ people: [meera] });
    openPage(<ImportPage />);
    upload(gpayPdf([row("29", "Arjun Demo", "103", "2,000", { dir: "Received from" })]));
    const c = await screen.findByRole("region", { name: "This may not be your statement" });
    fireEvent.click(within(c).getByRole("button", { name: "It’s mine, import it" }));
    expect(await screen.findByRole("region", { name: "What this statement brings" })).toBeTruthy();
    fireEvent.click(button("Cancel"));
    await waitFor(() => expect(title()).toBe("Import a statement"));
  });

  it("takes payments imported before under someone else's name as yours", async () => {
    seedMoney({ people: [meera], txns: [upi("2026-10-09", "BLINKIT", 158, { id: "gpay:101", personId: "meera", batch: "gpay:meera:1" })] });
    openPage(<ImportPage />);
    upload(gpayPdf([blinkit, canteen]));
    expect(await screen.findByText(/imported before as Meera’s, and moves to you/)).toBeTruthy();
    await save(2);
    await ended();
    expect(new Set(oct().map((t) => t.personId))).toEqual(new Set([ME]));
    expect(oct().every((t) => !isTheirs(t))).toBe(true);
  });
});

describe("when something is wrong", () => {
  it("waits when you're offline, or goes on anyway", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    seedMoney();
    openPage(<ImportPage />);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    upload(gpayPdf([blinkit]));
    await screen.findByRole("region", { name: "You’re offline" });
    fireEvent.click(button("Try again"));
    await screen.findByRole("region", { name: "You’re offline" });
    fireEvent.click(button("Go on anyway"));
    expect(await screen.findByRole("region", { name: "What this statement brings" })).toBeTruthy();
    fireEvent.click(button("‹ Import"));
    await waitFor(() => expect(title()).toBe("Import a statement"));
  });

  it("explains a file it can't read, and goes on to the next one", async () => {
    seedMoney();
    openPage(<ImportPage />);
    upload(new TextEncoder().encode("not a pdf"), gpayPdf([blinkit]), gpayPdf([canteen]));
    const c = await screen.findByRole("region", { name: "This isn’t a statement we can read" });
    expect(c.textContent).toContain("It has to be an ICICI Excel file or a Google Pay or Paytm PDF.");
    fireEvent.click(within(c).getByRole("button", { name: "Skip this file" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save 1 new payment, then the next file" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save 1 new payment" }));
    expect((await ended()).textContent).toContain("Saved 2 payments.");
    // The same file again: nothing new.
    upload(gpayPdf([blinkit]), gpayPdf([canteen]));
    expect((await screen.findByRole("button", { name: "Nothing new here" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(button("Next file"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Next file" })).toBeNull());
  });

  it("says when the total doesn't add up", async () => {
    seedMoney();
    openPage(<ImportPage />);
    upload(makePdf([`${firstPageHeader(1, "999", "0")} ${rowText(blinkit)}`]));
    const c = await screen.findByRole("region", { name: "The total is ₹841 short" });
    expect(c.textContent).toContain("The statement says ₹999 sent, but ₹158 was read. One payment may be missing.");
    fireEvent.click(within(c).getByRole("button", { name: "Import anyway" }));
    await save(1);
    await ended();
  });

  it("takes a dropped file, and has a message for a file that fails to load", async () => {
    seedMoney({ values: VALUES });
    openPage(<ImportPage />);
    const box = screen.getByLabelText("Statements").closest("label")!;
    fireEvent.dragOver(box);
    expect(box.className).toContain("bg-gold/10");
    fireEvent.dragLeave(box);
    vi.spyOn(FileReader.prototype, "readAsArrayBuffer").mockImplementation(function (this: FileReader) {
      setTimeout(() => this.onerror?.(new ProgressEvent("error") as ProgressEvent<FileReader>));
    });
    fireEvent.drop(box, { dataTransfer: { files: [pdf(gpayPdf([blinkit]))] } });
    expect(await screen.findByRole("region", { name: "This isn’t a statement we can read" })).toBeTruthy();
  });
});

describe("shared from the phone", () => {
  // Cache Storage as public/sw.js fills it.
  const waiting = (...files: Uint8Array[]) => {
    const store = new Map(files.map((b, i) => [`/shared/${i}`, new Response(b as BodyInit)]));
    const remove = vi.fn(async () => (store.clear(), true));
    vi.stubGlobal("caches", { open: async () => ({ keys: async () => [...store.keys()], match: async (k: string) => store.get(k) }), delete: remove });
    return { store, remove };
  };
  it("is read at once, and doesn't wait there any longer", async () => {
    const { store, remove } = waiting(gpayPdf([blinkit]), gpayPdf([canteen]));
    seedMoney();
    goTo("/money/import?shared=2&left=1");
    openPage(<ImportPage />);
    expect(window.location.search).toBe("");
    await save(1);
    await save(1);
    await ended();
    expect(oct()).toHaveLength(2);
    expect(store.size).toBe(0);
    expect(remove).toHaveBeenCalledWith("money-shared");
    expect(screen.getByText(/Some files were left out/)).toBeTruthy();
  });
  it("says so when it didn't come through", async () => {
    seedMoney();
    goTo("/money/import?shared=0");
    const { unmount } = openPage(<ImportPage />);
    expect(screen.getByText(/didn’t come through/)).toBeTruthy();
    unmount();
    waiting();
    goTo("/money/import?shared=1");
    openPage(<ImportPage />);
    expect(await screen.findByText(/didn’t come through/)).toBeTruthy();
  });
});

describe("an ICICI statement", () => {
  const rows = async (skip = -1) => iciciXlsx([
    ["05/12/2026", upiRemarks("GREEN LEAF", "600000000001"), 450, 0],
    ["08/12/2026", upiRemarks("GARAGE ONE", "600000000002"), 2384, 0],
    ["10/12/2026", "BIL/INFT/FLY1/CC BillPay-0000/Self", 6758, 0],
    ["12/12/2026", upiRemarks("RAMESH KUM", "600000000003"), 90, 0],
    ["15/12/2026", "NEFT-AB1-DEMO WORKS-DEC PAYROLL-1", 0, 90500],
  ], { skip });
  const id = (n: number) => `0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0${n}`;
  const dec = () => savedTxns("2026-12");
  it("asks only what is unsure, keeps what you typed once, and can be undone", async () => {
    const typed = [pay("2026-12-05", "Payment", 450, { id: id(1), category: "food" }), pay("2026-12-08", "Scooter", 9142, { id: id(2), category: "other" }), pay("2026-12-11", "Payment", 100, { id: id(3) })];
    seedMoney({ txns: typed, values: [val("income", 90000), val("salaryDay", 15), val("salary:2026-12", 90000, { at: 5 })] });
    openPage(<ImportPage />);
    upload(await rows());
    await waitFor(() => expect(title()).toBe("2 payments need you")); // the scooter in two parts, and Ramesh
    expect(screen.getByText("Every balance on it adds up, so nothing is missing")).toBeTruthy();
    const q = card("Same payment?");
    expect(q.queryByText("GREEN LEAF")).toBeNull();
    fireEvent.click(q.getByRole("button", { name: "Typed as one" }));
    expect(card("Typed, but not on the statement").getByText("₹100")).toBeTruthy();
    fireEvent.click(within(screen.getByRole("group", { name: "What is RAMESH KUM?" })).getByRole("button", { name: "Groceries" }));
    await save(5);
    await ended();
    expect(dec().map((t) => [t.payee, t.amount, t.category]).sort()).toEqual([["Credit card bill", 6758, "other"], ["DEMO WORKS", 90500, "other"], ["GARAGE ONE", 2384, "other"], ["GREEN LEAF", 450, "food"], ["Payment", 100, "food"], ["RAMESH KUM", 90, "groceries"]]);
    expect(savedValue("salary:2026-12")).toBe(90500);
    fireEvent.click(button(/^Undo ICICI Bank/));
    expect(dec().map((t) => [t.payee, t.amount]).sort()).toEqual([["Payment", 100], ["Payment", 450], ["Scooter", 9142]]);
    expect(savedSettings().values.find((v) => v.key === "salary:2026-12")).toMatchObject({ value: 90000, at: 5 });
  });
  it("takes each payday's salary from it, however much it was", async () => {
    seedMoney({ values: [val("income", 90000), val("salaryDay", 1)] });
    openPage(<ImportPage />);
    upload(await iciciXlsx([["30/11/2026", "NEFT-AB1-DEMO WORKS-NOV PAYROLL-1", 0, 150000]], { from: "01/11/2026", to: "30/11/2026" }));
    await save(1);
    await ended();
    expect(savedValue("salary:2026-12")).toBe(150000);
    fireEvent.click(button(/^Undo ICICI Bank/));
    expect(savedValue("salary:2026-12")).toBeUndefined();
  });
  it("says when a row is missing from it", async () => {
    seedMoney();
    openPage(<ImportPage />);
    upload(await rows(2));
    expect((await screen.findByRole("region", { name: "The balances don’t add up" })).textContent).toContain("12 Dec");
  });
});
