import { deleteDocs, flushUsage } from "@/lib/docStore";
import { BOOK_FILE_ID, MAX_PARTS, partKey } from "@/lib/books/bookParts";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

// DELETE /api/books/files/<id>: remove every stored piece of a book's file, in one query (one write).
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!BOOK_FILE_ID.test(id)) return Response.json({ error: "Invalid book file" }, { status: 400, headers: { "Cache-Control": "no-store" } });
  try {
    await deleteDocs(Array.from({ length: MAX_PARTS }, (_, n) => partKey(id, n)));
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[Book files] Delete failed", err instanceof Error ? err.name : "unknown");
    return Response.json({ error: "Failed to delete the book" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  } finally {
    await flushUsage(true);
  }
}
