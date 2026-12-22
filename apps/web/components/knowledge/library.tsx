"use client";

// Your library: every document as a card with a drawn picture of its page.

import { useMemo, useState } from "react";

import { Button, Select, StatusPill, TextInput, useToast } from "@/components/kit";
import { Icon, type Hue } from "@/components/landing/icons";
import { EmptyRoom, LitCard, OverflowMenu } from "@/components/room";

import { deleteDocument, type Doc, type Passage } from "./api";
import {
  agoText,
  displayName,
  filterGroups,
  firstWords,
  groupByName,
  KIND_LABEL,
  plural,
  previewLines,
  readingTime,
  shorten,
  sortGroups,
  type DocGroup,
  type DocKind,
  type SortMode,
} from "./logic";

const KIND_HUE: Record<DocKind, Hue> = { pdf: "amber", text: "cyan", web: "green", note: "violet" };

/** A little drawn page: lines as long as the text, the first words on top. */
function PagePreview({ doc, passages }: { doc: Doc; passages: Passage[] | undefined }) {
  const lines = useMemo(() => previewLines(doc.id, doc.chunk_count), [doc.id, doc.chunk_count]);
  const head = passages?.[0] ? firstWords(passages[0].text, 7) : shorten(displayName(doc.filename), 36);
  return (
    <div
      aria-hidden
      className="relative mx-auto h-full w-[78%] max-w-[210px] overflow-hidden rounded-t-md border border-b-0 border-white/15 bg-[#1b1b23] px-3 pt-3 shadow-[0_10px_26px_-12px_rgba(0,0,0,0.8)]"
      style={{ background: "linear-gradient(180deg, color-mix(in oklab, var(--room) 10%, #20202a), #17171e)" }}
    >
      <p className="mb-2 line-clamp-2 text-[12px] font-medium leading-snug text-foreground/90">{head}</p>
      <div className="flex flex-col gap-[7px]">
        {lines.map((w, i) => (
          <span key={i} className="block h-[5px] rounded-full bg-white/[0.13]" style={{ width: `${Math.round(w * 100)}%` }} />
        ))}
      </div>
      <span className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#17171e] to-transparent" />
    </div>
  );
}

type CardProps = {
  group: DocGroup;
  details: Record<string, Passage[] | undefined>;
  onOpen: (id: string) => void;
  onAsk: (doc: Doc) => void;
  onChanged: () => void;
};

function DocCard({ group, details, onOpen, onAsk, onChanged }: CardProps) {
  const { toast } = useToast();
  const doc = group.docs[0];
  const copies = group.docs.length;
  const [confirming, setConfirming] = useState<Doc | null>(null);
  const [showCopies, setShowCopies] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hue = KIND_HUE[doc.kind];
  const failed = doc.status === "failed";
  const working = doc.status !== "ready" && !failed;

  async function remove(target: Doc) {
    setBusy(true);
    setError(null);
    const res = await deleteDocument(target.id);
    setBusy(false);
    if (res.ok) {
      toast({ title: `Deleted ${shorten(displayName(target.filename), 40)}`, tone: "success" });
      setConfirming(null);
      onChanged();
    } else {
      setError(res.message);
    }
  }

  return (
    <li className="min-w-0">
      <LitCard hue={hue} className="flex h-full flex-col overflow-hidden">
        <button
          type="button"
          onClick={() => onOpen(doc.id)}
          aria-label={`Open ${doc.filename}`}
          className="kit-focus group relative block h-[132px] w-full cursor-pointer overflow-hidden border-b border-white/[0.07] pt-5 text-left"
          style={{ background: "radial-gradient(90% 120% at 50% 0%, color-mix(in oklab, var(--room) 24%, transparent), transparent 75%)" }}
        >
          <PagePreview doc={doc} passages={details[doc.id]} />
        </button>

        <div className="flex flex-1 flex-col p-4">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-2 min-w-0 text-[15px] font-medium leading-snug text-foreground" title={doc.filename}>
              {displayName(doc.filename)}
            </h3>
            {copies > 1 ? <span className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 text-[12px] text-muted">{copies} copies</span> : null}
            {failed || working ? (
              <StatusPill status={failed ? "failed" : "running"} label={failed ? "Failed" : "Reading"} />
            ) : null}
          </div>
          <p className="mt-1.5 text-[13px] leading-snug text-muted">
            {KIND_LABEL[doc.kind]}, {plural(doc.chunk_count, "passage")}, {readingTime(doc.chunk_count, doc.size_bytes)}
          </p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">Added {agoText(doc.created_at)}</p>

          {confirming ? (
            <div role="group" aria-label={`Delete ${confirming.filename}`} className="mt-4 border-t border-white/[0.07] pt-3">
              <p className="text-[13px] leading-snug text-foreground">Delete this document? Your agents will no longer find it. This cannot be undone.</p>
              {error ? (
                <p role="alert" className="mt-2 text-[13px] text-danger-soft">
                  {error}
                </p>
              ) : null}
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button variant="danger" size="sm" icon="trash" loading={busy} onClick={() => remove(confirming)}>
                  {error ? "Try again" : "Delete"}
                </Button>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(null)}>
                  Keep it
                </Button>
              </div>
            </div>
          ) : (
            <div className="mt-auto flex items-center gap-2 pt-4">
              <Button variant="secondary" size="sm" onClick={() => onOpen(doc.id)}>
                Open
              </Button>
              <Button variant="ghost" size="sm" icon="search" disabled={working || failed} onClick={() => onAsk(doc)}>
                Ask about it
              </Button>
              <span className="ml-auto">
                <OverflowMenu
                  label={`More for ${doc.filename}`}
                  items={[
                    ...(copies > 1
                      ? [{ label: showCopies ? "Hide the copies" : `Show all ${copies} copies`, icon: "layers" as const, onSelect: () => setShowCopies((v) => !v) }]
                      : []),
                    {
                      label: "Delete",
                      icon: "trash",
                      tone: "danger",
                      onSelect: () => {
                        setError(null);
                        setConfirming(doc);
                      },
                    },
                  ]}
                />
              </span>
            </div>
          )}

          {showCopies && copies > 1 ? (
            <ul className="mt-3 divide-y divide-white/[0.07] border-t border-white/[0.07]">
              {group.docs.map((d, i) => (
                <li key={d.id} className="flex items-center justify-between gap-2 py-2 text-[13px]">
                  <span className="min-w-0 text-muted">
                    {i === 0 ? "Newest, " : ""}
                    {agoText(d.created_at)}
                  </span>
                  <span className="flex shrink-0 gap-1">
                    <Button variant="ghost" size="sm" onClick={() => onOpen(d.id)}>
                      Open
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="trash"
                      aria-label={`Delete the copy from ${agoText(d.created_at)}`}
                      onClick={() => {
                        setError(null);
                        setConfirming(d);
                      }}
                    />
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </LitCard>
    </li>
  );
}

type LibraryProps = {
  docs: Doc[];
  details: Record<string, Passage[] | undefined>;
  onOpen: (id: string) => void;
  onAsk: (doc: Doc) => void;
  onChanged: () => void;
  onAdd: () => void;
};

export function Library({ docs, details, onOpen, onAsk, onChanged, onAdd }: LibraryProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("newest");
  const groups = useMemo(() => groupByName(docs), [docs]);
  const shown = useMemo(() => sortGroups(filterGroups(groups, query), sort), [groups, query, sort]);
  const toolbar = groups.length > 6;

  if (docs.length === 0) {
    return (
      <EmptyRoom
        picture="documents"
        title="Your library is empty."
        body="Add a file, paste a note or read a web page. It shows up here as a card you can open, search and ask about."
        action={
          <Button icon="plus" onClick={onAdd}>
            Add something
          </Button>
        }
      />
    );
  }

  return (
    <div>
      {toolbar ? (
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative max-w-sm flex-1">
            <span aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted">
              <Icon name="search" className="block h-full w-full" />
            </span>
            <TextInput
              type="search"
              aria-label="Find a document by name"
              placeholder="Find a document by name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-10"
            />
          </div>
          <div className="w-full sm:w-48">
            <Select aria-label="Sort documents" value={sort} onChange={(e) => setSort(e.target.value as SortMode)}>
              <option value="newest">Newest first</option>
              <option value="name">By name</option>
              <option value="longest">Longest first</option>
            </Select>
          </div>
        </div>
      ) : null}

      {shown.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted">No document is called anything like “{query}”.</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((g) => (
            <DocCard key={g.key} group={g} details={details} onOpen={onOpen} onAsk={onAsk} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </div>
  );
}
