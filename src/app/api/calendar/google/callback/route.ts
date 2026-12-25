import { timingSafeEqual } from "crypto";
import { flushUsage } from "@/lib/docStore";
import { CALLBACK_PATH, exchangeCode, listCalendars, STATE_COOKIE } from "@/lib/todos/googleCalendar";
import { readGoogleDoc, writeGoogleDoc } from "@/lib/todos/googleCalendarDoc";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

// GET /api/calendar/google/callback?code&state: where Google sends the browser back after the sign-in. Checks the
// state against the cookie, trades the code for a refresh token, ticks the calendars Google Calendar itself
// shows, and goes back to the planner. A failure says what went wrong in plain text, with a link back.

const clearCookie = `${STATE_COOKIE}=; Path=/api/calendar/google; Max-Age=0; HttpOnly; SameSite=Lax`;

function cookieState(req: Request): string | null {
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === STATE_COOKIE) return rest.join("=");
  }
  return null;
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const failed = (message: string, status = 400) =>
  new Response(`${message}\n\nGo back to the planner: /todos`, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Set-Cookie": clearCookie, "Cache-Control": "no-store" } });

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const expected = cookieState(req);
  if (url.searchParams.get("error")) return failed(`Google didn't connect (${url.searchParams.get("error")!.slice(0, 40)}).`);
  if (!code || !expected || !state || !same(state, expected)) return failed("The sign-in expired or didn't start here. Start again from Settings › Google Calendar.");
  try {
    const doc = await readGoogleDoc();
    if (!doc) return failed("Save the client ID and secret in Settings first.");
    const refreshToken = await exchangeCode(doc, code, url.origin + CALLBACK_PATH);
    const connected = { ...doc, refreshToken };
    const shown = await listCalendars(connected).catch(() => []);
    const calendars = shown.filter((c) => c.selected || c.primary).map((c) => c.id);
    await writeGoogleDoc({ ...connected, calendars });
    return new Response(null, { status: 303, headers: { Location: `${url.origin}/todos`, "Set-Cookie": clearCookie, "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[Google Calendar] Callback failed", err instanceof Error ? err.name : "unknown");
    return failed("Google didn't accept the sign-in. Check the client ID, secret and redirect address, then try again.", 502);
  } finally {
    await flushUsage(true);
  }
}
