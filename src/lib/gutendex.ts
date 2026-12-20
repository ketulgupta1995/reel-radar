// Gutendex (gutendex.com) replies, cut down to what Books lists (pure; used by /api/books/gutendex).

export type GutendexBook = { id: number; title: string; author: string };

type Raw = { id?: unknown; title?: unknown; authors?: { name?: unknown }[]; media_type?: unknown; formats?: Record<string, unknown> };

// "Austen, Jane" reads as "Jane Austen"; a name with more than one comma is left alone.
const readable = (name: string) => {
  const parts = name.split(", ");
  return parts.length === 2 ? `${parts[1]} ${parts[0]}` : name;
};

export function toBooks(results: Raw[]): GutendexBook[] {
  return results.flatMap((r) => {
    if (typeof r.id !== "number" || typeof r.title !== "string" || r.media_type !== "Text") return [];
    if (!Object.keys(r.formats ?? {}).some((f) => f.startsWith("application/epub"))) return [];
    const names = (r.authors ?? []).map((a) => (typeof a.name === "string" ? readable(a.name) : "")).filter(Boolean);
    return [{ id: r.id, title: r.title.replace(/\s*\r?\n\s*/g, ": "), author: names.join(", ") || "Unknown author" }];
  });
}
