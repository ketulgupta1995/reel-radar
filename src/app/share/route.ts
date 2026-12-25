import { NextRequest, NextResponse } from "next/server";

// Where the phone's Share menu posts (share_target in the manifest). The service worker normally answers this itself, on the
// device; this is for a phone where it isn't running yet. Text goes on to the planner as always. A file is dropped, never
// stored or logged, and Import asks for it to be picked there instead.
const FIELDS = ["shared_title", "shared_text", "shared_url"];
const go = (req: NextRequest, path: string) => NextResponse.redirect(new URL(path, req.nextUrl.origin), 303);

export async function POST(req: NextRequest) {
  const form = await req.formData().catch(() => null);
  if (!form || form.getAll("files").length) return go(req, "/money/import?shared=0");
  const q = new URLSearchParams();
  for (const f of FIELDS) {
    const v = form.get(f);
    if (typeof v === "string") q.set(f, v);
  }
  return go(req, `/todos?${q}`);
}

export const GET = (req: NextRequest) => go(req, "/");
