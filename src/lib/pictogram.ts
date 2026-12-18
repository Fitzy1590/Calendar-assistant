/** Isotype rows: one mark per item, capped, with the remainder as "+N". Pure. */
export interface PictoRow {
  label: string;
  total: number;
  marks: number;
  more: number;
}

export const PICTO_MAX = 12;

export function pictogramRows(counts: { label: string; total: number }[], max = PICTO_MAX): PictoRow[] {
  return counts.map(({ label, total }) => {
    const n = Math.max(0, Math.floor(total));
    return { label, total: n, marks: Math.min(n, max), more: Math.max(0, n - max) };
  });
}
