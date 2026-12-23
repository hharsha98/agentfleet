import type { Metadata } from "next";

import WorkflowBuilder from "@/components/workflow/workflow-builder";

export const metadata: Metadata = { title: "New workflow" };

// A new workflow opens the builder straight away and is NOT created on the
// server until the first Save, Check or Run, so opening this page and leaving
// again leaves nothing behind. `?example=<id>` starts it as a copy of one of
// the examples (also unsaved until you save).
export default async function NewWorkflowPage(props: { searchParams: Promise<{ example?: string }> }) {
  const { example } = await props.searchParams;
  return <WorkflowBuilder workflowId={null} exampleId={typeof example === "string" ? example : null} />;
}
