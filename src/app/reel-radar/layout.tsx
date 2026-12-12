import { Archivo, JetBrains_Mono } from "next/font/google";
import { MoviesShell } from "./Shell";

// Reel Radar, the movie app (revamp plan in .scratch/movies-revamp/spec.md): the Planner's look,
// always dark. next/font serves both faces from this site.
const display = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-bf-display", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-bf-mono", display: "swap" });

export const metadata = { title: "Reel Radar" };

export default function MoviesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${display.variable} ${mono.variable} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>
      <MoviesShell>{children}</MoviesShell>
    </div>
  );
}
