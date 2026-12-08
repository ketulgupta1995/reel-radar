// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { MAX_MEDIA_BYTES, baseMime, cleanMedia, copyMedia, deleteMedia, fileMime, fmtBytes, mediaUrl, shrinkImage, uploadMedia } from "./media";
import { jsonResponse } from "@/test/fixtures";

const blob = (size: number, type: string) => new Blob([new Uint8Array(size)], { type });

describe("uploadMedia", () => {
  it("PUTs the file under a new id and returns its reference", async () => {
    const fetch = vi.fn(async () => jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    const ref = await uploadMedia(blob(10, "audio/webm;codecs=opus"), 7);
    expect(ref).toMatchObject({ kind: "voice", mime: "audio/webm", size: 10, seconds: 7 });
    expect(ref.id).toMatch(/^[a-z0-9-]{36}$/);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(mediaUrl(ref.id));
    expect(init).toMatchObject({ method: "PUT", headers: { "Content-Type": "audio/webm" } });

    const img = await uploadMedia(blob(5, "image/png"));
    expect(img).toMatchObject({ kind: "image", mime: "image/png" });
    expect("seconds" in img).toBe(false);
  });

  it("refuses unsupported or oversized files before uploading", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(uploadMedia(blob(5, "application/zip"))).rejects.toThrow(/isn't supported/);
    await expect(uploadMedia(blob(MAX_MEDIA_BYTES + 1, "image/jpeg"))).rejects.toThrow(/too big \(max 1.5 MB\)/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("explains failed uploads", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(jsonResponse({}, { status: 500 })));
    await expect(uploadMedia(blob(5, "image/jpeg"))).rejects.toThrow(/connection/);
    await expect(uploadMedia(blob(5, "image/jpeg"))).rejects.toThrow("Upload failed (500).");
  });
});

describe("deleteMedia", () => {
  it("deletes each file and only logs failures", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ ok: true }))
      .mockResolvedValueOnce(jsonResponse({}, { status: 500 }))
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetch);
    await deleteMedia(["aaaaaaaa", "bbbbbbbb", "cccccccc"]);
    expect(fetch.mock.calls.map(([u, i]) => [u, i.method])).toEqual([
      ["/api/media/aaaaaaaa", "DELETE"],
      ["/api/media/bbbbbbbb", "DELETE"],
      ["/api/media/cccccccc", "DELETE"],
    ]);
    expect(error).toHaveBeenCalledTimes(2);
  });
});

describe("shrinkImage", () => {
  const file = blob(5000, "image/png");

  function stubCanvas(out: Blob | null, ctx: unknown = { drawImage: vi.fn() }) {
    const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob: (cb: (b: Blob | null) => void) => cb(out) };
    const create = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => (tag === "canvas" ? (canvas as never) : create(tag)));
    return canvas;
  }

  it("keeps the original where the browser can't decode images", async () => {
    expect(await shrinkImage(file)).toBe(file);
  });

  it("scales the longest side down to 1600px as JPEG", async () => {
    const close = vi.fn();
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 3000, close })));
    const small = blob(100, "image/jpeg");
    const canvas = stubCanvas(small);
    expect(await shrinkImage(file)).toBe(small);
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(close).toHaveBeenCalled();
  });

  it("keeps the original when shrinking doesn't help or fails", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 100, height: 50 })));
    stubCanvas(blob(9000, "image/jpeg"));
    expect(await shrinkImage(file)).toBe(file); // bigger than before
    vi.restoreAllMocks();
    stubCanvas(null);
    expect(await shrinkImage(file)).toBe(file);
    vi.restoreAllMocks();
    stubCanvas(null, null); // no 2D context
    expect(await shrinkImage(file)).toBe(file);
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new Error("bad image"))));
    expect(await shrinkImage(file)).toBe(file);
  });

  it("drops codec parameters from types", () => {
    expect(baseMime(" Audio/WebM; codecs=opus")).toBe("audio/webm");
  });
});

describe("files", () => {
  it("takes a file's type from its name, and keeps its name", async () => {
    expect(fileMime({ name: "notes.MD", type: "" })).toBe("text/markdown");
    expect(fileMime({ name: "data.csv", type: "application/vnd.ms-excel" })).toBe("text/csv");
    expect(fileMime({ name: "a.pdf", type: "" })).toBe("application/pdf");
    expect(fileMime({ name: "a.txt", type: "" })).toBe("text/plain");
    expect(fileMime({ name: "photo", type: "image/png" })).toBe("image/png");
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ ok: true })));
    const ref = await uploadMedia(blob(5, ""), undefined, { name: "x".repeat(200) + ".md", mime: "text/markdown" });
    expect(ref).toMatchObject({ kind: "file", mime: "text/markdown", size: 5 });
    expect(ref.name).toHaveLength(120);
    expect((await uploadMedia(blob(5, "image/png"), undefined, { name: "p.png" })).name).toBeUndefined();
  });

  it("formats sizes", () => {
    expect(fmtBytes(10)).toBe("1 KB");
    expect(fmtBytes(820_000)).toBe("820 KB");
    expect(fmtBytes(1_440_000)).toBe("1.4 MB");
  });
});

describe("cleanMedia", () => {
  it("keeps only well-formed references, at most six", () => {
    const ok = { id: "abcdefgh-1", kind: "file", mime: "application/pdf", size: 9, name: "Bill.pdf", extra: 1 };
    expect(cleanMedia([ok, { ...ok, kind: "image" }, { ...ok, id: "BAD" }, { ...ok, name: 5 }, null, { id: "abcdefgh-2", kind: "voice", mime: "audio/ogg", size: 1, seconds: 4 }])).toEqual([
      { id: "abcdefgh-1", kind: "file", mime: "application/pdf", size: 9, name: "Bill.pdf" },
      { id: "abcdefgh-2", kind: "voice", mime: "audio/ogg", size: 1, seconds: 4 },
    ]);
    expect(cleanMedia(Array(8).fill(ok))).toHaveLength(6);
    expect(cleanMedia("nope")).toEqual([]);
  });
});

describe("copyMedia", () => {
  it("downloads each file and uploads it under a new id, leaving out ones that fail", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") return jsonResponse({ ok: true });
      return url.endsWith("gone-0001") ? new Response("", { status: 404 }) : new Response(new Uint8Array(4));
    });
    vi.stubGlobal("fetch", fetch);
    const copies = await copyMedia([
      { id: "file-0001", kind: "file", mime: "text/csv", size: 4, name: "a.csv" },
      { id: "gone-0001", kind: "image", mime: "image/png", size: 4 },
    ]);
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ kind: "file", mime: "text/csv", name: "a.csv", size: 4 });
    expect(copies[0].id).not.toBe("file-0001");
  });
});
