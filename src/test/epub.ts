import JSZip from "jszip";

// Builds a small fake EPUB for tests. `chapters` are [title, paragraphs] pairs, one XHTML file each.
type Options = {
  title?: string;
  author?: string;
  chapters?: [string, string[]][];
  encryption?: string; // contents of META-INF/encryption.xml
  rights?: boolean; // adds META-INF/rights.xml
  noContainer?: boolean;
  extra?: Record<string, string | Uint8Array>;
  bodies?: string[]; // the markup inside each file's <body>, instead of `chapters`
  nav?: string; // the <ol> of an EPUB 3 contents list (hrefs like "text/ch0.xhtml#id")
  ncx?: string; // the <navPoint>s of an EPUB 2 one
  cover?: { bytes: Uint8Array; type?: string; epub2?: boolean }; // a cover image, marked the EPUB 3 way unless epub2
};

const DEFAULT_CHAPTERS: [string, string[]][] = [
  ["Chapter One", ["Mr. Rao kept the clock fast. Nobody argued."]],
  ["Chapter Two", ["The rain began at the far end.", "She closed her book."]],
];

export async function makeEpub(options: Options = {}): Promise<Uint8Array> {
  const { title = "The Station Clock", author = "A. Writer", bodies } = options;
  const chapters = bodies ? bodies.map((): [string, string[]] => ["", []]) : (options.chapters ?? DEFAULT_CHAPTERS);
  const zip = new JSZip();
  // A fixed date and no folder entries (JSZip stamps those with the current time), so the same options
  // always give the same bytes. Uploading "the same file" twice depends on that.
  const put = (name: string, content: string | Uint8Array) => zip.file(name, content, { date: new Date(0), createFolders: false });
  put("mimetype", "application/epub+zip");
  if (!options.noContainer) {
    put(
      "META-INF/container.xml",
      `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`
    );
  }
  if (options.encryption) put("META-INF/encryption.xml", options.encryption);
  if (options.rights) put("META-INF/rights.xml", "<rights/>");

  const cover = options.cover;
  if (cover) zip.file("OEBPS/images/cover.img", cover.bytes, { date: new Date(0), createFolders: false });
  const coverItem = cover ? `<item id="cov" href="images/cover.img" media-type="${cover.type ?? "image/jpeg"}"${cover.epub2 ? "" : ' properties="cover-image"'}/>` : "";
  const coverMeta = cover?.epub2 ? `<meta name="cover" content="cov"/>` : "";
  const lists =
    (options.nav ? `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>` : "") + (options.ncx ? `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>` : "");
  if (options.nav) put("OEBPS/nav.xhtml", `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="landmarks"><ol><li><a href="text/ch0.xhtml">Start</a></li></ol></nav><nav epub:type="toc"><ol>${options.nav}</ol></nav></body></html>`);
  if (options.ncx) put("OEBPS/toc.ncx", `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap>${options.ncx}</navMap></ncx>`);
  const items = coverItem + lists + chapters.map((_, i) => `<item id="c${i}" href="text/ch${i}.xhtml" media-type="application/xhtml+xml"/>`).join("");
  const refs = chapters.map((_, i) => `<itemref idref="c${i}"/>`).join("");
  put(
    "OEBPS/content.opf",
    `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator>${coverMeta}</metadata><manifest>${items}<item id="css" href="style.css" media-type="text/css"/></manifest><spine${options.ncx ? ' toc="ncx"' : ""}>${refs}<itemref idref="missing"/></spine></package>`
  );
  chapters.forEach(([heading, paragraphs], i) => {
    const body = bodies?.[i] ?? (heading ? `<h2>${heading}</h2>` : "") + paragraphs.map((p) => `<p>${p}</p>`).join("");
    put(
      `OEBPS/text/ch${i}.xhtml`,
      `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>x</title><style>p{}</style></head><body>${body}<script>var a = 1.</script></body></html>`
    );
  });
  for (const [name, content] of Object.entries(options.extra ?? {})) put(name, content);
  return zip.generateAsync({ type: "uint8array" });
}

export async function epubFile(options?: Options, name = "book.epub"): Promise<File> {
  return new File([(await makeEpub(options)) as BlobPart], name, { type: "application/epub+zip" });
}
