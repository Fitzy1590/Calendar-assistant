import { describe, expect, it } from "vitest";
import { rankVoices } from "./newsPlayer";
import { collapsedToRaw } from "./readAlong";
import { speechPieces } from "./reader";

describe("read-along", () => {
  it("maps collapsed text back to the raw text", () => {
    const raw = "  Hello \n  world ";
    const text = raw.replace(/\s+/g, " ").trim();
    const map = collapsedToRaw(raw);
    expect(map[text.indexOf("world")]).toBe(raw.indexOf("world"));
    expect(map[0]).toBe(2);
  });
  it("keeps where each spoken piece starts inside its block", () => {
    const blocks = ["One one. Two two. Three three.", "Next."];
    const out = speechPieces(blocks, 12);
    for (const p of out) expect(blocks[p.block].slice(p.offset, p.offset + p.text.length)).toBe(p.text);
    expect(out.at(-1)).toMatchObject({ block: 1, offset: 0 });
  });
});

describe("rankVoices", () => {
  const v = (name: string, lang: string) => ({ name, lang });
  it("puts natural voices first and drops other languages", () => {
    const out = rankVoices(
      [v("Microsoft Zira", "en-US"), v("Hortense", "fr-FR"), v("Microsoft Aria Online (Natural)", "en-US"), v("Libby", "en-GB")],
      "en-US",
    );
    expect(out.map((x) => x.name)).toEqual(["Microsoft Aria Online (Natural)", "Microsoft Zira", "Libby"]);
  });
});
