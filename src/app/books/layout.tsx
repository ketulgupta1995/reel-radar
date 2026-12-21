import { ReactNode } from "react";
import { AppFrame } from "@/components/AppFrame";
import { bfFonts } from "@/components/bfFonts";

// Books in the shared look (the Planner's and Reel Radar's `bf` tokens and faces, always dark, gold accent).
// Three tabs (Library is current on a book too, by its prefix): a phone gets the bottom bar (not on a book's page), a laptop the rail. Server component: no functions in props.
export default function BooksLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${bfFonts} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>
      <AppFrame
        app="books"
        label="Books"
        barOnTabs
        tabs={[
          { href: "/books", label: "Library", icon: "book" },
          { href: "/books/highlights", label: "Highlights", icon: "highlight" },
          { href: "/books/stats", label: "Stats", icon: "log" },
        ]}
      >
        {children}
      </AppFrame>
    </div>
  );
}
