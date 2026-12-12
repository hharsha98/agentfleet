"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { BarChart } from "@/components/dash/bar-chart";
import { Panel } from "@/components/dash/panel";
import { StatCard } from "@/components/dash/stat-card";
import { Icon } from "@/components/landing/icons";
import { AskPanel } from "@/components/knowledge/ask-panel";
import { listDocuments, type Doc } from "@/components/knowledge/api";
import { DocList } from "@/components/knowledge/doc-list";
import { fmtBytes, timeAgo } from "@/components/knowledge/logic";
import { UploadPanel } from "@/components/knowledge/upload-panel";
import { PageHeader } from "@/components/page-header";
import { Term } from "@/components/term";

export default function DocumentsPage() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const res = await listDocuments();
    if (res.ok) {
      setDocs(res.value.docs);
      setTotalCount(res.value.total);
      setError(null);
    } else {
      setError(res.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // refresh() only calls setState after `await` resolves, so this is the
    // fetch-on-mount idiom, not a cascading render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  function retry() {
    setLoading(true);
    void refresh();
  }

  const docCount = totalCount ?? docs.length;
  // Size and last-upload come from the loaded list (the list endpoint has no
  // totals), so the labels say "loaded".
  const totalSize = useMemo(() => docs.reduce((sum, d) => sum + d.size_bytes, 0), [docs]);
  const lastUpload = docs[0] ?? null;
  const existingNames = useMemo(() => docs.map((d) => d.filename), [docs]);

  // Upload activity by day, from the loaded documents' created_at.
  const uploadsByDay = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of docs) {
      const day = d.created_at.slice(0, 10);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-14)
      .map(([date, value]) => ({
        label: date.slice(5),
        value,
        tooltip: `${date}: ${value} upload${value === 1 ? "" : "s"}`,
      }));
  }, [docs]);

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="database" />}
        hue="cyan"
        title="Knowledge base"
        description="Add your own files, then ask a question and see exactly which passages an agent would find and use."
      >
        {!loading && docs.length > 0 && (
          <span className="text-xs tabular-nums text-muted">
            {docCount} document{docCount === 1 ? "" : "s"}
          </span>
        )}
      </PageHeader>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatCard label="Documents" value={loading ? "…" : docCount} icon={<Icon name="database" />} hue="cyan" delay={0} />
        <StatCard
          label="Size of loaded files"
          value={loading ? "…" : fmtBytes(totalSize)}
          sub={docs.length > 0 ? `across ${docs.length} loaded doc${docs.length === 1 ? "" : "s"}` : undefined}
          icon={<Icon name="file-text" />}
          hue="blue"
          delay={40}
        />
        <StatCard
          label="Last upload"
          value={lastUpload ? timeAgo(lastUpload.created_at) : "None yet"}
          sub={lastUpload ? lastUpload.filename : "no documents yet"}
          icon={<Icon name="clock" />}
          hue="violet"
          delay={80}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel
          title="Add documents"
          description="Drop files in, or load two samples to try it out."
          delay={0}
          hue="cyan"
        >
          <UploadPanel existingNames={existingNames} onStored={() => void refresh()} />
        </Panel>

        <Panel title="Your documents" description="Everything agents can search." delay={40} hue="cyan">
          <DocList docs={docs} loading={loading} error={error} onRetry={retry} onChanged={() => void refresh()} />
        </Panel>
      </div>

      <div className="mt-4">
        <Panel
          title="Ask your documents"
          description="Search the way an agent does and see the ranked passages."
          delay={0}
          hue="cyan"
        >
          <AskPanel hasDocs={docs.length > 0} docsLoading={loading} />
        </Panel>
      </div>

      <div className="mt-4">
        <Panel
          title="How agents use this"
          description="The search_documents tool, in plain words."
          delay={0}
          hue="cyan"
        >
          <p className="text-sm leading-relaxed text-muted">
            {/* Every {" "} after a </Term> below is load-bearing: when the following text spans
                lines the transform can drop its leading space ("chunkswith"). */}
            Every agent can make a <Term k="tool_call">tool call</Term>{" "}
            to <code className="font-mono text-xs text-foreground">search_documents</code>. It runs a
            semantic search over these <Term k="embedding">embeddings</Term>{" "}
            and returns the closest <Term k="chunk">chunks</Term>{" "}
            with a relevance score and the file each came from, which the agent cites in its reply. No
            document is used unless the agent decides to search.
          </p>
          {uploadsByDay.length > 1 && (
            <div className="mt-4">
              <p className="mb-1.5 text-xs text-muted">Uploads by day (loaded documents)</p>
              <BarChart data={uploadsByDay} hue="cyan" title="Documents uploaded per day" height={72} />
            </div>
          )}
        </Panel>
      </div>
    </main>
  );
}
