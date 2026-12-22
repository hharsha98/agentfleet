// Gets a chart an agent wrote (Vega-Lite JSON) ready to be drawn on a dark
// page: no schema address (agents often write an older version, which only
// leads to a warning), readable text colours, and the full width of its box.

type Json = Record<string, unknown>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Charts made of several small charts keep their own sizes. */
const MULTI = ["facet", "hconcat", "vconcat", "concat", "repeat", "spec"];

const LOOK = {
  view: { stroke: "transparent" },
  axis: {
    labelColor: "#a3a3ad",
    titleColor: "#d4d4da",
    gridColor: "rgba(255,255,255,0.08)",
    domainColor: "rgba(255,255,255,0.2)",
    tickColor: "rgba(255,255,255,0.2)",
    labelFontSize: 12,
    titleFontSize: 12,
    titleFontWeight: 500,
  },
  legend: { labelColor: "#a3a3ad", titleColor: "#d4d4da", labelFontSize: 12, titleFontSize: 12 },
  title: { color: "#ececf1", fontSize: 14, fontWeight: 500, anchor: "start" },
  bar: { color: "#7c8cf0", cornerRadiusEnd: 4 },
  line: { color: "#7c8cf0", strokeWidth: 2.5 },
  area: { color: "#7c8cf0", opacity: 0.5 },
  point: { color: "#7c8cf0", size: 70, filled: true },
};

const MAX_ROWS = 5000;
const MAX_DEPTH = 40;

/** False when the spec would make the browser fetch an address or build a huge table. */
function isSafe(node: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  if (Array.isArray(node)) return node.every((item) => isSafe(item, depth + 1));
  if (!isObject(node)) return true;
  for (const [key, value] of Object.entries(node)) {
    if (key === "url" || key === "href") return false;
    // Inline rows are plain data: only their number matters, not their field names.
    if (key === "values" || key === "datasets") {
      const tables = key === "datasets" && isObject(value) ? Object.values(value) : [value];
      if (tables.some((t) => Array.isArray(t) && t.length > MAX_ROWS)) return false;
      if (key === "values") continue;
      if (isObject(value) && Object.values(value).some((t) => !Array.isArray(t))) return false;
      continue;
    }
    if (key === "sequence" && !sequenceFits(value)) return false;
    if (!isSafe(value, depth + 1)) return false;
  }
  return true;
}

function sequenceFits(seq: unknown): boolean {
  if (!isObject(seq)) return false;
  const { start, stop } = seq;
  const step = seq.step === undefined ? 1 : seq.step;
  if (typeof start !== "number" || typeof stop !== "number" || typeof step !== "number") return false;
  if (!Number.isFinite(start) || !Number.isFinite(stop) || !Number.isFinite(step) || step === 0) return false;
  return Math.abs(stop - start) / Math.abs(step) <= MAX_ROWS;
}

/** Names under the bars stand upright when they fit, else they lean. (The library turns every name on its side.) */
function nameAngle(encoding: Json, data: unknown): number {
  const field = isObject(encoding.x) ? encoding.x.field : undefined;
  const rows = isObject(data) && Array.isArray(data.values) ? data.values : [];
  if (typeof field !== "string") return 0;
  const names = new Set(rows.map((r) => (isObject(r) ? String(r[field] ?? "") : "")));
  const letters = [...names].reduce((sum, n) => sum + n.length + 2, 0);
  return letters <= 40 ? 0 : -35;
}

/** The chart to draw, or null when the text is not a chart (or is not safe to draw). */
export function readyChart(source: string): Json | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    return null;
  }
  if (!isObject(parsed) || !isSafe(parsed)) return null;
  const spec: Json = { ...parsed };
  delete spec.$schema;
  // The drawing library reads its own options from here, and they would win over ours.
  delete spec.usermeta;
  spec.background = "transparent";
  const encoding = isObject(spec.encoding) ? spec.encoding : {};
  spec.config = { ...LOOK, axisXDiscrete: { labelAngle: nameAngle(encoding, spec.data) }, ...(isObject(spec.config) ? spec.config : {}) };

  const single = !MULTI.some((key) => key in spec) && !("row" in encoding) && !("column" in encoding) && !("facet" in encoding);
  if (single) {
    spec.width = "container";
    if (typeof spec.height !== "number") spec.height = 260;
    spec.autosize = { type: "fit", contains: "padding" };
  }
  return spec;
}
