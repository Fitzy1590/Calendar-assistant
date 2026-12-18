import { describe, expect, it } from "vitest";
import { pictogramRows } from "./pictogram";

describe("pictogramRows", () => {
  it("one mark per item up to the cap, then +N", () => {
    const [a, b, c] = pictogramRows([
      { label: "Events", total: 3 },
      { label: "Tasks", total: 15 },
      { label: "Bills", total: -2 },
    ]);
    expect(a).toMatchObject({ marks: 3, more: 0 });
    expect(b).toMatchObject({ marks: 12, more: 3 });
    expect(c).toMatchObject({ total: 0, marks: 0, more: 0 });
  });
});
