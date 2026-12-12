import { render } from "@testing-library/react";
import { vi } from "vitest";
import { MoviesShell } from "@/app/reel-radar/Shell";

// Renders a movie-app page inside its shell (provider, tabs, title sheet), as the layout does.
export const renderMovies = (page: React.ReactNode) => render(<MoviesShell>{page}</MoviesShell>);

// Makes useLaptop() true (or false) for the next render.
export function stubLaptop(on = true) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((q: string) => ({ matches: on && q.includes("1024"), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  );
}
