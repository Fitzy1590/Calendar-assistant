import { beforeEach, describe, expect, it } from "vitest";
import { removeWithUndo, useStore } from "../store";
import { nextFreeSlot } from "./planner";

const event = (id: string, start: string, end: string) =>
  useStore.getState().upsert("events", { id, title: id, start, end, allDay: false });

beforeEach(() => useStore.setState({ events: {}, toast: null, toastUndo: null }));

describe("removeWithUndo", () => {
  it("deletes, then brings the record back with a newer time", () => {
    event("a", "2027-01-05T09:00", "2027-01-05T10:00");
    removeWithUndo("events", ["a"], "Event deleted");
    const gone = useStore.getState().events.a;
    expect(gone.deleted).toBe(true);
    useStore.getState().toastUndo!();
    expect(useStore.getState().events.a.deleted).toBe(false);
    expect(useStore.getState().events.a.updatedAt).toBeGreaterThanOrEqual(gone.updatedAt);
  });
});

describe("nextFreeSlot", () => {
  const at = (s: string) => new Date(s);
  it("skips back-to-back bookings", () => {
    event("a", "2027-01-05T09:00", "2027-01-05T10:00");
    event("b", "2027-01-05T10:00", "2027-01-05T11:00");
    expect(nextFreeSlot(at("2027-01-05T09:30"), at("2027-01-05T10:00"))?.start).toEqual(at("2027-01-05T11:00"));
  });
  it("gives up when the rest of the day is full", () => {
    event("a", "2027-01-05T09:00", "2027-01-06T00:00");
    expect(nextFreeSlot(at("2027-01-05T10:00"), at("2027-01-05T11:00"))).toBeNull();
  });
});
