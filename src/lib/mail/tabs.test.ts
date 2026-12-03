import { describe, expect, it } from "vitest";
import { moveTab, orderTabs } from "./tabs";

describe("mail tab order", () => {
  it("keeps saved order, drops gone tabs, appends new ones", () => {
    expect(orderTabs(["a", "b", "c", "d"], ["c", "x", "a", "c"])).toEqual(["c", "a", "b", "d"]);
    expect(orderTabs(["a", "b"], [])).toEqual(["a", "b"]);
  });
  it("moves a tab to the drop spot and shifts the others after it", () => {
    expect(moveTab(["a", "b", "c", "d"], "d", "b")).toEqual(["a", "d", "b", "c"]);
    expect(moveTab(["a", "b", "c", "d"], "a", "c")).toEqual(["b", "c", "a", "d"]);
  });
});
