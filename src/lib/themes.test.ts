import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { accentText, contrastRatio, luminance, readableOn, resolveAccent, CONTRAST_ACCENT, THEME_ACCENT, THEME_ACCENTS } from "./themes";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const themes: Record<string, Record<string, string>> = {};
for (const m of css.matchAll(/\[data-theme="([\w-]+)"\]\s*\{([^}]*)\}/g)) {
  themes[m[1]] = {
    ...themes[m[1]],
    ...Object.fromEntries([...m[2].matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\b/gi)].map((x) => [x[1], x[2]])),
  };
}
const ACCENTS = ["#2f5d8a", "#4f6b3a", "#b4532a", "#b8860b", "#8a3a55", "#50606e", "#ffffff", "#000000", "#ffd24a"];

describe("theme tokens (read from styles.css)", () => {
  it("defines every theme", () => {
    expect(Object.keys(themes).sort()).toEqual(
      [
        "arcade",
        "arctic",
        "ribbon",
        "artdeco",
        "solarpunk",
        "her",
        "pulsememphis",
        "pulseisotype",
        "spaceage",
        "isotype",
        "bento",
        "corpmemphis",
        "swiss",

        "contrast",
        "crimson",
        "deepspace",
        "dusk",
        "editorial",
        "ember",
        "forest",
        "glass",
        "graphite",
        "ink",
        "lagoon",
        "lavender",
        "linear-dark",
        "midnight",
        "mocha",
        "obsidian",
        "moss",
        "neumorphic",
        "nord",
        "notion-minimal",
        "ocean",
        "oled",
        "paper",
        "pastel",
        "porcelain",
        "rosegold",
        "sand",
        "sky",
        "slate",
        "solarized",
        "sunset",
        "synthwave",
        "terminal",
        "tokyo",
        "warm-editorial",
      ].sort(),
    );
  });
  for (const [name, t] of Object.entries(themes)) {
    it(`${name}: text, muted and status colours are readable (AA; AAA for contrast)`, () => {
      const min = name === "contrast" ? 7 : 4.5;
      for (const bg of ["bg", "surface", "surface-2"]) expect(contrastRatio(t.text, t[bg]), `text on ${bg}`).toBeGreaterThanOrEqual(min);
      for (const bg of ["surface", "surface-2"]) expect(contrastRatio(t.muted, t[bg]), `muted on ${bg}`).toBeGreaterThanOrEqual(min);
      for (const c of ["ok", "warn", "bad"]) expect(contrastRatio(t[c], t.surface), c).toBeGreaterThanOrEqual(min);
    });
    it(`${name}: outlines are visible against the page`, () => {
      expect(contrastRatio(t["line-strong"], t.bg)).toBeGreaterThanOrEqual(name === "contrast" ? 7 : 1.3);
    });
  }
  it("oled is true black and contrast is black and white", () => {
    expect(themes.oled.bg).toBe("#000000");
    expect(themes.contrast.text).toBe("#ffffff");
  });
});

describe("accent as text", () => {
  it("is readable (4.5:1) on every theme's surface for the preset accents and extremes", () => {
    for (const [name, t] of Object.entries(themes))
      for (const a of ACCENTS) expect(contrastRatio(accentText(a, t.surface), t.surface), `${a} on ${name}`).toBeGreaterThanOrEqual(4.5);
  });
  it("keeps the accent when it already reads well, and never moves a readable one", () => {
    expect(accentText("#2f5d8a", "#fbf9f4")).toBe("#2f5d8a");
    expect(accentText("#2f5d8a", "#16241c")).not.toBe("#2f5d8a");
  });
});

describe("accent helpers", () => {
  it("picks a readable text colour for any accent", () => {
    for (const a of ACCENTS) expect(contrastRatio(readableOn(a), a), a).toBeGreaterThanOrEqual(4.5);
  });
  it("the high-contrast accent has AAA contrast on black", () => {
    expect(contrastRatio(CONTRAST_ACCENT, "#000000")).toBeGreaterThanOrEqual(7);
  });
  it("ratios are 1 to 21", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#777777", "#777777")).toBe(1);
  });
});

describe("note colours", () => {
  // each note is its colour softened toward surface-2 (55%), then tinted into the surface (32%): see .note in styles.css
  const mix = (a: string, b: string, t: number) => {
    const n = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [x, y] = [n(a), n(b)];
    return (
      "#" +
      x
        .map((v, i) =>
          Math.round(v * t + y[i] * (1 - t))
            .toString(16)
            .padStart(2, "0"),
        )
        .join("")
    );
  };
  const sets = [...css.matchAll(/(\[data-theme[^{]*|:root[^{]*)\{\s*(--n-yellow[^}]*)\}/g)].map((m) => ({
    selector: m[1],
    colours: Object.fromEntries([...m[2].matchAll(/--n-(\w+):\s*(#[0-9a-f]{6})/gi)].map((x) => [x[1], x[2]])),
  }));
  it("has a light and a dark palette", () => expect(sets.length).toBe(2));
  for (const [name, t] of Object.entries(themes)) {
    it(`${name}: text stays readable on every note colour`, () => {
      const dark = luminance(t.surface) < 0.4;
      const set = sets.find((x) => (dark ? x.selector.includes('"ink"') : x.selector.includes('"sand"')))!;
      for (const [c, hex] of Object.entries(set.colours)) {
        if (c === "ink") continue;
        const bg = mix(mix(hex, t["surface-2"], 0.55), t.surface, 0.32);
        expect(contrastRatio(t.text, bg), `${c} note`).toBeGreaterThanOrEqual(name === "contrast" ? 7 : 4.5);
        expect(contrastRatio(t.muted, bg), `${c} note, muted`).toBeGreaterThanOrEqual(name === "contrast" ? 7 : 4.5);
      }
    });
  }
});

describe("each theme's own accent", () => {
  it("has one for every theme except high contrast", () => {
    expect(Object.keys(THEME_ACCENTS).sort()).toEqual(
      Object.keys(themes)
        .filter((n) => n !== "contrast")
        .sort(),
    );
  });
  for (const [name, a] of Object.entries(THEME_ACCENTS)) {
    it(`${name}: button text, outlines and accent text are readable`, () => {
      const t = themes[name];
      expect(contrastRatio(readableOn(a), a), "text on accent button").toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(a, t.bg), "accent against page").toBeGreaterThanOrEqual(3);
      expect(contrastRatio(a, t.surface), "accent against surface").toBeGreaterThanOrEqual(3);
      expect(contrastRatio(accentText(a, t.surface), t.surface), "accent as text").toBeGreaterThanOrEqual(4.5);
    });
  }
  it("resolves: high contrast wins, a chosen colour is kept, otherwise the theme's own", () => {
    expect(resolveAccent("contrast", THEME_ACCENT, false)).toBe(CONTRAST_ACCENT);
    expect(resolveAccent("contrast", "#123456", false)).toBe(CONTRAST_ACCENT);
    expect(resolveAccent("lavender", "#123456", false)).toBe("#123456");
    expect(resolveAccent("lavender", THEME_ACCENT, false)).toBe(THEME_ACCENTS.lavender);
    expect(resolveAccent("system", THEME_ACCENT, true)).toBe(THEME_ACCENTS.ink);
    expect(resolveAccent("system", THEME_ACCENT, false)).toBe(THEME_ACCENTS.paper);
  });
});
