// Money's inline SVG icons (stroke icons, the shared look's style): one per spending category, plus a few for the pages.
import type { CategoryId } from "@/lib/money/money";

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
  next: ["m9 18 6-6-6-6"],
  plus: ["M12 5v14", "M5 12h14"],
  check: ["M20 6 9 17l-5-5"],
  alert: ["M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z", "M12 9v4", "M12 17h.01"],
  wallet: ["M3 6h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm0 0a2 2 0 0 1 2-2h12v2", "M16 13h.01"],
  grow: ["M22 7 13.5 15.5 8.5 10.5 2 17", "M16 7h6v6"],
  bank: ["M3 21h18", "M5 21V10", "M10 21V10", "M14 21V10", "M19 21V10", "M12 3 3 8v2h18V8Z"],
  gear: ["M4 7h10", "M18 7h2", "M4 17h2", "M10 17h10", "M16 5a2 2 0 1 0 0 4 2 2 0 1 0 0-4", "M8 15a2 2 0 1 0 0 4 2 2 0 1 0 0-4"],
  clock: ["M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20", "M12 6v6l4 2"],
  eye: ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z", "M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6"],
  eyeOff: ["M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a18 18 0 0 1-2.6 3.6", "M6.6 6.6A17.6 17.6 0 0 0 2 12s3.5 7 10 7a10.6 10.6 0 0 0 5.4-1.6", "M9.9 9.9a3 3 0 0 0 4.2 4.2", "M3 3l18 18"],
  lock: ["M5 11h14v10H5z", "M8 11V7a4 4 0 0 1 8 0v4"],
  target: ["M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20", "M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8"],
  shield: ["M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5z"],
  house: ["m3 11 9-8 9 8", "M5 10v11h14V10", "M10 21v-6h4v6"],
  me: ["M12 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8", "M4 21a8 8 0 0 1 16 0"],
  import: ["M12 3v12", "m7 10 5 5 5-5", "M5 21h14"],
  calendar: ["M3 5h18v16H3z", "M3 10h18", "M8 2v5", "M16 2v5"],
  more: ["M5 12h.01", "M12 12h.01", "M19 12h.01"],
  search: ["M11 3a8 8 0 1 0 0 16 8 8 0 1 0 0-16", "m21 21-4.3-4.3"],
  erase: ["M9 5h12v14H9l-6-7Z", "m18 9-6 6", "m12 9 6 6"],
} as const;

export type MoneyIconName = keyof typeof PATHS;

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
