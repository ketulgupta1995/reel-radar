import { describe, expect, it } from "vitest";
import { quoteStarts, splitDialogue } from "./dialogue";

const n = (text: string) => ({ text, quoted: false });
const q = (text: string) => ({ text, quoted: true });

describe("splitDialogue", () => {
  it("leaves a sentence without quotes as narration", () => {
    expect(splitDialogue("The clock was fast.")).toEqual({ parts: [n("The clock was fast.")], end: null });
  });

  it("separates curly-quoted speech from the narration around it, without the quote marks", () => {
    expect(splitDialogue("“Just one loaf,” she said, smiling at the baker.").parts).toEqual([q("Just one loaf,"), n("she said, smiling at the baker.")]);
    expect(splitDialogue("She said, “Come in.” Then she left.").parts).toEqual([n("She said,"), q("Come in."), n("Then she left.")]);
  });

  it("handles straight double quotes", () => {
    expect(splitDialogue('"Wait," he said. "Not yet."').parts).toEqual([q("Wait,"), n("he said."), q("Not yet.")]);
  });

  it("handles British single quotes, but not apostrophes", () => {
    expect(splitDialogue("‘I don’t know,’ said Alice, ‘what o’clock it is.’").parts).toEqual([
      q("I don’t know,"),
      n("said Alice,"),
      q("what o’clock it is."),
    ]);
    expect(splitDialogue("It was the boys’ books.").parts).toEqual([n("It was the boys’ books.")]);
    expect(splitDialogue("He paid him back in full‘ which was odd.").parts).toEqual([n("He paid him back in full‘ which was odd.")]);
  });

  it("drops punctuation left between quotes", () => {
    expect(splitDialogue("“Yes.” “No.”").parts).toEqual([q("Yes."), q("No.")]);
  });

  it("carries an open quote into the sentence and out of it", () => {
    expect(splitDialogue("I went home.", "double")).toEqual({ parts: [q("I went home.")], end: "double" });
    expect(splitDialogue("Then I slept.” He yawned.", "double")).toEqual({ parts: [q("Then I slept."), n("He yawned.")], end: null });
    expect(splitDialogue("“I went home.")).toEqual({ parts: [q("I went home.")], end: "double" });
  });

  it("ignores a stray or nested quote mark inside speech", () => {
    expect(splitDialogue("“He said ‘run’ to me.” She ran.").parts).toEqual([q("He said run to me."), n("She ran.")]);
    // Single quotes inside single quotes are ambiguous; the closing mark stays (it isn't read out).
    expect(splitDialogue("‘He said ‘no’ then.’", null).parts).toEqual([q("He said no"), n("then.’")]);
    expect(splitDialogue("A closing ” alone.").parts).toEqual([n("A closing  alone.")]);
  });
});

describe("quoteStarts", () => {
  it("knows which sentences start inside a speech that spans sentences", () => {
    expect(quoteStarts(["“I went home.", "I slept.", "I woke.”", "She laughed."])).toEqual([null, "double", "double", null]);
  });

  it("gives up on a quote that never closes after a few sentences without quotes", () => {
    expect(quoteStarts(["He said “wait.", "One.", "Two.", "Three.", "Four.", "Five."])).toEqual([null, "double", "double", "double", "double", null]);
  });
});
