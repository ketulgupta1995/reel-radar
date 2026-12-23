import { beforeEach, describe, expect, it, vi } from "vitest";

const dns = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("dns/promises", () => dns);

import { GET } from "./books/article/route";

const call = (url: string) => GET(new Request(`http://localhost/api/books/article?url=${encodeURIComponent(url)}`));
const html = (body: string, headers: Record<string, string> = {}) => new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8", ...headers } });
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  dns.lookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  fetchMock = vi.fn(async () => html("<html><body><p>Hello</p></body></html>"));
  vi.stubGlobal("fetch", fetchMock);
});

describe("GET /api/books/article", () => {
  it("returns a page's HTML and where it was found, following redirects", async () => {
    fetchMock.mockResolvedValueOnce(redirect("/moved")).mockResolvedValueOnce(html("<p>Moved here</p>"));
    const res = await call("https://example.com/story#part");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ html: "<p>Moved here</p>", url: "https://example.com/moved" });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(fetchMock.mock.calls.map(([u]) => String(u))).toEqual(["https://example.com/story", "https://example.com/moved"]);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("refuses addresses that aren't web links", async () => {
    for (const bad of ["", "javascript:alert(1)", "ftp://example.com/"]) expect((await call(bad)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never fetches this machine, a private network or link-local addresses, also after a redirect", async () => {
    for (const host of ["http://localhost:3000/", "http://printer.local/", "http://meta.internal/", "http://127.0.0.1/", "http://[::1]/", "http://169.254.169.254/latest"]) {
      expect((await call(host)).status, host).toBe(400);
    }
    dns.lookup.mockResolvedValueOnce([{ address: "93.184.216.34", family: 4 }, { address: "10.0.0.5", family: 4 }]);
    expect((await call("https://sneaky.example/")).status).toBe(400);
    dns.lookup.mockRejectedValueOnce(new Error("ENOTFOUND"));
    expect((await call("https://nowhere.example/")).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(redirect("http://192.168.1.1/admin"));
    expect((await call("https://example.com/")).status).toBe(400);
    fetchMock.mockResolvedValueOnce(redirect("file:///etc/passwd"));
    expect((await call("https://example.com/")).status).toBe(400);
  });

  it("gives up after too many redirects", async () => {
    fetchMock.mockImplementation(async () => redirect("https://example.com/again"));
    const res = await call("https://example.com/");
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/redirects too many times/);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("only passes on HTML, within the size limit", async () => {
    fetchMock.mockResolvedValueOnce(new Response("%PDF", { headers: { "Content-Type": "application/pdf" } }));
    expect((await call("https://example.com/a.pdf")).status).toBe(415);
    fetchMock.mockResolvedValueOnce(new Response("x", { headers: {} }));
    expect((await call("https://example.com/")).status).toBe(415);
    fetchMock.mockResolvedValueOnce(html("x", { "Content-Length": "3000001" }));
    expect((await call("https://example.com/")).status).toBe(413);
    fetchMock.mockResolvedValueOnce(html("x".repeat(3_000_001)));
    expect((await call("https://example.com/")).status).toBe(413);
    fetchMock.mockResolvedValueOnce(new Response(null, { headers: { "Content-Type": "application/xhtml+xml" } }));
    expect(await (await call("https://example.com/")).json()).toEqual({ html: "", url: "https://example.com/" });
  });

  it("says when the site fails, can't be reached or is too slow", async () => {
    fetchMock.mockResolvedValueOnce(new Response("nope", { status: 404 }));
    expect((await (await call("https://example.com/")).json()).error).toBe("That site answered with an error (404).");
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await (await call("https://example.com/")).json()).error).toBe("Couldn't reach that site.");
    fetchMock.mockRejectedValueOnce(Object.assign(new Error("timed out"), { name: "TimeoutError" }));
    const slow = await call("https://example.com/");
    expect(slow.status).toBe(502);
    expect((await slow.json()).error).toBe("That site took too long to answer.");
  });

  it("passes on a feed's XML only when asked for a feed", async () => {
    const xml = () => new Response("<rss/>", { headers: { "Content-Type": "application/rss+xml" } });
    fetchMock.mockImplementation(async () => xml());
    expect((await call("https://example.com/feed")).status).toBe(415);
    const feed = (u: string) => GET(new Request(`http://localhost/api/books/article?feed=1&url=${encodeURIComponent(u)}`));
    expect(await (await feed("https://example.com/feed")).json()).toEqual({ html: "<rss/>", url: "https://example.com/feed" });
    fetchMock.mockImplementation(async () => new Response("%PDF", { headers: { "Content-Type": "application/pdf" } }));
    expect((await feed("https://example.com/feed")).status).toBe(415);
    expect((await feed("http://127.0.0.1/feed")).status).toBe(400);
  });
});
