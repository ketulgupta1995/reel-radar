"use client";

import { useEffect, useMemo, useState } from "react";
import { MAX_DELETE, MEDIA_TYPES, fmtBytes, isText, mediaUrl, type MediaKind, type StoredMedia } from "@/lib/todos/media";
import { forgetMedia, leftoverMedia, mediaUses, oldTaskMedia, type MediaUse } from "@/lib/todos/plannerMedia";
import { syncLists } from "@/lib/todos/lists";
import { getTodayDate, syncAllPlanner, syncBin } from "@/lib/todos/todos";
import { formatShortDate } from "./planner";
import { Card } from "./StatsParts";

// Stats → App: the space attachments take in the database, every file largest first with where it's
// attached, and ways to delete them for good. Opening it is one read (/api/media lists sizes, not files).

const OLD_DAYS = [30, 90, 180] as const;
const KIND_LABEL: Record<MediaKind, string> = { image: "Photos", voice: "Voice notes", file: "Files" };
const BATCH = MAX_DELETE;
const sum = (files: StoredMedia[]) => files.reduce((n, f) => n + f.size, 0);
const countText = (files: StoredMedia[]) => `${files.length} file${files.length === 1 ? "" : "s"}, ${fmtBytes(sum(files))}`;

function whereText(u: MediaUse | undefined): string {
  if (!u) return "Not attached to anything";
  if (u.where === "item") return `${u.list} › ${u.text}`;
  if (u.where === "bin") return `In the Bin · ${u.text}`;
  return `${u.text} · ${formatShortDate(u.date)}${u.done ? " · done" : ""}`;
}

export function AttachmentsCard() {
  const [files, setFiles] = useState<StoredMedia[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [synced, setSynced] = useState(false);
  const [uses, setUses] = useState<Map<string, MediaUse>>(new Map());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [days, setDays] = useState<(typeof OLD_DAYS)[number]>(90);
  const [confirm, setConfirm] = useState<StoredMedia[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  // Every device's tasks, lists and Bin are pulled first, so "not attached" means not attached anywhere.
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/media")
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((b) => (Array.isArray(b?.files) ? (b.files as StoredMedia[]) : [])),
      syncAllPlanner(),
      syncLists(),
      syncBin(),
    ])
      .then(([list, ...pulled]) => {
        if (cancelled) return;
        setFiles([...list].sort((a, b) => b.size - a.size));
        setUses(mediaUses());
        setSynced(pulled.every((r) => r !== null));
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const leftover = useMemo(() => (files ? leftoverMedia(files, uses) : []), [files, uses]);
  const old = useMemo(() => (files ? oldTaskMedia(files, uses, getTodayDate(), days) : []), [files, uses, days]);
  if (failed) return <Card title="Attachments">{<p className="text-sm text-bf-muted">Couldn&apos;t load the list of attachments. Try again later.</p>}</Card>;
  if (!files) return <Card title="Attachments">{<p className="font-bfm text-[11px] text-bf-muted">Loading…</p>}</Card>;

  const byKind = (Object.keys(KIND_LABEL) as MediaKind[]).map((k) => ({ kind: k, files: files.filter((f) => MEDIA_TYPES[f.mime] === k) }));
  const picked = files.filter((f) => selected.has(f.id));
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  async function remove(gone: StoredMedia[]) {
    setBusy(true);
    setMessage("");
    const ids = gone.map((f) => f.id);
    try {
      for (let i = 0; i < ids.length; i += BATCH) {
        const res = await fetch("/api/media", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: ids.slice(i, i + BATCH) }) });
        if (!res.ok) throw new Error(String(res.status));
      }
      const set = new Set(ids);
      forgetMedia(set);
      setFiles(files!.filter((f) => !set.has(f.id)));
      setUses(mediaUses());
      setSelected(new Set([...selected].filter((id) => !set.has(id))));
      setMessage(`Deleted ${countText(gone)}.`);
    } catch {
      setMessage("Couldn't delete them. Check your connection and try again.");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <Card title="Attachments" sub="Photos, voice notes and files on tasks and list items, and the space they take in the database. Deleting here is for good.">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span className="text-[26px] font-black [font-stretch:115%]">{fmtBytes(sum(files))}</span>
        {byKind.map((k) => (
          <span key={k.kind} className="font-bfm text-[11px] text-bf-muted">
            {KIND_LABEL[k.kind]} · {k.files.length} · {fmtBytes(sum(k.files))}
          </span>
        ))}
      </div>

      {files.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          {!synced && <p className="font-bfm text-[11px] text-bf-late">Couldn&apos;t reach every device&apos;s copy, so the clean-ups are off for now.</p>}
          <button disabled={!synced || !leftover.length || busy} onClick={() => setConfirm(leftover)} className="rounded-[10px] bg-bf-s2 px-3 py-2 text-left text-[13px] font-bold disabled:opacity-40">
            Delete leftover files{leftover.length ? ` · ${countText(leftover)}` : " · none"}
          </button>
          <div className="flex flex-wrap items-center gap-2 rounded-[10px] bg-bf-s2 px-3 py-2 text-[13px] font-bold">
            <button disabled={!synced || !old.length || busy} onClick={() => setConfirm(old)} className="text-left underline disabled:no-underline disabled:opacity-40">
              Delete attachments on tasks finished over
            </button>
            <select value={days} onChange={(e) => setDays(Number(e.target.value) as (typeof OLD_DAYS)[number])} aria-label="Finished over how many days ago" className="rounded bg-bf-s1 px-1 py-0.5">
              {OLD_DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <span>days ago</span>
            <span className="font-bfm text-[11px] font-normal text-bf-muted">{old.length ? countText(old) : "none"}</span>
          </div>
        </div>
      )}

      {message && (
        <p role="status" className="mt-3 text-sm font-semibold">
          {message}
        </p>
      )}

      {files.length === 0 ? (
        <p className="mt-3 text-sm text-bf-muted">No attachments yet.</p>
      ) : (
        <>
          <div className="mt-4 flex items-center justify-between gap-2">
            <span className="font-bfm text-[11px] uppercase tracking-[.06em] text-bf-muted">Largest first</span>
            <button disabled={!picked.length || busy} onClick={() => setConfirm(picked)} className="rounded-[10px] bg-bf-ink px-3 py-1.5 text-[13px] font-bold text-bf-bg disabled:opacity-40">
              Delete selected{picked.length ? ` · ${countText(picked)}` : ""}
            </button>
          </div>
          <ul className="mt-2 divide-y divide-bf-line">
            {files.map((f) => {
              const u = uses.get(f.id);
              const kind = MEDIA_TYPES[f.mime];
              const name = u?.ref.name ?? KIND_LABEL[kind ?? "file"].replace(/s$/, "");
              return (
                <li key={f.id}>
                  <label className="flex items-center gap-3 py-2 text-sm">
                    <input type="checkbox" checked={selected.has(f.id)} onChange={() => toggle(f.id)} aria-label={`Select ${name}, ${fmtBytes(f.size)}`} />
                    {kind === "image" ? (
                      // eslint-disable-next-line @next/next/no-img-element -- served by our own route, cached for good
                      <img src={mediaUrl(f.id)} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-bf-s2 text-lg">
                        {kind === "voice" ? "🎙" : isText(f.mime) ? "📝" : "📄"}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{name}</span>
                      <span className={`block truncate font-bfm text-[11px] ${u ? "text-bf-muted" : "text-bf-late"}`}>{whereText(u)}</span>
                    </span>
                    <span className="shrink-0 font-bfm text-[11px] tabular-nums">{fmtBytes(f.size)}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {confirm && (
        <div role="alertdialog" aria-label="Delete attachments" className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-[16px] bg-bf-bg p-4 text-bf-ink">
            <p className="font-extrabold">Delete {countText(confirm)}? This can&apos;t be undone.</p>
            <p className="mt-1 text-sm text-bf-muted">They disappear from their tasks and list items, and from older backups too.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setConfirm(null)} disabled={busy} className="rounded-[10px] bg-bf-s2 px-3 py-2 text-[13px] font-bold">
                Cancel
              </button>
              <button onClick={() => remove(confirm)} disabled={busy} className="rounded-[10px] bg-bf-late px-3 py-2 text-[13px] font-bold text-bf-bg">
                {busy ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
