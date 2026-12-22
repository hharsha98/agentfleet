// Turns the checker's answer into a list a person can read and click. Pure.
import { issueCopy } from "@/lib/workflow-issues";

import { orderSteps, type WorkflowGraph } from "./graph-model";

// The checker's own shape (WorkflowValidationOut in apps/api/app/schemas.py).
export type ApiIssue = { code: string; message: string; node_ids: string[] };
export type ApiValidation = {
  ok: boolean;
  errors: ApiIssue[];
  warnings: ApiIssue[];
  tasks: unknown[];
  estimated_waves: number;
};

export type CheckItem = {
  key: string;
  tone: "problem" | "tip";
  sentence: string;
  fix: string;
  /** Ids of the steps this is about that still exist, first one is where "Show me" goes. */
  nodeIds: string[];
  /** "Step 2, Step 3", or "" when it is about the whole workflow. */
  where: string;
};

export type CheckResult = {
  ok: boolean;
  items: CheckItem[];
  problems: number;
  tips: number;
  /** A one-line verdict for the top of the panel. */
  headline: string;
};

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function summarizeCheck(result: ApiValidation, graph: WorkflowGraph): CheckResult {
  const order = orderSteps(graph);
  const live = new Set(graph.nodes.map((n) => n.id));
  const build = (issue: ApiIssue, tone: CheckItem["tone"], i: number): CheckItem => {
    const copy = issueCopy(issue.code);
    const nodeIds = issue.node_ids.filter((id) => live.has(id));
    const numbers = nodeIds.map((id) => order.numberById[id]).filter((n): n is number => n !== undefined);
    return {
      key: `${tone}-${issue.code}-${i}`,
      tone,
      sentence: copy.sentence,
      fix: copy.fix,
      nodeIds,
      where: [...new Set(numbers)]
        .sort((a, b) => a - b)
        .map((n) => `Step ${n}`)
        .join(", "),
    };
  };
  const items = [
    ...result.errors.map((e, i) => build(e, "problem", i)),
    ...result.warnings.map((w, i) => build(w, "tip", i)),
  ];
  const problems = result.errors.length;
  const tips = result.warnings.length;

  let headline: string;
  if (problems > 0) {
    headline = `${plural(problems, "thing", "things")} to fix before this can run.`;
  } else {
    const steps = result.tasks.length;
    const rounds = result.estimated_waves;
    const base = `All good. ${plural(steps, "step", "steps")} in ${plural(rounds, "round", "rounds")}.`;
    headline = tips > 0 ? `${base} ${plural(tips, "tip", "tips")} below.` : base;
  }
  return { ok: problems === 0, items, problems, tips, headline };
}

/** The same answer for a workflow that has no steps, without asking the server. */
export function emptyCheck(): CheckResult {
  const copy = issueCopy("empty");
  return {
    ok: false,
    problems: 1,
    tips: 0,
    headline: "1 thing to fix before this can run.",
    items: [{ key: "problem-empty-0", tone: "problem", sentence: copy.sentence, fix: copy.fix, nodeIds: [], where: "" }],
  };
}

/** The first plain sentence for a step's red ring tooltip. */
export function ringReasons(check: CheckResult | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!check) return out;
  for (const item of check.items) {
    if (item.tone !== "problem") continue;
    for (const id of item.nodeIds) if (!(id in out)) out[id] = item.sentence;
  }
  return out;
}
