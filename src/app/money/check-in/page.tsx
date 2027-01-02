import { redirect } from "next/navigation";

// The weekly check-in is gone: a bank statement does its work. Kept for a saved link.
export default function CheckInPage() {
  redirect("/money/update");
}
