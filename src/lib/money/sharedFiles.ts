// Statement PDFs shared from the phone's Share menu. The service worker (public/sw.js) keeps them in this browser's Cache
// Storage, so they never leave the device, and Money's Import takes them out again. Logging out drops any left waiting.
export const SHARED_CACHE = "money-shared"; // the same name as in public/sw.js

// The waiting files, removed as they are read.
export async function takeShared(): Promise<File[]> {
  if (typeof caches === "undefined") return [];
  try {
    const cache = await caches.open(SHARED_CACHE);
    const kept = await Promise.all((await cache.keys()).map((key) => cache.match(key)));
    const bytes = await Promise.all(kept.filter((r) => r !== undefined).map((r) => r.arrayBuffer()));
    return bytes.map((b, i) => new File([b], `statement-${i + 1}.pdf`, { type: "application/pdf" }));
  } catch {
    return [];
  } finally {
    await forgetShared();
  }
}

export async function forgetShared(): Promise<void> {
  if (typeof caches !== "undefined") await caches.delete(SHARED_CACHE).catch(() => false);
}
