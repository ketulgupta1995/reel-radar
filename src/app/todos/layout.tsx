import { bfFonts } from "@/components/bfFonts";

// The Daily Planner (Bold focus look; plan in .scratch/planner-revamp/spec.md). The faces come from components/bfFonts.

export const metadata = { title: "Daily Planner" };

export default function PlannerLayout({ children }: { children: React.ReactNode }) {
  return <div className={`bf ${bfFonts} min-h-screen bg-bf-bg font-bfd text-bf-ink`}>{children}</div>;
}
