import { describe, expect, it } from "vitest";
import { exportName, marksMarkdown } from "./bookMarks";

describe("marks export", () => {
  const book = { title: "The Station Clock", author: "A. Writer", chapters: [{ title: "One" }, { title: "Two" }] };
  it("writes highlights with notes and bookmarks under their chapters", () => {
    const md = marksMarkdown(book, [
      { id: "b", kind: "bookmark", chapter: 0, sentence: 1, text: "First.", at: 1 },
      { id: "h", kind: "highlight", chapter: 0, sentence: 2, text: "Second.", note: "Mine.", at: 1 },
      { id: "h2", kind: "highlight", chapter: 5, sentence: 0, text: "Lost.", at: 1 },
    ]);
    expect(md).toBe("# The Station Clock\n*A. Writer*\n\n## One\n\n- Bookmark: First.\n\n> Second.\n\nMine.\n\n## Chapter 6\n\n> Lost.\n");
    expect(marksMarkdown(book, [])).toContain("No highlights or bookmarks yet.");
  });
  it("names the file after the book", () => {
    expect(exportName("The Station Clock: A Tale!")).toBe("The-Station-Clock-A-Tale-notes.md");
    expect(exportName("???")).toBe("book-notes.md");
  });
});
