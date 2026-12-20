import { format } from "date-fns";
import { useMemo, useState } from "react";
import { fmtCents } from "../../lib/finance/money";
import { subscriptionTiles, totalMonthly, type SubTile } from "../../lib/finance/subscriptionEngine";
import type { SubRecord } from "../../lib/finance/subscriptionTracker";
import { openUrl } from "../../lib/platform";
import { fromYmd, todayYmd } from "../../lib/util";
import { Modal } from "../ui";

function Logo({ t }: { t: SubTile }) {
  return t.brand ? (
    <svg className="sub-logo" viewBox="0 0 24 24" role="img" aria-label={t.brand.title} fill="currentColor">
      <path d={t.brand.path} />
    </svg>
  ) : (
    <span className="sub-logo sub-letter" aria-hidden="true">
      {t.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** Subscriptions as a logo grid. "Cancel" opens the provider's own page and the steps; the app never cancels anything for you. */
export function SubscriptionGrid({ subs }: { subs: SubRecord[] }) {
  const tiles = useMemo(() => subscriptionTiles(subs, todayYmd()), [subs]);
  const [open, setOpen] = useState<SubTile | null>(null);
  if (!tiles.length) return null;
  return (
    <>
      <div className="sub-grid" role="list" aria-label={`Subscriptions, ${fmtCents(totalMonthly(tiles))} a month`}>
        {tiles.map((t) => (
          <div key={t.id} className="sub-tile" role="listitem">
            <Logo t={t} />
            <b className="ellipsis">{t.name}</b>
            <span className="mono">{fmtCents(t.cents)}</span>
            <span className="faint">
              {t.cadence} · {t.daysToRenewal >= 0 ? `next ${format(fromYmd(t.nextDate), "d MMM")}` : "renewal date passed"}
            </span>
            {t.hikePercent !== undefined && <span className="fin-flag bad">Price up {t.hikePercent}%</span>}
            <button className="btn sm fin-btn" onClick={() => setOpen(t)} aria-label={`How to cancel ${t.name}`}>
              Cancel…
            </button>
          </div>
        ))}
      </div>
      {open && (
        <Modal
          title={open.guide.title}
          onClose={() => setOpen(null)}
          footer={
            <>
              {open.guide.links.map((l) => (
                <button key={l.url} className="btn" onClick={() => void openUrl(l.url)}>
                  {l.label}
                </button>
              ))}
              <button className="btn primary" onClick={() => setOpen(null)}>
                Done
              </button>
            </>
          }
        >
          <ol className="stack">
            {open.guide.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <div className="faint">Nothing is cancelled from here. You finish it on the provider's page.</div>
        </Modal>
      )}
    </>
  );
}
