// Shows reminders pushed by /api/push/send, with the app closed or open, and takes what the phone's Share menu sends.
// Its fetch handler answers that one POST only: pages hold private data and are never cached here.

const PLANNER = "/todos";
const APPS = { money: "/money" }; // where a tap goes when the reminder isn't the planner's
const ICON = "/icon-192.png";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// A share. Text goes to the planner; statements (PDF or Excel) wait in this browser's storage, never sent anywhere, until Money's Import takes them
// (src/lib/sharedFiles.ts). An older waiting share is replaced.
const SHARED = "money-shared";
const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;

async function takeShare(request) {
  const go = (path) => Response.redirect(new URL(path, self.location.origin), 303);
  let form;
  try {
    form = await request.formData();
  } catch {
    return go("/money/import?shared=0");
  }
  const files = form.getAll("files").filter((f) => typeof f !== "string" && f.size);
  if (!files.length) {
    const q = new URLSearchParams();
    for (const f of ["shared_title", "shared_text", "shared_url"]) if (typeof form.get(f) === "string") q.set(f, form.get(f));
    return go(`/todos?${q}`);
  }
  const statements = files.filter((f) => (f.type === "application/pdf" || f.type.endsWith("spreadsheetml.sheet") || /\.(pdf|xlsx)$/i.test(f.name)) && f.size <= MAX_BYTES).slice(0, MAX_FILES);
  try {
    await caches.delete(SHARED);
    if (statements.length) {
      const cache = await caches.open(SHARED);
      await Promise.all(statements.map((f, i) => cache.put(`/shared/${i}`, new Response(f))));
    }
  } catch {
    return go("/money/import?shared=0"); // no room
  }
  return go(`/money/import?shared=${statements.length}&left=${files.length - statements.length}`);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method === "POST" && new URL(request.url).pathname === "/share") event.respondWith(takeShare(request));
});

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
