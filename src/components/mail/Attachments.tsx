import { useEffect, useState } from "react";
import { saveBytes } from "../../lib/backup";
import { providerFor } from "../../lib/mail/providers";
import type { MailAccountMeta, MailAttachment, MailMessage } from "../../lib/mail/types";
import { toast } from "../../store";

export const sizeLabel = (n: number) =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`;

/** Files attached to the open message. Listed when it opens, downloaded only when you press one. Never cached or synced. */
export function Attachments({ m, acct }: { m: MailMessage; acct?: MailAccountMeta }) {
  const [list, setList] = useState<MailAttachment[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => {
    setList([]);
    const p = acct ? providerFor(acct) : null;
    if (!p?.attachments) return;
    let cancelled = false;
    p.attachments(m.providerId)
      .then((a) => !cancelled && setList(a))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [m.id]);
  if (!list.length || !acct) return null;
  const save = async (a: MailAttachment) => {
    setBusy(a.id);
    try {
      const data = await providerFor(acct).attachmentData!(m.providerId, a.id);
      const msg = await saveBytes(a.name, data, a.mime || undefined);
      if (msg) toast(msg);
    } catch (e) {
      toast(`Couldn't get ${a.name}: ${(e as Error)?.message ?? e}`.slice(0, 160));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="row" style={{ flexWrap: "wrap", gap: 8 }} aria-label="Attachments">
      {list.map((a) => (
        <button key={a.id} className="btn" disabled={busy === a.id} onClick={() => void save(a)} title={`Save ${a.name}`}>
          {a.name} · {sizeLabel(a.size)}
        </button>
      ))}
    </div>
  );
}
