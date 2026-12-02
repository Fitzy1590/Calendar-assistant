import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { normaliseFeedUrl, parseIcal } from "./ical";

// This device is in Adelaide (UTC+10:30 in December), so every conversion below is visible.
const tz = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Australia/Adelaide";
});
afterAll(() => {
  if (tz === undefined) delete process.env.TZ;
  else process.env.TZ = tz;
});

const cal = (...lines: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//test//EN", ...lines, "END:VCALENDAR"].join("\r\n");
const ev = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"];
const now = new Date(2026, 11, 2); // 2 Dec 2026

// Outlook-style Windows zone name, defined by its own VTIMEZONE block
const AUS_EAST = [
  "BEGIN:VTIMEZONE",
  "TZID:AUS Eastern Standard Time",
  "BEGIN:STANDARD",
  "DTSTART:16010401T030000",
  "RRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=4",
  "TZOFFSETFROM:+1100",
  "TZOFFSETTO:+1000",
  "END:STANDARD",
  "BEGIN:DAYLIGHT",
  "DTSTART:16011007T020000",
  "RRULE:FREQ=YEARLY;BYDAY=1SU;BYMONTH=10",
  "TZOFFSETFROM:+1000",
  "TZOFFSETTO:+1100",
  "END:DAYLIGHT",
  "END:VTIMEZONE",
];

describe("parseIcal times", () => {
  it("converts a VTIMEZONE time to this device's wall clock and unescapes text", () => {
    const [a] = parseIcal(
      cal(
        ...AUS_EAST,
        ...ev(
          "UID:a1",
          "SUMMARY:Stand\\, up",
          "LOCATION:Room 4\\, Level 2",
          "DESCRIPTION:Line one\\nLine two",
          "DTSTART;TZID=AUS Eastern Standard Time:20261207T090000",
          "DTEND;TZID=AUS Eastern Standard Time:20261207T093000",
        ),
      ),
      { now },
    );
    expect(a).toMatchObject({
      key: "a1",
      title: "Stand, up",
      location: "Room 4, Level 2",
      notes: "Line one\nLine two",
      start: "2026-12-07T08:30",
      end: "2026-12-07T09:00",
      allDay: false,
    });
  });

  it("converts an IANA TZID that has no VTIMEZONE block, and reads DURATION", () => {
    const [a] = parseIcal(cal(...ev("UID:b", "SUMMARY:London call", "DTSTART;TZID=Europe/London:20261207T090000", "DURATION:PT1H")), {
      now,
    });
    expect(a).toMatchObject({ start: "2026-12-07T19:30", end: "2026-12-07T20:30" });
  });

  it("converts UTC and keeps floating times on the same wall clock", () => {
    const items = parseIcal(
      cal(
        ...ev("UID:u", "SUMMARY:UTC", "DTSTART:20261207T010000Z", "DTEND:20261207T020000Z"),
        ...ev("UID:f", "SUMMARY:Floating", "DTSTART:20261208T070000", "DTEND:20261208T073000"),
      ),
      { now },
    );
    expect(items.find((i) => i.key === "u")).toMatchObject({ start: "2026-12-07T11:30", end: "2026-12-07T12:30" });
    expect(items.find((i) => i.key === "f")).toMatchObject({ start: "2026-12-08T07:00", end: "2026-12-08T07:30" });
  });

  it("runs all-day events midnight to next midnight, with or without DTEND", () => {
    const items = parseIcal(
      cal(
        ...ev("UID:x", "SUMMARY:Christmas", "DTSTART;VALUE=DATE:20261225", "DTEND;VALUE=DATE:20261226"),
        ...ev("UID:y", "SUMMARY:Boxing Day", "DTSTART;VALUE=DATE:20261226"),
        ...ev("UID:z", "SUMMARY:Trip", "DTSTART;VALUE=DATE:20261228", "DTEND;VALUE=DATE:20261231"),
      ),
      { now },
    );
    expect(items.map((i) => [i.key, i.start, i.end, i.allDay])).toEqual([
      ["x", "2026-12-25T00:00", "2026-12-26T00:00", true],
      ["y", "2026-12-26T00:00", "2026-12-27T00:00", true],
      ["z", "2026-12-28T00:00", "2026-12-31T00:00", true],
    ]);
  });

  it("gives an untitled timed event with no end one hour", () => {
    const [a] = parseIcal(cal(...ev("UID:n", "DTSTART:20261207T010000Z")), { now });
    expect(a).toMatchObject({ title: "Untitled", start: "2026-12-07T11:30", end: "2026-12-07T12:30" });
  });

  it("reads folded long lines", () => {
    const [a] = parseIcal(cal(...ev("UID:fold", "SUMMARY:A very long", "  title that wraps", "DTSTART;VALUE=DATE:20261210")), { now });
    expect(a.title).toBe("A very long title that wraps");
  });
});

describe("parseIcal repeats", () => {
  it("keeps a simple weekly rule as one repeating event with skipped dates", () => {
    const items = parseIcal(
      cal(
        ...ev(
          "UID:w",
          "SUMMARY:Gym",
          "DTSTART;TZID=Australia/Adelaide:20261207T180000",
          "DTEND;TZID=Australia/Adelaide:20261207T190000",
          "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20270331T000000Z",
          "EXDATE;TZID=Australia/Adelaide:20261221T180000,20261223T180000",
        ),
      ),
      { now },
    );
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      key: "w",
      start: "2026-12-07T18:00",
      recurrence: { freq: "weekly", interval: 2, byWeekday: [1, 3], until: "2027-03-31" },
      exceptions: ["2026-12-21", "2026-12-23"],
    });
  });

  it("keeps a yearly rule whose month and day match the start", () => {
    const [a] = parseIcal(
      cal(...ev("UID:yr", "SUMMARY:Anniversary", "DTSTART;VALUE=DATE:20261225", "RRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=25")),
      { now },
    );
    expect(a.recurrence).toMatchObject({ freq: "yearly", interval: 1 });
  });

  it("expands a rule our repeats can't express ('2nd Tuesday') into single events up to the horizon", () => {
    const items = parseIcal(
      cal(
        ...ev(
          "UID:m",
          "SUMMARY:Committee",
          "DTSTART;TZID=Australia/Adelaide:20261208T190000",
          "DTEND;TZID=Australia/Adelaide:20261208T200000",
          "RRULE:FREQ=MONTHLY;BYDAY=2TU",
          "EXDATE;TZID=Australia/Adelaide:20270112T190000",
        ),
      ),
      { now, horizonMonths: 4 },
    );
    expect(items.map((i) => i.key)).toEqual(["m#2026-12-08", "m#2027-02-09", "m#2027-03-09"]);
    expect(items.every((i) => !i.recurrence)).toBe(true);
    expect(items[1]).toMatchObject({ start: "2027-02-09T19:00", end: "2027-02-09T20:00" });
  });

  it("makes a moved occurrence its own event and skips its date in the series; a cancelled one is only skipped", () => {
    const items = parseIcal(
      cal(
        ...ev("UID:s", "SUMMARY:Standup", "DTSTART:20261207T223000Z", "DTEND:20261207T230000Z", "RRULE:FREQ=DAILY;COUNT=10"),
        ...ev("UID:s", "RECURRENCE-ID:20261209T223000Z", "SUMMARY:Standup (moved)", "DTSTART:20261209T233000Z", "DTEND:20261210T000000Z"),
        ...ev("UID:s", "RECURRENCE-ID:20261211T223000Z", "STATUS:CANCELLED", "DTSTART:20261211T223000Z"),
      ),
      { now },
    );
    const series = items.find((i) => i.key === "s")!;
    expect(series.recurrence).toMatchObject({ freq: "daily", count: 10 });
    expect(series.exceptions).toEqual(["2026-12-10", "2026-12-12"]);
    expect(items.find((i) => i.key === "s@2026-12-10")).toMatchObject({ title: "Standup (moved)", start: "2026-12-10T10:00" });
    expect(items).toHaveLength(2);
  });

  it("drops cancelled events", () => {
    expect(parseIcal(cal(...ev("UID:c", "STATUS:CANCELLED", "DTSTART;VALUE=DATE:20261210")), { now })).toEqual([]);
  });
});

describe("parseIcal errors and links", () => {
  it("refuses text that isn't a calendar", () => {
    expect(() => parseIcal("<html>Sign in</html>")).toThrow("That isn't an iCal (.ics) calendar.");
    expect(() => parseIcal("BEGIN:VCARD\r\nFN:Al\r\nEND:VCARD")).toThrow("That isn't an iCal (.ics) calendar.");
  });

  it("turns webcal links into https and refuses other schemes", () => {
    expect(normaliseFeedUrl(" webcal://p42-caldav.icloud.com/published/2/abc ")).toBe("https://p42-caldav.icloud.com/published/2/abc");
    expect(normaliseFeedUrl("https://example.com/a.ics")).toBe("https://example.com/a.ics");
    expect(() => normaliseFeedUrl("ftp://example.com/a.ics")).toThrow("Only https://");
    expect(() => normaliseFeedUrl("calendar please")).toThrow("isn't a web link");
  });
});
