import { flushUsage } from "@/lib/docStore";
import { clientIdOk, GoogleAuthError, listCalendars, revoke } from "@/lib/todos/googleCalendar";
import { deleteGoogleDoc, readGoogleDoc, writeGoogleDoc } from "@/lib/todos/googleCalendarDoc";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

// Settings › Google Calendar, the OAuth side. GET: whether the client keys are saved, whether Google is
// connected, and (when it is) every calendar the account can see with the ticked ones marked. PUT { clientId,
// clientSecret }: save the keys (a new pair drops the old connection). PATCH { calendars } ticks calendars, and/or
// { tags: { calendarId: tagId | null } } sets or clears the planner tag a calendar's events get as tasks.
// DELETE: disconnect (?keys=1 also forgets the keys). The secret and the refresh token never leave the server.

const noStore = { "Cache-Control": "no-store" };
const MAX_SECRET = 200;
const MAX_CALENDARS = 50;
const MAX_TAG = 64; // a tag id: a built-in name or a UUID
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });

export async function GET() {
  try {
    const doc = await readGoogleDoc();
    if (!doc) return json({ keys: false, connected: false });
    const base = { keys: true, clientId: doc.clientId, connected: Boolean(doc.refreshToken) };
    if (!doc.refreshToken) return json(base);
    try {
      const ticked = new Set(doc.calendars ?? []);
      const calendars = (await listCalendars(doc)).map((c) => ({ id: c.id, name: c.name, on: ticked.has(c.id), ...(doc.tags?.[c.id] ? { tag: doc.tags[c.id] } : {}) }));
      return json({ ...base, calendars });
    } catch (err) {
      if (err instanceof GoogleAuthError) return json({ ...base, error: "Google ended the connection. Connect again." });
      console.error("[Google Calendar] List failed", err instanceof Error ? err.name : "unknown");
      return json({ ...base, error: "Couldn't reach Google." });
    }
  } catch (err) {
    console.error("[Google Calendar] Read failed", err instanceof Error ? err.name : "unknown");
    return json({ error: "Couldn't read the settings" }, 500);
  } finally {
    await flushUsage();
  }
}

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => null)) as { clientId?: unknown; clientSecret?: unknown } | null;
  const clientId = typeof body?.clientId === "string" ? body.clientId.trim() : "";
  const clientSecret = typeof body?.clientSecret === "string" ? body.clientSecret.trim() : "";
  if (!clientIdOk(clientId)) return json({ error: "That isn't a Google OAuth client ID (it ends in .apps.googleusercontent.com)" }, 400);
  if (!clientSecret || clientSecret.length > MAX_SECRET || /\s/.test(clientSecret)) return json({ error: "That isn't a client secret" }, 400);
  try {
    const old = await readGoogleDoc();
    if (old?.refreshToken) await revoke(old.refreshToken);
    await writeGoogleDoc({ clientId, clientSecret });
    return json({ ok: true });
  } catch (err) {
    console.error("[Google Calendar] Save failed", err instanceof Error ? err.name : "unknown");
    return json({ error: "Couldn't save the keys" }, 500);
  } finally {
    await flushUsage(true);
  }
}

export async function PATCH(req: Request) {
  const body = (await req.json().catch(() => null)) as { calendars?: unknown; tags?: unknown } | null;
  const idOk = (c: unknown): c is string => typeof c === "string" && c.length > 0 && c.length <= 300;
  const list = body?.calendars === undefined ? undefined : Array.isArray(body.calendars) ? body.calendars : null;
  if (list === null || (list && (list.length > MAX_CALENDARS || !list.every(idOk)))) return json({ error: "Bad calendar list" }, 400);
  const tagEdits = body?.tags === undefined ? undefined : body.tags && typeof body.tags === "object" && !Array.isArray(body.tags) ? Object.entries(body.tags as Record<string, unknown>) : null;
  if (tagEdits === null || (tagEdits && (tagEdits.length > MAX_CALENDARS || !tagEdits.every(([id, t]) => idOk(id) && (t === null || (typeof t === "string" && t.length > 0 && t.length <= MAX_TAG))))))
    return json({ error: "Bad calendar tags" }, 400);
  if (!list && !tagEdits) return json({ error: "Nothing to change" }, 400);
  try {
    const doc = await readGoogleDoc();
    if (!doc?.refreshToken) return json({ error: "Google isn't connected" }, 409);
    const tags = { ...doc.tags };
    for (const [id, t] of tagEdits ?? []) {
      if (typeof t === "string") tags[id] = t;
      else delete tags[id];
    }
    if (Object.keys(tags).length > MAX_CALENDARS) return json({ error: "Bad calendar tags" }, 400);
    const { tags: _old, ...rest } = doc;
    await writeGoogleDoc({ ...rest, ...(list ? { calendars: [...new Set(list as string[])] } : {}), ...(Object.keys(tags).length ? { tags } : {}) });
    return json({ ok: true });
  } catch (err) {
    console.error("[Google Calendar] Save failed", err instanceof Error ? err.name : "unknown");
    return json({ error: "Couldn't save the calendars" }, 500);
  } finally {
    await flushUsage(true);
  }
}

export async function DELETE(req: Request) {
  const keys = new URL(req.url).searchParams.get("keys") === "1";
  try {
    const doc = await readGoogleDoc();
    if (doc?.refreshToken) await revoke(doc.refreshToken);
    if (keys) await deleteGoogleDoc();
    else if (doc) await writeGoogleDoc({ clientId: doc.clientId, clientSecret: doc.clientSecret });
    return json({ ok: true });
  } catch (err) {
    console.error("[Google Calendar] Delete failed", err instanceof Error ? err.name : "unknown");
    return json({ error: "Couldn't disconnect" }, 500);
  } finally {
    await flushUsage(true);
  }
}
