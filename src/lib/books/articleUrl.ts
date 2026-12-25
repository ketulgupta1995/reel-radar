// Links to web articles for Books (pure; used by the server route, the library and the Planner's share
// sheet). Only http(s) addresses without a user name or password, and not too long.

export const MAX_URL = 2000;

export function cleanArticleUrl(raw: string): string | null {
  if (raw.length > MAX_URL) return null;
  try {
    const u = new URL(raw.trim());
    if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password || !u.hostname) return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

// The first web address in some shared text, if any.
export function articleUrlIn(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s<>"']+/i);
  return m ? cleanArticleUrl(m[0].replace(/[).,;:!?]+$/, "")) : null;
}

// Text shared from another app to be read aloud: what is left without its links, and its title. Null when
// nothing is left to read, or when there is a link and only a few words with it (a shared page's name).
export type SharedText = { title: string; text: string };
const FEW_WORDS = 100; // characters
export function sharedTextIn(title?: string | null, text?: string | null): SharedText | null {
  const strip = (s?: string | null) => (s ?? "").replace(/https?:\/\/\S+/gi, "").trim();
  const body = strip(text);
  if (!/[\p{L}\p{N}]/u.test(body)) return null;
  if (articleUrlIn(text ?? "") && body.length < FEW_WORDS) return null;
  const name = strip(title).replace(/\s+/g, " ");
  return { title: body.replace(/\s+/g, " ").startsWith(name) ? "" : name, text: body };
}

// How the Planner hands that text to Books: kept in this tab's sessionStorage, so it never goes into an address.
export const SHARED_TEXT_KEY = "books-shared-text-v1";

// Addresses a server must never be sent to: this machine, private networks, link-local and the like.
// Takes an IPv4 or IPv6 address as text.
export function isPrivateAddress(ip: string): boolean {
  const v4 = ip.replace(/^::ffff:/i, "");
  const m = v4.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 || // this network, private, loopback, multicast and reserved
      (a === 100 && b >= 64 && b <= 127) || // carrier-grade NAT
      (a === 169 && b === 254) || // link-local (cloud metadata lives here)
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  return v6 === "::" || v6 === "::1" || /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || /^ff/.test(v6) || v6.startsWith("64:ff9b:");
}
