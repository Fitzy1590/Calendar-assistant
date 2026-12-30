import type { CalEvent, Contact, Note, ShoppingItem, Task } from "../types";

/** Search everything on this device: events, tasks, notes, people and the shopping list. Pure. */
export interface SearchData {
  events: CalEvent[];
  tasks: Task[];
  notes: Note[];
  contacts: Contact[];
  shopping: ShoppingItem[];
}

export interface Hit {
  kind: "events" | "tasks" | "notes" | "contacts" | "shopping";
  id: string;
  title: string;
  detail: string;
  /** yyyy-MM-dd, for events */
  date?: string;
}

/** Every word typed must appear somewhere in the record; titles that match rank first. */
export function searchAll(data: SearchData, query: string, limit = 30): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const found: { hit: Hit; rank: number }[] = [];
  const add = (hit: Hit, ...rest: (string | undefined)[]) => {
    const title = hit.title.toLowerCase();
    const all = [title, ...rest.map((x) => (x ?? "").toLowerCase())].join(" ");
    if (!words.every((w) => all.includes(w))) return;
    found.push({ hit, rank: title.startsWith(words[0]) ? 0 : words.every((w) => title.includes(w)) ? 1 : 2 });
  };
  for (const e of data.events)
    add({ kind: "events", id: e.id, title: e.title, detail: e.location ?? "", date: e.start.slice(0, 10) }, e.location, e.notes);
  for (const t of data.tasks) add({ kind: "tasks", id: t.id, title: t.title, detail: t.done ? "Done" : (t.due ?? "") }, t.notes);
  for (const n of data.notes)
    add({ kind: "notes", id: n.id, title: n.title || n.body.slice(0, 60), detail: n.body.slice(0, 80) }, n.body, n.tags?.join(" "));
  for (const c of data.contacts) add({ kind: "contacts", id: c.id, title: c.name, detail: c.phone ?? c.email ?? "" }, c.phone, c.email);
  for (const i of data.shopping) add({ kind: "shopping", id: i.id, title: i.name, detail: i.done ? "Bought" : "On the list" });
  return found
    .sort((a, b) => a.rank - b.rank || (b.hit.date ?? "").localeCompare(a.hit.date ?? ""))
    .slice(0, limit)
    .map((x) => x.hit);
}
