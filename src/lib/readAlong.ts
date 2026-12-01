/**
 * Read-along highlighting: paints the sentence and word being spoken with the CSS Custom Highlight API
 * (no DOM changes, so the sanitised article HTML stays untouched). Browsers without it just don't highlight.
 */

/** Index in the whitespace-collapsed, trimmed text -> index in the raw text (how the spoken text was made). */
export function collapsedToRaw(raw: string): number[] {
  const map: number[] = [];
  let prevSpace = true;
  for (let i = 0; i < raw.length; i++) {
    const sp = /\s/.test(raw[i]);
    if (sp && prevSpace) continue;
    map.push(i);
    prevSpace = sp;
  }
  return map;
}

/** DOM range covering characters [start, end) of `el`'s spoken (collapsed) text, or null when out of range. */
export function rangeIn(el: Element, start: number, end: number): Range | null {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  const map = collapsedToRaw(nodes.map((n) => n.data).join(""));
  if (start < 0 || start >= map.length) return null;
  const a = map[start];
  const b = (map[Math.min(end, map.length) - 1] ?? a) + 1;
  const at = (raw: number, isEnd: boolean): [Text, number] | null => {
    let base = 0;
    for (const n of nodes) {
      const len = n.data.length;
      if (raw < base + len || (isEnd && raw === base + len)) return [n, raw - base];
      base += len;
    }
    return null;
  };
  const s = at(a, false);
  const e = at(b, true);
  if (!s || !e) return null;
  const r = document.createRange();
  r.setStart(s[0], s[1]);
  r.setEnd(e[0], e[1]);
  return r;
}

type HighlightApi = { highlights?: Map<string, unknown> };
const api = () => (typeof CSS !== "undefined" ? (CSS as unknown as HighlightApi).highlights : undefined);

/** Paint the sentence (soft) and the word (strong); pass nulls to clear. */
export function paint(sentence: Range | null, word: Range | null) {
  const hl = api();
  const Hl = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!hl || !Hl) return;
  for (const [name, r] of [
    ["read-sentence", sentence],
    ["read-word", word],
  ] as const) {
    if (r) hl.set(name, new Hl(r));
    else hl.delete(name);
  }
}
