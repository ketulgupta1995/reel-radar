import { ReactNode } from "react";
import { AppFrame } from "@/components/AppFrame";
import { bfFonts } from "@/components/bfFonts";

// Books in the shared look (the Planner's and Reel Radar's `bf` tokens and faces, always dark, gold accent).
// One tab (current on a book too, by its prefix), so a phone gets only the top row; a laptop gets the rail. Server component: no functions in props.
export default function BooksLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${bfFonts} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>
      <AppFrame app="books" label="Books" tabs={[{ href: "/books", label: "Library", icon: "book" }]}>
        {children}
      </AppFrame>
    </div>
  );
}
