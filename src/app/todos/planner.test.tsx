// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { Todo, getTodayDate, shiftDate } from "@/lib/todos";
import {
  clampStart,
  fmtDuration,
  fmtTime,
  formatDate,
  formatShortDate,
  getRelativeDateLabel,
  LengthSelect,
  layoutBlocks,
  parseLength,
  snap,
  useBlockResize,
} from "./planner";

const todo = (id: string, extra: Partial<Todo> = {}): Todo => ({
  id,
  text: id,
  completed: false,
  createdAt: "2026-03-01T00:00:00.000Z",
  start: 540,
  duration: 60,
  ...extra,
});

// jsdom has no PointerEvent; a MouseEvent with the pointer type carries clientY just as well.
const pointer = (target: EventTarget, type: string, clientY: number) =>
  act(() => {
    target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientY }));
  });

afterEach(() => vi.useRealTimers());

describe("formatting", () => {
  it("formats times, lengths and dates", () => {
    expect(fmtTime(0)).toBe("12 AM");
    expect(fmtTime(13 * 60 + 5)).toBe("1:05 PM");
    expect(fmtDuration(120)).toBe("2h");
    expect(fmtDuration(90)).toBe("1h 30m");
    expect(fmtDuration(45)).toBe("45m");
    expect(snap(52)).toBe(45);
    expect(clampStart(1430, 60)).toBe(1380);
    expect(clampStart(-5, 60)).toBe(0);
    expect(formatShortDate("2026-03-02")).toBe("Mar 2");
    expect(formatDate("2026-03-02")).toBe("Mon, Mar 2, 2026");
  });

  it("names today, yesterday and tomorrow", () => {
    const today = getTodayDate();
    expect(getRelativeDateLabel(today)).toBe("Today");
    expect(getRelativeDateLabel(shiftDate(today, -1))).toBe("Yesterday");
    expect(getRelativeDateLabel(shiftDate(today, 1))).toBe("Tomorrow");
    expect(getRelativeDateLabel("2026-03-02")).toBe("Mon, Mar 2, 2026");
  });
});

describe("layoutBlocks", () => {
  it("draws overlapping blocks one after another and leaves the rest in place", () => {
    const lanes = layoutBlocks([
      todo("a", { start: 540, duration: 60 }),
      todo("b", { start: 570, duration: 60 }),
      todo("c", { start: 600, duration: undefined }), // default length
      todo("d", { start: 720, duration: 30 }),
    ]);
    expect(lanes.get("a")).toEqual({ lane: 0, lanes: 1, shift: 0 });
    expect(lanes.get("b")).toEqual({ lane: 0, lanes: 1, shift: 30 }); // 10:00
    expect(lanes.get("c")).toEqual({ lane: 0, lanes: 1, shift: 60 }); // 11:00
    expect(lanes.get("d")).toEqual({ lane: 0, lanes: 1, shift: 0 });
  });

  it("treats a short block as taking the height it is drawn at", () => {
    // A 15-minute block is drawn ~21 minutes tall, so one starting right after is pushed below it.
    const lanes = layoutBlocks([todo("a", { start: 540, duration: 15 }), todo("b", { start: 555, duration: 15 })]);
    expect(lanes.get("b")?.shift).toBeCloseTo(5.625);
  });
});

describe("custom lengths", () => {
  it("parses typed lengths", () => {
    expect(parseLength("50")).toBe(50);
    expect(parseLength("50m")).toBe(50);
    expect(parseLength("1h 20m")).toBe(80);
    expect(parseLength("1h20")).toBe(80);
    expect(parseLength("1.5h")).toBe(90);
    expect(parseLength(" 2H ")).toBe(120);
    expect(parseLength("0")).toBeNull();
    expect(parseLength("25h")).toBeNull();
    expect(parseLength("soon")).toBeNull();
  });

  it("offers Custom… and keeps a typed length", () => {
    const onChange = vi.fn();
    const { rerender } = render(<LengthSelect value={60} onChange={onChange} label="Length" />);
    fireEvent.change(screen.getByLabelText("Length"), { target: { value: "custom" } });
    const box = screen.getByLabelText("Length") as HTMLInputElement;
    expect(box.tagName).toBe("INPUT");
    expect(box.value).toBe("1h");
    fireEvent.change(box, { target: { value: "1h 20m" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onChange).toHaveBeenCalledWith(80);
    rerender(<LengthSelect value={80} onChange={onChange} label="Length" />);
    const select = screen.getByLabelText("Length") as HTMLSelectElement;
    expect(select.value).toBe("80");
    expect(screen.getByRole("option", { name: "1h 20m" })).toBeTruthy();
  });

  it("drops a bad or cancelled length", () => {
    const onChange = vi.fn();
    render(<LengthSelect value={30} onChange={onChange} label="Length" />);
    fireEvent.change(screen.getByLabelText("Length"), { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Length"), { target: { value: "lots" } });
    expect(screen.getByLabelText("Length").getAttribute("aria-invalid")).toBe("true");
    fireEvent.blur(screen.getByLabelText("Length"));
    fireEvent.change(screen.getByLabelText("Length"), { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Length"), { target: { value: "45" } });
    fireEvent.keyDown(screen.getByLabelText("Length"), { key: "Escape" });
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Length").tagName).toBe("SELECT");
  });

  it("picks a preset straight away", () => {
    const onChange = vi.fn();
    render(<LengthSelect value={30} onChange={onChange} label="Length" />);
    fireEvent.change(screen.getByLabelText("Length"), { target: { value: "90" } });
    expect(onChange).toHaveBeenCalledWith(90);
  });
});
