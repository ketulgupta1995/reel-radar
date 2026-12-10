"use client";

import { useCallback, useEffect, useState } from "react";

// The planner's light/dark choice (Settings › Appearance). Per device, planner only: not synced, not shared with the other apps.
export type ThemeChoice = "system" | "light" | "dark";
export const THEME_KEY = "reel-radar-planner-theme";

// No key means System.
export function loadTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export function saveTheme(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Private mode or a full disk: the choice lasts until the page closes.
  }
}

// The first render is always System, so the server and the browser agree; the saved choice is read in an effect and put on
// the `.bf` wrapper as data-theme (globals.css reads it).
export function useTheme(): [ThemeChoice, (choice: ThemeChoice) => void] {
  const [theme, setTheme] = useState<ThemeChoice>("system");
  useEffect(() => setTheme(loadTheme()), []);
  useEffect(() => {
    const root = document.querySelector(".bf");
    if (!root) return;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
  }, [theme]);
  const choose = useCallback((choice: ThemeChoice) => {
    saveTheme(choice);
    setTheme(choice);
  }, []);
  return [theme, choose];
}

// The time of day the page ground is tinted for (globals.css): morning 5:00-11:00, midday to 16:00, evening to 21:00, then night.
export type Daypart = "morning" | "midday" | "evening" | "night";
export function daypart(hour: number): Daypart {
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 16) return "midday";
  if (hour >= 16 && hour < 21) return "evening";
  return "night";
}

// Puts data-daypart on the `.bf` wrapper after the first render (so the server and the browser agree), and checks again
// every ten minutes so a page left open follows the day.
export function useDaypart() {
  useEffect(() => {
    const root = document.querySelector(".bf");
    if (!root) return;
    const set = () => root.setAttribute("data-daypart", daypart(new Date().getHours()));
    set();
    const id = setInterval(set, 10 * 60 * 1000);
    return () => {
      clearInterval(id);
      root.removeAttribute("data-daypart");
    };
  }, []);
}
