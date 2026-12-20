// Money's inline SVG icons (stroke icons, the shared look's style): one per spending category, plus a few for the pages.
import type { CategoryId } from "@/lib/money";

const PATHS = {
  food: ["M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2", "M7 2v20", "M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"],
  health: ["m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z", "m8.5 8.5 7 7"],
  groceries: ["M8 20a1 1 0 1 0 0 2 1 1 0 1 0 0-2", "M19 20a1 1 0 1 0 0 2 1 1 0 1 0 0-2", "M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"],
  shopping: ["M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z", "M3 6h18", "M16 10a4 4 0 0 1-8 0"],
  transport: ["M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2", "M7 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4", "M9 17h6", "M17 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4"],
  entertainment: ["M3 3h18v18H3z", "M7 3v18", "M17 3v18", "M3 12h18"],
  bills: ["M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5", "M9 18h6", "M10 22h4"],
  personal: ["M6 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6", "M6 15a3 3 0 1 0 0 6 3 3 0 1 0 0-6", "M20 4 8.12 15.88", "M14.47 14.48 20 20", "M8.12 8.12 12 12"],
  education: ["M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"],
  family: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
  other: ["M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z", "m3.3 7 8.7 5 8.7-5", "M12 22V12"],
  cash: ["M2 6h20v12H2z", "M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6", "M6 12h.01", "M18 12h.01"],
  file: ["M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z", "M14 2v4a2 2 0 0 0 2 2h4", "M10 9H8", "M16 13H8", "M16 17H8"],
  close: ["M18 6 6 18", "m6 6 12 12"],
  back: ["m15 18-6-6 6-6"],
} as const;

type MoneyIconName = keyof typeof PATHS;

// A category id the icon set doesn't know (a renamed or later one) shows the "other" box.
export function MoneyIcon({ name, size = 20, className = "" }: { name: MoneyIconName | CategoryId; size?: number; className?: string }) {
  const key = (name in PATHS ? name : "other") as MoneyIconName;
  return (
    <svg data-icon={key} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      {PATHS[key].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
