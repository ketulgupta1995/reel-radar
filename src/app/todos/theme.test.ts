// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { render } from "@testing-library/react";
import { THEME_KEY, daypart, loadTheme, saveTheme, useDaypart } from "./theme";
import { motionOK, transitionName, withTransition } from "./motion";

afterEach(() => vi.restoreAllMocks());

describe("planner theme", () => {
  it("is System with no key, or with a value it doesn't know", () => {
    expect(loadTheme()).toBe("system");
    localStorage.setItem(THEME_KEY, "sepia");
    expect(loadTheme()).toBe("system");
  });

  it("saves light and dark, and clears the key for System", () => {
    saveTheme("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(loadTheme()).toBe("dark");
    saveTheme("light");
    expect(loadTheme()).toBe("light");
    saveTheme("system");
    expect(localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it("survives a browser that refuses storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(loadTheme()).toBe("system");
    expect(() => saveTheme("dark")).not.toThrow();
    expect(() => saveTheme("system")).not.toThrow();
  });
});

describe("time of day", () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("splits the day into morning, midday, evening and night", () => {
    expect([4, 5, 10, 11, 15, 16, 20, 21, 0].map(daypart)).toEqual(["night", "morning", "morning", "midday", "midday", "evening", "evening", "night", "night"]);
  });

  it("tints the planner wrapper after the first render, follows the clock, and lets go on unmount", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 8, 10, 55));
    const root = document.createElement("div");
    root.className = "bf";
    document.body.append(root);
    const Probe = () => {
      useDaypart();
      return null;
    };
    const view = render(createElement(Probe));
    expect(root.getAttribute("data-daypart")).toBe("morning");
    vi.advanceTimersByTime(10 * 60 * 1000); // 11:05
    expect(root.getAttribute("data-daypart")).toBe("midday");
    view.unmount();
    expect(root.hasAttribute("data-daypart")).toBe(false);
  });

  it("does nothing without the planner wrapper", () => {
    const Probe = () => {
      useDaypart();
      return null;
    };
    expect(() => render(createElement(Probe)).unmount()).not.toThrow();
  });
});

describe("motion", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is off without matchMedia, when reduced motion is asked for, or when matchMedia throws", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(motionOK()).toBe(false);
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    expect(motionOK()).toBe(false);
    vi.stubGlobal("matchMedia", () => {
      throw new Error("no");
    });
    expect(motionOK()).toBe(false);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("no-preference") }));
    expect(motionOK()).toBe(true);
  });

  it("runs a change inside a view transition only when motion is on and the browser has one", () => {
    const update = vi.fn();
    withTransition(update); // no matchMedia in jsdom
    expect(update).toHaveBeenCalledTimes(1);
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("no-preference") }));
    withTransition(update); // no startViewTransition in jsdom
    expect(update).toHaveBeenCalledTimes(2);
    const start = vi.fn((cb: () => void) => cb());
    Object.assign(document, { startViewTransition: start });
    withTransition(update);
    expect(start).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(3);
    delete (document as { startViewTransition?: unknown }).startViewTransition;
  });

  it("makes CSS-safe transition names", () => {
    expect(transitionName("a b:c/1")).toBe("task-abc1");
  });
});
