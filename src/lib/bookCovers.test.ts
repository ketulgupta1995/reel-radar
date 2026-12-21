// @vitest-environment jsdom
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addUpload } from "./books";
import { artworkOf, coverOf, tileHue } from "./bookCovers";
import { MAX_COVER_BYTES, epubCover } from "./epub";
import { makeEpub, epubFile } from "@/test/epub";
import { pdfFile } from "@/test/pdf";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
const read = async (b: Blob | null) => (b ? new Uint8Array(await b.arrayBuffer()) : null);

beforeEach(() => {
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
});

describe("epubCover", () => {
  it("finds an EPUB 3 cover-image and an EPUB 2 cover meta", async () => {
    expect(await read(await epubCover(await makeEpub({ cover: { bytes: jpeg } })))).toEqual(jpeg);
    const two = await epubCover(await makeEpub({ cover: { bytes: jpeg, type: "image/png", epub2: true } }));
    expect(two?.type).toBe("image/png");
  });

  it("gives none for no cover, an SVG, one too big, or a broken file", async () => {
    expect(await epubCover(await makeEpub())).toBeNull();
    expect(await epubCover(await makeEpub({ cover: { bytes: jpeg, type: "image/svg+xml" } }))).toBeNull();
    expect(await epubCover(await makeEpub({ cover: { bytes: new Uint8Array(MAX_COVER_BYTES + 1) } }))).toBeNull();
    expect(await epubCover(await makeEpub({ noContainer: true }))).toBeNull();
    expect(await epubCover(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("coverOf", () => {
  it("reads a cover from the file once, keeps it, and keeps 'none' for a PDF", async () => {
    const { entry } = await addUpload(await epubFile({ cover: { bytes: jpeg } }));
    expect(await read(await coverOf(entry.id))).toEqual(jpeg);
    expect(await read(await coverOf(entry.id))).toEqual(jpeg); // from the kept copy
    const pdf = await addUpload(await pdfFile([["A page of text in a PDF file."]]));
    expect(await coverOf(pdf.entry.id)).toBeNull();
    expect(await coverOf(pdf.entry.id)).toBeNull();
    expect(await coverOf("0123456789abcdef")).toBeNull(); // not on this device
  });

  it("gives a drawn tile the same colour for the same title", () => {
    expect(tileHue("Emma")).toBe(tileHue("Emma"));
    expect(tileHue("Emma")).not.toBe(tileHue("Persuasion"));
    expect(tileHue("x")).toBeGreaterThanOrEqual(0);
  });
});

describe("artworkOf", () => {
  it("gives the cover when there is one", async () => {
    const { entry } = await addUpload(await epubFile({ cover: { bytes: jpeg } }));
    expect(await read(await artworkOf(entry.id, entry.title))).toEqual(jpeg);
  });

  it("draws a tile with the title where the browser can draw off screen, else gives none", async () => {
    const { entry } = await addUpload(await epubFile());
    expect(await artworkOf(entry.id, entry.title)).toBeNull(); // jsdom has no OffscreenCanvas
    const drawn: string[] = [];
    const g = {
      fillStyle: "",
      font: "",
      fillRect: vi.fn(),
      measureText: (t: string) => ({ width: t.length * 30 }),
      fillText: (t: string) => void drawn.push(t),
    };
    const png = new Blob(["png"], { type: "image/png" });
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext = () => g;
        convertToBlob = async () => png;
      }
    );
    expect(await artworkOf(entry.id, "The Long Way Round the Station Clock Tower Again")).toBe(png);
    expect(drawn.length).toBeGreaterThan(1);
    expect(drawn.length).toBeLessThanOrEqual(5);
    expect(g.fillStyle).toBe("rgba(255,255,255,0.92)");
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext = () => null;
      }
    );
    expect(await artworkOf(entry.id, "x")).toBeNull();
    vi.stubGlobal(
      "OffscreenCanvas",
      class {
        getContext = () => g;
        convertToBlob = async () => Promise.reject(new Error("no"));
      }
    );
    expect(await artworkOf(entry.id, "x")).toBeNull();
    vi.unstubAllGlobals();
  });
});
