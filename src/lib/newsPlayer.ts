import { create } from "zustand";
import { useStore } from "../store";
import type { NewsQueueItem } from "../types";
import { getArticle, speechBlocks, speechPieces, type SpeechPiece } from "./reader";

/**
 * Listen-later player: reads articles aloud with the system voice (speechSynthesis), one after another.
 * The queue is `settings.newsQueue`; a finished article leaves the queue. Playing one article from the reader
 * ("Listen") does not touch the queue.
 */

export const SPEEDS = [0.8, 1, 1.25, 1.5, 2];

/** What is being spoken: block 0 is the headline, block i is paragraph i-1. start/end = the sentence piece, ws/we = the word (-1 until the voice reports it). */
export interface SpeechPos {
  block: number;
  start: number;
  end: number;
  ws: number;
  we: number;
}

interface PlayerState {
  status: "idle" | "loading" | "playing" | "paused";
  current: NewsQueueItem | null;
  error: string;
  rate: number;
  pos: SpeechPos | null;
  /** Chosen voice name; "" = best available for the news language. */
  voice: string;
  /** Voice names for the news language, best first. */
  voices: string[];
  /** Bumped by openNowPlaying so the News page opens the article being read. */
  openTick: number;
}

interface VoiceLike {
  name: string;
  lang: string;
}

const norm = (l: string) => l.toLowerCase().replace("_", "-");

/** Pure: how good a voice is for `lang` (-1 = wrong language). Neural/"Natural" voices beat the old robotic ones. */
export function voiceScore(v: VoiceLike, lang: string): number {
  const a = norm(v.lang);
  const b = norm(lang);
  if (a.split("-")[0] !== b.split("-")[0]) return -1;
  return (a === b ? 20 : 0) + (/natural|neural/i.test(v.name) ? 100 : 0) + (/online/i.test(v.name) ? 10 : 0);
}

/** Pure: the voices for `lang`, best first. */
export const rankVoices = <T extends VoiceLike>(voices: T[], lang: string): T[] =>
  voices
    .map((v, i) => ({ v, i, sc: voiceScore(v, lang) }))
    .filter((x) => x.sc >= 0)
    .sort((x, y) => y.sc - x.sc || x.i - y.i)
    .map((x) => x.v);

function savedVoice() {
  try {
    return localStorage.getItem("news-voice") ?? "";
  } catch {
    return "";
  }
}

function savedRate() {
  try {
    const n = Number(localStorage.getItem("news-rate"));
    return SPEEDS.includes(n) ? n : 1;
  } catch {
    return 1;
  }
}

export const usePlayer = create<PlayerState>(() => ({
  status: "idle",
  current: null,
  error: "",
  rate: savedRate(),
  pos: null,
  voice: savedVoice(),
  voices: [],
  openTick: 0,
}));
const set = usePlayer.setState;

let run = 0; // bumps to cancel a running loop
let skipRequested = false;

const queue = () => useStore.getState().settings.newsQueue;
export const inQueue = (url: string) => queue().some((q) => q.url === url);

export function addToQueue(item: NewsQueueItem) {
  if (inQueue(item.url)) return;
  useStore.getState().updateSettings((st) => void st.newsQueue.push(item));
}
export function removeFromQueue(url: string) {
  useStore.getState().updateSettings((st) => void (st.newsQueue = st.newsQueue.filter((q) => q.url !== url)));
}
export function moveInQueue(url: string, by: -1 | 1) {
  useStore.getState().updateSettings((st) => {
    const i = st.newsQueue.findIndex((q) => q.url === url);
    const j = i + by;
    if (i < 0 || j < 0 || j >= st.newsQueue.length) return;
    [st.newsQueue[i], st.newsQueue[j]] = [st.newsQueue[j], st.newsQueue[i]];
  });
}

const lang = () => {
  const [gl, hl] = useStore.getState().settings.newsRegion.split(":");
  return `${hl}-${gl}`;
};

const hasTts = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function refreshVoices() {
  if (hasTts()) set({ voices: rankVoices(speechSynthesis.getVoices(), lang()).map((v) => v.name) });
}
if (hasTts()) {
  refreshVoices();
  speechSynthesis.addEventListener("voiceschanged", refreshVoices);
}

export function setVoice(voice: string) {
  set({ voice });
  try {
    localStorage.setItem("news-voice", voice);
  } catch {
    /* storage unavailable */
  }
}

/** Open the article being read (News page, reader view with the read-along highlight). */
let openPending = false;
export function openNowPlaying() {
  openPending = true;
  useStore.getState().setPage("news");
  set({ openTick: usePlayer.getState().openTick + 1 });
}
export function takeOpenRequest() {
  const p = openPending;
  openPending = false;
  return p;
}

/** Speak one piece; resolves when it ends, is cancelled or fails. Reports the word being spoken when the voice supports it. */
function say(piece: SpeechPiece): Promise<void> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(piece.text);
    u.lang = lang();
    const { voice, rate } = usePlayer.getState();
    const all = speechSynthesis.getVoices();
    const v = (voice && all.find((x) => x.name === voice)) || rankVoices(all, u.lang)[0];
    if (v) ((u.voice = v), (u.lang = v.lang));
    u.rate = rate;
    const base = { block: piece.block, start: piece.offset, end: piece.offset + piece.text.length };
    u.onstart = () => set({ pos: { ...base, ws: -1, we: -1 } });
    u.onboundary = (e) => {
      if (e.name && e.name !== "word") return;
      const stop = piece.text.indexOf(" ", e.charIndex);
      set({ pos: { ...base, ws: piece.offset + e.charIndex, we: piece.offset + (stop < 0 ? piece.text.length : stop) } });
    };
    u.onend = () => resolve();
    u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}

async function loop(my: number, items: () => NewsQueueItem[], consume: boolean) {
  const skipped = new Set<string>();
  while (my === run) {
    const item = items().find((q) => !skipped.has(q.url));
    if (!item) break;
    set({ current: item, status: "loading", error: "" });
    let chunks: SpeechPiece[];
    try {
      chunks = speechPieces(speechBlocks(await getArticle(item.url), item.title));
    } catch (e) {
      if (my !== run) return;
      set({ error: `Skipped "${item.title}": ${String((e as Error)?.message ?? e)}` });
      skipped.add(item.url);
      continue;
    }
    if (my !== run) return;
    set({ status: "playing" });
    skipRequested = false;
    for (const c of chunks) {
      if (my !== run || skipRequested) break;
      await say(c);
    }
    if (my !== run) return;
    set({ pos: null });
    if (skipRequested) skipped.add(item.url);
    else if (consume) removeFromQueue(item.url);
    skipRequested = false;
  }
  if (my === run) set({ status: "idle", current: null, pos: null });
}

function begin(items: () => NewsQueueItem[], consume: boolean) {
  if (!hasTts()) {
    set({ error: "This device has no text-to-speech voice." });
    return;
  }
  stop();
  const my = ++run;
  void loop(my, items, consume);
}

/** Play every article in the playlist, in order. */
export const playQueue = () => begin(queue, true);
/** Play one article only. */
export const playOne = (item: NewsQueueItem) => begin(() => [item], false);

export function stop() {
  run++;
  skipRequested = false;
  if (hasTts()) speechSynthesis.cancel();
  set({ status: "idle", current: null, pos: null });
}
export function pauseResume() {
  const { status } = usePlayer.getState();
  if (status === "playing") (speechSynthesis.pause(), set({ status: "paused" }));
  else if (status === "paused") (speechSynthesis.resume(), set({ status: "playing" }));
}
/** Move on to the next article. */
export function skip() {
  skipRequested = true;
  if (usePlayer.getState().status === "paused") speechSynthesis.resume();
  speechSynthesis.cancel();
}
export function setRate(rate: number) {
  set({ rate });
  try {
    localStorage.setItem("news-rate", String(rate));
  } catch {
    /* storage unavailable */
  }
}
