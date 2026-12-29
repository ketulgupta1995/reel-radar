// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { saveEvent } from "@/lib/todos/plannerSettings";
import { addTodo } from "@/lib/todos/todos";
import { requests, routeFetch } from "@/test/pages";
import PlannerPage from "./page";
import { Year } from "./Year";

vi.mock("next/navigation", () => ({ usePathname: () => "/todos", useSearchParams: () => new URLSearchParams(), useParams: () => ({}), useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 2, 10, 10)); // 10 Mar 2027
  window.history.replaceState(null, "", "/todos");
});
afterEach(() => vi.useRealTimers());

const month = (name: string) => within(screen.getByRole("region", { name }));

describe("Year", () => {
  it("lists each month's dates and opens a day or a month", async () => {
    const fetch = routeFetch();
    saveEvent({ name: "Goa", date: "2027-05-01", emoji: "✈️" });
    addTodo("File tax", "2027-03-10", undefined, undefined, undefined, undefined, undefined, { due: "2027-07-31" });
    const day = vi.fn();
    const open = vi.fn();
    render(<Year year={2027} onOpenDay={day} onOpenMonth={open} />);
    fireEvent.click(month("May 2027").getByLabelText("Goa, May 1, event"));
    expect(day).toHaveBeenLastCalledWith("2027-05-01");
    expect(month("July 2027").getByText("File tax")).toBeTruthy();
    expect(month("September 2027").getByText("Nothing marked")).toBeTruthy();
    expect(month("March 2027").getByLabelText("Holi, Mar 23, holiday")).toBeTruthy();
    fireEvent.click(month("July 2027").getByLabelText("Open July"));
    expect(open).toHaveBeenCalledWith("2027-07-01");
    expect(screen.getByText("Earlier this year · 2")).toBeTruthy();
    await act(async () => {});
    expect(requests(fetch, "/api/sync").filter((r) => !r.init?.method || r.init.method === "GET")).toHaveLength(1); // the whole year in one read
  });

  it("lists the long weekends still to come", async () => {
    routeFetch();
    const day = vi.fn();
    render(<Year year={2027} onOpenDay={day} onOpenMonth={vi.fn()} />);
    const list = within(screen.getByRole("list", { name: "Long weekends", hidden: true }));
    expect(list.queryByText("Republic Day")).toBeNull();
    expect(list.getByText(/take Fri Apr 16 off/)).toBeTruthy();
    fireEvent.click(list.getByText("Good Friday"));
    expect(day).toHaveBeenCalledWith("2027-03-26");
    await act(async () => {});
  });

  it("hides a kind and remembers it on this device", async () => {
    routeFetch();
    localStorage.setItem("reel-radar-planner-year-hide", "not json");
    const { unmount } = render(<Year year={2027} onOpenDay={vi.fn()} onOpenMonth={vi.fn()} />);
    const chip = () => screen.getByRole("button", { name: "Holidays" });
    expect(chip().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(chip());
    expect(screen.queryAllByText("Holi")).toEqual([]);
    expect(screen.queryByText(/^Long weekends/)).toBeNull();
    unmount();
    render(<Year year={2027} onOpenDay={vi.fn()} onOpenMonth={vi.fn()} />);
    expect(chip().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(chip());
    expect(month("March 2027").getByText("Holi")).toBeTruthy();
    await act(async () => {});
  });

  it("says when a year's moving holidays aren't known", async () => {
    routeFetch();
    render(<Year year={2030} onOpenDay={vi.fn()} onOpenMonth={vi.fn()} />);
    expect(screen.getByText("Only the holidays with a fixed date are known for 2030.")).toBeTruthy();
    await act(async () => {});
  });
});

describe("in the planner", () => {
  it("opens from the Calendar and with Y, pages by year, and has its own address", async () => {
    routeFetch();
    render(<PlannerPage />);
    await screen.findByRole("heading", { level: 1, name: "Today" });
    fireEvent.keyDown(window, { key: "y" });
    expect(window.location.hash).toBe("#calendar/year");
    expect(await screen.findByRole("heading", { name: "2027" })).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Next year"));
    expect(screen.getByRole("heading", { name: "2028" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    fireEvent.click(screen.getByLabelText("Open July"));
    expect(screen.getByRole("heading", { name: "July 2027" })).toBeTruthy();
    expect(window.location.hash).toBe("#calendar/month");
    await act(async () => {});
  });

  it("puts an event's step on Today when its day comes, and says so", async () => {
    routeFetch();
    saveEvent({ name: "Dad", date: "2027-03-15", prep: [{ id: "g", text: "Buy a gift", before: 7 }] });
    render(<PlannerPage />);
    expect(await screen.findByText("Get ready: Buy a gift")).toBeTruthy();
    expect(screen.getByLabelText(/Deadline: Buy a gift/)).toBeTruthy();
    await act(async () => {});
  });
});
