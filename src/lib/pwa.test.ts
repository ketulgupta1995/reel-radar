import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "fs";
import path from "path";
import { config } from "@/proxy";
import { SHARED_CACHE } from "@/lib/money/sharedFiles";

const publicFile = (name: string) => path.join(process.cwd(), "public", name);

describe("manifest", () => {
  const manifest = JSON.parse(readFileSync(publicFile("manifest.webmanifest"), "utf-8"));

  it("has what browsers need to offer installing, with icons that exist", () => {
    expect(manifest).toMatchObject({ name: expect.any(String), short_name: expect.any(String), start_url: "/", display: "standalone" });
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
    for (const icon of manifest.icons) expect(existsSync(publicFile(icon.src.slice(1)))).toBe(true);
    expect(existsSync(publicFile("apple-touch-icon.png"))).toBe(true);
  });

  it("takes text and PDFs shared from other apps", () => {
    expect(manifest.share_target).toEqual({ action: "/share", method: "POST", enctype: "multipart/form-data", params: { title: "shared_title", text: "shared_text", url: "shared_url", files: [{ name: "files", accept: ["application/pdf", ".pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ".xlsx"] }] } });
  });

  it("and the icons load without a session", () => {
    const matches = (p: string) => new RegExp(`^${config.matcher[0]}$`).test(p);
    for (const p of ["/manifest.webmanifest", "/icon-192.png", "/apple-touch-icon.png", "/sw.js"]) expect(matches(p)).toBe(false);
  });
});

describe("service worker", () => {
  // Run public/sw.js against a fake worker scope and collect its event handlers.
  function load(windows: { url: string; focus: () => unknown; postMessage?: (m: unknown) => void }[] = []) {
    const handlers: Record<string, (event: unknown) => void> = {};
    const self = {
      location: { origin: "https://x.test" },
      addEventListener: (type: string, fn: (event: unknown) => void) => void (handlers[type] = fn),
      skipWaiting: vi.fn(),
      registration: { showNotification: vi.fn(async () => {}) },
      clients: { claim: vi.fn(async () => {}), matchAll: vi.fn(async () => windows), openWindow: vi.fn(async () => {}) },
    };
    new Function("self", readFileSync(publicFile("sw.js"), "utf-8"))(self);
    return { handlers, self };
  }
  const event = (extra: object) => {
    const waits: Promise<unknown>[] = [];
    return { waits, waitUntil: (p: Promise<unknown>) => void waits.push(p), ...extra };
  };

  it("takes over at once when installed", () => {
    const { handlers, self } = load();
    handlers.install({});
    handlers.activate(event({}));
    expect(self.skipWaiting).toHaveBeenCalled();
    expect(self.clients.claim).toHaveBeenCalled();
  });

  it("never intercepts page requests", () => {
    for (const [method, path] of [["GET", "/share"], ["GET", "/money"], ["POST", "/api/sync"]]) {
      const respondWith = vi.fn();
      load().handlers.fetch({ request: { method, url: `https://x.test${path}` }, respondWith });
      expect(respondWith, path).not.toHaveBeenCalled();
    }
  });

  describe("a share", () => {
    const pdf = (name = "a.pdf", type = "application/pdf", size = 10) => new File([new Uint8Array(size)], name, { type });
    const share = async (fields: [string, string | File][], broken: "form" | "room" | null = null) => {
      const put = vi.fn(async (_key: string, _res: Response) => {
        if (broken === "room") throw new Error("quota");
      });
      const caches = { delete: vi.fn(async () => true), open: vi.fn(async () => ({ put })) };
      vi.stubGlobal("caches", caches);
      const form = new FormData();
      for (const [k, v] of fields) form.append(k, v);
      const respondWith = vi.fn();
      load().handlers.fetch({ request: { method: "POST", url: "https://x.test/share", formData: async () => (broken === "form" ? Promise.reject(new Error("bad")) : form) }, respondWith });
      const res: Response = await respondWith.mock.calls[0][0];
      vi.unstubAllGlobals();
      expect(res.status).toBe(303);
      return { to: res.headers.get("location"), put, caches };
    };
    it("of text goes to the planner", async () => {
      const { to, caches } = await share([["shared_title", "Funny"], ["shared_text", "a & b"]]);
      expect(to).toBe("https://x.test/todos?shared_title=Funny&shared_text=a+%26+b");
      expect(caches.open).not.toHaveBeenCalled();
    });
    it("of PDFs waits on the device for Import, replacing an older one", async () => {
      const { to, put, caches } = await share([["shared_text", "here"], ["files", pdf()], ["files", pdf("B.PDF", "")]]);
      expect(to).toBe("https://x.test/money/import?shared=2&left=0");
      expect(caches.delete).toHaveBeenCalledWith(SHARED_CACHE);
      expect(caches.open).toHaveBeenCalledWith(SHARED_CACHE);
      expect(put.mock.calls.map(([k]) => k)).toEqual(["/shared/0", "/shared/1"]);
    });
    it("leaves out what isn't a PDF, is too big, or is past five", async () => {
      expect((await share([["files", pdf("s.xlsx", "")]])).to).toBe("https://x.test/money/import?shared=1&left=0");
      expect((await share([["files", pdf("x.png", "image/png")]])).to).toBe("https://x.test/money/import?shared=0&left=1");
      expect((await share([["files", pdf("big.pdf", "application/pdf", 10 * 1024 * 1024 + 1)], ["files", pdf()]])).to).toBe("https://x.test/money/import?shared=1&left=1");
      expect((await share(Array.from({ length: 7 }, () => ["files", pdf()] as [string, File]))).to).toBe("https://x.test/money/import?shared=5&left=2");
    });
    it("asks for the file to be picked when it can't be kept", async () => {
      expect((await share([], "form")).to).toBe("https://x.test/money/import?shared=0");
      expect((await share([["files", pdf()]], "room")).to).toBe("https://x.test/money/import?shared=0");
    });
  });

  it("shows a pushed reminder", () => {
    const { handlers, self } = load();
    const e = event({ data: { json: () => ({ title: "Gym", body: "In 5 min", tag: "k" }) } });
    handlers.push(e);
    expect(e.waits).toHaveLength(1);
    expect(self.registration.showNotification).toHaveBeenCalledWith("Gym", { body: "In 5 min", tag: "k", icon: "/icon-192.png", data: { act: undefined } });
  });

  it("still shows something for an unreadable push", () => {
    const { handlers, self } = load();
    handlers.push(event({ data: null }));
    expect(self.registration.showNotification).toHaveBeenCalledWith("Daily Planner", expect.anything());
  });

  it("focuses an open planner on click, or opens one", async () => {
    const focus = vi.fn();
    const open = load([{ url: "https://x.test/discover", focus: vi.fn() }, { url: "https://x.test/todos", focus }]);
    const close = vi.fn();
    const e1 = event({ notification: { close } });
    open.handlers.notificationclick(e1);
    await Promise.all(e1.waits);
    expect(close).toHaveBeenCalled();
    expect(focus).toHaveBeenCalled();
    expect(open.self.clients.openWindow).not.toHaveBeenCalled();

    const none = load([{ url: "https://x.test/discover", focus: vi.fn() }]);
    const e2 = event({ notification: { close } });
    none.handlers.notificationclick(e2);
    await Promise.all(e2.waits);
    expect(none.self.clients.openWindow).toHaveBeenCalledWith("/todos");
  });

  it("says what a check opens: a message to an open planner, or the address", async () => {
    const notification = { close: vi.fn(), data: { act: "night" } };
    const postMessage = vi.fn();
    const open = load([{ url: "https://x.test/todos", focus: vi.fn(), postMessage }]);
    const e1 = event({ notification });
    open.handlers.notificationclick(e1);
    await Promise.all(e1.waits);
    expect(postMessage).toHaveBeenCalledWith({ plannerDo: "night" });
    const none = load([]);
    const e2 = event({ notification });
    none.handlers.notificationclick(e2);
    await Promise.all(e2.waits);
    expect(none.self.clients.openWindow).toHaveBeenCalledWith("/todos?do=night");
  });

  it("opens Money for one of its reminders, or goes back to a Money tab", async () => {
    const notification = { close: vi.fn(), data: { app: "money" } };
    const focus = vi.fn();
    const open = load([{ url: "https://x.test/todos", focus: vi.fn() }, { url: "https://x.test/money/bills", focus }]);
    const e1 = event({ notification });
    open.handlers.notificationclick(e1);
    await Promise.all(e1.waits);
    expect(focus).toHaveBeenCalled();
    const none = load([{ url: "https://x.test/moneybox", focus: vi.fn() }]);
    const e2 = event({ notification });
    none.handlers.notificationclick(e2);
    await Promise.all(e2.waits);
    expect(none.self.clients.openWindow).toHaveBeenCalledWith("/money");
  });

  describe("buttons", () => {
    const on = { date: "2026-03-02", id: "a", start: 600 };
    const actions = [{ action: "done", title: "Done" }];
    const press = async (sw: ReturnType<typeof load>, answer: () => Promise<unknown>, data: object = { on }) => {
      const fetch = vi.fn(answer);
      vi.stubGlobal("fetch", fetch);
      const e = event({ action: "done", notification: { close: vi.fn(), title: "Gym", tag: "k", data, actions } });
      sw.handlers.notificationclick(e);
      await Promise.all(e.waits);
      vi.unstubAllGlobals();
      return fetch;
    };

    it("are shown on a pushed reminder", () => {
      const { handlers, self } = load();
      handlers.push(event({ data: { json: () => ({ title: "Gym", tag: "k", actions, on }) } }));
      expect(self.registration.showNotification).toHaveBeenCalledWith("Gym", expect.objectContaining({ actions, data: { act: undefined, on } }));
    });

    it("make the change without opening the app, and tell a planner that's open", async () => {
      const [focus, postMessage] = [vi.fn(), vi.fn()];
      const sw = load([{ url: "https://x.test/todos", focus, postMessage }]);
      const fetch = await press(sw, async () => ({ status: 200 }));
      const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toBe("/api/push/act");
      expect(JSON.parse(init.body as string)).toEqual({ ...on, act: "done", timeZone: expect.any(String) });
      expect(postMessage).toHaveBeenCalledWith({ plannerChanged: true });
      expect(focus).not.toHaveBeenCalled();
      expect(sw.self.clients.openWindow).not.toHaveBeenCalled();
      expect(sw.self.registration.showNotification).not.toHaveBeenCalled();
    });

    it("say when it wasn't saved, to try again unless the task has changed", async () => {
      const offline = load();
      await press(offline, async () => Promise.reject(new Error("offline")));
      expect(offline.self.registration.showNotification).toHaveBeenCalledWith("Gym", expect.objectContaining({ body: expect.stringMatching(/^Not saved\. Try again/), actions, data: { on } }));
      const gone = load();
      await press(gone, async () => ({ status: 404 }));
      const [, shown] = gone.self.registration.showNotification.mock.calls[0] as unknown as [string, object];
      expect(shown).toMatchObject({ body: expect.stringMatching(/changed since/) });
      expect(shown).not.toHaveProperty("actions");
    });
  });
});
