"use client";

import { useRef, useState } from "react";

import { Button, ElapsedTime, IconButton, useToast } from "@/components/kit";
import { Icon } from "@/components/landing/icons";

import { fetchSampleFiles, SAMPLE_FILES, uploadDocument } from "./api";
import { Dropzone } from "./dropzone";
import { fmtBytes, validateFile } from "./logic";

type UploadItem = {
  id: number;
  file: File;
  state: "uploading" | "done" | "failed";
  startedAt: number;
  endedAt?: number;
  chunks?: number;
  message?: string;
};

type UploadPanelProps = {
  /** File names already in the knowledge base (to disable the sample button). */
  existingNames: string[];
  /** Called after at least one file was stored, so the list can reload. */
  onStored: () => void;
};

export function UploadPanel({ existingNames, onStored }: UploadPanelProps) {
  const { toast } = useToast();
  const [staged, setStaged] = useState<File[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const nextId = useRef(1);
  const running = useRef(false);

  const uploading = items.some((i) => i.state === "uploading");
  const busy = uploading || sampleBusy;
  const samplesLoaded = SAMPLE_FILES.every((s) => existingNames.includes(s.filename));

  function stage(files: File[]) {
    const accepted: File[] = [];
    const rejected: string[] = [];
    for (const f of files) {
      const problem = validateFile(f);
      if (problem) rejected.push(problem);
      else accepted.push(f);
    }
    setProblems(rejected);
    setStaged((prev) => [...prev, ...accepted]);
  }

  // Uploads one file after another. The first one after a server start can be
  // slow because the search model loads then, so we only show real elapsed time.
  async function upload(files: File[], quietToast = false): Promise<number> {
    if (running.current || files.length === 0) return 0;
    running.current = true;
    let stored = 0;
    try {
      for (const file of files) {
        const id = nextId.current++;
        const startedAt = Date.now();
        setItems((prev) => [...prev, { id, file, state: "uploading", startedAt }]);
        const res = await uploadDocument(file);
        const endedAt = Date.now();
        if (res.ok) {
          stored += 1;
          setItems((prev) =>
            prev.map((i) => (i.id === id ? { ...i, state: "done", endedAt, chunks: res.value.chunks } : i)),
          );
          if (!quietToast) {
            toast({
              title: `Added ${res.value.filename}`,
              description: `Cut into ${res.value.chunks} chunk${res.value.chunks === 1 ? "" : "s"} and ready to search.`,
              tone: "success",
            });
          }
        } else {
          setItems((prev) =>
            prev.map((i) => (i.id === id ? { ...i, state: "failed", endedAt, message: res.message } : i)),
          );
        }
      }
    } finally {
      running.current = false;
    }
    if (stored > 0) onStored();
    return stored;
  }

  async function uploadStaged() {
    const files = staged;
    setStaged([]);
    setProblems([]);
    await upload(files);
  }

  async function retry(item: UploadItem) {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    await upload([item.file]);
  }

  async function loadSamples() {
    if (busy) return;
    setSampleBusy(true);
    setSampleError(null);
    try {
      const fetched = await fetchSampleFiles();
      if (!fetched.ok) {
        setSampleError(fetched.message);
        return;
      }
      const todo = fetched.value.filter((f) => !existingNames.includes(f.name));
      const stored = await upload(todo, true);
      if (stored > 0) {
        toast({
          title: "Sample documents added",
          description: "Try one of the example questions below.",
          tone: "success",
        });
      }
    } finally {
      setSampleBusy(false);
    }
  }

  const finished = items.filter((i) => i.state !== "uploading");

  return (
    <div>
      <Dropzone onFiles={stage} disabled={uploading} />

      {problems.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1 text-[13px] text-danger-soft">
          {problems.map((p) => (
            <li key={p} className="flex items-start gap-1.5">
              <Icon name="alert-triangle" className="mt-px h-4 w-4 shrink-0" />
              {p}
            </li>
          ))}
        </ul>
      )}

      {staged.length > 0 && (
        <div className="mt-3 rounded-lg border border-hairline bg-surface-0 p-3">
          <p className="text-xs font-medium text-muted">Ready to add</p>
          <ul className="mt-2 space-y-1">
            {staged.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0 truncate">{f.name}</span>
                <span className="flex shrink-0 items-center gap-1">
                  <span className="text-xs tabular-nums text-muted">{fmtBytes(f.size)}</span>
                  <IconButton
                    icon="x"
                    aria-label={`Remove ${f.name}`}
                    onClick={() => setStaged((prev) => prev.filter((_, j) => j !== i))}
                  />
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button icon="upload" loading={uploading} onClick={uploadStaged}>
              Upload
            </Button>
            <Button variant="ghost" disabled={uploading} onClick={() => setStaged([])}>
              Clear
            </Button>
          </div>
        </div>
      )}

      <div aria-live="polite" className="mt-3 space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg border border-hairline px-3 py-2 text-sm"
          >
            <span className="min-w-0 truncate">
              {item.state === "done" ? (
                <>
                  <Icon name="check" className="mr-1.5 inline h-4 w-4 text-ok-soft" />
                  {item.file.name} ingested into {item.chunks} chunk{item.chunks === 1 ? "" : "s"}
                </>
              ) : item.state === "failed" ? (
                <>
                  <Icon name="alert-triangle" className="mr-1.5 inline h-4 w-4 text-danger-soft" />
                  {item.file.name}: {item.message}
                </>
              ) : (
                <>
                  <span
                    className="kit-pulse mr-2 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent-soft)]"
                    aria-hidden
                  />
                  Adding {item.file.name}
                </>
              )}
            </span>
            <span className="flex items-center gap-2 text-xs text-muted">
              <ElapsedTime startedAt={item.startedAt} endedAt={item.endedAt} />
              {item.state === "failed" && (
                <Button size="sm" variant="secondary" icon="refresh" disabled={busy} onClick={() => retry(item)}>
                  Retry
                </Button>
              )}
            </span>
          </div>
        ))}
        {finished.length > 0 && !uploading && (
          <Button size="sm" variant="ghost" onClick={() => setItems([])}>
            Clear messages
          </Button>
        )}
      </div>

      <p className="mt-3 text-xs leading-relaxed text-muted">
        Files are cut into chunks and turned into search vectors on the server. The first one can take a
        little longer while the search model loads.
      </p>

      <div className="mt-4 flex flex-col gap-2 border-t border-hairline pt-4 sm:flex-row sm:items-center">
        <Button
          variant="secondary"
          icon="sparkle"
          loading={sampleBusy}
          disabled={samplesLoaded || (busy && !sampleBusy)}
          onClick={loadSamples}
        >
          {samplesLoaded ? "Sample documents loaded" : "Load sample documents"}
        </Button>
        <p className="text-xs text-muted">
          Two short files (a fictional support policy and an Agent Fleet summary) to try search right away.
        </p>
      </div>
      {sampleError && (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-[13px] text-danger-soft">
          <Icon name="alert-triangle" className="mt-px h-4 w-4 shrink-0" />
          {sampleError}
        </p>
      )}
    </div>
  );
}
