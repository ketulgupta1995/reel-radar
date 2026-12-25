import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { config, proxy } from "./proxy";
import { SESSION_COOKIE, createSession } from "@/lib/auth";

const SECRET = "mw-secret";
const req = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost${path}`, cookie ? { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } } : undefined);
const passedThrough = (res: Response) => res.headers.get("x-middleware-next") === "1";

beforeEach(() => vi.stubEnv("AUTH_SECRET", SECRET));

describe("proxy", () => {
  it("lets the login page and auth API through without a session", async () => {
    expect(passedThrough(await proxy(req("/login")))).toBe(true);
    expect(passedThrough(await proxy(req("/api/auth/login")))).toBe(true);
  });

  it("lets requests with a valid session through", async () => {
    const token = await createSession(SECRET);
    expect(passedThrough(await proxy(req("/discover", token)))).toBe(true);
    expect(passedThrough(await proxy(req("/api/storage", token)))).toBe(true);
  });

  it("returns 401 JSON for unauthenticated API calls", async () => {
    const res = await proxy(req("/api/storage", "forged.token"));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("redirects pages to /login, remembering where the user was going", async () => {
    const res = await proxy(req("/watched?tab=tv"));
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get("location")!);
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("next")).toBe("/watched?tab=tv");
  });

  it("sends a share posted while signed out to the login page, which can't take it further", async () => {
    const res = await proxy(new NextRequest("http://localhost/share", { method: "POST" }));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("http://localhost/login");
  });

  it("redirects the home page without a next param", async () => {
    const location = new URL((await proxy(req("/"))).headers.get("location")!);
    expect(location.pathname).toBe("/login");
    expect(location.search).toBe("");
  });

  it("serves the voice test's Phonon files from the pinned CDN package, with the header its workers need", async () => {
    const token = await createSession(SECRET);
    for (const file of ["worker.js", "wasm-threads/snippets/wasm-bindgen-rayon-38edf6e439f6d70d/src/workerHelpers.js", "wasm/phonon_tts_simd_bg.wasm"]) {
      const res = await proxy(req(`/vendor/phonon-tts/${file}`, token));
      expect(res.headers.get("x-middleware-rewrite")).toBe(`https://cdn.jsdelivr.net/npm/phonon-tts@0.10.0/${file}`);
      expect(res.headers.get("Cross-Origin-Embedder-Policy")).toBe("credentialless");
    }
  });

  it("refuses Phonon paths that could reach another CDN file, and needs a session", async () => {
    const token = await createSession(SECRET);
    // An encoded ".." is resolved by the URL parser, so it leaves the Phonon path and is never rewritten.
    for (const path of ["%2e%2e/evil@1/x.js", "%2E%2E/x.js"]) {
      expect((await proxy(req(`/vendor/phonon-tts/${path}`, token))).headers.get("x-middleware-rewrite"), path).toBeNull();
    }
    for (const path of ["x.html", "a/.hidden.js", ".js", "dir/", "evil@1/x.js"]) {
      const res = await proxy(req(`/vendor/phonon-tts/${path}`, token));
      expect(res.status, path).toBe(404);
      expect(res.headers.get("x-middleware-rewrite")).toBeNull();
    }
    expect((await proxy(req("/vendor/phonon-tts/worker.js"))).status).toBe(307);
  });

  it("rejects every session when AUTH_SECRET is missing", async () => {
    const token = await createSession(SECRET);
    vi.stubEnv("AUTH_SECRET", "");
    expect((await proxy(req("/api/storage", token))).status).toBe(401);
  });
});

describe("matcher", () => {
  it("skips only the exact service worker and scheduler paths", () => {
    const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);
    for (const path of ["/sw.js", "/api/push/send"]) expect(matches(path)).toBe(false);
    for (const path of ["/api/push", "/api/push/send/x", "/api/push/sender", "/sw.js/x", "/swxjs"]) expect(matches(path)).toBe(true);
  });

  // Next compiles the matcher with path-to-regexp; as a plain regex the group behaves the same.
  const matches = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path);

  it("runs on pages and API routes but skips static files", () => {
    for (const path of ["/", "/discover", "/api/sync", "/api/title", "/person/12"]) expect(matches(path)).toBe(true);
    for (const path of ["/_next/static/chunk.js", "/_next/image", "/favicon.ico", "/logo.png", "/robots.txt", "/site.webmanifest"])
      expect(matches(path)).toBe(false);
  });
});
