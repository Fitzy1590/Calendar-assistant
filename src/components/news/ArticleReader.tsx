import { useAsync } from "../../lib/hooks";
import { addToQueue, inQueue, playOne, removeFromQueue } from "../../lib/newsPlayer";
import { openUrl } from "../../lib/platform";
import { getArticle } from "../../lib/reader";
import { useStore } from "../../store";
import type { NewsQueueItem } from "../../types";
import { ICheck, IExternal, IHeadphones, ILeft, IPlus } from "../Icons";

/** The article itself, stripped of ads and page furniture, inside the app. */
export function ArticleReader({ item, meta, onBack }: { item: NewsQueueItem; meta: string; onBack: () => void }) {
  const art = useAsync(() => getArticle(item.url), [item.url]);
  const queued = useStore((s) => s.settings.newsQueue.some((q) => q.url === item.url));
  return (
    <div className="reader">
      <div className="row reader-bar">
        <button className="btn ghost" onClick={onBack}>
          <ILeft /> Back to headlines
        </button>
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={!art.data} onClick={() => playOne(item)}>
          <IHeadphones /> Listen
        </button>
        <button className="btn" aria-pressed={queued} onClick={() => (inQueue(item.url) ? removeFromQueue(item.url) : addToQueue(item))}>
          {queued ? <ICheck /> : <IPlus />} {queued ? "In playlist" : "Add to playlist"}
        </button>
        <button className="btn ghost" onClick={() => openUrl(art.data?.url ?? item.url)}>
          <IExternal /> Original
        </button>
      </div>
      <article className="reader-body card">
        <h1>{art.data?.title || item.title}</h1>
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
