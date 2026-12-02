import { onLocalChange, useStore } from "../store";
import type { CollectionName, Synced } from "../types";
import type { ActionResult } from "./actions";

/**
 * Undo for assistant commands. Each chat command that changes records is one entry: the records it touched,
 * as they were before. Undoing restores them (created records are removed, edited ones put back, deleted ones revived).
 * In memory only, like the chat itself. Settings changes (theme, view) are not tracked.
 */

const COLLECTIONS = ["events", "tasks", "contacts", "notes", "shopping"] as const;
type Tracked = (typeof COLLECTIONS)[number];
type Op = { c: Tracked; id: string; prev?: Synced };
interface Entry {
  label: string;
  ops: Op[];
}

const MAX = 30;
let stack: Entry[] = [];
let skip = false;
let active = 0;

export const journalSize = () => stack.length;
export const clearJournal = () => void (stack = []);

/** Run one assistant command and remember what it changed. */
export async function tracked(fn: () => Promise<ActionResult>): Promise<ActionResult> {
  const s = useStore.getState();
  const before = Object.fromEntries(COLLECTIONS.map((c) => [c, s[c]])) as unknown as Record<Tracked, Record<string, Synced>>;
  const touched = new Map<string, Op>();
  const off = onLocalChange(({ collection, record }) => {
    if (!(COLLECTIONS as readonly CollectionName[]).includes(collection)) return;
    const c = collection as Tracked;
    const k = `${c}/${record.id}`;
    if (!touched.has(k)) touched.set(k, { c, id: record.id, prev: before[c][record.id] });
  });
  let label = "";
  active++;
  try {
    const r = await fn();
    label = r.text;
    return r;
  } finally {
    off();
    active--;
    if (skip) skip = false;
    else if (touched.size) stack = [...stack, { label: label || "Change", ops: [...touched.values()] }].slice(-MAX);
  }
}

/** "undo the last 2 actions", "undo that", "delete the last action": how many to undo, or null if not an undo request. */
export function parseUndo(input: string): number | null {
  const low = input
    .trim()
    .toLowerCase()
    .replace(/^(?:please |can you |could you |hey |ok |just )+/, "")
    .replace(/[?.!]+$/, "");
  if (/^(?:undo|revert)(?: (?:that|it|this|the last(?: one)?))?$/.test(low)) return 1;
  const m = low.match(
    /^(?:undo|revert|reverse|take back|delete|remove|cancel|scrap)(?: (?:the|those|these))?(?: (?:last|previous|latest))?(?: (\d+|one|two|three|four|five|six))?(?: (?:actions?|changes?|steps?|things?|commands?|edits?))(?: you (?:just )?(?:did|made|added))?$/,
  );
  if (!m) return null;
  if (!/last|previous|latest|undo|revert|\d/.test(low) && !m[1]) return null;
  const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  return m[1] ? (words[m[1]] ?? parseInt(m[1])) : 1;
}

export function undoActions(n: number): ActionResult {
  if (!stack.length)
    return {
      text: 'Nothing to undo since the app opened. To clear older events, say e.g. "delete all annual leave".',
    };
  const take = stack.slice(-n).reverse();
  stack = stack.slice(0, Math.max(0, stack.length - take.length));
  if (active) skip = true; // an undo run by a Claude/Gemini tool call is not an entry of its own
  const st = useStore.getState();
  for (const { ops } of take)
    for (const { c, id, prev } of ops) {
      const cur = (useStore.getState()[c] as Record<string, Synced>)[id];
      if (!prev) {
        if (cur && !cur.deleted) st.remove(c, id);
      } else if (cur) {
        const blank = Object.fromEntries(Object.keys(cur).map((k) => [k, undefined]));
        st.upsert(c, { ...blank, ...prev, deleted: prev.deleted ?? false, id } as never);
      }
    }
  return {
    text: `Undid ${take.length} action${take.length > 1 ? "s" : ""}${take.length < n ? ` (that's all I had)` : ""}:`,
    items: take.map((e) => e.label),
  };
}
