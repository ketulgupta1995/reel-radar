// Shows reminders pushed by /api/push/send, with the app closed or open. Deliberately has no fetch
// handler: pages hold private data and are never cached here.

const PLANNER = "/todos";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Browsers require every push to show something, so an unreadable one still does.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Daily Planner", {
      body: message.body,
      tag: message.tag,
      data: { act: message.act },
      icon: "/icon-192.png",
    })
  );
});

// Opens the planner. A check ("Plan today") also says what to open: in the address, or as a message to a planner that's
// already open. It only opens something; nothing is changed without a tap there.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const act = event.notification.data && event.notification.data.act;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).pathname === PLANNER);
      if (!open) return self.clients.openWindow(act ? `${PLANNER}?do=${encodeURIComponent(act)}` : PLANNER);
      if (act) open.postMessage({ plannerDo: act });
      return open.focus();
    })
  );
});
