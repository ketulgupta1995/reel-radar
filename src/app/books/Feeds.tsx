"use client";

import { useState } from "react";
import type { Feed } from "@/lib/books/booksDoc";
import type { NewPost } from "@/lib/books/feeds";

export const FIELD =
  "min-w-0 flex-1 rounded-xl border border-bf-line/60 bg-bf-ink/[.06] px-3 py-2 text-sm text-bf-ink outline-none placeholder:text-bf-ink/35 focus:border-gold/50";
export const SECONDARY = "rounded-xl border border-bf-line px-4 py-2 text-sm font-semibold transition hover:border-gold/40 disabled:opacity-50";

const SHOWN = 8;
const when = (at: number) => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

/** The sites you follow, in the + Add panel, each with Unfollow and why it couldn't be checked. */
export function Following({ feeds, problem, checking, onCheck, onUnfollow }: { feeds: Feed[]; problem: (url: string) => string | undefined; checking: boolean; onCheck: () => void; onUnfollow: (url: string) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <h3 className="text-sm font-extrabold">Following</h3>
        <button type="button" onClick={onCheck} disabled={checking} className="ml-auto text-sm font-semibold text-gold disabled:opacity-50">
          {checking ? "Checking…" : "Check now"}
        </button>
      </div>
      <ul aria-label="Sites you follow" className="divide-y divide-bf-line/60">
        {feeds.map((f) => (
          <li key={f.url} className="flex items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{f.title}</span>
              {problem(f.url) && <span className="block text-xs text-bf-ink/60">Last check failed: {problem(f.url)}</span>}
            </span>
            <button type="button" onClick={() => onUnfollow(f.url)} aria-label={`Unfollow ${f.title}`} className="h-9 text-sm text-bf-ink/60">
              Unfollow
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Posts from the sites you follow that you haven't added or let go: one line that opens the list. */
export function NewPosts({ posts, busy, onAdd, onAddAll, onLetGo }: { posts: NewPost[]; busy: string; onAdd: (post: NewPost) => void; onAddAll: (posts: NewPost[]) => void; onLetGo: (post: NewPost) => void }) {
  const [open, setOpen] = useState(false);
  if (!posts.length) return null;
  const shown = posts.slice(0, SHOWN);
  const sites = new Set(posts.map((p) => p.feed)).size;
  return (
    <section className="space-y-2 border-t border-bf-line/60" aria-label="New posts">
      <div className="flex items-center gap-3">
        <h2 className="min-w-0 flex-1">
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-12 w-full items-center gap-2 text-left text-[15px] font-bold">
            {posts.length} new {posts.length === 1 ? "post" : "posts"} from {sites} {sites === 1 ? "site" : "sites"}
            <span aria-hidden className={`text-bf-ink/60 transition-transform ${open ? "rotate-90" : ""}`}>
              ›
            </span>
          </button>
        </h2>
        {open && shown.length > 1 && (
          <button onClick={() => onAddAll(shown)} disabled={!!busy} className="ml-auto h-10 rounded-lg bg-bf-s2 px-4 text-sm font-extrabold disabled:opacity-50">
            Add {shown.length === posts.length ? "all" : `these ${shown.length}`}
          </button>
        )}
      </div>
      {open && (
        <ul className="divide-y divide-bf-line/60 rounded-2xl bg-bf-s1 px-4" aria-label="New posts to add">
          {shown.map((p) => (
            <li key={`${p.feed} ${p.key}`} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 block text-sm font-semibold">{p.title}</span>
                <span className="block truncate text-xs text-bf-ink/55">
                  {p.site}
                  {p.at !== undefined && ` · ${when(p.at)}`}
                </span>
              </span>
              <button onClick={() => onAdd(p)} disabled={!!busy} aria-label={`Add ${p.title}`} className="h-9 shrink-0 rounded-full bg-gold px-4 text-sm font-semibold text-bf-ontag disabled:opacity-50">
                {busy === p.url ? "Adding…" : "Add"}
              </button>
              <button onClick={() => onLetGo(p)} disabled={!!busy} aria-label={`Skip ${p.title}`} className="h-9 shrink-0 text-sm text-bf-ink/60 disabled:opacity-50">
                Skip
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && posts.length > shown.length && <p className="text-xs text-bf-ink/55">{posts.length - shown.length} more after these.</p>}
    </section>
  );
}
