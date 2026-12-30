import { describe, expect, it } from "vitest";
import { searchAll, type SearchData } from "./search";

const base = { updatedAt: 1 };
const data: SearchData = {
  events: [{ ...base, id: "e1", title: "Dentist", start: "2027-01-05T15:00", end: "2027-01-05T16:00", allDay: false, location: "King St" }],
  tasks: [{ ...base, id: "t1", title: "Call the dentist", done: false }] as SearchData["tasks"],
  notes: [{ ...base, id: "n1", title: "", body: "Bin night is Tuesday" }] as SearchData["notes"],
  contacts: [{ ...base, id: "c1", name: "Sam Lee", phone: "0400 111 222" }] as SearchData["contacts"],
  shopping: [{ ...base, id: "s1", name: "Dog food" }] as SearchData["shopping"],
};

describe("searchAll", () => {
  it("returns nothing for a blank query", () => expect(searchAll(data, "  ")).toEqual([]));
  it("ranks a title that starts with the word first", () => expect(searchAll(data, "dentist").map((h) => h.id)).toEqual(["e1", "t1"]));
  it("needs every word, across any field", () => {
    expect(searchAll(data, "dentist king").map((h) => h.id)).toEqual(["e1"]);
    expect(searchAll(data, "dentist sam")).toEqual([]);
  });
  it("finds notes, people and shopping", () => {
    expect(searchAll(data, "bin night")[0].title).toBe("Bin night is Tuesday");
    expect(searchAll(data, "0400")[0].id).toBe("c1");
    expect(searchAll(data, "dog")[0].kind).toBe("shopping");
  });
});
