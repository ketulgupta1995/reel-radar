// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { disablePush, enablePush, loadChecks, loadMoneyAsks, notify, saveChecks, saveMoneyAsks, saveReminderLead, stopPush } from "./push";
import { requests, routeFetch } from "@/test/pages";
import { jsonResponse } from "@/test/fixtures";

const sub = (endpoint = "https://fcm.googleapis.com/x") => ({
  endpoint,
  toJSON: () => ({ endpoint, keys: { p256dh: "p", auth: "a" } }),
  unsubscribe: vi.fn(async () => true),
});

function stubWorker(existing: ReturnType<typeof sub> | null = null) {
  const subscribe = vi.fn(async (_opts: { applicationServerKey: Uint8Array }) => sub("https://fcm.googleapis.com/new"));
  const reg = {
    pushManager: { getSubscription: vi.fn(async () => existing), subscribe },
    showNotification: vi.fn(async (_title: string, _opts: NotificationOptions) => {}),
  };
  const worker = { register: vi.fn(async (_url: string) => reg), ready: Promise.resolve(reg), getRegistration: vi.fn(async () => reg as typeof reg | undefined) };
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker });
  vi.stubGlobal("PushManager", class {});
  return { reg, worker, subscribe };
}

afterEach(() => {
  delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker;
  delete (window as unknown as { PushManager?: unknown }).PushManager;
});

describe("enablePush", () => {
  it("reports false, with no requests, in a browser without push", async () => {
    const fetchMock = routeFetch();
    expect(await enablePush(5)).toBe(false);
    await disablePush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("subscribes with the server's key, then saves the lead and time zone", async () => {
    const { worker, subscribe } = stubWorker();
    const fetchMock = routeFetch({ "/api/push": { publicKey: "AQ-_" } });
    expect(await enablePush(10)).toBe(true);
    expect(worker.register).toHaveBeenCalledWith("/sw.js");
    const { applicationServerKey } = subscribe.mock.calls[0][0];
    expect(Array.from(applicationServerKey)).toEqual([0x01, 0x0f, 0xbf]);
    const post = requests(fetchMock, "/api/push").find((r) => r.init?.method === "POST")!;
    expect(JSON.parse(post.init!.body as string)).toEqual({
      subscription: { endpoint: "https://fcm.googleapis.com/new", keys: { p256dh: "p", auth: "a" } },
      lead: 10,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      checks: { morning: 510, night: 1290 },
    });
  });

  it("sends the check times saved here, or none when they're off", async () => {
    stubWorker(sub());
    const fetchMock = routeFetch();
    const sent = () => JSON.parse(requests(fetchMock, "/api/push").at(-1)!.init!.body as string).checks;
    saveChecks({ morning: 420, night: 1320 });
    await enablePush(5);
    expect(sent()).toEqual({ morning: 420, night: 1320 });
    saveChecks(null);
    expect(loadChecks()).toBeNull();
    await enablePush(5);
    expect(sent()).toBeUndefined();
    localStorage.setItem("reel-radar-planner-checks", "{broken");
    expect(loadChecks()).toEqual({ morning: 510, night: 1290 });
  });

  it("reuses an existing subscription without asking for the key", async () => {
    const { subscribe } = stubWorker(sub());
    const fetchMock = routeFetch();
    expect(await enablePush(5)).toBe(true);
    expect(subscribe).not.toHaveBeenCalled();
    expect(requests(fetchMock, "/api/push").map((r) => r.init?.method)).toEqual(["POST"]);
  });

  it("reports false when the server has no push, can't save, or the browser refuses", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    stubWorker();
    routeFetch({ "/api/push": () => jsonResponse({}, { status: 503 }) });
    expect(await enablePush(5)).toBe(false);

    stubWorker(sub());
    routeFetch({ "/api/push": () => jsonResponse({}, { status: 500 }) });
    expect(await enablePush(5)).toBe(false);

    const { subscribe } = stubWorker();
    routeFetch({ "/api/push": { publicKey: "AQAB" } });
    subscribe.mockRejectedValueOnce(new Error("denied"));
    expect(await enablePush(5)).toBe(false);
  });
});

describe("enablePush when the browser never answers", () => {
  it("gives up after a while, so the page can fall back", async () => {
    const { subscribe } = stubWorker();
    routeFetch({ "/api/push": { publicKey: "AQAB" } });
    subscribe.mockImplementationOnce(() => new Promise(() => {}));
    vi.useFakeTimers();
    const result = enablePush(5);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toBe(false);
    vi.useRealTimers();
  });
});

describe("disablePush", () => {
  it("unsubscribes and tells the server", async () => {
    const existing = sub();
    stubWorker(existing);
    const fetchMock = routeFetch();
    await disablePush();
    expect(existing.unsubscribe).toHaveBeenCalled();
    const del = requests(fetchMock, "/api/push")[0];
    expect(del.init?.method).toBe("DELETE");
    expect(JSON.parse(del.init!.body as string)).toEqual({ endpoint: existing.endpoint });
  });

  it("does nothing when this device isn't subscribed", async () => {
    stubWorker();
    const fetchMock = routeFetch();
    await disablePush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const existing = sub();
    existing.unsubscribe.mockRejectedValueOnce(new Error("no"));
    stubWorker(existing);
    routeFetch();
    await expect(disablePush()).resolves.toBeUndefined();
  });
});

describe("two apps, one subscription", () => {
  const bills = { statements: false, balance: false, bills: true };
  const calls = (f: ReturnType<typeof routeFetch>) => requests(f, "/api/push").map((r) => [r.init?.method ?? "GET", r.init?.body ? JSON.parse(r.init.body as string) : {}] as const);

  it("sends Money's choices with it, and no planner lead when those are off", async () => {
    stubWorker(sub());
    const f = routeFetch();
    saveMoneyAsks(bills);
    await enablePush(null);
    expect(calls(f).at(-1)).toEqual(["POST", expect.objectContaining({ lead: null, money: bills })]);
  });
  it("stays while the other app needs it, and goes when neither does", async () => {
    const s = sub();
    stubWorker(s);
    const f = routeFetch();
    saveMoneyAsks(bills);
    saveReminderLead(null);
    await stopPush();
    expect(calls(f).at(-1)![0]).toBe("POST");
    saveMoneyAsks({ ...bills, bills: false });
    saveReminderLead(5);
    await stopPush();
    expect(calls(f).at(-1)![1]).toMatchObject({ lead: 5 });
    expect(calls(f).at(-1)![1].money).toBeUndefined();
    saveReminderLead(null);
    await stopPush();
    expect(calls(f).at(-1)![0]).toBe("DELETE");
    expect(s.unsubscribe).toHaveBeenCalled();
  });
  it("reads a broken saved choice as none", () => {
    const none = { statements: false, balance: false, bills: false };
    for (const bad of ["{", '{"bills":1}']) {
      localStorage.setItem("reel-radar-money-reminders", bad);
      expect(loadMoneyAsks()).toEqual(none);
    }
  });
});

describe("notify", () => {
  const direct = () => {
    const sent: string[] = [];
    vi.stubGlobal(
      "Notification",
      class {
        constructor(title: string) {
          sent.push(title);
        }
      }
    );
    return sent;
  };

  it("uses the service worker when one is registered", async () => {
    const sent = direct();
    const { reg } = stubWorker();
    notify("Gym", { tag: "t" });
    await vi.waitFor(() => expect(reg.showNotification).toHaveBeenCalled());
    expect(reg.showNotification.mock.calls[0]).toEqual(["Gym", expect.objectContaining({ tag: "t" })]);
    expect(sent).toEqual([]);
  });

  it("falls back to a direct notification", async () => {
    const sent = direct();
    notify("No worker support", {});
    expect(sent).toEqual(["No worker support"]);

    const { worker } = stubWorker();
    worker.getRegistration.mockResolvedValueOnce(undefined);
    notify("Not registered", {});
    await vi.waitFor(() => expect(sent).toContain("Not registered"));

    const { reg } = stubWorker();
    reg.showNotification.mockRejectedValueOnce(new Error("no"));
    notify("Worker failed", {});
    await vi.waitFor(() => expect(sent).toContain("Worker failed"));
  });

  it("leaves the buttons off a direct notification, which would refuse them", () => {
    const options: object[] = [];
    vi.stubGlobal("Notification", class {
      constructor(_title: string, o: object) {
        options.push(o);
      }
    });
    notify("Gym", { tag: "t", actions: [{ action: "done", title: "Done" }] });
    expect(options).toEqual([{ tag: "t" }]);
  });

  it("survives browsers that refuse direct notifications", () => {
    vi.stubGlobal("Notification", class {
      constructor() {
        throw new TypeError("Illegal constructor");
      }
    });
    expect(() => notify("Gym", {})).not.toThrow();
  });
});
