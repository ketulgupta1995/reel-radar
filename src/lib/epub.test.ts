// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { makeEpub } from "@/test/epub";
import { EpubError, parseEpub } from "./epub";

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
