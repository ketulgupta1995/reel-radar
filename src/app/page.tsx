import Link from "next/link";
import { FrameIcon, FrameIconSvg } from "@/components/AppFrame";
import { bfFonts } from "@/components/bfFonts";
import { APPS, AppId } from "@/lib/apps";
import { ContinueReading } from "./ContinueReading";

// Each app's icon (kept here: a server page can't read plain values out of a "use client" module).
const APP_ICON: Record<AppId, FrameIcon> = { "reel-radar": "film", planner: "checklist", money: "wallet", books: "book", piano: "keys" };

// The launcher, in the apps' shared look (bf tokens and faces, always dark, gold accent).
export default function Home() {
  return (
    <main data-theme="dark" className={`bf ${bfFonts} min-h-screen bg-bf-bg px-4 pb-16 pt-10 font-bfd text-bf-ink lg:px-8 lg:pt-16`}>
      <div className="mx-auto max-w-4xl">
        <div className="flex flex-col gap-1">
          <span className="font-bfm text-[11px] font-bold uppercase tracking-[0.08em] text-bf-muted">My apps</span>
          <h1 className="text-[34px] font-black leading-none tracking-tight [font-stretch:112%] lg:text-5xl">What are we doing today?</h1>
        </div>

        <ContinueReading />

        <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:mt-10 lg:gap-4">
          {APPS.map((app) => (
            <Link key={app.id} href={app.href} className="group flex gap-4 rounded-2xl bg-bf-s1 p-5 transition hover:bg-bf-s2 lg:p-6">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gold/15 text-gold">
                <FrameIconSvg name={APP_ICON[app.id]} size={24} />
              </span>
              <span className="flex min-w-0 flex-col gap-1">
                <h2 className="text-xl font-extrabold tracking-tight transition group-hover:text-gold">{app.name}</h2>
                <span className="text-sm leading-relaxed text-bf-muted">{app.description}</span>
              </span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
