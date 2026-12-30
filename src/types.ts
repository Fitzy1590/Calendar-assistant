import type { DriveSyncMeta } from "./lib/driveSync";
import type { MailSettings } from "./lib/mail/types";
import type { Subscription } from "./lib/subscriptions";
import type { SearchRecord } from "./lib/shoppingHistory";
export type ID = string;

/** Every synced record carries an id, a last-modified stamp and a tombstone flag. */
export interface Synced {
  id: ID;
  updatedAt: number;
  deleted?: boolean;
}

export type Freq = "daily" | "weekly" | "monthly" | "yearly";

export interface Recurrence {
  freq: Freq;
  interval: number; // every N units
  byWeekday?: number[]; // 0=Sun..6=Sat, weekly only
  until?: string; // yyyy-mm-dd inclusive
  count?: number;
}

export type RsvpStatus = "pending" | "accepted" | "maybe" | "declined";

export interface Attendee {
  id: string;
  name: string;
  contactId?: string;
  email?: string;
  phone?: string;
  status: RsvpStatus;
  note?: string; // message they left with their reply
  token: string; // secret in their RSVP link
  sentAt?: number;
  sentVia?: "email" | "sms" | "share" | "copy";
  respondedAt?: number;
}

export interface CalEvent extends Synced {
  title: string;
  start: string; // ISO local datetime "2026-11-07T09:00"
  end: string;
  allDay: boolean;
  location?: string;
  notes?: string;
  color?: string;
  recurrence?: Recurrence;
  exceptions?: string[]; // yyyy-mm-dd dates skipped in a series
  reminderMins?: number[];
  source?: "manual" | "email" | "assistant" | "sports" | "google" | "ical"; // "ical" = from a subscribed feed: read-only, never pushed to Google
  attendees?: Attendee[];
  inviteMessage?: string; // per-event message; falls back to the template in Settings
  tz?: string; // organiser's time zone, shown on the RSVP page
  host?: string; // organiser's name, shown on the RSVP page
  googleId?: string; // id of the linked Google Calendar event (two-way sync)
  googleEtag?: string;
  feedId?: string; // IcalFeed.id of the subscribed feed this event came from
}

/** A subscribed iCal (.ics) link. Per device: the link is often private (iCloud, Outlook), so it is never synced or backed up. */
export interface IcalFeed {
  id: string; // stable hash of the link, so the same feed on two devices makes the same event ids
  name: string;
  url: string; // https:// (webcal:// is stored as https://)
  everyHours: number; // refresh interval
  color?: string; // event colour for this feed (one of the event colour choices); undefined = theme accent
  lastFetchAt?: number;
  lastError?: string;
  etag?: string;
  count?: number; // events in the feed at the last refresh
}

export type Priority = "low" | "med" | "high";

export interface Task extends Synced {
  title: string;
  due?: string; // yyyy-mm-dd
  time?: string; // HH:mm
  done: boolean;
  doneAt?: number;
  priority: Priority;
  notes?: string;
  estimateMins?: number;
  ignored?: boolean; // parked: excluded from overdue nags
  carryPromptedOn?: string; // yyyy-mm-dd the carry-over prompt was last answered
}

export interface Contact extends Synced {
  name: string;
  phone?: string;
  email?: string;
  birthday?: string; // yyyy-mm-dd, year may be 1900 when unknown
  notes?: string;
  favourite?: boolean;
}

export type NoteColor = "yellow" | "mint" | "sky" | "rose" | "lilac" | "sand";

export interface Note extends Synced {
  title: string;
  body: string; // plain text; lines starting "[ ] " / "[x] " render as checkboxes
  color: NoteColor;
  pinned?: boolean;
  archived?: boolean;
  order: number; // manual sort position on the board
  tags?: string[];
}

export interface PricePoint {
  at: number;
  price: number;
  currency: string;
}

export interface ShoppingItem extends Synced {
  name: string;
  qty?: string;
  notes?: string;
  done: boolean;
  store?: { name: string; address?: string; lat?: number; lon?: number; website?: string };
  url?: string; // product page
  price?: number;
  currency?: string;
  track?: {
    url: string;
    history: PricePoint[];
    lastChecked?: number;
    lastError?: string;
    targetPrice?: number; // alert when it drops to this
  };
  order: number;
}

/** Settings shared between your devices (one synced record). */
export interface SharedPrefs extends Synced {
  data: Record<string, unknown>;
}

export interface Feedback extends Synced {
  kind: "idea" | "bug" | "praise";
  text: string;
}

export type CollectionName = "events" | "tasks" | "contacts" | "notes" | "shopping" | "prefs" | "feedback";
export type RecordOf<C extends CollectionName> = C extends "events"
  ? CalEvent
  : C extends "tasks"
    ? Task
    : C extends "contacts"
      ? Contact
      : C extends "notes"
        ? Note
        : C extends "shopping"
          ? ShoppingItem
          : C extends "prefs"
            ? SharedPrefs
            : Feedback;

export interface Place {
  name: string; // suburb / locality
  city?: string;
  region?: string;
  country?: string;
  lat: number;
  lon: number;
  timezone?: string;
}

export interface FavTeam {
  id: string;
  name: string;
  sport: string;
  league?: string;
  badge?: string;
}

import type { FontChoice } from "./lib/fonts";

export type ThemeName =
  | "paper"
  | "ink"
  | "slate"
  | "sand"
  | "oled"
  | "forest"
  | "midnight"
  | "ember"
  | "graphite"
  | "nord"
  | "contrast"
  | "sky"
  | "lavender"
  | "lagoon"
  | "ocean"
  | "glass"
  | "tokyo"
  | "ribbon"
  | "solarized"
  | "synthwave"
  | "editorial"
  | "neumorphic"
  | "rosegold"
  | "pastel"
  | "crimson"
  | "deepspace"
  | "sunset"
  | "arcade"
  | "moss"
  | "porcelain"
  | "arctic"
  | "dusk"
  | "mocha"
  | "obsidian"
  | "terminal"
  | "notion-minimal"
  | "linear-dark"
  | "artdeco"
  | "solarpunk"
  | "her"
  | "pulsememphis"
  | "pulseisotype"
  | "spaceage"
  | "isotype"
  | "bento"
  | "corpmemphis"
  | "swiss"
  | "warm-editorial"
  | "system";
export type PageId =
  | "home"
  | "calendar"
  | "email"
  | "tasks"
  | "contacts"
  | "notes"
  | "shopping"
  | "reminders"
  | "news"
  | "sports"
  | "subscriptions"
  | "finance"
  | "settings";

export interface HomeWidget {
  id: "weather" | "clock" | "minical" | "agenda" | "tasks" | "birthdays" | "headlines" | "sports" | "localEvents" | "notes" | "mail";
  visible: boolean;
}

export interface NewsQueueItem {
  url: string; // Google News link as listed
  title: string;
  source: string;
}

export interface Settings {
  onboarded: boolean;
  setupSkipped: string[]; // wizard steps skipped, offered again from Home
  displayName: string;
  theme: ThemeName;
  accent: string; // "#rrggbb", or "theme" to use the theme's own matching accent
  density: "compact" | "comfortable" | "spacious";
  fontScale: number;
  font: FontChoice; // one family for the whole app, or "theme" for each theme's own
  location?: Place;
  units: "metric" | "imperial";
  clock24: boolean;
  weekStartsOn: 0 | 1;
  fullscreenCoverTaskbar: boolean; // Windows full screen also hides the taskbar
  newsCategories: string[];
  newsKeywords: string[];
  newsRegion: string; // e.g. "AU:en"
  newsQueue: NewsQueueItem[]; // listen-later playlist, this device only
  sports: string[];
  teams: FavTeam[];
  sportsApiKey: string;
  /** "Due today" notification, per device (not in the synced reminders block, so each device keeps its own marker). */
  digest: { enabled: boolean; from: number; to: number; last?: string };
  reminders: {
    events: boolean;
    birthdays: boolean;
    tasks: boolean;
    birthdayDaysBefore: number;
    defaultEventMins: number;
    desktopNotifications: boolean;
  };
  invites: {
    template: string; // {name} {title} {when} {where} {maps} {rsvp} {from}
    channel: "email" | "sms" | "ask";
    rsvpLinks: boolean; // include an Accept link (needs the sync server)
    notifyReplies: boolean;
  };
  shopping: {
    radiusKm: number;
    onlineStores: string[];
    checkPricesDaily: boolean;
    notifyDrops: boolean;
    history: SearchRecord[]; // what you searched for in Find, newest first
  };
  updates: {
    checkOnLaunch: boolean;
    installAutomatically: boolean; // Windows: download, install and restart without asking (at launch)
    autoDefaultApplied?: boolean; // the "install automatically" default was applied once
    skipVersion?: string; // "Skip this version"
    lastChecked?: number;
    lastSeenVersion?: string; // version whose "What's new" window was last shown or skipped
  };
  sync: {
    shareSettings: boolean; // keep news, sports, reminders, invites and shopping preferences the same on every device
    enabled: boolean;
    serverUrl: string;
    pairingCode: string;
    deviceName: string;
  };
  phone: {
    route: "companion" | "phonelink"; // how the Windows app reaches the Android phone
  };
  voice: {
    wakeWord: boolean; // listen for the wake word while the app is open
    engine: "picovoice" | "browser"; // on-device (Picovoice) or the browser's speech service
    picovoiceKey: string; // free AccessKey from console.picovoice.ai; kept out of backups
    keyword: string; // "custom" or a built-in keyword name
    customKeyword?: { label: string; base64: string }; // "Hey Planner" .ppn trained in Picovoice Console
    sensitivity: number;
    chime: boolean;
    closeToTray: boolean; // Windows: keep running (and listening) in the tray when the window is closed
  };
  assistant: {
    provider: "local" | "claude" | "gemini";
    apiKey: string;
    geminiKey: string; // for "Draft reply with Gemini"; kept out of backups
    geminiModel: string;
    voiceLang: string;
    speakReplies: boolean;
  };
  email: {
    googleClientId: string; // "Web application" client: browser / dev builds
    googleDesktopClientId: string; // "Desktop app" client: installed Windows app (loopback sign-in)
    googleDeviceClientId: string; // "TVs and Limited Input devices" client: Android Drive sync (device-code sign-in)
    googleDeviceClientSecret: string; // device-only, kept out of backups
    googleDesktopClientSecret: string; // Google treats desktop secrets as non-confidential; still kept out of backups
    microsoftClientId: string;
  };
  mail: MailSettings;
  /** Found by scanning a bank statement on this device. Only the detected list is kept, never the statement. */
  subscriptions: { items: Subscription[]; cancelled: Record<string, string>; importedAt?: string };
  /** Finance module (Windows). Per device, never synced. The data itself is in the encrypted vault, not here. */
  finance: { enabled: boolean; bufferCents: number };
  /** Sync through the hidden Google Drive app folder (no server). Per device. */
  driveSync: {
    enabled: boolean;
    everyMins: number;
    staleMins: number; // warn when the last good sync is older than this
    lastOkAt?: number;
    lastError?: string;
    meta: DriveSyncMeta;
  };
  localEventsApiKey: string; // Ticketmaster Discovery key (optional)
  google: {
    calendarSync: boolean; // two-way sync with Google Calendar
    calendarId: string; // usually "primary"
    lastCalendarSync?: number; // last fully successful sync: local edits after this are pushed
    lastCalendarSyncAt?: number; // last time a sync finished, even with some failures
    lastCalendarSyncError?: string; // why the last sync stopped (cleared by the next good one)
    syncToken?: string; // Google's "changes since" bookmark, so each sync only fetches what changed
    syncEveryMins: number; // automatic sync interval; 0 = only when you press the button
    driveBackup: boolean; // daily backup of data + settings to Google Drive (hidden app folder)
    lastDriveBackup?: number;
  };
  icalFeeds: IcalFeed[];
  /** Basketball fixtures from gamzapp.com: your team's games are added to the calendar while this is on. */
  gamz: { enabled: boolean; url: string; team: string; lastSyncAt?: number; lastError?: string; count?: number };
  backup: {
    autoLocal: boolean; // rolling daily snapshots on this device
    lastLocal?: number;
  };
  sidebar: { id: PageId; visible: boolean }[];
  /** top row order: page ids and "tool:*" ids mixed; empty = default (see lib/topBar.ts) */
  barOrder: string[];
  /** Left sidebar width in px on wide screens; below SIDE_RAIL_BELOW it shows icons only */
  sideWidth: number;
  pages: {
    home: { widgets: HomeWidget[] };
    calendar: {
      view: "day" | "week" | "month" | "year";
      showTasks: boolean;
      showBirthdays: boolean;
      showHolidays: boolean;
      dayStartHour: number;
    };
    tasks: { showDone: boolean; groupBy: "day" | "priority" };
    news: { layout: "list" | "cards"; showImages: boolean };
    notes: { layout: "board" | "list"; size: "s" | "m" | "l"; showArchived: boolean };
    sports: { resultsCount: number; view?: "calendar" | "list"; range?: "week" | "month"; autoCalendar?: boolean }; // autoCalendar: undefined/true = games of followed teams are added to the main calendar
  };
}
