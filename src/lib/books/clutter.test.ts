import { describe, expect, it } from "vitest";
import { withoutClutter } from "./clutter";

describe("withoutClutter", () => {
  it.each([
    ["Read it at https://example.com/a?b=1, then come back.", "Read it at, then come back."],
    ["See www.example.org/page.", "See."],
    ["The paper (https://example.com/x) is short.", "The paper is short."],
    ["It works [12].", "It works."],
    ["It works.[1, 3] So does this [4–6].", "It works. So does this."],
    ["Nobody knows[citation needed] why.", "Nobody knows why."],
    ["Sleep helps (Smith, 2019).", "Sleep helps."],
    ["Sleep helps (Smith & Jones, 2019a; Lee et al., 2020, pp. 3–9) a lot.", "Sleep helps a lot."],
    ["Sleep helps (see van Dijk and O’Neil, 2001) a lot.", "Sleep helps a lot."],
  ])("%s", (text, spoken) => expect(withoutClutter(text)).toBe(spoken));

  it.each([
    "The war (1914–1918) changed it.",
    "He left (in May, 2019) for good.",
    "It closed (March, 2019) at last.",
    "In [1984] he wrote it.",
    "She smiled (he did not) and left.",
    "Booking.com and U.S. rules.",
    "* * *",
  ])("leaves alone: %s", (text) => expect(withoutClutter(text)).toBe(text));

  it("is empty when there was nothing else", () => {
    expect(withoutClutter("https://example.com/a.")).toBe("");
    expect(withoutClutter("[12]")).toBe("");
  });

  it("stays quick on long odd text", () => {
    const start = Date.now();
    withoutClutter(`(${"Aa ".repeat(60)}x)`.repeat(50));
    withoutClutter(`(${"A-".repeat(95)}!)`.repeat(50));
    withoutClutter(`${" ".repeat(20_000)}x`);
    expect(Date.now() - start).toBeLessThan(1500);
  });
});
