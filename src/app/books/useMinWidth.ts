import { useEffect, useState } from "react";

/** Whether the window is at least `px` wide. False on the first render (it is read in an effect), so the first render is the phone's. */
export function useMinWidth(px: number): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(`(min-width: ${px}px)`);
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, [px]);
  return wide;
}
