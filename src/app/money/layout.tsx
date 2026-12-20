import { ReactNode } from "react";
import { bfFonts } from "@/components/bfFonts";

// Money in the shared look (the Planner's and Reel Radar's `bf` tokens and faces, always dark, gold accent).
export const metadata = { title: "Money" };

export default function MoneyLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${bfFonts} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>
      {children}
    </div>
  );
}
