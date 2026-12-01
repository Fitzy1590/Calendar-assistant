import { useEffect, useRef } from "react";
import { useAsync } from "../../lib/hooks";
import { addToQueue, inQueue, pauseResume, playOne, refreshVoices, removeFromQueue, setVoice, usePlayer } from "../../lib/newsPlayer";
import { paint, rangeIn } from "../../lib/readAlong";
import { openUrl } from "../../lib/platform";
import { getArticle, speechBlockEls } from "../../lib/reader";
import { useStore } from "../../store";
import type { NewsQueueItem } from "../../types";
import { ICheck, IExternal, IHeadphones, ILeft, IPause, IPlus } from "../Icons";

/** The article itself, stripped of ads and page furniture, inside the app. */
export function ArticleReader({ item, meta, onBack }: { item: NewsQueueItem; meta: string; onBack: () => void }) {
  const art = useAsync(() => getArticle(item.url), [item.url]);
  const queued = useStore((s) => s.settings.newsQueue.some((q) => q.url === item.url));
  const mine = usePlayer((p) => (p.current?.url === item.url && p.status !== "idle" ? p.status : null));
  const pos = usePlayer((p) => (p.current?.url === item.url ? p.pos : null));
  const { voice, voices } = usePlayer();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const blockEl = (block: number) => (block === 0 ? titleRef.current : textRef.current ? speechBlockEls(textRef.current)[block - 1] : null);
  useEffect(() => refreshVoices(), []);
  useEffect(() => () => paint(null, null), []);
  // highlight the sentence and word being spoken
  useEffect(() => {
    const el = pos && blockEl(pos.block);
    if (!pos || !el) return paint(null, null);
    paint(rangeIn(el, pos.start, pos.end), pos.ws >= 0 ? rangeIn(el, pos.ws, pos.we) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, art.data]);
  // keep the paragraph being read in view
  useEffect(() => {
    if (pos) blockEl(pos.block)?.scrollIntoView({ block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos?.block, art.data]);
  return (
    <div className="reader">
      <div className="row reader-bar">
        <button className="btn ghost" onClick={onBack}>
          <ILeft /> Back to headlines
        </button>
        <span style={{ flex: 1 }} />
        {voices.length > 1 && (
          <select
            className="input reader-voice"
            aria-label="Voice"
            value={voices.includes(voice) ? voice : ""}
            onChange={(e) => setVoice(e.target.value)}
          >
            <option value="">Best available voice</option>
            {voices.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        )}
        {mine ? (
          <button className="btn" disabled={mine === "loading"} onClick={pauseResume}>
            {mine === "paused" ? <IHeadphones /> : <IPause />} {mine === "paused" ? "Resume" : "Pause"}
          </button>
        ) : (
          <button className="btn" disabled={!art.data} onClick={() => playOne(item)}>
            <IHeadphones /> Listen
          </button>
        )}
        <button className="btn" aria-pressed={queued} onClick={() => (inQueue(item.url) ? removeFromQueue(item.url) : addToQueue(item))}>
          {queued ? <ICheck /> : <IPlus />} {queued ? "In playlist" : "Add to playlist"}
        </button>
        <button className="btn ghost" onClick={() => openUrl(art.data?.url ?? item.url)}>
          <IExternal /> Original
        </button>
      </div>
      <article className="reader-body card">
        <h1 ref={titleRef}>{art.data?.title || item.title}</h1>
        <div className="faint">{[art.data?.byline, art.data?.site || item.source, meta].filter(Boolean).join(" · ")}</div>
        {art.loading && !art.data && <div className="empty">Loading article…</div>}
        {art.error && (
          <div className="alert" role="alert">
            Couldn't open the article here: {art.error}
          </div>
        )}
        {art.data && (
          <div
            className="reader-text"
            ref={textRef}
            // sanitised by DOMPurify in lib/reader.ts (tags, attributes and URL schemes allow-listed)
            dangerouslySetInnerHTML={{ __html: art.data.html }}
            onClick={(e) => {
              const a = (e.target as HTMLElement).closest("a");
              if (!a) return;
              e.preventDefault();
              if (a.href) openUrl(a.href);
            }}
          />
        )}
      </article>
    </div>
  );
}
