import { moveTo } from "../order";

/** Apply the saved tab order to the tabs that exist now: saved ones first (in that order), new ones after. */
export function orderTabs(all: string[], saved: string[]): string[] {
  const known = saved.filter((id, i) => all.includes(id) && saved.indexOf(id) === i);
  return [...known, ...all.filter((id) => !known.includes(id))];
}

/** Drop `id` where `targetId` is; the tabs from there on shift along. Returns the full new order. */
export function moveTab(order: string[], id: string, targetId: string): string[] {
  return moveTo(
    order.map((x) => ({ id: x })),
    id,
    targetId,
  ).map((x) => x.id);
}
