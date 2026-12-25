import { lookup } from "dns/promises";
import { isIP } from "net";
import { cleanArticleUrl, isPrivateAddress } from "@/lib/books/articleUrl";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

// GET /api/books/article?url=<address>: a web page's HTML, for Books to turn into an article to read
// aloud (the browser can't fetch other sites itself). This makes the server fetch an address it is
// given, so: http(s) only, never to private, local or link-local addresses (checked on every redirect,
// after resolving the name), at most MAX_HOPS redirects, a time limit and a size limit, HTML only.
// The HTML goes back as a JSON string and is never served as a page. With &feed=1 (a site to follow,
// lib/books/feeds.ts) XML and plain text are let through too, since that is how feeds are sent.

const MAX_HOPS = 4;
const MAX_BYTES = 3_000_000;
const TIMEOUT_MS = 10_000;
const noStore = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: noStore });

class Refused extends Error {}

async function checkHost(url: URL): Promise<void> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) throw new Refused();
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => [])).map((a) => a.address);
  if (!addresses.length || addresses.some(isPrivateAddress)) throw new Refused();
}

async function readCapped(res: Response): Promise<string | null> {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > MAX_BYTES) return null;
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const start = cleanArticleUrl(params.get("url") ?? "");
  const feed = params.get("feed") === "1";
  if (!start) return fail("That isn't a web address.", 400);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    let url = new URL(start);
    for (let hop = 0; ; hop++) {
      await checkHost(url);
      const res = await fetch(url, {
        redirect: "manual",
        signal,
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Books reader)", Accept: feed ? "application/rss+xml,application/atom+xml,application/xml,text/xml,text/html;q=0.8" : "text/html,application/xhtml+xml" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        if (hop >= MAX_HOPS) return fail("That page redirects too many times.", 502);
        const next = cleanArticleUrl(new URL(res.headers.get("location")!, url).href);
        if (!next) throw new Refused();
        url = new URL(next);
        continue;
      }
      if (!res.ok) return fail(`That site answered with an error (${res.status}).`, 502);
      const type = (res.headers.get("content-type") || "").toLowerCase();
      const allowed = type.includes("text/html") || type.includes("application/xhtml") || (feed && (type.includes("xml") || type.includes("text/plain")));
      if (!allowed) return fail("That link isn't a web page.", 415);
      const html = await readCapped(res);
      if (html === null) return fail("That page is too big.", 413);
      return Response.json({ html, url: url.href }, { headers: noStore });
    }
  } catch (err) {
    if (err instanceof Refused) return fail("That address can't be fetched.", 400);
    const timedOut = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return fail(timedOut ? "That site took too long to answer." : "Couldn't reach that site.", 502);
  }
}
