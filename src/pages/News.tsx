import { formatDistanceToNowStrict } from "date-fns";
import { useEffect, useState } from "react";
import { useStore } from "../store";
import { useAsync } from "../lib/hooks";
import { getHeadlines, NEWS_REGIONS, NEWS_TOPICS, searchNews, type Headline } from "../lib/news";
import { openUrl } from "../lib/platform";
import { ICheck, IExternal, IHeadphones, IPlay, IPlus, ISearch, ITrash } from "../components/Icons";
import { PageHead, Seg } from "../components/ui";
import { ArticleReader } from "../components/news/ArticleReader";
import { addToQueue, moveInQueue, playQueue, removeFromQueue, takeOpenRequest, usePlayer } from "../lib/newsPlayer";
import type { NewsQueueItem } from "../types";

export function News() {
  const s = useStore();
  const cfg = s.settings.pages.news;
  const cats = s.settings.newsCategories.length ? s.settings.newsCategories : ["TOP"];
  const tabs = [
    ...cats.map((c) => ({ id: c, label: NEWS_TOPICS.find((t) => t.id === c)?.label ?? c, q: false })),
    ...s.settings.newsKeywords.map((k) => ({ id: "q:" + k, label: k, q: true })),
  ];
  const [tab, setTab] = useState(tabs[0]?.id ?? "TOP");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [custom, setCustom] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [reading, setReading] = useState<Headline | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const queue = s.settings.newsQueue;
  const playing = usePlayer((p) => p.status !== "idle");
  const nowItem = usePlayer((p) => p.current);
  const openTick = usePlayer((p) => p.openTick);
  const [following, setFollowing] = useState(false);
  useEffect(() => {
    if (takeOpenRequest() && usePlayer.getState().current) (setReading(null), setFollowing(true));
  }, [openTick]);
  useEffect(() => {
    if (following && !nowItem) setFollowing(false);
  }, [following, nowItem]);
  useEffect(() => {
    const h = (e: Event) => (setSearch((e as CustomEvent).detail), setQ((e as CustomEvent).detail), setSearchOpen(true));
    window.addEventListener("news-search", h);
    return () => window.removeEventListener("news-search", h);
  }, []);
  const region = s.settings.newsRegion;
  const data = useAsync<Headline[]>(
    () => (search ? searchNews(search, region) : tab.startsWith("q:") ? searchNews(tab.slice(2), region) : getHeadlines(tab, region)),
    [tab, search, region],
  );
  const shown = (data.data ?? []).slice(0, 40);
  const meta = (h: Headline) => `${h.source} · ${formatDistanceToNowStrict(h.published)} ago`;
  const asItem = (h: Headline): NewsQueueItem => ({ url: h.link, title: h.title, source: h.source });
  const queued = (h: Headline) => queue.some((q) => q.url === h.link);
  const actions = (h: Headline) => (
    <span className="news-actions">
      <button
        className="btn ghost icon"
        aria-pressed={queued(h)}
        aria-label={queued(h) ? `Remove "${h.title}" from playlist` : `Add "${h.title}" to playlist`}
        title={queued(h) ? "In playlist (tap to remove)" : "Add to playlist"}
        onClick={() => (queued(h) ? removeFromQueue(h.link) : addToQueue(asItem(h)))}
      >
        {queued(h) ? <ICheck size={16} /> : <IPlus size={16} />}
      </button>
      <button
        className="btn ghost icon"
        aria-label={`Open "${h.title}" in the browser`}
        title="Open original"
        onClick={() => openUrl(h.link)}
      >
        <IExternal size={14} />
      </button>
    </span>
  );
  const byline = (h: Headline) => (
    <div className="news-meta">
      <span className="news-src">
        <i aria-hidden="true">{h.source.trim().slice(0, 1).toUpperCase()}</i>
        {h.source}
      </span>
      <span className="faint">{formatDistanceToNowStrict(h.published)} ago</span>
    </div>
  );
  const row = (h: Headline) => (
    <div key={h.link} className="item news-row">
      <div className="news-row-main">
        <a href={h.link} onClick={(e) => (e.preventDefault(), setReading(h))}>
          {h.title}
        </a>
        {byline(h)}
      </div>
      {actions(h)}
    </div>
  );
  const toggleCat = (id: string) =>
    s.updateSettings((st) => {
      st.newsCategories = st.newsCategories.includes(id) ? st.newsCategories.filter((c) => c !== id) : [...st.newsCategories, id];
    });

  if (following && nowItem) return <ArticleReader item={nowItem} meta={nowItem.source} onBack={() => setFollowing(false)} />;
  if (reading) return <ArticleReader item={asItem(reading)} meta={meta(reading)} onBack={() => setReading(null)} />;

  return (
    <>
      <PageHead
        title="News"
        sub="Today's headlines from Google News"
        actions={
          <>
            <button className="btn ghost" aria-pressed={listOpen} onClick={() => setListOpen(!listOpen)}>
              <IHeadphones /> Playlist{queue.length ? ` (${queue.length})` : ""}
            </button>
            {queue.length > 0 && !playing && (
              <button className="btn primary" onClick={playQueue}>
                <IPlay /> Play all
              </button>
            )}
            <button
              className="btn ghost icon"
              aria-label="Search news"
              aria-pressed={searchOpen || !!search}
              onClick={() => setSearchOpen(!searchOpen)}
            >
              <ISearch />
            </button>
          </>
        }
        open={custom}
        setOpen={setCustom}
        customise={
          <div className="stack">
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                Categories
              </div>
              <div className="row">
                {NEWS_TOPICS.map((t) => (
                  <button
                    key={t.id}
                    className="chip"
                    aria-pressed={s.settings.newsCategories.includes(t.id)}
                    onClick={() => toggleCat(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="row" style={{ gap: 24 }}>
              <label className="row">
                Edition{" "}
                <select
                  className="input"
                  style={{ width: 170 }}
                  value={region}
                  onChange={(e) => s.updateSettings((st) => void (st.newsRegion = e.target.value))}
                >
                  {NEWS_REGIONS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="row">
                Layout{" "}
                <Seg
                  value={cfg.layout}
                  onChange={(v) => s.updateSettings((st) => void (st.pages.news.layout = v))}
                  options={[
                    { value: "list", label: "Lead and list" },
                    { value: "cards", label: "Cards" },
                  ]}
                />
              </label>
            </div>
          </div>
        }
      />
      {listOpen && (
        <div className="card news-playlist" style={{ marginBottom: 14 }}>
          <div className="eyebrow">Playlist</div>
          {queue.length === 0 ? (
            <div className="faint">Nothing queued. Tap + on a headline to add it, then Play all reads them aloud in order.</div>
          ) : (
            queue.map((q, i) => (
              <div key={q.url} className="news-row">
                <div className="news-row-main">
                  <button
                    className="link-btn"
                    onClick={() => setReading({ title: q.title, link: q.url, source: q.source, published: new Date(), topic: "" })}
                  >
                    {q.title}
                  </button>
                  <div className="faint" style={{ fontSize: 12.5 }}>
                    {q.source}
                  </div>
                </div>
                <span className="news-actions">
                  <button
                    className="btn ghost icon"
                    aria-label={`Move "${q.title}" up`}
                    disabled={i === 0}
                    onClick={() => moveInQueue(q.url, -1)}
                  >
                    ↑
                  </button>
                  <button
                    className="btn ghost icon"
                    aria-label={`Move "${q.title}" down`}
                    disabled={i === queue.length - 1}
                    onClick={() => moveInQueue(q.url, 1)}
                  >
                    ↓
                  </button>
                  <button className="btn ghost icon" aria-label={`Remove "${q.title}"`} onClick={() => removeFromQueue(q.url)}>
                    <ITrash size={16} />
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      )}
      {(searchOpen || search) && (
        <div className="row" style={{ marginBottom: 14 }}>
          <form className="command" style={{ maxWidth: 360 }} onSubmit={(e) => (e.preventDefault(), setSearch(q))}>
            <ISearch />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search news"
              aria-label="Search news"
              onKeyDown={(e) => e.key === "Escape" && (setSearch(""), setQ(""), setSearchOpen(false))}
            />
          </form>
          {search && (
            <>
              <button
                className="btn sm"
                onClick={() => s.updateSettings((st) => void (st.newsKeywords = [...new Set([...st.newsKeywords, search])]))}
              >
                Follow "{search}"
              </button>
              <button className="btn sm ghost" onClick={() => (setSearch(""), setQ(""), setSearchOpen(false))}>
                Clear
              </button>
            </>
          )}
        </div>
      )}
      {!search && (
        <div className="topic-tabs" role="tablist" aria-label="Topics">
          {tabs.map((t) => (
            <span key={t.id} className="topic-tab-wrap">
              <button role="tab" aria-selected={tab === t.id} className="topic-tab" onClick={() => setTab(t.id)}>
                {t.label}
              </button>
              {t.q && (
                <button
                  className="topic-unfollow"
                  aria-label={`Unfollow ${t.label}`}
                  onClick={() => s.updateSettings((st) => void (st.newsKeywords = st.newsKeywords.filter((k) => k !== t.label)))}
                >
                  ×
                </button>
              )}
            </span>
          ))}
          <button className="topic-tab" aria-label="Add or remove topics" title="Add or remove topics" onClick={() => setCustom(true)}>
            +
          </button>
        </div>
      )}
      {data.error && (
        <div className="alert">
          Couldn't load news ({data.error}). In a plain browser, Google News blocks direct requests; run the Windows/Android app, or set a
          sync server in Settings so it can relay.
        </div>
      )}
      {data.loading && !data.data && <div className="empty">Loading…</div>}
      {cfg.layout === "cards" ? (
        <div className="news-cards">{shown.map(row)}</div>
      ) : (
        <>
          {shown[0] && (
            <div className="news-lead card">
              <div className="news-row">
                <div className="news-row-main">
                  <a href={shown[0].link} onClick={(e) => (e.preventDefault(), setReading(shown[0]))}>
                    {shown[0].title}
                  </a>
                  {byline(shown[0])}
                </div>
                {actions(shown[0])}
              </div>
            </div>
          )}
          {shown.length > 1 && <div className="news-list list card">{shown.slice(1).map(row)}</div>}
        </>
      )}
    </>
  );
}
