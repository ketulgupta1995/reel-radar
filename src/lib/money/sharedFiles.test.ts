// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { SHARED_CACHE, forgetShared, takeShared } from "./sharedFiles";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("finds nothing without Cache Storage, or when it fails", async () => {
  expect(await takeShared()).toEqual([]);
  await forgetShared();
  const remove = vi.fn(async () => Promise.reject(new Error("blocked")));
  vi.stubGlobal("caches", { open: async () => Promise.reject(new Error("blocked")), delete: remove });
  expect(await takeShared()).toEqual([]);
  expect(remove).toHaveBeenCalledWith(SHARED_CACHE);
});
