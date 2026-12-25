import { flushUsage, readDoc, writeDoc } from "@/lib/docStore";
import { BOOK_FILE_ID, MAX_PARTS, PART_BYTES, partKey } from "@/lib/books/bookParts";

export const dynamic = "force-dynamic";
// A 1.5 MB piece can take a while to arrive on a slow phone connection.
export const maxDuration = 30;

// One piece of a book file stored online (see lib/books/bookParts.ts): the doc "bookfile-<id>-<n>" holding
// { data (base64), of (pieces in the whole file), at }. Pieces never change, so a device caches each for good.

type Stored = { data: string; of: number; at: number };
type Params = { params: Promise<{ id: string; part: string }> };

const noStore = { "Cache-Control": "no-store" };
const bad = (error: string, status = 400) => Response.json({ error }, { status, headers: noStore });
const whole = (v: string | null) => (v !== null && /^\d{1,3}$/.test(v) ? Number(v) : NaN);

async function target(params: Params["params"]) {
  const { id, part } = await params;
  const n = whole(part);
  return BOOK_FILE_ID.test(id) && n < MAX_PARTS ? { id, n } : null;
}

export async function GET(_req: Request, { params }: Params) {
  const t = await target(params);
  if (!t) return bad("Invalid book file");
  try {
    const doc = await readDoc(partKey(t.id, t.n));
    const stored = doc && "data" in doc ? (doc.data as Stored) : null;
    if (!stored || typeof stored.data !== "string") return bad("Not found", 404);
    return new Response(Buffer.from(stored.data, "base64"), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": "attachment",
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "X-Book-Parts": String(stored.of),
      },
    });
  } catch (err) {
    console.error("[Book files] Read failed", err instanceof Error ? err.name : "unknown");
    return bad("Failed to read the book", 500);
  } finally {
    await flushUsage();
  }
}

// PUT /api/books/files/<id>/<n>?of=<pieces> with the piece's bytes as the body.
export async function PUT(req: Request, { params }: Params) {
  const t = await target(params);
  const of = whole(new URL(req.url).searchParams.get("of"));
  if (!t || !(of >= 1 && of <= MAX_PARTS && t.n < of)) return bad("Invalid book file");
  if (Number(req.headers.get("content-length") || 0) > PART_BYTES) return bad("Too large", 413);
  const bytes = Buffer.from(await req.arrayBuffer().catch(() => new ArrayBuffer(0)));
  if (!bytes.length) return bad("Empty piece");
  if (bytes.length > PART_BYTES) return bad("Too large", 413);
  try {
    await writeDoc(partKey(t.id, t.n), { data: bytes.toString("base64"), of, at: Date.now() } satisfies Stored);
    return Response.json({ ok: true }, { headers: noStore });
  } catch (err) {
    console.error("[Book files] Write failed", err instanceof Error ? err.name : "unknown");
    return bad("Failed to save the book", 500);
  } finally {
    await flushUsage(true);
  }
}
