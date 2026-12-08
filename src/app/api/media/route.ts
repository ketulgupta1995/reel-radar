import { deleteDocs, flushUsage, listMedia } from "@/lib/docStore";
import { MEDIA_ID } from "@/lib/media";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

// GET /api/media: every stored attachment's id, type and size, for Stats → App. One read, and the files
// themselves never leave the database. DELETE /api/media with { ids: [...] }: delete several for good,
// in one write.

const noStore = { "Cache-Control": "no-store" };
export const MAX_DELETE = 500;

export async function GET() {
  try {
    return Response.json({ files: await listMedia() }, { headers: noStore });
  } catch (err) {
    console.error("[Media API] Listing failed", err);
    return Response.json({ error: "Failed to list media" }, { status: 500, headers: noStore });
  } finally {
    await flushUsage();
  }
}

export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  const ids: unknown = body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_DELETE || !ids.every((id) => typeof id === "string" && MEDIA_ID.test(id))) {
    return Response.json({ error: `Send { ids } with 1 to ${MAX_DELETE} media ids` }, { status: 400, headers: noStore });
  }
  try {
    const unique = [...new Set(ids as string[])];
    await deleteDocs(unique.map((id) => `media-${id}`));
    return Response.json({ deleted: unique.length }, { headers: noStore });
  } catch (err) {
    console.error("[Media API] Bulk delete failed", err);
    return Response.json({ error: "Failed to delete media" }, { status: 500, headers: noStore });
  } finally {
    await flushUsage(true);
  }
}
