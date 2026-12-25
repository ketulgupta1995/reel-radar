import { flushUsage } from "@/lib/docStore";
import { applyAct, parseAct } from "@/lib/todos/reminderActs";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

const noStore = { "Cache-Control": "no-store" };

// POST /api/push/act { act, date, id, start?, habit?, timeZone }: a button tapped on a notification. Behind the login
// like the rest: the service worker's request carries the session cookie. 404 when the task has changed since.
export async function POST(req: Request) {
  const act = parseAct(await req.json().catch(() => null));
  if (!act) return Response.json({ error: "Invalid request" }, { status: 400, headers: noStore });
  try {
    if (!(await applyAct(act))) return Response.json({ error: "It has changed" }, { status: 404, headers: noStore });
    return Response.json({ ok: true }, { headers: noStore });
  } catch (err) {
    console.error("[Push API] A notification's button failed", err);
    return Response.json({ error: "Failed to save" }, { status: 500, headers: noStore });
  } finally {
    await flushUsage(true); // taps are rare; save the counts with them
  }
}
