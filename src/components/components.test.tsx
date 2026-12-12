// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { jsonResponse } from "@/test/fixtures";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

import { LogoutButton } from "./LogoutButton";
import { AppSwitcher } from "./AppSwitcher";
import { APPS } from "@/lib/apps";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => jsonResponse({}));
  vi.stubGlobal("fetch", fetchMock);
});

// jsdom can't navigate; swap in a plain object so redirects can be asserted.
function stubLocation(search = "") {
  const loc = { href: "", search };
  Object.defineProperty(window, "location", { value: loc, configurable: true, writable: true });
  return loc;
}

describe("LogoutButton", () => {
  it("stops this device's reminders before the session ends", async () => {
    pathname.value = "/discover";
    const loc = stubLocation();
    const sub = { endpoint: "https://fcm.googleapis.com/x", unsubscribe: vi.fn(async () => true) };
    const reg = { pushManager: { getSubscription: vi.fn(async () => sub) } };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: vi.fn(async () => reg) } });
    vi.stubGlobal("PushManager", class {});
    render(<LogoutButton />);
    fireEvent.click(screen.getByText("Log out"));
    await waitFor(() => expect(loc.href).toBe("/login"));
    delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
    expect(sub.unsubscribe).toHaveBeenCalled();
    const urls = fetchMock.mock.calls.map((c) => c[0]);
    expect(urls.indexOf("/api/push")).toBeLessThan(urls.indexOf("/api/auth/logout"));
    expect(urls).toContain("/api/push");
  });

  it("is hidden on the login page", () => {
    pathname.value = "/login";
    const { container } = render(<LogoutButton />);
    expect(container.innerHTML).toBe("");
  });

  it("logs out and returns to the login page", async () => {
    pathname.value = "/discover";
    const loc = stubLocation();
    render(<LogoutButton />);
    fireEvent.click(screen.getByText("Log out"));
    await waitFor(() => expect(loc.href).toBe("/login"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", { method: "POST" });
  });
});

describe("AppSwitcher", () => {
  const hrefOf = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

  it("links home and to the current app, with the menu closed", () => {
    render(<AppSwitcher current="planner" />);
    expect(hrefOf("Home")).toBe("/");
    expect(hrefOf("Daily Planner")).toBe("/todos");
    expect(screen.queryByText("Reel Radar")).toBeNull();
  });

  it("lists only the other apps when opened, and closes on Escape", () => {
    render(<AppSwitcher current="reel-radar" />);
    fireEvent.click(screen.getByLabelText("Switch app"));
    expect(hrefOf("🗓️ Daily Planner")).toBe("/todos");
    expect(screen.getAllByText("Reel Radar")).toHaveLength(1);
    expect(hrefOf("All apps →")).toBe("/");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Switch to")).toBeNull();
  });

  it("closes on an outside click or when an app is picked, but not on a click inside", () => {
    render(<AppSwitcher current="reel-radar" />);
    const toggle = screen.getByLabelText("Switch app");
    fireEvent.click(toggle);
    fireEvent.mouseDown(screen.getByText("Switch to"));
    expect(screen.queryByText("Switch to")).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByText("Switch to")).toBeNull();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("link", { name: "🗓️ Daily Planner" }));
    expect(screen.queryByText("Switch to")).toBeNull();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("link", { name: "All apps →" }));
    expect(screen.queryByText("Switch to")).toBeNull();
  });
});

describe("APPS", () => {
  it("has unique ids and hrefs", () => {
    expect(new Set(APPS.map((a) => a.id)).size).toBe(APPS.length);
    expect(new Set(APPS.map((a) => a.href)).size).toBe(APPS.length);
  });
});
