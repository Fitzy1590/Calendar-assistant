import { parsePdfLines, parseStatement, type Txn } from "./bankStatement";
import { itemsToLines, parsePdfTable, parseSummary, type PdfItem, type StatementSummary } from "./pdfTable";

/** Reads a statement file of any supported kind (CSV, OFX/QFX, QIF or PDF) on this device. Nothing is uploaded. */

export const STATEMENT_ACCEPT = ".csv,.ofx,.qfx,.qif,.txt,.pdf,application/pdf";

export const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

interface TextItem {
  str: string;
  transform: number[];
  width: number;
}

/** Every text item of every page with its position. */
export async function pdfItems(data: ArrayBuffer): Promise<PdfItem[]> {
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
  const out: PdfItem[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const items = ((await (await doc.getPage(p)).getTextContent()).items as unknown[]).filter(
      (i): i is TextItem => typeof (i as TextItem).str === "string" && Array.isArray((i as TextItem).transform),
    );
    for (const it of items)
      if (it.str.trim()) out.push({ str: it.str.trim(), x: it.transform[4], end: it.transform[4] + it.width, y: it.transform[5], page: p });
  }
  return out;
}

export interface StatementRead {
  txns: Txn[];
  summary?: StatementSummary;
}

/** Lines plus, for a PDF, the totals the bank printed (used to check nothing was missed). */
export async function readStatement(f: File): Promise<StatementRead> {
  if (!isPdf(f)) return { txns: parseStatement(await f.text(), f.name) };
  const items = await pdfItems(await f.arrayBuffer());
  if (!items.length)
    throw new Error("That PDF has no readable text (it may be a scan). Download the PDF from your bank's website instead.");
  const lines = itemsToLines(items);
  return { txns: parsePdfTable(items) ?? parsePdfLines(lines), summary: parseSummary(lines) };
}

export async function readStatementFile(f: File): Promise<Txn[]> {
  return (await readStatement(f)).txns;
}
