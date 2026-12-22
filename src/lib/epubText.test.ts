// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseHtml } from "./epubFile";
import { noteTargets, noteText, readFile } from "./epubText";

const PATH = "text/a.xhtml";
const docOf = (body: string) => parseHtml(`<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body>${body}</body></html>`);
const read = (body: string) => {
  const doc = docOf(body);
  return readFile(doc, PATH, new Set(noteTargets(doc, PATH)));
};
const texts = (body: string) => read(body).blocks.map((b) => b.text);

describe("all the text is read", () => {
  it("keeps text that sits straight in a <div>, a table or beside a paragraph, once each and in order", () => {
    expect(texts("<div>Loose text.<p>A paragraph.</p>After it.</div><div><span>In a span.</span></div><table><tr><td>Cell</td></tr></table>")).toEqual([
      "Loose text.",
      "A paragraph.",
      "After it.",
      "In a span.",
      "Cell",
    ]);
    expect(texts("<blockquote>Quoted.<p>Inner.</p></blockquote><ul><li>One<ul><li>Two</li></ul></li></ul>")).toEqual(["Quoted.", "Inner.", "One", "Two"]);
  });

  it("skips scripts, contents lists, hidden text and page numbers", () => {
    expect(texts(`<script>var a</script><nav><ol><li>Ch</li></ol></nav><p hidden="hidden">No.</p><p>The <span epub:type="pagebreak">41</span>end.</p>`)).toEqual(["The end."]);
  });

  it("takes two line breaks as a new paragraph and one as a space, and knows headings and ids", () => {
    const { blocks, ids } = read(`<h2 id="h">Two</h2><p>Line one<br/>line two.<br/><br/><a id="x"></a>Another.</p><p id="last">End.</p>`);
    expect(blocks.map((b) => [b.text, b.level])).toEqual([["Two", 2], ["Line one line two.", 0], ["Another.", 0], ["End.", 0]]);
    expect([ids.get("h"), ids.get("last")]).toEqual([0, 3]);
  });
});

describe("note numbers", () => {
  it.each([
    ["a raised link", `<p>The war<sup><a href="#n1">12</a></sup> began.</p>`],
    ["a link holding a raised number", `<p>The war<a href="#n1"><sup>12</sup></a> began.</p>`],
    ["a bracketed link", `<p>The war<a href="#n1">[12]</a> began.</p>`],
    ["a link between brackets", `<p>The war[<a href="#n1">12</a>] began.</p>`],
    ["a typed link", `<p>The war<a epub:type="noteref" href="#n1">*</a> began.</p>`],
    ["a plain raised number", "<p>The war<sup>12</sup> began.</p>"],
    ["raised digits", "<p>The war\u00b9\u00b2 began.</p>"],
  ])("drops %s", (_, html) => {
    expect(texts(html)).toEqual(["The war began."]);
  });

  it.each([
    ["powers and units", "<p>x<sup>2</sup> is 5 km<sup>2</sup> or 5 km\u00b2.</p>", "x2 is 5 km2 or 5 km\u00b2."],
    ["ordinals", "<p>The 19<sup>th</sup> century.</p>", "The 19th century."],
    ["verse numbers", "<p><sup>3</sup>And there was light.</p>", "3And there was light."],
    ["ordinary links", `<p>See <a href="#c4">4</a> and <a href="b.xhtml">the end</a>.</p>`, "See 4 and the end."],
  ])("keeps %s", (_, html, text) => {
    expect(texts(html)).toEqual([text]);
  });

  it("leaves out a note's own text only when something refers to it", () => {
    const ref = `<p>The war<sup><a href="#n1">1</a></sup> began.</p>`;
    expect(texts(`${ref}<aside epub:type="footnote" id="n1">1. Of 1914.</aside><aside epub:type="footnote" id="n2">Never marked.</aside>`)).toEqual(["The war began.", "Never marked."]);
    // Project Gutenberg's way: a class, and an anchor inside.
    expect(texts(`${ref}<p class="footnote"><a id="n1"></a><a href="#r1">[1]</a> Of 1914.</p><p class="footnote">* Never marked.</p>`)).toEqual(["The war began.", "* Never marked."]);
  });
});

describe("noteText", () => {
  it("finds the note around an id, without its number or back link", () => {
    const doc = docOf(`<p class="footnote"><a id="a"></a><a href="#r">[1]</a> Of 1914.</p><ol><li id="b">Two <p>parts.</p> <a href="#r">\u21a9</a></li></ol><p id="c"></p>`);
    expect(noteText(doc, "a")).toBe("Of 1914.");
    expect(noteText(doc, "b")).toBe("Two parts.");
    expect(noteText(doc, "c")).toBe("");
    expect(noteText(doc, "missing")).toBe("");
  });
});

describe("pictures", () => {
  it("lists each picture beside the text, before the block it comes before, and never reads its description", () => {
    const { blocks, pictures } = read(`<img src="../images/a.png" alt=" A  map "/><p>One. <img src="b.jpg"/> Two.</p><p>Three.</p><h2><img src="c.gif" alt="III"/>Four</h2><figure><img src="d.png"/><figcaption>Fig. 1</figcaption></figure>`);
    expect(blocks.map((b) => b.text)).toEqual(["One. Two.", "Three.", "Four", "Fig. 1"]);
    expect(pictures).toEqual([
      { path: "images/a.png", alt: "A map", at: 0, lead: false, inline: false },
      { path: "text/b.jpg", alt: "", at: 1, lead: false, inline: true },
      { path: "text/c.gif", alt: "III", at: 2, lead: true, inline: true },
      { path: "text/d.png", alt: "", at: 3, lead: false, inline: false },
    ]);
  });

  it("finds a picture wrapped in an <svg>, and leaves out web addresses, hidden ones and decoration", () => {
    const { pictures } = read(
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><title>Cover</title><image xlink:href="../c.jpg"/></svg><img src="https://track.example/x.png"/><img src="data:image/png;base64,AA"/><img src="x.png" hidden="hidden"/><img src="x.png" role="presentation"/><img/>`
    );
    expect(pictures.map((p) => [p.path, p.alt])).toEqual([["c.jpg", "Cover"]]);
  });

  it("tells a symbol in a sentence from an equation centred on its own line in the same paragraph", () => {
    const { pictures } = read(`<p>Add <span class="nowrap"><img src="x.svg"/>.</span> We have: <span class="align-center"><img src="y.svg"/></span></p>`);
    expect(pictures.map((p) => [p.path, p.at, p.inline])).toEqual([["text/x.svg", 1, true], ["text/y.svg", 1, false]]);
  });

  it("keeps the size a book gives an equation next to its text, in ems", () => {
    const size = (style: string) => read(`<img src="a.svg" style="${style}"/>`).pictures[0].size;
    expect(size("vertical-align: -0.4ex; width: 16ex; height: 2.5ex;")).toEqual({ width: 8, height: 1.25 });
    expect(size("height:2em;max-width:9em;width:4em")).toEqual({ width: 4, height: 2 });
    expect([size("width: 100%"), size("width: 40px; height: 20px"), size("width: 4em")]).toEqual([undefined, undefined, undefined]);
  });

  it.each(["0021m", "fig-3.png", "image", "[Illustration]"])("takes the description %s as none", (alt) => {
    expect(read(`<img src="a.png" alt="${alt}"/>`).pictures[0].alt).toBe("");
  });
});
