// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mark } from "@/lib/books/booksDoc";
import { ChapterRail } from "./ChapterRail";
import { MarginMarks, stackNotes } from "./MarginMarks";

const book = (n: number) => Array.from({ length: n }, (_, i) => ({ title: `Part ${i + 1}`, size: (i + 1) * 10 }));
const read = (root: Element) => [...root.querySelectorAll("[data-read]")].map((b) => Number(b.getAttribute("data-read")));

describe("ChapterRail", () => {
  it("is a picture on a phone: a block per chapter, filled as far as you are", () => {
    const { container } = render(<ChapterRail chapters={book(4)} chapter={2} done={40} named={false} onChapter={() => {}} />);
    expect(read(container)).toEqual([100, 100, 40, 0]);
    expect(screen.queryByRole("button")).toBeNull();
    const heights = [...container.querySelectorAll<HTMLElement>("[data-strip] > div")].map((d) => d.style.flexGrow);
    expect(heights).toEqual(["10", "20", "30", "40"]);
  });

  it("puts each name beside its block in a short book", () => {
    const onChapter = vi.fn();
    const { container } = render(<ChapterRail chapters={book(4)} chapter={1} done={0} named onChapter={onChapter} />);
    expect(container.querySelector("[data-strip]")).toBeNull();
    expect(read(container)).toEqual([100, 0, 0, 0]);
    expect(screen.getByRole("button", { name: "Go to Part 2" }).getAttribute("aria-current")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Go to Part 4" }));
    expect(onChapter).toHaveBeenCalledWith(3);
  });

  it("keeps the whole strip beside a scrolling list in a long book", () => {
    const { container } = render(<ChapterRail chapters={book(60)} chapter={30} done={50} named onChapter={() => {}} />);
    expect(container.querySelectorAll("[data-strip] [data-read]")).toHaveLength(60);
    expect(container.querySelectorAll("[data-names] [data-read]")).toHaveLength(0);
    expect(screen.getAllByRole("button")).toHaveLength(60);
  });
});

describe("marks in the margin", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("puts a note beside its sentence, or under the one before when they would overlap", () => {
    expect(stackNotes([{ at: 10, height: 50 }, { at: 30, height: 40 }, { at: 400, height: 40 }])).toEqual([10, 74, 400]);
    expect(stackNotes([])).toEqual([]);
  });

  it("measures the sentences, and again when the text changes size", () => {
    let resized = () => {};
    const disconnect = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(fn: () => void) {
          resized = fn;
        }
        observe() {}
        disconnect = disconnect;
      }
    );
    let y = 120;
    const text = document.createElement("div");
    text.innerHTML = '<span data-i="3"></span>';
    (text.firstChild as HTMLElement).getBoundingClientRect = () => ({ top: y }) as DOMRect;
    const mark: Mark = { id: "highlight:0:3", kind: "highlight", chapter: 0, sentence: 3, text: "A line.", at: Date.now() };
    const view = render(<MarginMarks marks={[mark]} text={{ current: text }} onPick={() => {}} />);
    const note = screen.getByRole("button", { name: "Highlight, on: A line." });
    expect(note.style.top).toBe("120px");
    y = 300;
    act(() => resized());
    expect(note.style.top).toBe("300px");
    view.unmount();
    expect(disconnect).toHaveBeenCalled();
  });
});
