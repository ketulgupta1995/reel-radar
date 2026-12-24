import { ReactNode } from "react";
import { AppFrame } from "@/components/AppFrame";
import { bfFonts } from "@/components/bfFonts";
import { Source_Serif_4 } from "next/font/google";

// The reading face: the `font-serif` text of a book (Tailwind's serif stack starts with this variable).
const reading = Source_Serif_4({ subsets: ["latin"], variable: "--font-reading", display: "swap" });

// Books in the shared look (the Planner's and Reel Radar's `bf` tokens and faces, always dark, gold accent).
// Three tabs (Library is current on a book too, by its prefix): a phone gets the bottom bar (not on a book's page), a laptop the rail (neither on a book's page). Server component: no functions in props.
export default function BooksLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${bfFonts} ${reading.variable} min-h-screen break-words bg-bf-bg font-bfd text-bf-ink`}>
      <AppFrame
        app="books"
        label="Books"
        barOnTabs
        railOnTabs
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
