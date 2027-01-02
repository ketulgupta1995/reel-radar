import { redirect } from "next/navigation";

// The old list of what keeps the numbers right; kept for a saved link.
export default function CatchUpPage() {
  redirect("/money/update");
}
