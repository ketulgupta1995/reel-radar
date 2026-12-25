"use client";

import { usePathname } from "next/navigation";
import { disablePush } from "@/lib/todos/push";
import { forgetShared } from "@/lib/money/sharedFiles";

export async function logout() {
  await disablePush(); // needs the session; a signed-out device shouldn't get task names
  await forgetShared();
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.href = "/login";
}

export function LogoutButton() {
  const path = usePathname();
  if (path === "/login") return null;
  // Piano's practice screens fill the window with a keyboard along the bottom, and a book's player bar sits there too:
  // no Log out over them (Piano's tab pages and the Books library still have it).
  // Money has it in its Settings: here it would cover amounts and buttons at the right edge.
  const pianoTab = ["/piano", "/piano/songs", "/piano/scales", "/piano/log"].includes(path ?? "");
  if ((path?.startsWith("/piano") && !pianoTab) || path?.startsWith("/books/") || path?.startsWith("/money")) return null;
  // On a phone the planner's tab bar sits where this button would, so the planner shows Log out at the bottom of its Settings menu.
  const planner = path?.startsWith("/todos");
  // Reel Radar and Piano have a phone tab bar along the bottom too: sit above it.
  const tabbed = ["/reel-radar", "/piano"].some((p) => path?.startsWith(p));

  return (
    <button
      onClick={logout}
      className={`${planner ? "max-lg:hidden " : ""}${tabbed ? "max-lg:bottom-[84px] " : ""}fixed bottom-4 right-4 z-50 rounded-full border border-white/10 bg-panel/90 px-3 py-1.5 text-xs text-white/60 backdrop-blur transition hover:text-gold`}
    >
      Log out
    </button>
  );
}
