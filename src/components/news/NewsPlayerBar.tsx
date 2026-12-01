import { IHeadphones, IPause, IPlay, ISkip, IX } from "../Icons";
import { openNowPlaying, pauseResume, setRate, skip, SPEEDS, stop, usePlayer } from "../../lib/newsPlayer";

/** Floating "now reading" bar. Lives in the app shell so listening continues while you use other pages. */
export function NewsPlayerBar() {
  const { status, current, error, rate } = usePlayer();
  if (status === "idle" && !error) return null;
  return (
    <div className="news-player" role="region" aria-label="Article player">
      {status !== "idle" && current && (
        <>
          <IHeadphones />
          <button className="news-player-title" aria-label={`Open "${current.title}" and follow along`} onClick={openNowPlaying}>
            <div>{current.title}</div>
            <div className="faint">{status === "loading" ? "Loading article…" : `${current.source} · follow along`}</div>
          </button>
          <button
            className="btn ghost icon"
            aria-label={status === "paused" ? "Resume" : "Pause"}
            disabled={status === "loading"}
            onClick={pauseResume}
          >
            {status === "paused" ? <IPlay /> : <IPause />}
          </button>
          <button className="btn ghost icon" aria-label="Next article" onClick={skip}>
            <ISkip />
          </button>
          <select
            className="input news-player-rate"
            aria-label="Speaking speed"
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
          >
            {SPEEDS.map((r) => (
              <option key={r} value={r}>
                {r}×
              </option>
            ))}
          </select>
          <button className="btn ghost icon" aria-label="Stop" onClick={stop}>
            <IX />
          </button>
        </>
      )}
      {error && (
        <div role="alert" className="faint news-player-error">
          {error}
        </div>
      )}
    </div>
  );
}
