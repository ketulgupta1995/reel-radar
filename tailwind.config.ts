import type { Config } from "tailwindcss";
// bf-*: the shared Bold focus palette (Planner, Reel Radar, Piano, Books, Money), set as CSS variables in globals.css so it follows the device's light or dark setting.
const bf = (name: string) => `rgb(var(--bf-${name}) / <alpha-value>)`;
export default {
  // dark: follows the planner's theme the same way the palette does (globals.css): the device, unless Settings › Appearance forced light or dark.
  darkMode: ["variant", ["@media (prefers-color-scheme: dark) { &:where(:not(.bf[data-theme=light] *)) }", "&:where(.bf[data-theme=dark] *)"]],
  content: ["./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#07070c",
        panel: "#11111a",
        gold: "#f6c453",
        // pn-*: the piano keyboard drawings (ivory and ebony keys, the crimson key-rail felt); Piano's pages use the bf-* look.
        pn: { ivory: "#f3ead8", ebony: "#140c0f", brass: "#d4a64a", crimson: "#9a2133" },
        // rd-*: the book page's paper colours (Books' display settings).
        rd: { sepia: "#f4ecd8", "sepia-ink": "#5b4636", paper: "#faf8f3", "paper-ink": "#1d1b17", night: "#000000", "night-ink": "#a39e94" },
        // bk-*: the Books library's shelf plank and the articles' sheets of paper.
        bk: { shelf: "#3a332b", sheet: "#f4f1ea", sheet2: "#e6e2d8", sheet3: "#d8d3c7", ink: "#1d1b17" },
        bf: { bg: bf("bg"), s1: bf("s1"), s2: bf("s2"), ink: bf("ink"), muted: bf("muted"), line: bf("line"), late: bf("late"), water: bf("water"), "water-ink": bf("water-ink"), ontag: "#0b0b0d" },
      },
      fontFamily: { serif: ["var(--font-reading, Georgia)", "Georgia", "Cambria", "serif"], bfd: ["var(--font-bf-display)", "system-ui", "sans-serif"], bfm: ["var(--font-bf-mono)", "ui-monospace", "monospace"] },
    },
  },
  plugins: [],
} satisfies Config;
