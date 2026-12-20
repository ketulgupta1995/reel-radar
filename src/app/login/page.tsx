"use client";

import { FormEvent, useState } from "react";

// Where to go after signing in: ?next= only if it stays on this site. It's resolved the way the
// browser will resolve it, so tricks like "/\\evil.com" or "/%09/evil.com" (both read as
// "//evil.com") land on the home page instead.
const SAME_SITE = "http://same-site.invalid";
function nextPath(next: string | null): string {
  if (!next?.startsWith("/")) return "/";
  try {
    const url = new URL(next, SAME_SITE);
    return url.origin === SAME_SITE ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    }).catch(() => null);

    if (res?.ok) {
      window.location.href = nextPath(new URLSearchParams(window.location.search).get("next"));
      return;
    }
    setError(res ? (await res.json().catch(() => ({}))).error || "Login failed" : "Network error");
    setBusy(false);
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-3 rounded-2xl bg-bf-s1 p-6 sm:p-8">
        <div className="mb-3 flex flex-col gap-1">
          <span className="font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-gold">My apps</span>
          <h1 className="text-[28px] font-black leading-none tracking-tight [font-stretch:112%]">Welcome back</h1>
          <p className="mt-1 text-sm text-bf-muted">Private app — please sign in</p>
        </div>
        <input
          className="w-full rounded-lg border border-bf-line/60 bg-bf-bg px-4 py-3 outline-none placeholder:text-bf-muted focus:border-gold/60"
          placeholder="Username"
          autoComplete="username"
          autoFocus
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          className="w-full rounded-lg border border-bf-line/60 bg-bf-bg px-4 py-3 outline-none placeholder:text-bf-muted focus:border-gold/60"
          type="password"
          placeholder="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="text-sm text-bf-late">{error}</p>}
        <button
          disabled={busy || !username || !password}
          className="w-full rounded-2xl bg-gold py-3 font-black text-bf-ontag transition hover:brightness-110 disabled:opacity-50"
        >
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
