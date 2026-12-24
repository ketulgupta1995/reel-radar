import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS config without type declarations
import nextConfig from "../next.config.mjs";

describe("security headers", () => {
  it("are sent on every path and forbid framing", async () => {
    const rules = await nextConfig.headers();
    expect(rules).toHaveLength(2);
    expect(rules[0].source).toBe("/:path*");
    const headers = Object.fromEntries(rules[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]));
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    // The microphone is for this site's voice notes only; the camera and location stay off.
    expect(headers["Permissions-Policy"]).toBe("camera=(), microphone=(self), geolocation=()");
  });
});

describe("voice test isolation", () => {
  it("isolates only Books' pages (the voice test and each book), so the speech model can use every core", async () => {
    const rules: { source: string; headers: { key: string; value: string }[] }[] = await nextConfig.headers();
    const isolated = rules.filter((r) => r.headers.some((h) => h.key.startsWith("Cross-Origin-")));
    expect(isolated.map((r) => r.source)).toEqual(["/books/:id"]);
    expect(Object.fromEntries(isolated[0].headers.map((h) => [h.key, h.value]))).toEqual({
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    });
  });
});

describe("planner redirects", () => {
  it("send the old planner pages to /todos, for now only (not cached as permanent)", async () => {
    const all: { source: string; destination: string; permanent: boolean }[] = await nextConfig.redirects();
    const rules = all.filter((r) => r.destination.startsWith("/todos"));
    expect(rules.map((r) => r.source).sort()).toEqual(["/planner-next", "/todos/goals", "/todos/lists", "/todos/review", "/todos/search", "/todos/stats"]);
    expect(rules.every((r) => r.destination === "/todos" && !r.permanent)).toBe(true);
  });
});

describe("money redirects", () => {
  it("send a month's old address and the growth table to their new pages, for now only", async () => {
    const all: { source: string; has?: unknown; destination: string; permanent: boolean }[] = await nextConfig.redirects();
    expect(all.filter((r) => r.source.startsWith("/money"))).toEqual([
      // Without a month, /money is Now; the query is kept by Next.
      { source: "/money", has: [{ type: "query", key: "month", value: "(?<m>\\d{4}-\\d{2})" }], destination: "/money/month", permanent: false },
      { source: "/money/savings/table", destination: "/money/savings/details", permanent: false },
    ]);
  });
});

describe("movie redirects", () => {
  it("send the old movie pages to the new tabs, for now only", async () => {
    const rules: { source: string; destination: string; permanent: boolean }[] = await nextConfig.redirects();
    const to = Object.fromEntries(rules.filter((r) => r.destination.startsWith("/reel-radar")).map((r) => [r.source, r.destination]));
    expect(to).toEqual({
      "/discover": "/reel-radar/find",
      "/search": "/reel-radar/find",
      "/similar": "/reel-radar/find",
      "/watchlist": "/reel-radar/library",
      "/watched": "/reel-radar/library?tab=watched",
      "/dismissed": "/reel-radar/library?tab=dismissed",
      "/analysis": "/reel-radar/stats",
      "/recommendations": "/reel-radar",
      "/person/:id": "/reel-radar/person/:id",
    });
    expect(rules.some((r) => r.permanent)).toBe(false);
  });
});
