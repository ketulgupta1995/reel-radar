// Highlights, notes and bookmarks written out as Markdown, for saving or copying (pure).
import type { Mark } from "./booksDoc";

export function marksMarkdown(book: { title: string; author: string; chapters: { title: string }[] }, marks: Mark[]): string {
  const lines = [`# ${book.title}`, `*${book.author}*`, ""];
  let chapter = -1;
  for (const m of marks) {
    if (m.chapter !== chapter) {
      chapter = m.chapter;
      lines.push(`## ${book.chapters[chapter]?.title ?? `Chapter ${chapter + 1}`}`, "");
    }
    if (m.kind === "bookmark") lines.push(`- Bookmark: ${m.text}`);
    else {
      lines.push(`> ${m.text}`);
      if (m.note) lines.push("", m.note);
    }
    lines.push("");
  }
  if (!marks.length) lines.push("No highlights or bookmarks yet.", "");
  return lines.join("\n");
}

/** A file name for the export: the title in plain letters. */
export const exportName = (title: string) => `${title.replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/ /g, "-").slice(0, 60) || "book"}-notes.md`;
