import { create } from "zustand";
import { useStore } from "../store";
import type { NewsQueueItem } from "../types";
import { getArticle, speechChunks } from "./reader";

/**
 * Listen-later player: reads articles aloud with the system voice (speechSynthesis), one after another.
 * The queue is `settings.newsQueue`; a finished article leaves the queue. Playing one article from the reader
 * ("Listen") does not touch the queue.
 */

export const SPEEDS = [0.8, 1, 1.25, 1.5, 2];

interface PlayerState {
  status: "idle" | "loading" | "playing" | "paused";
  current: NewsQueueItem | null;
  error: string;
  rate: number;
}

function savedRate() {
  try {
    const n = Number(localStorage.getItem("news-rate"));
    return SPEEDS.includes(n) ? n : 1;
  } catch {
    return 1;
  }
}

export const usePlayer = create<PlayerState>(() => ({ status: "idle", current: null, error: "", rate: savedRate() }));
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

/** Speak one piece; resolves when it ends, is cancelled or fails. */
function say(text: string): Promise<void> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang();
    u.rate = usePlayer.getState().rate;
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
    let chunks: string[];
    try {
      chunks = speechChunks(await getArticle(item.url), item.title);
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
    if (skipRequested) skipped.add(item.url);
    else if (consume) removeFromQueue(item.url);
    skipRequested = false;
  }
  if (my === run) set({ status: "idle", current: null });
}

function begin(items: () => NewsQueueItem[], consume: boolean) {
  if (!("speechSynthesis" in window)) {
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
  if ("speechSynthesis" in window) speechSynthesis.cancel();
  set({ status: "idle", current: null });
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
