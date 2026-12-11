"use client";

import { useState } from "react";

import { Button, Skeleton, StatusPill, TextInput, useToast } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";

import { deleteDocument, type Doc } from "./api";
import { fileKind, fmtBytes, timeAgo, type FileKind } from "./logic";

const KIND_LOOK: Record<FileKind, { tile: string; label: string }> = {
  pdf: { tile: "border-hue-amber/30 bg-hue-amber/10 text-hue-amber", label: "PDF" },
  md: { tile: "border-hue-violet/30 bg-hue-violet/10 text-hue-violet", label: "Markdown" },
  txt: { tile: "border-hue-blue/30 bg-hue-blue/10 text-hue-blue", label: "Text" },
  other: { tile: "border-white/15 bg-white/5 text-foreground", label: "File" },
};

function DocCard({ doc, onDeleted }: { doc: Doc; onDeleted: () => void }) {
  const { toast } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kind = fileKind(doc.filename);
  const look = KIND_LOOK[kind];
  const status = doc.status === "ready" ? "done" : doc.status === "failed" ? "failed" : "running";
  const statusLabel = doc.status === "ready" ? "Ready" : doc.status === "failed" ? "Failed" : "Processing";

  async function remove() {
    setBusy(true);
    setError(null);
    const res = await deleteDocument(doc.id);
    setBusy(false);
    if (res.ok) {
      toast({ title: `Deleted ${doc.filename}`, tone: "success" });
      onDeleted();
    } else {
      setError(res.message);
    }
  }

  return (
    <li className="rounded-xl border border-hairline bg-surface-0 p-3.5">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border", look.tile)}
        >
          <Icon name="file-text" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={doc.filename}>
            {doc.filename}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums text-muted">
            <span className="font-medium text-foreground">{look.label}</span>
            <span>{fmtBytes(doc.size_bytes)}</span>
            <span>{timeAgo(doc.created_at)}</span>
          </div>
        </div>
        <StatusPill status={status} label={statusLabel} />
      </div>

      {confirming ? (
        <div
          className="mt-3 rounded-lg border border-hue-red/30 bg-hue-red/10 p-3"
          role="group"
          aria-label={`Delete ${doc.filename}`}
        >
          <p className="text-[13px] leading-snug">
            Delete this document? Agents will no longer find it. This cannot be undone.
          </p>
          {error && (
            <p role="alert" className="mt-2 text-[13px] text-danger-soft">
              {error}
            </p>
          )}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button variant="danger" size="sm" icon="trash" loading={busy} onClick={remove}>
              {error ? "Try again" : "Delete"}
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-2 flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            icon="trash"
            aria-label={`Delete ${doc.filename}`}
            onClick={() => {
              setError(null);
              setConfirming(true);
            }}
          >
            Delete
          </Button>
        </div>
      )}
    </li>
  );
}

type DocListProps = {
  docs: Doc[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onChanged: () => void;
};

export function DocList({ docs, loading, error, onRetry, onChanged }: DocListProps) {
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const shown = q ? docs.filter((d) => d.filename.toLowerCase().includes(q)) : docs;

  if (loading) {
    return (
      <div aria-busy="true" className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3">
        {[0, 1].map((i) => (
          <Skeleton key={i} height={96} className="rounded-xl" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
        <p className="flex items-start gap-2 text-sm">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
          {error}
        </p>
        <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }

  if (docs.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/20 px-4 py-8 text-center">
        <p className="text-sm font-medium">No documents yet</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted">
          Add a file above, or load the two sample documents to try search straight away.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 max-w-xs">
        <TextInput
          type="search"
          aria-label="Filter documents by name"
          placeholder="Filter by name"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </div>
      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">No documents match &ldquo;{filter}&rdquo;.</p>
      ) : (
        // Columns follow the panel's own width (each card at least 16rem), not
        // the window's: the panel is only ~7/12 of the page on a laptop.
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-3">
          {shown.map((d) => (
            <DocCard key={d.id} doc={d} onDeleted={onChanged} />
          ))}
        </ul>
      )}
    </div>
  );
}
