import { describe, expect, it } from "vitest";
import { useStore, type Change } from "../store";

describe("changes from the relay, Drive or a backup file", () => {
  it("cannot write outside the record collections", () => {
    const before = useStore.getState().settings;
    const bad = [
      { collection: "settings", record: { id: "theme", updatedAt: 9 } },
      { collection: "events", record: { id: "__proto__", updatedAt: 9 } },
      { collection: "events", record: null },
      { collection: "events", record: { id: "ok", updatedAt: 9 } },
    ] as unknown as Change[];
    useStore.getState().applyRemote(bad);
    const s = useStore.getState();
    expect(s.settings).toBe(before);
    expect(Object.getPrototypeOf(s.events)).toBe(Object.prototype);
    expect(Object.keys(s.events)).toContain("ok");
  });
});
