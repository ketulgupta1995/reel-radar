import { randomBytes } from "crypto";
import { flushUsage } from "@/lib/docStore";
import { authUrl, CALLBACK_PATH, STATE_COOKIE } from "@/lib/todos/googleCalendar";
import { readGoogleDoc } from "@/lib/todos/googleCalendarDoc";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

// GET /api/calendar/google/connect: send the browser to Google's sign-in. A random state goes in a short-lived
// cookie and in the address; the callback accepts only the pair, so no other site can finish a sign-in for you.
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  try {
    const doc = await readGoogleDoc();
    if (!doc) return Response.redirect(`${origin}/todos`, 303);
    const state = randomBytes(16).toString("hex");
    const secure = origin.startsWith("https:") ? "; Secure" : "";
    return new Response(null, {
      status: 303,
      headers: {
        Location: authUrl(doc.clientId, origin + CALLBACK_PATH, state),
        "Set-Cookie": `${STATE_COOKIE}=${state}; Path=/api/calendar/google; Max-Age=600; HttpOnly; SameSite=Lax${secure}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[Google Calendar] Connect failed", err instanceof Error ? err.name : "unknown");
    return new Response("Couldn't start the Google sign-in.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  } finally {
    await flushUsage();
  }
}
