import { useEffect, useRef } from "react";

const NAMED = 20; // up to this many chapters, the names sit beside their blocks; more, and they scroll on their own

/**
 * The book as a strip of blocks, one per chapter, taller for a longer one and filled in gold as far as you
 * are. On a phone the strip alone (a picture: chapters are picked in ⋯); on a laptop, with the chapters'
 * names, which go to them. A long book keeps the whole strip in view while its names scroll.
 */
export function ChapterRail({ chapters, chapter, done, named, onChapter }: { chapters: { title: string; size: number }[]; chapter: number; done: number; named: boolean; onChapter: (i: number) => void }) {
  const here = useRef<HTMLButtonElement>(null);
  // Bring your chapter into the list's view, without moving the page.
  useEffect(() => {
    const list = here.current?.closest<HTMLElement>("[data-names]");
    if (list && here.current) list.scrollTop = here.current.offsetTop - list.clientHeight / 2;
  }, [chapter, named]);
  const block = (i: number) => (
    <span
      aria-hidden
      className="block w-3.5 shrink-0 overflow-hidden rounded-[3px] bg-bf-line/70"
      data-read={i < chapter ? 100 : i === chapter ? done : 0}
    >
      <span className="block w-full bg-gold" style={{ height: `${i < chapter ? 100 : i === chapter ? done : 0}%` }} />
    </span>
  );
  const grow = (size: number) => ({ flexGrow: Math.max(1, size) });
  const strip = (
    <div aria-hidden data-strip className={`flex h-full w-3.5 shrink-0 flex-col ${chapters.length > 40 ? "gap-px" : "gap-[3px]"}`}>
      {chapters.map((c, i) => (
        <div key={i} className="flex min-h-0 basis-0" style={grow(c.size)}>
          {block(i)}
        </div>
      ))}
    </div>
  );
  if (!named) return strip;
  const together = chapters.length <= NAMED;
  return (
    <nav aria-label="Chapters" className="flex h-full gap-4">
      {!together && strip}
      <ol data-names className={`relative min-w-0 flex-1 overflow-y-auto [scrollbar-width:thin] ${together ? "flex flex-col gap-[3px]" : ""}`}>
        {chapters.map((c, i) => (
          <li key={i} className={together ? "flex min-h-[30px] basis-0 gap-4" : ""} style={together ? grow(c.size) : undefined}>
            {together && block(i)}
            <button
              ref={i === chapter ? here : undefined}
              onClick={() => onChapter(i)}
              aria-label={`Go to ${c.title}`}
              aria-current={i === chapter ? "true" : undefined}
              className={`min-w-0 flex-1 text-left text-sm leading-tight transition hover:text-gold ${together ? "" : "min-h-9 w-full py-1.5"} ${i === chapter ? "font-extrabold text-bf-ink" : "font-semibold text-bf-ink/65"}`}
            >
              <span className="line-clamp-2">{c.title}</span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
