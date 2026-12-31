// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { requests, routeFetch } from "@/test/pages";
import { addGoal } from "@/lib/todos/plannerSettings";
import { GoalNote } from "./GoalNote";

let fetchMock: ReturnType<typeof routeFetch>;
beforeEach(() => {
  fetchMock = routeFetch();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 11, 9));
});
afterEach(() => vi.useRealTimers());

it("shows nothing and asks for nothing without a goal for this app", async () => {
  addGoal("Read", "2026-12-31", { kind: "number", target: 12, source: "app:books", startOn: "2026-11-01" });
  const { container } = render(<GoalNote source="app:piano" />);
  await new Promise((r) => setTimeout(r, 20));
  expect(container.innerHTML).toBe("");
  expect(requests(fetchMock, "/api/sync")).toHaveLength(0);
});

it("says how far the goal is and why, and opens the goals", async () => {
  addGoal("Read more", "2026-12-31", { kind: "number", target: 12, unit: "books", source: "app:books", startOn: "2026-11-01", why: "To learn", entries: [{ id: "a", date: "2026-11-05", n: 1 }] });
  render(<GoalNote source="app:books" />);
  const link = await screen.findByRole("link", { name: "Your goal: Read more" });
  expect(link.getAttribute("href")).toBe("/todos#plans/goals");
  expect(link.textContent).toContain("1 of 12 books");
  expect(link.textContent).toContain("To learn");
});

it("gives a Money goal as a percentage, never an amount, and a later goal as starting soon", async () => {
  localStorage.setItem("reel-radar-money-savings", JSON.stringify({ categories: [], holdings: [{ id: "a", name: "A", categoryId: "bank", updatedAt: 1 }], snapshots: [["2026-08", 1000], ["2026-10", 4000]].map(([month, value]) => ({ id: `a:${month}`, holdingId: "a", month, value, updatedAt: 1 })), expenses: [], recurring: [], ticks: [] }));
  addGoal("Save", "2026-12-31", { kind: "number", target: 12000, unit: "₹", source: "app:savings", accounts: ["a"], startOn: "2026-09-01" });
  addGoal("Songs", "2027-12-31", { kind: "number", target: 12, unit: "songs", source: "app:piano", startOn: "2027-01-01" });
  render(<><GoalNote source="app:savings" /><GoalNote source="app:piano" /></>);
  await waitFor(() => expect(screen.getByRole("link", { name: "Your goal: Save" }).textContent).toBe("Save25% there"));
  expect((await screen.findByRole("link", { name: "Your goal: Songs" })).textContent).toBe("SongsStarts soon");
});
