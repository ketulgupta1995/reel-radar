import { bfFonts } from "@/components/bfFonts";
import { MoviesShell } from "./Shell";

// Reel Radar, the movie app (revamp plan in .scratch/movies-revamp/spec.md): the Planner's look, always dark.

export const metadata = { title: "Reel Radar" };

export default function MoviesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${bfFonts} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>
      <MoviesShell>{children}</MoviesShell>
    </div>
  );
}
