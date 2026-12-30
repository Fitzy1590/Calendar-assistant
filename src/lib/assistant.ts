import { readParts, toFunctionDeclarations, type ToolDef } from "./geminiSchema";
import { realPost, type Post } from "./mail/ai";
import type Anthropic from "@anthropic-ai/sdk";
import { addDays, format, startOfDay } from "date-fns";
import { live, useStore } from "../store";
import * as A from "./actions";
import { cleanTitle, parseDateRange, parseMonthSpan, parseRecurrence, parseWhen } from "./nlp";
import { parseUndo, tracked, undoActions } from "./journal";
import { todayYmd, ymd } from "./util";

export type ChatTurn = { role: "user" | "assistant"; text: string; items?: string[] };

const pad = (n: number) => String(n).padStart(2, "0");
const hm = (h?: number, m?: number) => (h === undefined ? undefined : `${pad(h)}:${pad(m ?? 0)}`);

export const EXAMPLES = [
  "I need to buy paint",
  "Invite Luke to dinner Friday 7pm at Mama's",
  "Take a note: gate code is 4821",
  "Dentist next Tuesday at 3pm",
  "Soccer every Wednesday at 6pm",
  "Remind me to renew rego on Friday",
  "What's on this week?",
  "Weather on Saturday",
  "Call Luke",
  "Text Mum saying running 10 minutes late",
  "Plan my week",
  "Mark buy milk as done",
  "Show the month view",
  "Annual leave from 19 Dec to 3 Jan",
  "Undo the last action",
];

/** Clean a title taken from a sentence: "annual leave days" -> "Annual leave". */
function tidyTitle(raw: string) {
  let t = raw.replace(/^["“'\s]+|["”'\s]+$/g, "").replace(/^(?:an?|the)\s+/i, "");
  t = t.replace(/\s+events?$/i, "").replace(/\b(leave|holiday|vacation|off)\s+days?$/i, "$1");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** The label for a span of days from what is left after the dates are cut out. */
function rangeTitle(rest: string) {
  const r = rest.replace(/[?.!]+\s*$/, "");
  const m =
    r.match(/\b(?:each|every|all)(?: of the| the)? days?(?: (?:is|are|as|to be|should be|be|to say|says?))*(?: an?)? (.+)$/i) ||
    r.match(/\b(?:as|called|named|titled|saying|labell?ed)(?: an?)? (.+)$/i) ||
    r.match(/\b(?:to|just) (?:show|say|read|display)(?: that)?(?: an?)? (.+)$/i); // "change the events just to show annual leave"
  return tidyTitle(m ? m[1] : cleanTitle(r));
}

const EXCEPT =
  /\b(?:non-?|(?:except|other than|apart from|besides|but not)(?: for)?\s+)(.+?)(?:\s+events?)?(?=\s+(?:in|for|during|on|from|between)\s|$)/;
const TIDY_WORDS =
  /\b(?:duplicates?|duplicated|clean ?up|tidy|merge|combine|join|(?:into|as) (?:one|a single)|(?:one|a single) (?:long |multi-?day )*event)\b/;
const FILLER =
  /\b(?:remove|delete|clear|get rid of|clean ?up|tidy(?: up)?|merge|combine|join|fix|make|turn|duplicates?|duplicated|related|events?|appointments?|days?|all|every|the|my|these|those|them|it|on|in|for|during|into|as|one|a|an|single|long|multi-?day|calendar|and|of|to|from|between|any|some|jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december)\b/g;

/** "remove the duplicate annual leave events", "make annual leave one event", "remove all non-birthday events for December". */
function tidyCommand(text: string): A.ActionResult | undefined {
  const low = text.toLowerCase();
  const month = parseMonthSpan(text);
  const dates = parseDateRange(month?.rest ?? text);
  const these = /\b(?:these|those|that)\s+days?\b/.test(low) ? A.recentRange() : undefined;
  const scope = dates ?? month ?? these;
  const from = scope && ymd(scope.from);
  const to = scope && ymd(scope.to);
  const ex = low.match(EXCEPT);
  if (ex && /\b(?:all|every|everything|events)\b/.test(low)) {
    if (!scope || !from || !to) return { text: 'Which dates? For example "remove all non-birthday events for December".' };
    return A.deleteEventsExcept(
      from,
      to,
      ex[1]
        .split(/,|\band\b|\bor\b|&/)
        .map((x) => x.trim())
        .filter(Boolean),
    );
  }
  const topic = (dates?.rest ?? month?.rest ?? text).toLowerCase().replace(FILLER, " ").replace(/\s+/g, " ").trim();
  if (TIDY_WORDS.test(low)) return A.cleanUpEvents(topic || undefined, from, to);
  if (month && topic) return A.deleteEvents(topic, from, to);
  return undefined;
}

/** Rule-based intent parser: instant, offline, and good for the common commands. */
export async function runLocal(input: string): Promise<A.ActionResult> {
  const text = input
    .trim()
    .replace(/^(?:(?:please|can you|could you|hey|ok|just)\s+)+/i, "")
    .replace(/[?.!]\s+(?:not (?:just|only)|don'?t|but|rather than)\b.*$/i, "") // "...? Not just on the first day"
    .replace(/[?.!]+$/, "");
  const low = text.toLowerCase();
  let m: RegExpMatchArray | null;

  // follow-ups about the days just added: "just write annual leave on each of the days", "change events on those days to X"
  if (
    (m = text.match(
      /^(?:write|put|label|call|name|title|show|add|mark|set)(?: an?)? (.+?)(?: days?)?(?: events?)? (?:on|for|in|to) (?:each|every|all)(?: of)?(?: the| those| these)?(?: days?| events?)(?: in the calendar| on the calendar)?$/i,
    ))
  ) {
    const rng = A.recentRange();
    const title = tidyTitle(m[1]);
    if (A.hasRecentBatch()) return A.renameEvents(title);
    if (rng && title) return A.addEventRange({ title, from: ymd(rng.from), to: ymd(rng.to) });
  }
  if (
    (m = text.match(
      /^(?:change|rename|update|set|make)(?: all| the)?(?: those| these)? (?:events?|them|it)(?: on (?:those|these|the) days?)? (?:to|as|into|say) ["“']?(.+?)["”']?$/i,
    ))
  )
    return A.renameEvents(tidyTitle(m[1]));

  if (
    /^(?:remove|delete|clear|get rid of|clean ?up|tidy|merge|combine|join|fix)\b|^(?:make|turn)\b(?=.*\b(?:one|a single)\b)/i.test(text)
  ) {
    const r = tidyCommand(text);
    if (r) return r;
  }

  if (
    (m = text.match(/^(?:take|make|add|write|jot down)(?: a| me a)? note(?: that| saying| about|:)?\s+(.+)$/i)) ||
    (m = text.match(/^(?:note|remember that|remember)[:,]?\s+(.+)$/i))
  )
    return A.takeNote(m[1]);
  if ((m = low.match(/^(?:find|search|show|open)(?: my)? notes?(?: for| about| on| with)? (.+)$/))) return A.findNotes(m[1]);
  if ((m = text.match(/^(?:add|put) (.+?) (?:to|on) (?:my |the )?(?:shopping|grocery) list$/i))) return A.addShopping(m[1]);
  if (/^(?:what'?s|show|read)(?: is)? (?:on )?(?:my |the )?(?:shopping|grocery) list/.test(low)) return A.listShopping();
  if (
    (m = low.match(
      /^(?:i need to buy|i need|where can i (?:buy|get)|find|cheapest|compare prices (?:for|on)|shop for|buy) (.+?)(?: near me| nearby| cheap| online)?$/,
    )) &&
    !/\b(note|notes|setting|settings|event|meeting)\b/.test(m[1])
  )
    return A.shopFor(m[1]);
  if ((m = text.match(/^invite (.+?) to (.+)$/i))) {
    const people = m[1]
      .split(/,|\band\b|&/)
      .map((x) => x.trim())
      .filter(Boolean);
    const loc = m[2].match(/\s(?:at|@)\s+([A-Z][^]*)$/); // "at Mama's Kitchen, Parramatta" (a capital: a place, not a time)
    const rest = loc ? m[2].slice(0, loc.index) : m[2];
    const w = parseWhen(rest);
    if (w.date)
      return A.invite(people, {
        title: cleanTitle(w.rest) || "Catch-up",
        date: ymd(w.date),
        time: hm(w.hour, w.minute),
        durationMins: w.durationMins,
        location: loc?.[1],
      });
  }
  if ((m = low.match(/^(?:call|ring|phone|dial) (.+)$/))) return A.call(m[1]);
  if ((m = text.match(/^(?:text|sms|message) (.+?)(?: (?:saying|that|to say|:)\s*(.+))?$/i))) return A.sms(m[1], m[2]);

  if (/\bweather\b|\b(rain|raining|sunny|hot|cold|umbrella)\b/.test(low)) {
    const w = parseWhen(low);
    return A.weatherFor(w.date ? ymd(w.date) : undefined);
  }

  if (/^(plan|organi[sz]e) (my|the) week/.test(low)) return A.planMyWeek(true);

  // a span of days: "annual leave from 19th of December to 3rd of Jan 2027" -> one event on each day
  const rng = parseDateRange(text);
  if (rng) {
    A.rememberRange(rng.from, rng.to);
    if (/^(?:what|show me|do i|am i|agenda|schedule|when|any)\b/.test(low)) return A.agenda(rng.from, addDays(rng.to, 1));
    // "gym every monday from 1 Dec to 31 Jan" repeats; a plain "each day is X" is one event per day
    const parsed = parseRecurrence(rng.rest);
    const rec = parsed.recurrence && (parsed.recurrence.freq !== "daily" || parsed.recurrence.interval > 1) ? parsed : { rest: rng.rest };
    const rest = rec.rest;
    if (/^(?:delete|remove|cancel|clear)\b/.test(low)) {
      const q = cleanTitle(rest.replace(/^(?:delete|remove|cancel|clear)\s+(?:all |every |the |my )*/i, "")).replace(/\s+events?$/i, "");
      return A.deleteEvents(q, ymd(rng.from), ymd(rng.to));
    }
    const title = rangeTitle(rest);
    const time = hm(rng.hour, rng.minute);
    if (!title) return { text: 'What should I call those days? For example "Annual leave".' };
    if ("recurrence" in rec && rec.recurrence) {
      // "gym every monday from 1 Dec to 31 Jan": one repeating event that stops on the end date
      const d = new Date(rng.from);
      while (rec.recurrence.byWeekday?.length && !rec.recurrence.byWeekday.includes(d.getDay())) d.setDate(d.getDate() + 1);
      return A.addEvent({
        title,
        date: ymd(d),
        time,
        durationMins: rng.durationMins,
        recurrence: { ...rec.recurrence, until: ymd(rng.to) },
      });
    }
    return A.addEventRange({
      title,
      from: ymd(rng.from),
      to: ymd(rng.to),
      time,
      durationMins: rng.durationMins,
      weekdaysOnly: /\b(?:weekdays|working days|business days)\b/i.test(text),
    });
  }
  if ((m = text.match(/^(?:delete|remove|cancel|clear)(?: all| every)(?: of)?(?: the| my)? (.+?)(?: events?| appointments?)?$/i)))
    return A.deleteEvents(m[1]);

  if ((m = low.match(/^(?:mark|tick off|complete|finish|done with|check off) (.+?)(?: as)?(?: done| complete| completed| finished)?$/)))
    return A.completeTask(m[1]);
  if ((m = low.match(/^(?:move|reschedule|push|postpone) (.+?) (?:to|until|till) (.+)$/))) {
    const w = parseWhen(m[2]);
    if (w.date) return A.moveTask(m[1], ymd(w.date));
  }
  if ((m = low.match(/^(?:delete|cancel|remove) (?:the |my )?(.+?)(?: event| appointment| meeting)?$/))) {
    const w = parseWhen(m[1]);
    return A.deleteEvent(w.rest || m[1], w.date ? ymd(w.date) : undefined);
  }

  if ((m = low.match(/^(?:show|switch to|use|open)? ?(?:the )?(day|week|month|year)(?:ly)? view$/)))
    return A.setCalendarView(m[1] as "day");
  if (
    (m = low.match(
      /\b(dark|light|paper|ink|slate|sand|midnight|ember|graphite|nord|sky|lavender|lagoon|ocean|glass)\b (?:mode|theme)|theme (?:to )?(dark|light|paper|ink|slate|sand|midnight|ember|graphite|nord|sky|lavender|lagoon|ocean|glass)/,
    ))
  ) {
    const name = (m[1] || m[2]) as string;
    return A.setTheme(name === "dark" ? "ink" : name === "light" ? "paper" : (name as "ink"));
  }
  if ((m = low.match(/^(?:find|search(?: for)?|look up) (?:setting|settings) (?:for )?(.+)$/))) return A.openSettings(m[1]);
  if (
    (m = low.match(/^(?:news|headlines)(?: (?:about|on|for) (.+))?$/)) ||
    (m = low.match(/^(?:show|get|what's|whats) (?:the )?(?:news|headlines)(?: (?:about|on) (.+))?$/))
  )
    return A.openNews(m[1]);
  if ((m = low.match(/^(?:open|go to|show|take me to) (?:the |my )?(\w[\w-]*)(?: page)?$/))) {
    const w = parseWhen(m[1]);
    if (w.date) return A.showDay(ymd(w.date));
    return A.navigate(m[1]);
  }

  if (
    (m = low.match(
      /^(?:what(?:'s| is)? on|what do i have|do i have anything|am i (?:free|busy)|agenda|schedule|show me|what's happening)(.*)$/,
    ))
  ) {
    const w = parseWhen(m[1] || "today");
    if (w.range) return A.agenda(w.range.from, w.range.to);
    const d = w.date ?? startOfDay(new Date());
    return A.agenda(d, addDays(d, 1));
  }
  if ((m = text.match(/^(?:find|search(?: for)?|when is|when's|look for) (?:my |the )?(.+)$/i))) return A.searchEvents(m[1]);

  if ((m = text.match(/^add (?:a )?contact (.+)$/i))) {
    const phone = m[1].match(/(\+?\d[\d\s-]{6,})/)?.[1]?.trim();
    const bdayW = /birthday/i.test(m[1]) ? parseWhen(m[1].split(/birthday/i)[1] ?? "") : undefined;
    const name = m[1]
      .replace(/(\+?\d[\d\s-]{6,})/, "")
      .replace(/(,|with)?\s*(phone|number|mobile|birthday).*/i, "")
      .trim();
    return A.addContact({ name, phone, birthday: bdayW?.date ? ymd(bdayW.date) : undefined });
  }

  const isTask = /^(remind me to|remember to|add (?:a )?(?:task|todo|to-do)|todo|to-do|task|i need to|i have to)\b/i.test(text);
  const { recurrence, rest: r1 } = parseRecurrence(text);
  const w = parseWhen(r1);
  const priority = /\b(urgent|important|asap|high priority)\b/i.test(text) ? "high" : undefined;
  const title = cleanTitle(w.rest.replace(/\b(urgent|important|asap|high priority)\b/gi, "").trim());
  if (!title) return { text: "What should I call it?" };

  if (!isTask && /^(?:update|change|fix|clean|merge|combine|rename|remove|delete)\b/i.test(text))
    return {
      text: 'I didn\'t understand that, so I changed nothing. Try "remove the duplicate annual leave events", "make annual leave one event" or "delete all dentist events".',
    };
  if (isTask) return A.addTask({ title, due: w.date ? ymd(w.date) : undefined, time: hm(w.hour, w.minute), priority });
  if (w.date || recurrence || /^(add|schedule|book|create|new)\b/i.test(text)) {
    let date = w.date ? ymd(w.date) : todayYmd();
    if (recurrence?.byWeekday?.length) {
      // "Soccer every Wednesday at 6pm" starts on the first Wednesday on/after the parsed day
      const d = w.date ? new Date(w.date) : new Date();
      while (!recurrence.byWeekday.includes(d.getDay())) d.setDate(d.getDate() + 1);
      date = ymd(d);
    }
    return A.addEvent({ title, date, time: hm(w.hour, w.minute), durationMins: w.durationMins, recurrence });
  }
  return {
    text: "I can add events and tasks, check your schedule or the weather, call or text contacts, and change settings. Try one of these:",
    items: EXAMPLES.slice(0, 5),
  };
}

/* ------------------------------------------------------------------------------------------------
 * Claude mode: the same actions exposed as tools, so free-form requests ("move everything on
 * Thursday afternoon to Friday and tell Luke I'm running late") work too. The user's own API key
 * is used straight from the device; nothing goes through a third-party server.
 * ---------------------------------------------------------------------------------------------- */

const MODEL = "claude-opus-5-5";

const TOOLS: Anthropic.Tool[] = [
  tool(
    "add_event",
    "Add a calendar event or appointment. Omit time for all-day.",
    {
      title: { type: "string" },
      date: { type: "string", description: "yyyy-mm-dd" },
      time: { type: "string", description: "HH:mm 24h" },
      durationMins: { type: "integer" },
      location: { type: "string" },
      notes: { type: "string" },
      recurrence: {
        type: "object",
        properties: {
          freq: { type: "string", enum: ["daily", "weekly", "monthly", "yearly"] },
          interval: { type: "integer" },
          byWeekday: { type: "array", items: { type: "integer" }, description: "0=Sun..6=Sat" },
          until: { type: "string" },
          count: { type: "integer" },
        },
        required: ["freq", "interval"],
      },
    },
    ["title", "date"],
  ),
  tool(
    "add_events_range",
    "Add an event that covers a span of days (e.g. annual leave 19 Dec to 3 Jan). All-day = ONE multi-day event that shows on every day; with a time, one event per day.",
    {
      title: { type: "string" },
      from: { type: "string", description: "yyyy-mm-dd" },
      to: { type: "string", description: "yyyy-mm-dd, inclusive" },
      time: { type: "string", description: "HH:mm 24h; omit for all-day" },
      durationMins: { type: "integer" },
      weekdaysOnly: { type: "boolean" },
    },
    ["title", "from", "to"],
  ),
  tool(
    "rename_events",
    "Rename events. With no query/dates, renames the events added by the last add_events_range.",
    { title: { type: "string" }, query: { type: "string" }, from: { type: "string" }, to: { type: "string" } },
    ["title"],
  ),
  tool(
    "delete_events",
    "Delete ALL events whose title contains the query, optionally only those starting between two dates.",
    { query: { type: "string" }, from: { type: "string" }, to: { type: "string" } },
    ["query"],
  ),
  tool(
    "clean_up_events",
    "Remove exact duplicates and leftover events whose titles are sentences typed at the assistant, then join runs of single days with the query title into one multi-day event.",
    { query: { type: "string", description: 'e.g. "annual leave"' }, from: { type: "string" }, to: { type: "string" } },
    [],
  ),
  tool("undo_last", "Undo the last N changes made through this chat.", { count: { type: "integer" } }, []),
  tool(
    "add_task",
    "Add a task to the task list, optionally due on a day.",
    {
      title: { type: "string" },
      due: { type: "string", description: "yyyy-mm-dd" },
      time: { type: "string" },
      priority: { type: "string", enum: ["low", "med", "high"] },
    },
    ["title"],
  ),
  tool("complete_task", "Mark the open task whose title best matches as done.", { query: { type: "string" } }, ["query"]),
  tool("move_task", "Reschedule a task to another day.", { query: { type: "string" }, date: { type: "string" } }, ["query", "date"]),
  tool(
    "delete_event",
    "Delete an event. With date on a recurring event, removes only that occurrence.",
    { query: { type: "string" }, date: { type: "string" } },
    ["query"],
  ),
  tool(
    "get_agenda",
    "List events and tasks between two dates (to is exclusive).",
    { from: { type: "string" }, to: { type: "string" }, query: { type: "string" } },
    ["from", "to"],
  ),
  tool("get_weather", "Forecast for the saved location on a date (up to 16 days ahead).", { date: { type: "string" } }, []),
  tool("call_contact", "Phone a contact or number through the linked Android phone.", { name: { type: "string" } }, ["name"]),
  tool(
    "text_contact",
    "Send an SMS to a contact through the linked Android phone.",
    { name: { type: "string" }, body: { type: "string" } },
    ["name"],
  ),
  tool(
    "add_contact",
    "Add or update a contact.",
    {
      name: { type: "string" },
      phone: { type: "string" },
      email: { type: "string" },
      birthday: { type: "string", description: "yyyy-mm-dd" },
    },
    ["name"],
  ),
  tool(
    "navigate",
    "Open a page of the app.",
    { page: { type: "string", enum: ["home", "calendar", "tasks", "notes", "contacts", "reminders", "news", "sports", "settings"] } },
    ["page"],
  ),
  tool(
    "find_product",
    "Find shops near the user that sell something and compare prices online (opens the Shopping page).",
    { product: { type: "string" } },
    ["product"],
  ),
  tool("add_shopping_items", "Add things to the shopping list (comma-separated).", { items: { type: "string" } }, ["items"]),
  tool("list_shopping", "Read the shopping list.", {}, []),
  tool(
    "invite_people",
    "Create an event and invite people (names from contacts, emails or numbers).",
    {
      people: { type: "array", items: { type: "string" } },
      title: { type: "string" },
      date: { type: "string" },
      time: { type: "string" },
      durationMins: { type: "integer" },
      location: { type: "string" },
    },
    ["people", "title", "date"],
  ),
  tool(
    "add_note",
    'Save a sticky note (things to remember, codes, lists; use "[ ] item" lines for a checklist).',
    { text: { type: "string" }, title: { type: "string" } },
    ["text"],
  ),
  tool("search_notes", "Find notes mentioning a word or phrase.", { query: { type: "string" } }, ["query"]),
  tool("set_calendar_view", "Switch the calendar view.", { view: { type: "string", enum: ["day", "week", "month", "year"] } }, ["view"]),
  tool(
    "set_theme",
    "Change the colour theme.",
    {
      theme: {
        type: "string",
        enum: [
          "paper",
          "ink",
          "slate",
          "sand",
          "midnight",
          "ember",
          "graphite",
          "nord",
          "sky",
          "lavender",
          "lagoon",
          "ocean",
          "glass",
          "contrast",
          "tokyo",
          "ribbon",
          "solarized",
          "synthwave",
          "editorial",
          "neumorphic",
          "rosegold",
          "pastel",
          "crimson",
          "deepspace",
          "sunset",
          "arcade",
          "moss",
          "porcelain",
          "arctic",
          "dusk",
          "mocha",
          "obsidian",
          "terminal",
          "notion-minimal",
          "linear-dark",
          "warm-editorial",
          "artdeco",
          "solarpunk",
          "her",
          "pulsememphis",
          "pulseisotype",
          "spaceage",
          "isotype",
          "bento",
          "corpmemphis",
          "swiss",
          "system",
        ],
      },
    },
    ["theme"],
  ),
  tool("plan_week", "Spread unscheduled and overdue tasks across the next 7 days.", { apply: { type: "boolean" } }, ["apply"]),
  tool("search_news", "Open the news page, optionally searching a topic.", { query: { type: "string" } }, []),
  tool("search_settings", "Open settings filtered by a keyword.", { query: { type: "string" } }, ["query"]),
];

function tool(name: string, description: string, properties: Record<string, unknown>, required: string[]): Anthropic.Tool {
  return { name, description, input_schema: { type: "object", properties, required } };
}

async function runTool(name: string, i: any): Promise<A.ActionResult> {
  switch (name) {
    case "add_event":
      return A.addEvent(i);
    case "add_events_range":
      return A.addEventRange(i);
    case "rename_events":
      return A.renameEvents(i.title, i.query, i.from, i.to);
    case "delete_events":
      return A.deleteEvents(i.query, i.from, i.to);
    case "clean_up_events":
      return A.cleanUpEvents(i.query, i.from, i.to);
    case "undo_last":
      return undoActions(Math.max(1, i.count ?? 1));
    case "add_task":
      return A.addTask(i);
    case "complete_task":
      return A.completeTask(i.query);
    case "move_task":
      return A.moveTask(i.query, i.date);
    case "delete_event":
      return A.deleteEvent(i.query, i.date);
    case "get_agenda":
      return A.agenda(new Date(i.from + "T00:00"), new Date(i.to + "T00:00"), i.query);
    case "get_weather":
      return A.weatherFor(i.date);
    case "call_contact":
      return A.call(i.name);
    case "text_contact":
      return A.sms(i.name, i.body);
    case "add_contact":
      return A.addContact(i);
    case "navigate":
      return A.navigate(i.page);
    case "set_calendar_view":
      return A.setCalendarView(i.view);
    case "set_theme":
      return A.setTheme(i.theme);
    case "plan_week":
      return A.planMyWeek(!!i.apply);
    case "search_news":
      return A.openNews(i.query);
    case "search_settings":
      return A.openSettings(i.query);
    case "add_note":
      return A.takeNote(i.text, i.title);
    case "find_product":
      return A.shopFor(i.product);
    case "add_shopping_items":
      return A.addShopping(i.items);
    case "list_shopping":
      return A.listShopping();
    case "invite_people":
      return A.invite(i.people, i);
    case "search_notes":
      return A.findNotes(i.query);
    default:
      return { text: `Unknown tool ${name}` };
  }
}

const SYSTEM = `You are the assistant inside a personal planner app (calendar, tasks, notes, shopping list, invites, contacts, reminders, weather, news, sports).
Act on requests with the tools. For a span of days (leave, a trip, a course) use add_events_range, never one repeating event. To tidy up duplicates or leftover junk events use clean_up_events. Ask one short question only when a required detail is genuinely missing.
Reply in one or two plain sentences: the user may be listening via text-to-speech. Use the user's local dates and times.`;

let history: Anthropic.MessageParam[] = [];
export const resetClaude = () => void (history = []);

export async function runClaude(input: string): Promise<A.ActionResult> {
  const s = useStore.getState();
  const { default: AnthropicSDK } = await import("@anthropic-ai/sdk"); // loaded only when Claude mode is used
  const client = new AnthropicSDK({ apiKey: s.settings.assistant.apiKey, dangerouslyAllowBrowser: true });
  const contacts = live(s.contacts)
    .map((c) => c.name)
    .slice(0, 200)
    .join(", ");
  // Volatile context goes in the user turn so the system prompt + tools stay cacheable.
  const ctx = `[Now: ${format(new Date(), "EEEE d MMMM yyyy, HH:mm")} (${todayYmd()}). Location: ${s.settings.location?.name ?? "unset"}. Contacts: ${contacts || "none"}]`;
  history.push({ role: "user", content: `${ctx}\n${input}` });
  const collected: string[] = [];

  for (let turn = 0; turn < 8; turn++) {
    // Server-side fallback: if a safety classifier declines, the API retries on a fallback model in the same call.
    const res = (await client.beta.messages.create({
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      model: MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      tools: TOOLS,
      output_config: { effort: "low" },
      cache_control: { type: "ephemeral" },
      messages: history,
    } as never)) as unknown as Anthropic.Message;
    history.push({ role: "assistant", content: res.content });
    if (res.stop_reason === "refusal") return { text: "I can't help with that one." };
    const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    if (res.stop_reason !== "tool_use" || !uses.length) {
      const text = res.content
        .filter((b): b is Anthropic.TextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      if (history.length > 30) history = history.slice(-20).filter((_, i, arr) => i > 0 || arr[0].role === "user");
      return { text: text || collected.join(" ") || "Done.", items: collected.length > 1 ? collected : undefined };
    }
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const u of uses) {
      try {
        const r = await runTool(u.name, u.input);
        collected.push(r.text);
        results.push({ type: "tool_result", tool_use_id: u.id, content: [r.text, ...(r.items ?? [])].join("\n") });
      } catch (e) {
        results.push({ type: "tool_result", tool_use_id: u.id, content: String(e), is_error: true });
      }
    }
    history.push({ role: "user", content: results });
  }
  return { text: collected.join(" ") || "Done." };
}

let geminiHistory: { role: "user" | "model"; parts: unknown[] }[] = [];
export const resetGemini = () => void (geminiHistory = []);

/** The same assistant, answered by Gemini. It calls the same tools, so it can add events, tasks and so on. */
export async function runGemini(input: string, post: Post = realPost): Promise<A.ActionResult> {
  const s = useStore.getState();
  const { geminiKey, geminiModel } = s.settings.assistant;
  if (!geminiKey) throw new Error("Add your Gemini key in Settings → Assistant first.");
  const contacts = live(s.contacts)
    .map((c) => c.name)
    .slice(0, 200)
    .join(", ");
  const ctx = `[Now: ${format(new Date(), "EEEE d MMMM yyyy, HH:mm")} (${todayYmd()}). Location: ${s.settings.location?.name ?? "unset"}. Contacts: ${contacts || "none"}]`;
  geminiHistory.push({ role: "user", parts: [{ text: `${ctx}\n${input}` }] });
  const collected: string[] = [];
  const declarations = toFunctionDeclarations(TOOLS as unknown as ToolDef[]);

  for (let turn = 0; turn < 8; turn++) {
    const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent`, {
      headers: { "content-type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: geminiHistory,
        tools: [{ functionDeclarations: declarations }],
      }),
    });
    if (r.status < 200 || r.status >= 300) {
      geminiHistory.pop();
      if (r.status === 400 || r.status === 403)
        throw new Error(`Gemini refused the request (${r.status}). Check the key and model in Settings → Assistant.`);
      if (r.status === 404) throw new Error(`Gemini doesn't know the model “${geminiModel}” (404). Check it in Settings → Assistant.`);
      throw new Error(`Gemini error ${r.status}`);
    }
    const j = JSON.parse(r.text);
    const content = j.candidates?.[0]?.content;
    if (!content) return { text: j.promptFeedback?.blockReason ? "I can't help with that one." : "Gemini sent back nothing. Try again." };
    geminiHistory.push({ role: "model", parts: content.parts ?? [] }); // kept whole, so Gemini's own tool-call notes go back to it
    const { text, calls } = readParts(content);
    if (!calls.length) {
      if (geminiHistory.length > 30) geminiHistory = geminiHistory.slice(-20).filter((_, i, a) => i > 0 || a[0].role === "user");
      return { text: text || collected.join(" ") || "Done.", items: collected.length > 1 ? collected : undefined };
    }
    const responses: unknown[] = [];
    for (const c of calls) {
      try {
        const res = await runTool(c.name, c.args);
        collected.push(res.text);
        responses.push({ functionResponse: { name: c.name, response: { content: [res.text, ...(res.items ?? [])].join("\n") } } });
      } catch (e) {
        responses.push({ functionResponse: { name: c.name, response: { error: String(e) } } });
      }
    }
    geminiHistory.push({ role: "user", parts: responses });
  }
  return { text: collected.join(" ") || "Done." };
}

export async function runAssistant(input: string): Promise<A.ActionResult> {
  const n = parseUndo(input);
  if (n) return undoActions(n);
  return tracked(() => dispatch(input));
}

async function dispatch(input: string): Promise<A.ActionResult> {
  const s = useStore.getState().settings.assistant;
  if (s.provider === "claude" && s.apiKey) {
    try {
      return await runClaude(input);
    } catch (e) {
      resetClaude();
      const r = await runLocal(input);
      return { ...r, text: `${r.text} (Claude was unavailable: ${(e as Error).message})` };
    }
  }
  if (s.provider === "gemini" && s.geminiKey) {
    try {
      return await runGemini(input);
    } catch (e) {
      resetGemini();
      const r = await runLocal(input);
      return { ...r, text: `${r.text} (Gemini was unavailable: ${(e as Error).message})` };
    }
  }
  return runLocal(input);
}
