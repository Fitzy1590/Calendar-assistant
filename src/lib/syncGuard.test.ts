import { describe, expect, it } from "vitest";
import { COLLECTIONS } from "./driveSync";
import { SHARED_KEYS } from "./sync";

describe("sync boundaries", () => {
  it("never syncs finance data or the finance settings", () => {
    expect(COLLECTIONS.map(String).some((c) => /financ|vault|bill/i.test(c))).toBe(false);
    expect(SHARED_KEYS.map(String).some((k) => /financ|vault|bill/i.test(k))).toBe(false);
  });
  it("keeps look-and-feel and secrets per device", () => {
    const shared = SHARED_KEYS.map(String);
    for (const k of ["theme", "accent", "font", "sidebar", "barOrder", "google", "mail", "ai", "voice"]) expect(shared).not.toContain(k);
  });
});
