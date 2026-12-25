"use client";

import { useCallback, useEffect, useState } from "react";
import { CALLBACK_PATH } from "@/lib/todos/googleCalendar";
import { tagLabel, useTags } from "@/lib/todos/plannerSettings";
import { CalendarSync, clearCalendarCache } from "./CalendarLink";

// Settings › Google Calendar, the sign-in: paste the OAuth client's ID and secret (kept encrypted on the server),
// then Connect Google. Once connected, tick the calendars to show; shared ones (a work calendar shared with this
// account) are listed too, and give each ticked one a tag that its events' tasks get. Nothing is written back to Google.

const PANEL = "rounded-[16px] bg-bf-s1 p-3.5";
const FIELD = "min-w-0 flex-1 rounded-lg bg-bf-s2 px-2.5 py-1.5 text-sm font-semibold text-bf-ink placeholder:font-normal placeholder:text-bf-muted focus:outline-none focus:ring-2 focus:ring-bf-ink";
const PRIMARY = "shrink-0 rounded-[10px] bg-bf-ink px-3.5 py-2 text-xs font-black uppercase text-bf-bg disabled:opacity-40";
const SECONDARY = "shrink-0 rounded-[10px] bg-bf-s2 px-3 py-2 text-xs font-black uppercase disabled:opacity-40";
const NOTE = "mt-2.5 font-bfm text-[11px] text-bf-muted";

type Status = { keys: boolean; clientId?: string; connected: boolean; calendars?: { id: string; name: string; on: boolean; tag?: string }[]; error?: string };

export function GoogleConnect() {
  const [status, setStatus] = useState<Status | null>(null);
  const [clientId, setClientId] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [redirect, setRedirect] = useState(CALLBACK_PATH);
  const tags = useTags();

  const load = useCallback(() => {
    fetch("/api/calendar/google")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: Status) => setStatus(body))
      .catch(() => {
        setStatus({ keys: false, connected: false });
        setMessage("Couldn't reach the server.");
      });
  }, []);

  useEffect(() => {
    setRedirect(window.location.origin + CALLBACK_PATH);
    load();
  }, [load]);

  const send = async (method: string, path: string, body?: unknown) => {
    setBusy(true);
    setMessage(null);
    const res = await fetch(path, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) return true;
    const reply = await res?.json().catch(() => null);
    setMessage(reply?.error ?? "Couldn't reach the server.");
    return false;
  };

  const saveKeys = async () => {
    if (await send("PUT", "/api/calendar/google", { clientId, clientSecret: secret })) {
      setClientId("");
      setSecret("");
      setMessage("Saved. Now connect Google.");
      load();
    }
  };

  const disconnect = async (keys: boolean) => {
    if (await send("DELETE", `/api/calendar/google${keys ? "?keys=1" : ""}`)) {
      clearCalendarCache();
      setMessage(keys ? "Keys removed." : "Disconnected.");
      load();
    }
  };

  const toggle = async (id: string) => {
    if (!status?.calendars) return;
    const calendars = status.calendars.map((c) => (c.id === id ? { ...c, on: !c.on } : c));
    setStatus({ ...status, calendars });
    if (await send("PATCH", "/api/calendar/google", { calendars: calendars.filter((c) => c.on).map((c) => c.id) })) clearCalendarCache();
    else setStatus(status);
  };

  // The tag new tasks from this calendar get; tasks already made keep theirs.
  const setTag = async (id: string, tag: string) => {
    if (!status?.calendars) return;
    const calendars = status.calendars.map((c) => (c.id === id ? { ...c, tag: tag || undefined } : c));
    setStatus({ ...status, calendars });
    if (await send("PATCH", "/api/calendar/google", { tags: { [id]: tag || null } })) clearCalendarCache();
    else setStatus(status);
  };

  return (
    <section aria-label="Connect Google" className={PANEL}>
      <p className="font-bfm text-[12px] font-bold">Sign in with Google</p>
      {status === null ? (
        <p className={NOTE}>Checking…</p>
      ) : !status.keys ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (clientId.trim() && secret.trim()) saveKeys();
          }}
          className="mt-2 flex flex-col gap-2"
        >
          <label htmlFor="google-client-id" className="font-bfm text-[11px] font-bold">
            Client ID
          </label>
          <input id="google-client-id" value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="….apps.googleusercontent.com" autoComplete="off" className={FIELD} />
          <label htmlFor="google-client-secret" className="font-bfm text-[11px] font-bold">
            Client secret
          </label>
          <div className="flex gap-2">
            <input id="google-client-secret" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" className={FIELD} />
            <button type="submit" disabled={busy || !clientId.trim() || !secret.trim()} className={PRIMARY}>
              Save keys
            </button>
          </div>
          <p className={NOTE}>
            In Google Cloud Console: turn on the Google Calendar API, set up the consent screen (External, scope calendar.readonly, then Publish app so the sign-in doesn&apos;t expire after 7 days), and create an OAuth client ID of type Web application with this redirect address:
          </p>
          <code className="break-all rounded-lg bg-bf-s2 px-2 py-1 font-bfm text-[11px]">{redirect}</code>
        </form>
      ) : !status.connected ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <a href="/api/calendar/google/connect" className={PRIMARY}>
            Connect Google
          </a>
          <button onClick={() => disconnect(true)} disabled={busy} className={`${SECONDARY} text-bf-late`}>
            Remove keys
          </button>
          <p className={`${NOTE} w-full`}>Keys saved for {status.clientId?.split("-")[0]}…. Google may warn that the app isn&apos;t verified: choose Advanced, then Continue.</p>
        </div>
      ) : (
        <div className="mt-2 flex flex-col gap-2">
          {status.error ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bfm text-[11px] font-bold text-bf-late">{status.error}</p>
              <a href="/api/calendar/google/connect" className={PRIMARY}>
                Connect again
              </a>
            </div>
          ) : (
            <fieldset>
              <legend className="font-bfm text-[11px] text-bf-muted">Calendars on the timeline, and the tag their tasks get</legend>
              <ul className="mt-1 flex flex-col gap-1">
                {(status.calendars ?? []).map((c) => (
                  <li key={c.id} className="flex items-center gap-2">
                    <label className="flex min-w-0 flex-1 items-center gap-2 font-bfm text-[12px] font-semibold">
                      <input type="checkbox" checked={c.on} disabled={busy} onChange={() => toggle(c.id)} />
                      <span className="truncate">{c.name}</span>
                    </label>
                    {c.on && (
                      <select aria-label={`Tag for ${c.name}`} value={c.tag ?? ""} disabled={busy} onChange={(e) => setTag(c.id, e.target.value)} className="shrink-0 rounded-lg bg-bf-s2 px-2 py-1 font-bfm text-[11px] font-bold text-bf-ink focus:outline-none focus:ring-2 focus:ring-bf-ink">
                        <option value="">No tag</option>
                        {tags.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                        {c.tag && !tags.some((t) => t.id === c.tag) && <option value={c.tag}>{tagLabel(c.tag)}</option>}
                      </select>
                    )}
                  </li>
                ))}
              </ul>
            </fieldset>
          )}
          {!status.error && <CalendarSync />}
          <div className="flex gap-2">
            <button onClick={() => disconnect(false)} disabled={busy} className={`${SECONDARY} text-bf-late`}>
              Disconnect
            </button>
            <button onClick={() => disconnect(true)} disabled={busy} className={`${SECONDARY} text-bf-muted`}>
              Disconnect and remove keys
            </button>
          </div>
        </div>
      )}
      {message && (
        <p role="status" className="mt-2 font-bfm text-[11px] font-bold">
          {message}
        </p>
      )}
    </section>
  );
}
