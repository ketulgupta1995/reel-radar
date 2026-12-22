// Opens an EPUB's zip and package file (pure apart from DOMParser; no "use client"). Shared by the reader
// (epub.ts) and the old numbering (epubOld.ts). jszip is imported on demand so it only loads on Books pages.

export class EpubError extends Error {
  constructor(
    public code: "invalid" | "drm",
    message: string
  ) {
    super(message);
  }
}

// Font obfuscation is not copy protection; any other encryption is.
const FONT_ALGORITHMS = ["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"];
const MAX_FILES = 2000;

export const xml = (text: string, type: DOMParserSupportedType = "application/xml") => new DOMParser().parseFromString(text, type);
export const tags = (root: Document | Element, name: string) => Array.from(root.getElementsByTagNameNS("*", name));
export const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s; // a stray % in a link
  }
};

// "OEBPS/content.opf" + "text/ch1.xhtml#a" -> "OEBPS/text/ch1.xhtml"
export function resolve(from: string, href: string): string {
  const parts = from.split("/").slice(0, -1);
  for (const part of decode(href.split("#")[0]).split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

/** Where a link in `from` leads: the file, and the id in it ("" for the file's start). */
export function linkTarget(from: string, href: string): { path: string; id: string } {
  const [file, id = ""] = href.split("#");
  return { path: file ? resolve(from, file) : from, id: decode(id) };
}

/** A content file as a document, read as HTML when it isn't well-formed XHTML. */
export function parseHtml(html: string): Document {
  const doc = xml(html, "application/xhtml+xml");
  return doc.getElementsByTagName("parsererror").length ? xml(html, "text/html") : doc;
}

export type EpubPackage = {
  opf: Document;
  opfPath: string;
  spine: string[]; // the content files' paths, in reading order
  read: (path: string) => Promise<string> | undefined;
};

/** Throws EpubError for a copy-protected or invalid file. */
export async function openPackage(bytes: ArrayBuffer | Uint8Array): Promise<EpubPackage> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(bytes).catch(() => {
    throw new EpubError("invalid", "That file isn't a valid EPUB.");
  });
  const read = (path: string) => zip.file(path)?.async("string");

  const encryption = await read("META-INF/encryption.xml");
  const protectedBy = encryption && tags(xml(encryption), "EncryptionMethod").some((m) => !FONT_ALGORITHMS.includes(m.getAttribute("Algorithm") ?? ""));
  if (protectedBy || zip.file("META-INF/rights.xml")) {
    throw new EpubError("drm", "This book has copy protection (DRM), so it can't be read aloud. Use a DRM-free copy.");
  }

  const container = await read("META-INF/container.xml");
  const opfPath = container && tags(xml(container), "rootfile")[0]?.getAttribute("full-path");
  const opfText = opfPath ? await read(opfPath) : undefined;
  if (!opfPath || !opfText) throw new EpubError("invalid", "That file isn't a valid EPUB.");

  const opf = xml(opfText);
  const hrefs = new Map(tags(opf, "item").map((i) => [i.getAttribute("id"), i.getAttribute("href")]));
  const spine = tags(opf, "itemref")
    .map((r) => hrefs.get(r.getAttribute("idref")))
    .filter((h): h is string => !!h)
    .slice(0, MAX_FILES)
    .map((h) => resolve(opfPath, h));
  return { opf, opfPath, spine, read };
}
