// Where the tiles of an agent's live picture stand, in percent of the picture:
// the agent on top, its tools under it, and the websites or files they found in
// one row below. The numbers come from the real sizes (tile, gap, name), so no
// name ever lies on another tile. stage-places.test.ts measures exactly that.

export type Spot = {
  x: number;
  y: number;
  /** The widest the name may get, in percent of the picture's width. */
  nameWidth: number;
};

export type StagePlan = {
  /** CSS height of the whole picture, caption bar included. */
  height: string;
  agent: { x: number; y: number };
  /** One place per tool (or per skill, for an agent without tools). */
  items: Spot[];
  /** Fixed places for what the tools find. Empty when there is no room for them. */
  slots: Spot[];
  /** How many of those places one tool may fill. */
  perTool: number;
};

const WIDE = "clamp(350px, 34vw, 390px)";
const PHONE = "300px";

/** Tiles at these places in one row. Each name may be as wide as the gap to the next tile. */
function rowAt(xs: number[], y: number): Spot[] {
  const gap = xs.length > 1 ? Math.min(...xs.slice(1).map((x, i) => x - xs[i])) : 100;
  return xs.map((x) => ({ x, y, nameWidth: gap }));
}

function spread(count: number, from: number, to: number): number[] {
  return Array.from({ length: count }, (_, i) => from + ((to - from) * i) / (count - 1));
}

/** Rows for many tools. Every second row stands in the gaps of the row above. */
function rows(count: number, compact: boolean): number[][] {
  const most = compact ? 3 : 4;
  const out: number[][] = [];
  let left = count;
  while (left > 0) {
    const inGaps = out.length % 2 === 1 && left !== most;
    const n = Math.min(left, inGaps ? most - 1 : most);
    const [from, to] = compact ? [20, 80] : [14, 86];
    const step = (to - from) / (most - 1);
    if (n === 1) out.push([50]);
    else if (inGaps && n === most - 1) out.push(spread(n, from + step / 2, to - step / 2));
    else out.push(spread(n, from, to));
    left -= n;
  }
  return out;
}

export function planStage(count: number, opts: { compact: boolean; sources: boolean }): StagePlan {
  const { compact } = opts;

  // One tool: the two stand side by side.
  if (count <= 1) {
    const room = opts.sources && !compact;
    return {
      height: compact ? PHONE : WIDE,
      agent: { x: 30, y: 42 },
      items: count === 1 ? [{ x: 70, y: 42, nameWidth: 40 }] : [],
      slots: room ? rowAt([52, 70, 88], 72) : [],
      perTool: 3,
    };
  }

  if (count <= 3) {
    if (compact) {
      return { height: PHONE, agent: { x: 50, y: 23 }, items: rowAt(spread(count, 20, 80), 66), slots: [], perTool: 0 };
    }
    // Room for a third row: the websites and files the tools find.
    return opts.sources
      ? {
          height: WIDE,
          agent: { x: 50, y: 17.5 },
          items: rowAt(spread(count, 15, 85), 53.7),
          slots: rowAt(spread(5, 12, 88), 82.3),
          perTool: count === 2 ? 3 : 2,
        }
      : { height: WIDE, agent: { x: 50, y: 25 }, items: rowAt(spread(count, 15, 85), 64), slots: [], perTool: 0 };
  }

  if (!compact && count <= 5) {
    return { height: WIDE, agent: { x: 50, y: 25 }, items: rowAt(spread(count, 12, 88), 63), slots: [], perTool: 0 };
  }

  // Many tools: as many rows as they need, in pixels, and a picture that is high enough for them.
  const lines = rows(count, compact);
  const [agentY, first, step, end, bar] = compact ? [50, 152, 94, 72, 60] : [54, 168, 114, 84, 48];
  const h = first + step * (lines.length - 1) + end;
  return {
    height: `${h + bar}px`,
    agent: { x: 50, y: (agentY / h) * 100 },
    items: lines.flatMap((xs, i) => rowAt(xs, ((first + step * i) / h) * 100)),
    slots: [],
    perTool: 0,
  };
}
