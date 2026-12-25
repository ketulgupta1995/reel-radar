"use client";

import { useEffect } from "react";

// Installs public/sw.js on every device, reminders or not: it is what takes files from the phone's Share menu.
export function ServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); // a private window may refuse
  }, []);
  return null;
}
