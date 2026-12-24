/** Layout maths for the Day Ribbon theme: today's timed items on one strip. Pure: no DOM, no store. */

export interface RibbonItem {
  key: string;
  title: string;
  start: Date;
  end: Date;
  color?: string;
}

export interface RibbonBlock extends RibbonItem {
  from: number; // decimal hours
  to: number;
  lane: number;
}

const hours = (d: Date) => d.getHours() + d.getMinutes() / 60;

/** Blocks in lanes (overlaps stack), plus the hour range: 07:00 to 21:00, widened to fit anything outside it. */
export function ribbonLayout(items: RibbonItem[], day: Date) {
  const midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const laneEnds: number[] = [];
  const blocks: RibbonBlock[] = [...items]
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map((i) => {
      // an item that started yesterday or runs past midnight is clipped to today
      const from = i.start.getTime() < midnight ? 0 : hours(i.start);
      const to = i.end.toDateString() === day.toDateString() ? hours(i.end) : 24;
      let lane = laneEnds.findIndex((end) => end <= from);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = to;
      return { ...i, from, to, lane };
    });
  const first = Math.min(7, ...blocks.map((b) => Math.floor(b.from)));
  const last = Math.max(21, ...blocks.map((b) => Math.ceil(b.to)));
  return { blocks, first, last, lanes: Math.max(1, laneEnds.length) };
}
