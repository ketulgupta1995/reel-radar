// An EPUB's own contents list: the EPUB 3 nav document, else the EPUB 2 NCX (pure; no "use client").
import { EpubPackage, clean, linkTarget, parseHtml, resolve, tags, xml } from "./epubFile";

export type ContentsEntry = { title: string; path: string; id: string };
type Node = { title: string; href: string; children: Node[] };

const child = (el: Element, name: string) => Array.from(el.children).filter((c) => c.localName === name);

function navNodes(list: Element): Node[] {
  return child(list, "li").map((li) => {
    const inner = tags(li, "ol")[0];
    const label = [...tags(li, "a"), ...tags(li, "span")].find((el) => !inner?.contains(el));
    return { title: clean(label?.textContent), href: label?.getAttribute("href") ?? "", children: inner ? navNodes(inner) : [] };
  });
}

const ncxNodes = (el: Element): Node[] =>
  child(el, "navPoint").map((p) => ({
    title: clean(child(p, "navLabel")[0]?.textContent),
    href: child(p, "content")[0]?.getAttribute("src") ?? "",
    children: ncxNodes(p),
  }));

async function nodesOf({ opf, opfPath, read }: EpubPackage): Promise<{ from: string; nodes: Node[] } | null> {
  const items = tags(opf, "item");
  const nav = items.find((i) => (i.getAttribute("properties") ?? "").split(/\s+/).includes("nav"))?.getAttribute("href");
  if (nav) {
    const from = resolve(opfPath, nav);
    const html = await read(from);
    const navs = html ? tags(parseHtml(html), "nav") : [];
    const toc = navs.find((n) => /(?:^|\s)toc(?:\s|$)/.test(n.getAttribute("epub:type") ?? "") || n.getAttribute("role") === "doc-toc") ?? navs[0];
    const list = toc && tags(toc, "ol")[0];
    const nodes = list ? navNodes(list) : [];
    if (nodes.length) return { from, nodes };
  }
  const tocId = tags(opf, "spine")[0]?.getAttribute("toc");
  const ncx = (items.find((i) => i.getAttribute("id") === tocId) ?? items.find((i) => i.getAttribute("media-type") === "application/x-dtbncx+xml"))?.getAttribute("href");
  const from = ncx && resolve(opfPath, ncx);
  const text = from && (await read(from));
  const map = text ? tags(xml(text), "navMap")[0] : undefined;
  return from && map ? { from, nodes: ncxNodes(map) } : null;
}

// A nested entry is a chapter when it opens a file of its own ("Part One" listing its chapters) or is named
// like one. Otherwise it is a section within a chapter, and is left out.
const CHAPTERISH = /^(?:chapter|letter|act|scene|canto|stave|book|part|prologue|epilogue)\b|^[IVXLC]+\.?$/i;

/** The places the contents list names as chapters, in its order; [] when there is no usable list. */
export async function contentsOf(pkg: EpubPackage): Promise<ContentsEntry[]> {
  const found = await nodesOf(pkg);
  const out: ContentsEntry[] = [];
  const opened = new Set<string>();
  const add = (nodes: Node[], nested: boolean) => {
    for (const { title, href, children } of nodes) {
      if (title && href) {
        const to = linkTarget(found!.from, href);
        if (pkg.spine.includes(to.path) && (!nested || !opened.has(to.path) || CHAPTERISH.test(title))) {
          opened.add(to.path);
          out.push({ title, ...to });
        }
      }
      add(children, true);
    }
  };
  if (found) add(found.nodes, false);
  return out;
}
