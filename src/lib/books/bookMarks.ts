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

/** Every book's highlights (and notes) as one Markdown file, a section per book. */
export function highlightsMarkdown(books: { title: string; author: string; marks: Mark[] }[]): string {
  const lines = ["# Highlights", ""];
  for (const b of books) {
    if (!b.marks.length) continue;
    lines.push(`## ${b.title}`, `*${b.author}*`, "");
    for (const m of b.marks) {
      lines.push(`> ${m.text}`);
      if (m.note) lines.push("", m.note);
      lines.push("");
    }
  }
  if (lines.length === 2) lines.push("No highlights yet.", "");
  return lines.join("\n");
}
