import { describe, expect, it } from "vitest";
import { agoLabel } from "./ui";

describe("agoLabel", () => {
  const now = 10 * 24 * 60 * 60_000;
  it("says how long ago a mark was left", () => {
    expect(agoLabel(now - 30_000, now)).toBe("just now");
    expect(agoLabel(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(agoLabel(now - 3 * 60 * 60_000, now)).toBe("3 h ago");
    expect(agoLabel(now - 25 * 60 * 60_000, now)).toBe("yesterday");
    expect(agoLabel(now - 4 * 24 * 60 * 60_000, now)).toBe("4 days ago");
  });
});
