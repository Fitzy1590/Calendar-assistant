import { pictogramRows } from "../lib/pictogram";

/** Isotype/Pulse Isotype only: today's counts as rows of marks. */
export function Pictogram({ counts }: { counts: { label: string; total: number }[] }) {
  const rows = pictogramRows(counts);
  return (
    <section className="picto card" aria-label="Today in marks">
      {rows.map((r) => (
        <div key={r.label} className="picto-row">
          <span className="picto-label">{r.label}</span>
          <span className="picto-marks" role="img" aria-label={`${r.total} ${r.label.toLowerCase()}`}>
            {Array.from({ length: r.marks }, (_, i) => (
              <i key={i} />
            ))}
            {r.more > 0 && <b>+{r.more}</b>}
            {r.total === 0 && <em>None</em>}
          </span>
        </div>
      ))}
    </section>
  );
}
