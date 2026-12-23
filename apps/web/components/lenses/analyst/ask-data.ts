// The "Ask the data" sentence builder: which measure can be split by which
// word, and the exact request that follows. Only possible combinations are
// offered (customers have no revenue), so a visitor cannot build a nonsense
// question.

export type MeasureId = "revenue" | "units" | "customers";
export type SplitId = "region" | "product" | "month" | "plan";
export type ShowId = "bar" | "line" | "table";
export type OrderId = "high" | "low" | "natural";

export const MEASURES: readonly { id: MeasureId; label: string; table: "sales" | "customers"; how: string }[] = [
  { id: "revenue", label: "revenue", table: "sales", how: "revenue (quantity times unit price, summed)" },
  { id: "units", label: "units sold", table: "sales", how: "units sold (the sum of quantity)" },
  { id: "customers", label: "number of customers", table: "customers", how: "the number of customers (a count of rows)" },
];

export const SPLITS: readonly { id: SplitId; label: string; how: Record<"sales" | "customers", string | null> }[] = [
  { id: "region", label: "region", how: { sales: "region", customers: "region" } },
  { id: "product", label: "product", how: { sales: "product", customers: null } },
  { id: "month", label: "month", how: { sales: "the month of sale_date", customers: "the month of signup_date" } },
  { id: "plan", label: "plan", how: { sales: null, customers: "plan" } },
];

export const SHOWS: readonly { id: ShowId; label: string }[] = [
  { id: "bar", label: "bar chart" },
  { id: "line", label: "line chart" },
  { id: "table", label: "table" },
];

export const ORDERS: readonly { id: OrderId; label: string }[] = [
  { id: "high", label: "highest first" },
  { id: "low", label: "lowest first" },
  { id: "natural", label: "in time order" },
];

export type Question = { measure: MeasureId; split: SplitId; show: ShowId; order: OrderId };

export const DEFAULT_QUESTION: Question = { measure: "revenue", split: "region", show: "bar", order: "high" };

const tableOf = (m: MeasureId) => MEASURES.find((x) => x.id === m)?.table ?? "sales";

export function splitsFor(measure: MeasureId): SplitId[] {
  const table = tableOf(measure);
  return SPLITS.filter((s) => s.how[table] !== null).map((s) => s.id);
}

/** A line only makes sense over time; time order only makes sense for months. */
export function showsFor(split: SplitId): ShowId[] {
  return split === "month" ? ["line", "bar", "table"] : ["bar", "table"];
}

export function ordersFor(split: SplitId): OrderId[] {
  return split === "month" ? ["natural", "high", "low"] : ["high", "low"];
}

/** Change one word and repair the rest so the sentence stays possible. */
export function withChange(q: Question, change: Partial<Question>): Question {
  const next = { ...q, ...change };
  if (!splitsFor(next.measure).includes(next.split)) next.split = splitsFor(next.measure)[0];
  if (!showsFor(next.split).includes(next.show)) next.show = showsFor(next.split)[0];
  if (!ordersFor(next.split).includes(next.order)) next.order = ordersFor(next.split)[0];
  if (change.split === "month" && change.show === undefined) next.show = "line";
  if (change.split === "month" && change.order === undefined) next.order = "natural";
  return next;
}

export function composeDataRequest(q: Question): string {
  const measure = MEASURES.find((m) => m.id === q.measure) ?? MEASURES[0];
  const split = SPLITS.find((s) => s.id === q.split) ?? SPLITS[0];
  const how = split.how[measure.table] ?? split.label;
  const table = measure.table === "sales" ? "analytics_sales" : "analytics_customers";
  const show = SHOWS.find((s) => s.id === q.show)?.label ?? "table";
  const order = ORDERS.find((o) => o.id === q.order)?.label ?? "";
  return [
    `Show me ${measure.label} by ${split.label} as a ${show}, ${order}.`,
    `Run a SQL query on the ${table} table: ${measure.how}, grouped by ${how}.`,
    "Then answer with the exact numbers, say what stands out in one or two sentences, and show the SQL you used.",
  ].join(" ");
}
