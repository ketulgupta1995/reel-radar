import { describe, expect, it } from "vitest";
import { MAX_SAYING, applySayings, cleanSaying, sayingsKey } from "./sayings";

describe("applySayings", () => {
  it("replaces whole words in any case, longer words first, and leaves parts of words alone", () => {
    const sayings = [
      { word: "Rao", say: "Rau" },
      { word: "Mr. Rao", say: "Mister Rau" },
      { word: "Ng", say: "Ing" },
    ];
    expect(applySayings("Mr. Rao met rao. Raoul didn't.", sayings)).toBe("Mister Rau met Rau. Raoul didn't.");
    expect(applySayings("Ng and Ngozi, and Ñg.", sayings)).toBe("Ing and Ngozi, and Ñg.");
    expect(applySayings("Café Zoë", [{ word: "zoë", say: "Zoey" }, { word: " ", say: "x" }])).toBe("Café Zoey");
    expect(applySayings("a (b) c", [{ word: "(b)", say: "bee" }])).toBe("a bee c");
  });
  it("changes nothing without sayings", () => {
    expect(applySayings("Same text.", [])).toBe("Same text.");
  });
});

describe("sayingsKey and cleanSaying", () => {
  it("gives the same key whatever the order, and a new one for a change", () => {
    const a = sayingsKey([{ word: "B", say: "1" }, { word: "a", say: "2" }]);
    expect(a).toBe(sayingsKey([{ word: "a", say: "2" }, { word: "b", say: "1" }]));
    expect(a).not.toBe(sayingsKey([{ word: "a", say: "3" }, { word: "b", say: "1" }]));
    expect(sayingsKey([])).toBe("");
  });
  it("trims, cuts to size, and refuses an empty side", () => {
    expect(cleanSaying("  Rao ", " Rau ")).toEqual({ word: "Rao", say: "Rau" });
    expect(cleanSaying("x".repeat(80), "y")!.word).toHaveLength(MAX_SAYING);
    expect(cleanSaying(" ", "Rau")).toBeNull();
    expect(cleanSaying("Rao", "")).toBeNull();
  });
});
