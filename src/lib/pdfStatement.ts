import { parsePdfLines, parseStatement, type Txn } from "./bankStatement";

/** Reads a statement file of any supported kind (CSV, OFX/QFX, QIF or PDF) on this device. Nothing is uploaded. */

export const STATEMENT_ACCEPT = ".csv,.ofx,.qfx,.qif,.txt,.pdf,application/pdf";

export const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

interface TextItem {
  str: string;
  transform: number[];
  width: number;
}

/** Text of every page as visual lines (items sharing a baseline, left to right). */
export async function pdfLines(data: ArrayBuffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = (await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  let doc;
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  } catch (e) {
    if ((e as Error).name === "PasswordException")
      throw new Error("That PDF is password protected. Save an unlocked copy from your bank and try again.");
    throw new Error("I couldn't open that PDF.");
  }
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const items = ((await (await doc.getPage(p)).getTextContent()).items as unknown[]).filter(
      (i): i is TextItem => typeof (i as TextItem).str === "string" && Array.isArray((i as TextItem).transform),
    );
    const rows: { y: number; parts: { x: number; end: number; s: string }[] }[] = [];
    for (const it of items) {
      if (!it.str.trim()) continue;
      const [x, y] = [it.transform[4], it.transform[5]];
      const row = rows.find((r) => Math.abs(r.y - y) < 2.5) ?? (rows.push({ y, parts: [] }), rows[rows.length - 1]);
      row.parts.push({ x, end: x + it.width, s: it.str.trim() });
    }
    for (const r of rows.sort((a, b) => b.y - a.y)) {
      r.parts.sort((a, b) => a.x - b.x);
      lines.push(r.parts.map((q) => q.s).join(" "));
    }
  }
  return lines;
}

export async function readStatementFile(f: File): Promise<Txn[]> {
  if (!isPdf(f)) return parseStatement(await f.text(), f.name);
  const lines = await pdfLines(await f.arrayBuffer());
  if (!lines.length)
    throw new Error("That PDF has no readable text (it may be a scan). Download the PDF from your bank's website instead.");
  return parsePdfLines(lines);
}
