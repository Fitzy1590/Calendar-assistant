import { describe, expect, it } from "vitest";
import { applyPageOrder, barItems, pageOrder } from "./topBar";

const pages = [
  { id: "home", visible: true },
  { id: "calendar", visible: true },
  { id: "notes", visible: false },
];

describe("barItems", () => {
  it("leaves out pages hidden on this device even when visible in settings", () => {
    expect(barItems([], pages, ["tool:add"], ["calendar"])).toEqual(["home", "tool:add"]);
    expect(barItems(["calendar", "home"], pages, [], ["calendar"])).toEqual(["home"]);
  });
  it("defaults to pages then tools", () => {
    expect(barItems([], pages, ["tool:theme", "tool:add"])).toEqual(["home", "calendar", "tool:theme", "tool:add"]);
  });
  it("keeps the saved order, drops hidden or unknown ids and appends new ones", () => {
    expect(barItems(["tool:theme", "notes", "gone", "calendar"], pages, ["tool:theme", "tool:add"])).toEqual([
      "tool:theme",
      "calendar",
      "home",
      "tool:add",
    ]);
  });
  it("lists each id once", () => {
    expect(barItems(["home", "home"], pages, [])).toEqual(["home", "calendar"]);
  });
});

describe("page order", () => {
  it("extracts pages and re-sorts the menu list, leaving hidden pages in place", () => {
    const items = ["calendar", "tool:add", "home"];
    expect(pageOrder(items)).toEqual(["calendar", "home"]);
    expect(applyPageOrder(pages, pageOrder(items)).map((p) => p.id)).toEqual(["calendar", "home", "notes"]);
  });
});
