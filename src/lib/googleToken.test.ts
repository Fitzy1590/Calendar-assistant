import { afterEach, describe, expect, it, vi } from "vitest";

/** A plain in-memory localStorage (the test runner has none). */
function fakeStorage(init: Record<string, string>) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    keys: () => [...m.keys()],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("saved Google sign-in", () => {
  it("moves a sign-in saved by an older version out of plain localStorage into the secure store", async () => {
    const saved = JSON.stringify({ refresh: "r-1", scopes: "calendar" });
    const ls = fakeStorage({ "google-refresh": saved });
    vi.stubGlobal("localStorage", ls);
    vi.resetModules();
    const { googleReady } = await import("./google");
    await googleReady;
    expect(ls.getItem("google-refresh")).toBeNull();
    // outside the Windows app the secure store falls back to its own device-only key
    const { secretGet } = await import("./secureStore");
    expect(await secretGet("google-refresh")).toBe(saved);
  });

  it("disconnecting deletes the saved sign-in", async () => {
    const ls = fakeStorage({ "secret:google-refresh": JSON.stringify({ refresh: "r-2", scopes: "calendar" }) });
    vi.stubGlobal("localStorage", ls);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("")),
    );
    vi.resetModules();
    const { googleReady, googleDisconnect } = await import("./google");
    await googleReady;
    googleDisconnect();
    await new Promise((r) => setTimeout(r, 0));
    expect(ls.keys()).not.toContain("secret:google-refresh");
  });
});
