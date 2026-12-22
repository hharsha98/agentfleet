"use client";

// The Data Analyst's answer as something you can read at a glance: a headline
// worked out from the rows, a chart you can switch, sort and download, and the
// SQL behind it. It only appears when a step really returned a table.

import { useMemo, useState } from "react";

import { CopyButton, DownloadButton, ScrollBox, Segmented } from "@/components/kit";
import { Icon } from "@/components/landing/icons";

import type { LensProps } from "../types";
import {
  chartChoices,
  defaultChart,
  friendlyColumn,
  formatNumber,
  headline,
  lastQuery,
  lastTable,
  sortSeries,
  timelineOrder,
  toCsv,
  toSeries,
  type ChartKind,
  type SortOrder,
  type TableData,
} from "./chart-data";
import { BarChart, DonutChart, LineChart } from "./data-charts";

const KIND_LABEL: Record<ChartKind, string> = { bar: "Bars", line: "Line", donut: "Donut", table: "Table" };

function DataTable({ table }: { table: TableData }) {
  return (
    <ScrollBox label="The rows" className="w-0 min-w-full rounded-xl border border-hairline">
      <table className="w-full min-w-[20rem] border-collapse text-sm">
        <thead>
          <tr className="bg-white/[0.04] text-left text-muted">
            {table.columns.map((c) => (
              <th key={c} scope="col" className="px-3.5 py-2.5 font-medium">
                {friendlyColumn(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((r, i) => (
            <tr key={i} className="border-t border-hairline text-foreground">
              {r.map((c, j) => (
                <td key={j} className={`px-3.5 py-2 ${typeof c === "number" ? "text-right tabular-nums" : ""}`}>
                  {typeof c === "number" ? formatNumber(c) : c === null ? "" : String(c)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  );
}

function Board({ table, query }: { table: TableData; query?: string }) {
  const series = useMemo(() => toSeries(table), [table]);
  const choices = chartChoices(series);
  const [kind, setKind] = useState<ChartKind>(() => defaultChart(series, table.rows.length));
  const [order, setOrder] = useState<SortOrder>("original");
  const shown = series ? sortSeries(series, order) : null;
  const sentence = headline(series);

  return (
    <section className="space-y-5 rounded-2xl border border-hairline bg-[#14141b] p-5 sm:p-6">
      {sentence ? <h2 className="font-display text-[1.75rem] leading-tight text-foreground">{sentence}</h2> : null}
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          ariaLabel="Chart type"
          value={kind}
          onChange={(v) => setKind(v as ChartKind)}
          options={choices.map((c) => ({ value: c, label: KIND_LABEL[c] }))}
        />
        {series && kind !== "table" && !(kind === "line" && series.timeline) ? (
          <Segmented
            ariaLabel="Sort"
            value={order}
            onChange={(v) => setOrder(v as SortOrder)}
            options={[
              { value: "original", label: "As is" },
              { value: "high", label: "Highest" },
              { value: "low", label: "Lowest" },
            ]}
          />
        ) : null}
      </div>

      {kind === "bar" && shown ? <BarChart series={shown} /> : null}
      {kind === "line" && shown ? <LineChart series={timelineOrder(shown)} /> : null}
      {kind === "donut" && shown ? <DonutChart series={shown} /> : null}
      {kind === "table" || !shown ? <DataTable table={table} /> : null}

      <div className="flex flex-wrap items-center gap-2 border-t border-hairline pt-4">
        <DownloadButton text={toCsv(table)} filename="result.csv" mime="text/csv" label="Download CSV" />
        <span className="text-[13px] text-muted">
          {table.row_count} {table.row_count === 1 ? "row" : "rows"}
          {table.truncated ? ", the first rows only" : ""}
        </span>
      </div>

      {query ? (
        <details className="group rounded-xl border border-hairline bg-[#0f0f15]">
          <summary className="kit-focus-inset flex min-h-10 cursor-pointer items-center gap-2 px-3.5 text-[13px] text-muted hover:text-foreground">
            <Icon name="chevron-down" className="h-4 w-4 transition-transform group-open:rotate-180" />
            See the query
          </summary>
          <div className="space-y-2 border-t border-hairline p-3.5">
            <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed text-foreground/90">{query}</pre>
            <CopyButton text={query} label="Copy the query" />
          </div>
        </details>
      ) : null}
    </section>
  );
}

export function DataLens({ run }: LensProps) {
  const table = useMemo(() => lastTable(run.steps as never), [run.steps]);
  const query = useMemo(() => lastQuery(run.steps as never), [run.steps]);
  if (!table) return null;
  // A new table starts with its own sensible chart.
  const key = `${table.columns.join("|")}:${table.row_count}:${String(table.rows[0])}`;
  return <Board key={key} table={table} query={query} />;
}
