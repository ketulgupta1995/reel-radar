// Shows reminders pushed by /api/push/send, with the app closed or open. Deliberately has no fetch
// handler: pages hold private data and are never cached here.

const PLANNER = "/todos";
const APPS = { money: "/money" }; // where a tap goes when the reminder isn't the planner's
const ICON = "/icon-192.png";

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
      data: { act: message.act, on: message.on, app: message.app },
      icon: ICON,
      ...(message.actions ? { actions: message.actions } : {}),
    })
  );
});

const openAt = (test) => self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => windows.filter((w) => test(new URL(w.url).pathname)));
const planners = () => openAt((path) => path === PLANNER);

// A button (Done, 10 min later, Tomorrow): the server makes the change, without opening anything. If that fails it says
// so, with the buttons there to try again, unless the task has changed since.
async function press(action, { title, tag, data, actions }) {
  let status = 0;
  try {
    const res = await fetch("/api/push/act", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data.on, act: action, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
    });
    status = res.status;
  } catch {
    // No connection.
  }
  if (status === 200) return (await planners()).forEach((w) => w.postMessage({ plannerChanged: true }));
  const changed = status === 404;
  return self.registration.showNotification(title, {
    body: changed ? "Not saved: this has changed since. Tap to open the planner." : "Not saved. Try again, or tap to open the planner.",
    tag,
    data,
    icon: ICON,
    ...(changed || !actions ? {} : { actions }),
  });
}

// Elsewhere on it, opens the planner. A check ("Plan today") also says what to open: in the address, or as a message to a
// planner that's already open. That only opens something; nothing is changed without a tap there.
self.addEventListener("notificationclick", (event) => {
  const { notification } = event;
  notification.close();
  const data = notification.data || {};
  if (event.action && data.on) return event.waitUntil(press(event.action, notification));
  const page = APPS[data.app];
  if (page) return event.waitUntil(openAt((path) => path === page || path.startsWith(`${page}/`)).then(([open]) => (open ? open.focus() : self.clients.openWindow(page))));
  const { act } = data;
  event.waitUntil(
    planners().then(([open]) => {
      if (!open) return self.clients.openWindow(act ? `${PLANNER}?do=${encodeURIComponent(act)}` : PLANNER);
      if (act) open.postMessage({ plannerDo: act });
      return open.focus();
    })
  );
});
