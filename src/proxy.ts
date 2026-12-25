import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";
import { PHONON_CDN, PHONON_PATH } from "@/lib/books/voiceTest";

const PHONON_FILE = /^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.(?:js|wasm)$/i;

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/login" || pathname.startsWith("/api/auth/")) return NextResponse.next();

  if (await verifySession(req.cookies.get(SESSION_COOKIE)?.value, process.env.AUTH_SECRET)) {
    // The voice test's Phonon package is served from here (see PHONON_CDN): it starts workers, which a
    // browser loads only from this site, and only with this header on a cross-origin isolated page.
    if (pathname.startsWith(PHONON_PATH)) {
      // Only plain .js and .wasm names inside the package, so no path (an encoded "..") can reach
      // another package on the CDN through this site's address.
      const file = pathname.slice(PHONON_PATH.length);
      if (!PHONON_FILE.test(file)) return new NextResponse(null, { status: 404 });
      const res = NextResponse.rewrite(PHONON_CDN + file);
      res.headers.set("Cross-Origin-Embedder-Policy", "credentialless");
      return res;
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  // A share posted while signed out can't be sent again after signing in, so it only leads to the login page.
  if (req.method !== "GET" && req.method !== "HEAD") return NextResponse.redirect(url, 303);
  if (pathname !== "/") url.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

// Static files skip the proxy: they hold nothing private, and each run is a billed invocation.
// So does /api/push/send, which an outside scheduler calls every minute with its own secret, checked
// in the route. /sw.js has to load without a session for a browser to keep its service worker.
export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|sw\\.js$|api/push/send$|.*\\.(?:png|jpg|jpeg|svg|ico|webp|txt|xml|webmanifest)$).*)"],
};
