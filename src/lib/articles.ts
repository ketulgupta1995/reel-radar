"use client";

// Web articles in Books: fetched through api/books/article, the readable part found with Mozilla's
// Readability (the code behind Firefox's Reader View), and kept as a small EPUB, so an article is read
// aloud, read, stored online and counted exactly like a book. Its sourceId is "article:<address>", so
// the same link is added once.
import { AddResult, addBook } from "./books";
import { cleanArticleUrl } from "./articleUrl";

export type Article = { title: string; byline: string; site: string; paragraphs: string[]; url: string };

const BLOCKS = "p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, figcaption";
const tidy = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** The readable part of a page's HTML: its title, author, site and paragraphs of plain text. */
export async function readArticle(html: string, url: string): Promise<Article> {
  const page = new DOMParser().parseFromString(html, "text/html"); // inert: no scripts run, nothing loads
  const { Readability } = await import("@mozilla/readability");
  const found = new Readability(page).parse();
  if (!found?.content) throw new Error("Couldn't find an article on that page.");
  const body = new DOMParser().parseFromString(found.content, "text/html").body;
  let paragraphs = Array.from(body.querySelectorAll(BLOCKS))
    .filter((el) => !el.querySelector(BLOCKS)) // the innermost blocks, so text isn't counted twice
    .map((el) => tidy(el.textContent))
    .filter(Boolean);
  if (!paragraphs.length) paragraphs = tidy(found.textContent) ? [tidy(found.textContent)] : [];
  const site = tidy(found.siteName) || new URL(url).hostname.replace(/^www\./, "");
  const title = tidy(found.title) || site;
  const byline = tidy(found.byline);
  // The title is read first anyway (it heads the chapter), and the byline is the book's author.
  paragraphs = paragraphs.filter((p) => p !== title && p !== byline);
  if (!paragraphs.length) throw new Error("Couldn't find an article on that page.");
  return { title, byline, site, paragraphs, url };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** An article as a one-chapter EPUB (the same bytes for the same article, so it is the same book). */
export async function articleEpub(a: Article): Promise<ArrayBuffer> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const put = (name: string, content: string) => zip.file(name, content, { date: new Date(0), createFolders: false });
  put("mimetype", "application/epub+zip");
  put(
    "META-INF/container.xml",
    `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`
  );
  put(
    "OEBPS/content.opf",
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">${esc(a.url)}</dc:identifier><dc:title>${esc(a.title)}</dc:title><dc:creator>${esc(a.byline || a.site)}</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="text" href="article.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="text"/></spine></package>`
  );
  put(
    "OEBPS/article.xhtml",
    `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>${esc(a.title)}</title></head><body><h1>${esc(a.title)}</h1>${a.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}</body></html>`
  );
  const bytes = await zip.generateAsync({ type: "uint8array" });
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** Fetch a web article and add it to the library. Throws with a message to show. */
export async function addArticle(raw: string): Promise<AddResult> {
  const url = cleanArticleUrl(raw);
  if (!url) throw new Error("That isn't a web address. Paste a link that starts with https://.");
  let res: Response;
  try {
    res = await fetch(`/api/books/article?url=${encodeURIComponent(url)}`);
  } catch {
    throw new Error("Couldn't fetch the article. Check your connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as { html?: string; url?: string; error?: string };
  if (!res.ok || typeof body.html !== "string") throw new Error(body.error || `Couldn't fetch the article (${res.status}).`);
  const article = await readArticle(body.html, body.url ?? url);
  return addBook(await articleEpub(article), "article", `article:${url}`);
}
