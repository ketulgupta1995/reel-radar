import { describe, expect, it } from "vitest";
import { placeMover } from "./bookPlaces";

describe("placeMover", () => {
  it("finds a sentence in its new chapter, with a note number gone from it", () => {
    const move = placeMover([["One", "It rained.", "The war12 began.", "Two", "It ended."]], [["One", "It rained.", "The war began."], ["Two", "It ended."]]);
    expect(move({ chapter: 0, sentence: 2 })).toEqual({ chapter: 0, sentence: 2, exact: true });
    expect(move({ chapter: 0, sentence: 4 })).toEqual({ chapter: 1, sentence: 1, exact: true });
  });

  it("tells repeated sentences apart by what is around them", () => {
    const move = placeMover([["Yes.", "A went out.", "B went out.", "Yes.", "C came in."]], [["New text.", "Yes.", "A went out."], ["B went out.", "Yes.", "C came in."]]);
    expect(move({ chapter: 0, sentence: 0 })).toMatchObject({ chapter: 0, sentence: 1 });
    expect(move({ chapter: 0, sentence: 3 })).toMatchObject({ chapter: 1, sentence: 1 });
  });

  it("finds a sentence that is now cut differently", () => {
    const move = placeMover([["Start.", "He went home and slept soundly."]], [["Start.", "He went home", "and slept soundly."]]);
    expect(move({ chapter: 0, sentence: 1 })).toEqual({ chapter: 0, sentence: 1, exact: true });
  });

  it("goes to the nearest sentence still there when its own is gone, and copes with places outside the book", () => {
    const move = placeMover([["Alpha here.", "Bravo here.", "A footnote text.", "Charlie here."]], [["Alpha here.", "Bravo here.", "Charlie here."]]);
    expect(move({ chapter: 0, sentence: 2 })).toEqual({ chapter: 0, sentence: 1, exact: false });
    expect(move({ chapter: 0, sentence: 99 })).toMatchObject({ chapter: 0, sentence: 2 });
    expect(move({ chapter: 7, sentence: 0 })).toEqual({ chapter: 0, sentence: 0, exact: false });
  });
});
