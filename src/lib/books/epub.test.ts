// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { makeEpub } from "@/test/epub";
import { EpubError, epubPictures, parseEpub } from "./epub";

const failure = (p: Promise<unknown>) => p.then(() => null, (e: EpubError) => e);

describe("parseEpub", () => {
  it("reads the title, author and chapters in reading order, split into sentences", async () => {
    const book = await parseEpub(await makeEpub());
    expect(book.title).toBe("The Station Clock");
    expect(book.author).toBe("A. Writer");
    expect(book.chapters.map((c) => c.title)).toEqual(["Chapter One", "Chapter Two"]);
    expect(book.chapters[0].sentences).toEqual(["Chapter One", "Mr. Rao kept the clock fast.", "Nobody argued."]);
    expect(book.chapters[1].sentences).toEqual(["Chapter Two", "The rain began at the far end.", "She closed her book."]);
  });

  it("skips scripts, styles and spine entries that point nowhere, and names untitled sections", async () => {
    const book = await parseEpub(await makeEpub({ chapters: [["", ["Plain text only."]]] }));
    expect(book.chapters).toHaveLength(1);
    expect(book.chapters[0]).toEqual({ title: "Section 1", sentences: ["Plain text only."], paragraphs: [0], headings: [] });
  });

  it("falls back to placeholders when the metadata is missing", async () => {
    const book = await parseEpub(await makeEpub({ title: "", author: "" }));
    expect(book.title).toBe("Untitled");
    expect(book.author).toBe("Unknown author");
  });

  it("reads chapters that are not well-formed XML", async () => {
    const bytes = await makeEpub({ extra: { "OEBPS/text/ch0.xhtml": "<html><body><p>Loose markup<br>Still readable.</body>" } });
    const book = await parseEpub(bytes);
    expect(book.chapters[0].sentences.join(" ")).toContain("Still readable.");
  });

  it("accepts font obfuscation but rejects any other encryption as DRM", async () => {
    const fonts = `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><EncryptedData xmlns="http://www.w3.org/2001/04/xmlenc#"><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></EncryptedData></encryption>`;
    expect((await parseEpub(await makeEpub({ encryption: fonts }))).chapters).toHaveLength(2);

    const drm = fonts.replace("http://www.idpf.org/2008/embedding", "http://www.w3.org/2001/04/xmlenc#aes128-cbc");
    expect(await failure(parseEpub(await makeEpub({ encryption: drm })))).toMatchObject({ code: "drm" });
    expect(await failure(parseEpub(await makeEpub({ rights: true })))).toMatchObject({ code: "drm" });
  });

  it("rejects files that are not EPUBs", async () => {
    expect(await failure(parseEpub(new TextEncoder().encode("just text")))).toMatchObject({ code: "invalid" });
    expect(await failure(parseEpub(await makeEpub({ noContainer: true })))).toMatchObject({ code: "invalid" });
    expect(await failure(parseEpub(await makeEpub({ chapters: [] })))).toMatchObject({ code: "invalid" });
  });
});

describe("chapters from the contents list", () => {
  const long = (word: string) => `<p>${Array.from({ length: 8 }, (_, i) => `${word} sentence ${i}.`).join(" ")}</p>`;

  it("splits one file into the chapters the list names, headings included, and folds the pages before them", async () => {
    const book = await parseEpub(
      await makeEpub({
        bodies: [
          "<h1>The Station Clock</h1>",
          "<p>Copyright 1900.</p>",
          `<h2>I</h2><p id="one">First chapter text.</p>${long("One")}<h2 id="two">II</h2>${long("Two")}`,
        ],
        nav: `<li><a href="text/ch0.xhtml">Title Page</a></li><li><a href="text/ch1.xhtml">Copyright</a></li><li><a href="text/ch2.xhtml#one">I. Arrival</a></li><li><a href="text/ch2.xhtml#two">II. Rain</a></li>`,
      })
    );
    expect(book.chapters.map((c) => c.title)).toEqual(["Opening pages", "I. Arrival", "II. Rain"]);
    expect(book.chapters[0].sentences).toEqual(["The Station Clock", "Copyright 1900."]);
    expect(book.chapters[0].paragraphs).toEqual([0, 1]);
    expect(book.chapters[1].sentences.slice(0, 2)).toEqual(["I", "First chapter text."]);
    expect(book.chapters[2].sentences[0]).toBe("II");
    expect(book.start).toBe(1);
  });

  it("reads an EPUB 2 list, keeps parts' chapters, leaves out sections inside a chapter, and joins unlisted files to the chapter before", async () => {
    const point = (title: string, src: string, inner = "") => `<navPoint><navLabel><text>${title}</text></navLabel><content src="${src}"/>${inner}</navPoint>`;
    const book = await parseEpub(
      await makeEpub({
        bodies: [`<h1>Part One</h1>${long("Zero")}`, `<h2>Arrival</h2>${long("One")}<h3 id="s">A section</h3><p>More.</p>`, "<p>Carried on.</p>", `<h2>Rain</h2>${long("Two")}`],
        ncx: point("Part One", "text/ch0.xhtml", point("Arrival", "text/ch1.xhtml", point("A section", "text/ch1.xhtml#s")) + point("Rain", "text/ch3.xhtml")),
      })
    );
    expect(book.chapters.map((c) => c.title)).toEqual(["Part One", "Arrival", "Rain"]);
    expect(book.chapters[1].sentences.slice(-3)).toEqual(["A section", "More.", "Carried on."]);
    expect(book.start).toBeUndefined();
  });

  it("falls back to one chapter per file when the list names fewer than two places", async () => {
    const book = await parseEpub(await makeEpub({ nav: `<li><a href="text/ch0.xhtml">All of it</a></li><li><a href="text/none.xhtml">Lost</a></li>` }));
    expect(book.chapters.map((c) => c.title)).toEqual(["Chapter One", "Chapter Two"]);
  });
});

describe("paragraphs and notes", () => {
  it("says where paragraphs and headings start, and gives a sentence its notes without their numbers", async () => {
    const book = await parseEpub(
      await makeEpub({
        bodies: [
          `<h2>One</h2><p>It rained. The war<sup><a href="ch1.xhtml#n1">12</a></sup> began. It ended.</p><p>Next.</p>`,
          `<h2>Notes</h2><aside epub:type="footnote" id="n1"><p>12. Of 1914. <a href="ch0.xhtml">\u21a9</a></p></aside>`,
        ],
      })
    );
    const [one, notes] = book.chapters;
    expect(one.sentences).toEqual(["One", "It rained.", "The war began.", "It ended.", "Next."]);
    expect([one.paragraphs, one.headings]).toEqual([[0, 1, 4], [0]]);
    expect(one.notes).toEqual({ 2: ["Of 1914."] });
    expect(notes.sentences).toEqual(["Notes"]); // the note itself is not read aloud
  });
});

describe("pictures", () => {
  const png = new Uint8Array([137, 80, 78, 71]);
  const pic = (n: string, alt = "") => `<img src="../images/${n}.png" alt="${alt}"/>`;
  const files = (...names: string[]) => Object.fromEntries(names.map((n) => [`OEBPS/images/${n}.png`, png]));
  const placed = (b: Awaited<ReturnType<typeof parseEpub>>) => b.chapters.map((c) => (c.pictures ?? []).map((p) => [p.path.replace(/^.*\/|\.png$/g, ""), p.before]));

  it("puts each picture in its chapter without changing the sentences", async () => {
    const words = ["<h2>One</h2><p>First. Second.</p>", "<p>Third.</p>", "<h2>Two</h2>", "<p>Fourth.</p>"];
    const nav = `<li><a href="text/ch0.xhtml">One</a></li><li><a href="text/ch0.xhtml#two">Two</a></li>`;
    const mark = `<a id="two"></a>`;
    const plain = await parseEpub(await makeEpub({ bodies: [words[0] + words[1] + mark + words[2] + words[3]], nav }));
    const book = await parseEpub(
      await makeEpub({ bodies: [words[0] + pic("mid") + words[1] + pic("end") + mark + pic("head") + words[2] + words[3] + pic("last")], nav, extra: files("mid", "end", "head", "last") })
    );
    expect(placed(book)).toEqual([[["mid", 2], ["end", 3]], [["head", 0], ["last", 2]]]);
    expect(book.chapters.map(({ pictures: _, ...rest }) => rest)).toEqual(plain.chapters);
    expect(plain.chapters.some((c) => "pictures" in c)).toBe(false);
  });

  it("keeps a page holding only a picture with the chapter before it, or with the first when none is", async () => {
    const bodies = [pic("cover"), "<h2>One</h2><p>First.</p>", pic("plate"), "<h2>Two</h2><p>Second.</p>", pic("back")];
    const expected = [[["cover", 0], ["plate", 2]], [["back", 2]]];
    expect(placed(await parseEpub(await makeEpub({ bodies, extra: files("cover", "plate", "back") })))).toEqual(expected);
    const nav = `<li><a href="text/ch1.xhtml">One</a></li><li><a href="text/ch3.xhtml">Two</a></li><li><a href="text/ch4.xhtml">Back cover</a></li>`;
    const listed = await parseEpub(await makeEpub({ bodies, nav, extra: files("cover", "plate", "back") }));
    expect(listed.chapters.map((c) => c.title)).toEqual(["One", "Two"]);
    expect(placed(listed)).toEqual(expected);
  });

  it("moves the pictures of front pages into Opening pages with their text", async () => {
    const bodies = ["<p>Copyright 1900.</p>", `<h2>Contents</h2><p>One</p>${pic("seal")}`, "<h2>One</h2><p>It began.</p>"];
    const nav = `<li><a href="text/ch0.xhtml">Copyright</a></li><li><a href="text/ch1.xhtml">Contents</a></li><li><a href="text/ch2.xhtml">One</a></li>`;
    expect(placed(await parseEpub(await makeEpub({ bodies, nav, extra: files("seal") })))).toEqual([[["seal", 3]], []]);
  });

  it("leaves out missing files, files that aren't pictures, and ornaments used over and over", async () => {
    const bodies = [`<p>One.</p>${pic("gone")}<img src="../../mimetype"/>${pic("star").repeat(6)}${pic("real", "A map")}`];
    const [chapter] = (await parseEpub(await makeEpub({ bodies, extra: files("star", "real") }))).chapters;
    expect(chapter.pictures).toEqual([{ path: "OEBPS/images/real.png", alt: "A map", before: 1 }]);
  });

  it("reads a picture's bytes with its type, and null for anything else", async () => {
    const read = await epubPictures(await makeEpub({ extra: { ...files("a"), "OEBPS/d.svg": "<svg/>", "OEBPS/empty.png": "" } }));
    const a = await read("OEBPS/images/a.png");
    expect([a?.type, a?.size]).toEqual(["image/png", 4]);
    expect((await read("OEBPS/d.svg"))?.type).toBe("image/svg+xml");
    expect([await read("OEBPS/empty.png"), await read("OEBPS/text/ch0.xhtml"), await read("nope.png")]).toEqual([null, null, null]);
  });
});
