// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { jsonResponse } from "@/test/fixtures";

const pathname = vi.hoisted(() => ({ value: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value }));

import { LogoutButton } from "./LogoutButton";
import { AppSwitcher } from "./AppSwitcher";
import { AppFrame, FrameTab } from "./AppFrame";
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

describe("LogoutButton placement", () => {
  it("sits above the phone tab bar in Reel Radar and Piano, and leaves the phone in the Planner", () => {
    const cls = (path: string) => {
      pathname.value = path;
      const { unmount } = render(<LogoutButton />);
      const c = screen.getByText("Log out").className;
      unmount();
      return c;
    };
    expect(cls("/piano/songs")).toContain("max-lg:bottom-[84px]");
    expect(cls("/reel-radar")).toContain("max-lg:bottom-[84px]");
    expect(cls("/todos")).toContain("max-lg:hidden");
    expect(cls("/books")).not.toMatch(/max-lg/);
  });

  it("stays off Money (its Settings have it), Piano's practice screens and a book's player, but not off Piano's tab pages", () => {
    for (const path of ["/piano/notes", "/piano/songs/twinkle", "/piano/play", "/books/abc", "/money", "/money/settings"]) {
      pathname.value = path;
      const { container, unmount } = render(<LogoutButton />);
      expect(container.innerHTML).toBe("");
      unmount();
    }
    for (const path of ["/piano", "/piano/songs", "/piano/scales", "/piano/log", "/books"]) {
      pathname.value = path;
      const { unmount } = render(<LogoutButton />);
      expect(screen.getByText("Log out")).toBeTruthy();
      unmount();
    }
  });
});

describe("AppFrame", () => {
  it("puts an app's own button in the middle of the phone's bar, and phone-only tabs there alone", () => {
    render(
      <AppFrame app="money" label="Money" tabs={[{ href: "/a", label: "Now", icon: "clock" }, { href: "/b", label: "Future", icon: "savings" }, { href: "/c", label: "More", icon: "more", phone: true }]} action={<button>Add</button>}>
        <p>page</p>
      </AppFrame>,
    );
    expect(screen.getAllByRole("link", { name: "Now" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "More" })).toHaveLength(1);
    const bar = screen.getByRole("link", { name: "More" }).parentElement!;
    expect([...bar.children].map((c) => c.textContent!.trim())).toEqual(["Now", "Future", "Add", "More"]);
  });

  const tabs: FrameTab[] = [
    { href: "/piano", label: "Today", icon: "today" },
    { href: "/piano/songs", label: "Songs", icon: "music" },
    { href: "/piano/log", label: "Log", icon: "log", match: (p) => p.startsWith("/piano/log") },
  ];

  it("marks the current tab in the rail and the tab bar, by match or by the longest prefix", () => {
    pathname.value = "/piano/songs/twinkle";
    const { unmount } = render(
      <AppFrame app="piano" label="Piano" tabs={tabs}>
        <p>Page</p>
      </AppFrame>,
    );
    expect(screen.getByText("Page")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Songs" }).map((l) => l.getAttribute("aria-current"))).toEqual(["page", "page"]);
    expect(screen.getAllByRole("link", { name: "Today" }).every((l) => !l.hasAttribute("aria-current"))).toBe(true);
    expect(screen.getByRole("navigation", { name: "Tabs" })).toBeTruthy();
    unmount();
    pathname.value = "/piano/log";
    render(
      <AppFrame app="piano" label="Piano" tabs={tabs} status={<span role="status">No keyboard</span>}>
        <p>Log page</p>
      </AppFrame>,
    );
    expect(screen.getAllByRole("link", { name: "Log" })[0].getAttribute("aria-current")).toBe("page");
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("never marks a tab with its own match by prefix (Reel Radar's Tonight on Rate your history)", () => {
    pathname.value = "/reel-radar/rate";
    render(
      <AppFrame app="reel-radar" label="Reel Radar" tabs={[{ href: "/reel-radar", label: "Tonight", icon: "tonight", match: (p) => p === "/reel-radar" }, { href: "/reel-radar/find", label: "Find", icon: "find" }]}>
        <p>Rate</p>
      </AppFrame>,
    );
    expect(screen.getAllByRole("link", { name: "Tonight" }).every((l) => !l.hasAttribute("aria-current"))).toBe(true);
  });

  it("shows the tab bar only on the tabs' own pages with barOnTabs", () => {
    const two: FrameTab[] = [
      { href: "/books", label: "Library", icon: "book" },
      { href: "/books/stats", label: "Stats", icon: "log" },
    ];
    pathname.value = "/books/stats";
    const { unmount } = render(
      <AppFrame app="books" label="Books" tabs={two} barOnTabs>
        <p>Stats</p>
      </AppFrame>,
    );
    expect(screen.getByRole("navigation", { name: "Tabs" })).toBeTruthy();
    unmount();
    pathname.value = "/books/abc123";
    render(
      <AppFrame app="books" label="Books" tabs={two} barOnTabs>
        <p>A book</p>
      </AppFrame>,
    );
    expect(screen.queryByRole("navigation", { name: "Tabs" })).toBeNull();
  });

  it("shows the laptop rail only on the tabs' own pages with railOnTabs", () => {
    const two: FrameTab[] = [
      { href: "/books", label: "Library", icon: "book" },
      { href: "/books/stats", label: "Stats", icon: "log" },
    ];
    const frame = (
      <AppFrame app="books" label="Books" tabs={two} railOnTabs>
        <p>Page</p>
      </AppFrame>
    );
    pathname.value = "/books";
    const { unmount } = render(frame);
    expect(screen.getByRole("navigation", { name: "Books" })).toBeTruthy();
    unmount();
    pathname.value = "/books/abc123";
    render(frame);
    expect(screen.queryByRole("navigation", { name: "Books" })).toBeNull();
    expect(screen.getByText("Page")).toBeTruthy();
  });

  it("steps aside when hidden, and has no tab bar for a single tab", () => {
    pathname.value = "/piano";
    const { unmount } = render(
      <AppFrame app="piano" label="Piano" tabs={tabs} hidden>
        <p>Stage</p>
      </AppFrame>,
    );
    expect(screen.queryByRole("navigation", { name: "Piano" })).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Tabs" })).toBeNull();
    unmount();
    pathname.value = "/books";
    render(
      <AppFrame app="books" label="Books" tabs={[{ href: "/books", label: "Library", icon: "book" }]}>
        <p>Books</p>
      </AppFrame>,
    );
    expect(screen.getByRole("navigation", { name: "Books" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Tabs" })).toBeNull();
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
