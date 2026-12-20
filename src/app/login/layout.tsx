import { ReactNode } from "react";
import { bfFonts } from "@/components/bfFonts";

// Sign-in in the apps' shared look (bf tokens and faces, always dark, gold accent).
export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className={`bf ${bfFonts} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>
      {children}
    </div>
  );
}
