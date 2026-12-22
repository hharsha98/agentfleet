// The peek into the demo tables. The real numbers come from the demo-data
// route; this module reads that answer defensively and holds a small built-in
// sample so the bench still looks right when the route is missing.

import type { Cell } from "@/lib/tool-data";

export type DemoColumn = { name: string; description: string };
export type DemoTable = {
  name: string;
  title: string;
  description: string;
  rowCount?: number;
  minDate?: string;
  maxDate?: string;
  columns: DemoColumn[];
  rows: Cell[][];
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const isCell = (v: unknown): v is Cell => v === null || ["string", "number", "boolean"].includes(typeof v);

export function parseDemoData(raw: unknown): DemoTable[] {
  const list = isRecord(raw) ? raw.tables : raw;
  if (!Array.isArray(list)) return [];
  return list.flatMap((t): DemoTable[] => {
    if (!isRecord(t) || !Array.isArray(t.columns) || !Array.isArray(t.rows)) return [];
    const columns = t.columns.filter(isRecord).map((c) => ({ name: str(c.name) ?? "", description: str(c.description) ?? "" }));
    if (columns.length === 0 || columns.some((c) => !c.name)) return [];
    const rows = t.rows.filter((r): r is Cell[] => Array.isArray(r) && r.length === columns.length && r.every(isCell));
    return [
      {
        name: str(t.name) ?? "table",
        title: str(t.title) ?? str(t.name) ?? "Table",
        description: str(t.description) ?? "",
        rowCount: typeof t.row_count === "number" ? t.row_count : undefined,
        minDate: str(t.min_date)?.slice(0, 10),
        maxDate: str(t.max_date)?.slice(0, 10),
        columns,
        rows,
      },
    ];
  });
}

export const SAMPLE_TABLES: DemoTable[] = [
  {
    name: "analytics_sales",
    title: "Sales",
    description: "One row per sale. Revenue is quantity times unit price.",
    columns: [
      { name: "region", description: "Sales region: EMEA, AMER, APAC or LATAM" },
      { name: "product", description: "What was sold" },
      { name: "quantity", description: "How many units were sold" },
      { name: "unit_price", description: "Price of one unit" },
      { name: "sale_date", description: "Day of the sale" },
    ],
    rows: [
      ["EMEA", "Charger Pro", 12, 480, "2025-01-14"],
      ["AMER", "Charger Lite", 30, 190, "2025-01-15"],
      ["APAC", "Charger Pro", 8, 480, "2025-01-19"],
    ],
  },
  {
    name: "analytics_customers",
    title: "Customers",
    description: "One row per customer. There is no revenue here, only who signed up.",
    columns: [
      { name: "region", description: "Sales region: EMEA, AMER, APAC or LATAM" },
      { name: "signup_date", description: "Day the customer signed up" },
      { name: "plan", description: "Plan: Free, Pro or Enterprise" },
    ],
    rows: [
      ["EMEA", "2025-01-03", "Pro"],
      ["AMER", "2025-01-09", "Free"],
      ["APAC", "2025-01-21", "Enterprise"],
    ],
  },
];
