import { Archivo, JetBrains_Mono } from "next/font/google";

// The shared look's faces (the Planner's and Reel Radar's): Archivo for everything, JetBrains Mono for kickers and figures.
// next/font serves both from this site. Put `bfFonts` on the `.bf` wrapper.
const display = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-bf-display", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-bf-mono", display: "swap" });

export const bfFonts = `${display.variable} ${mono.variable}`;
