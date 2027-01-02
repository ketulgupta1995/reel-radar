import { ReactNode } from "react";
import { Plus_Jakarta_Sans } from "next/font/google";

// Money in the shared look (the `bf` tokens, always dark, gold accent) with a rounder face of its own. latin-ext has the ₹.
const display = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-bf-display", display: "swap" });
export const metadata = { title: "Money" };

export default function MoneyLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${display.variable} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>
      {children}
    </div>
  );
}
