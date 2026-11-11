import { describe, expect, it } from "vitest";
import { rangeFrom } from "./YearSlider";

describe("rangeFrom (two-knob slider)", () => {
  it("keeps order when the moving knob stays on its side", () => {
    expect(rangeFrom(10, 50, 100)).toEqual([10, 50]);
  });
  it("swaps the knobs when one is dragged past the other", () => {
    expect(rangeFrom(80, 50, 100)).toEqual([50, 80]);
  });
  it("clamps to the track and never returns an empty range", () => {
    expect(rangeFrom(-5, 50, 100)).toEqual([0, 50]);
    expect(rangeFrom(50, 50, 100)).toEqual([50, 51]);
    expect(rangeFrom(100, 100, 100)).toEqual([99, 100]);
  });
});
