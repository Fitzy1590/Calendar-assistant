import { useEffect, useRef, useState } from "react";
import { Modal } from "./ui";

/** Light in-app PDF viewer: one page at a time on a canvas, drawn on this device. Nothing is uploaded. */
export function PdfViewer({ name, data, onClose, onSave }: { name: string; data: Uint8Array; onClose: () => void; onSave?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const doc = useRef<{ getPage(n: number): Promise<any>; numPages: number; destroy?: () => Promise<void> } | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [err, setErr] = useState("");

  useEffect(() => {
    let dead = false;
    void (async () => {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
        const d = await pdfjs.getDocument({ data: data.slice() }).promise;
        if (dead) return;
        doc.current = d;
        setPages(d.numPages);
      } catch (e) {
        if (!dead) setErr((e as Error).name === "PasswordException" ? "That PDF is password protected." : "I couldn't open that PDF.");
      }
    })();
    return () => {
      dead = true;
      void doc.current?.destroy?.();
    };
  }, [data]);

  useEffect(() => {
    if (!pages || !canvas.current || !doc.current) return;
    let dead = false;
    void (async () => {
      const p = await doc.current!.getPage(page);
      const dpr = window.devicePixelRatio || 1;
      const vp = p.getViewport({ scale: zoom * 1.3 * dpr });
      const c = canvas.current;
      if (dead || !c) return;
      c.width = vp.width;
      c.height = vp.height;
      c.style.width = `${vp.width / dpr}px`;
      await p.render({ canvasContext: c.getContext("2d")!, viewport: vp }).promise.catch(() => {});
    })();
    return () => {
      dead = true;
    };
  }, [pages, page, zoom]);

  return (
    <Modal
      title={name}
      onClose={onClose}
      wide
      footer={
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">
            Previous
          </button>
          <span role="status">{pages ? `Page ${page} of ${pages}` : "Loading"}</span>
          <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page">
            Next
          </button>
          <button className="btn" disabled={zoom <= 0.5} onClick={() => setZoom(zoom - 0.25)} aria-label="Zoom out">
            Zoom out
          </button>
          <button className="btn" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.25)} aria-label="Zoom in">
            Zoom in
          </button>
          {onSave && (
            <button className="btn" onClick={onSave}>
              Save a copy
            </button>
          )}
        </div>
      }
    >
      {err ? (
        <p role="alert">{err}</p>
      ) : (
        <div style={{ overflow: "auto", maxHeight: "70vh" }}>
          <canvas ref={canvas} aria-label={`${name}, page ${page}`} />
        </div>
      )}
    </Modal>
  );
}
