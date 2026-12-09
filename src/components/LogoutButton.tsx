"use client";

import { usePathname } from "next/navigation";
import { disablePush } from "@/lib/push";

export async function logout() {
  await disablePush(); // needs the session; a signed-out device shouldn't get task names
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.href = "/login";
}

export function LogoutButton() {
  const path = usePathname();
  if (path === "/login") return null;
  // On a phone the planner's tab bar sits where this button would, so the planner shows Log out at the bottom of its Settings menu.
  const planner = path?.startsWith("/todos");

  return (
    <button
      onClick={logout}
      className={`${planner ? "max-lg:hidden " : ""}fixed bottom-4 right-4 z-50 rounded-full border border-white/10 bg-panel/90 px-3 py-1.5 text-xs text-white/60 backdrop-blur transition hover:text-gold`}
    >
      Log out
    </button>
  );
}
