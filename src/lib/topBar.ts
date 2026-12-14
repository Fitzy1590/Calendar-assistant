/** The top row is one list: menu pages and tools in any order the person drags them into. Tool ids start with "tool:". */
/**
 * What the row shows, in order: the saved order first (unknown or hidden ids dropped), then anything
 * new (a page turned on, a tool added in a later version) in its default place at the end.
 * `pages` is the menu list from settings (hidden pages are left out); `tools` are the tools available here.
 */
export function barItems(order: string[], pages: { id: string; visible: boolean }[], tools: string[], hidden: string[] = []): string[] {
  const defaults = [...pages.filter((p) => p.visible && !hidden.includes(p.id)).map((p) => p.id), ...tools];
  const ok = new Set(defaults);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of [...order, ...defaults]) {
    if (!ok.has(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Page ids in the order they appear in the row, for keeping Settings and the number shortcuts in step. */
export function pageOrder(items: string[]): string[] {
  return items.filter((x) => !x.startsWith("tool:"));
}

/** Re-sort `list` so the ids in `ids` come in that order, keeping everything else where it is. */
export function applyPageOrder<T extends { id: string }>(list: T[], ids: string[]): T[] {
  const rank = new Map(ids.map((id, i) => [id, i]));
  const slots = list.map((x, i) => (rank.has(x.id) ? i : -1)).filter((i) => i >= 0);
  const sorted = list.filter((x) => rank.has(x.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  const out = list.slice();
  slots.forEach((slot, k) => (out[slot] = sorted[k]));
  return out;
}
