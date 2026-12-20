import { ReactNode } from "react";
import { bfFonts } from "@/components/bfFonts";
import { PianoProvider } from "./PianoProvider";

// Piano in the shared look (the Planner's and Reel Radar's `bf` tokens and faces, always dark, gold accent).
// The keyboard drawings keep their ivory, ebony and crimson felt (`pn-*`).
export default function PianoLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${bfFonts} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>
      <PianoProvider>{children}</PianoProvider>
    </div>
  );
}
