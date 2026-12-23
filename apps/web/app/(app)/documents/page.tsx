"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Button } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { AddDrawer, type AddHandle } from "@/components/knowledge/add-drawer";
import { listDocuments, type Doc } from "@/components/knowledge/api";
import { AskBar } from "@/components/knowledge/ask-bar";
import { Findings } from "@/components/knowledge/findings";
import { HowItWorks } from "@/components/knowledge/how-it-works";
import { KnowledgeMap } from "@/components/knowledge/knowledge-map";
import { Library } from "@/components/knowledge/library";
import { exampleQuestions, firstWords, libraryLine } from "@/components/knowledge/logic";
import { Reader, type ReaderTarget } from "@/components/knowledge/reader";
import { useAnswer } from "@/components/knowledge/use-answer";
import { useAsk } from "@/components/knowledge/use-ask";
import { useDetails } from "@/components/knowledge/use-details";
import { EmptyRoom, Room, RoomHeader, RoomTabPanel, RoomTabs, useRoomTab } from "@/components/room";

const TOUR = [
  { target: "map", title: "Your map", body: "Every document is a tile. Every dot around it is one passage your agents can read. Point at a dot to read it." },
  { target: "ask", title: "Ask a question", body: "Type a question and the passages that fit light up on the map, with the closest one brightest." },
  { target: "add", title: "Add something", body: "Add a file, paste a note, read a web page, or take a sample pack to try everything out." },
];

export default function DocumentsPage() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<ReadonlySet<string>>(new Set());
  const [question, setQuestion] = useState("");
  const [scopeId, setScopeId] = useState<string | null>(null);
  const [reader, setReader] = useState<ReaderTarget | null>(null);
  const [dropping, setDropping] = useState(false);
  const [tab, setTab] = useRoomTab(["library", "how"], "library");
  const addRef = useRef<AddHandle>(null);
  const askRef = useRef<HTMLInputElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const intake = useRef<{ add: boolean; ask: string | null } | null>(null);

  const { state: ask, ask: runSearch, clear: clearAsk } = useAsk();
  const { state: answer, write, stop, reset: resetAnswer } = useAnswer();
  const details = useDetails(docs);

  const refresh = useCallback(async () => {
    const res = await listDocuments();
    if (res.ok) {
      setDocs(res.value.docs);
      setError(null);
    } else {
      setError(res.message);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // refresh() only sets state after `await`, so this is the fetch-on-mount idiom.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  // Read the links "?add=1" and "?ask=text" once, then clean the address.
  useEffect(() => {
    const url = new URL(window.location.href);
    const add = url.searchParams.get("add") === "1";
    const text = url.searchParams.get("ask");
    if (!add && !text) return;
    url.searchParams.delete("add");
    url.searchParams.delete("ask");
    window.history.replaceState(window.history.state, "", url);
    intake.current = { add, ask: text?.trim().slice(0, 500) || null };
    if (add) addRef.current?.show("menu");
  }, []);

  const docById = useMemo(() => new Map(docs.map((d) => [d.id, d])), [docs]);
  const scopeDoc = scopeId ? (docById.get(scopeId) ?? null) : null;
  // A deleted document must not keep limiting the search.
  const activeScope = scopeDoc?.id ?? null;
  const passageCount = docs.reduce((n, d) => n + d.chunk_count, 0);
  // With one document chosen, the ideas are about that one.
  const examples = useMemo(
    () => (scopeDoc ? [...exampleQuestions([scopeDoc]), "What are the most important points?", "What should I watch out for?"].slice(0, 3) : exampleQuestions(docs)),
    [docs, scopeDoc],
  );

  const submit = useCallback(
    (text: string, scope: string | null = activeScope) => {
      setQuestion(text);
      resetAnswer();
      void runSearch(text, scope);
      // The map lights up and the passages appear below it: bring both into view.
      // A phone has no room for both, so there the question and its passages win.
      const is = (query: string) => window.matchMedia(query).matches;
      if (is("(pointer: coarse)")) askRef.current?.blur();
      const target = is("(max-width: 639px)") ? askRef.current?.form : mapRef.current;
      target?.scrollIntoView({ behavior: is("(prefers-reduced-motion: reduce)") ? "auto" : "smooth", block: "start" });
    },
    [runSearch, resetAnswer, activeScope],
  );

  // A question that came in through the address runs once the documents are there.
  useEffect(() => {
    const pending = intake.current?.ask;
    if (!pending || loading || docs.length === 0) return;
    intake.current = null;
    submit(pending);
  }, [loading, docs.length, submit]);

  // A file dropped anywhere on the page opens the add drawer and starts reading it.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setDropping(true);
    };
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDropping(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDropping(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) addRef.current?.addFiles(files);
    };
    // The add drawer stops its own drops from bubbling, so also clear on the way down.
    const clear = () => {
      depth = 0;
      setDropping(false);
    };
    window.addEventListener("drop", clear, true);
    window.addEventListener("dragend", clear, true);
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("drop", clear, true);
      window.removeEventListener("dragend", clear, true);
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);

  const onAdded = useCallback(
    (added: Doc[]) => {
      setRecent((prev) => new Set([...prev, ...added.map((d) => d.id)]));
      window.setTimeout(() => {
        setRecent((prev) => {
          const next = new Set(prev);
          for (const d of added) next.delete(d.id);
          return next;
        });
      }, 8000);
      void refresh();
    },
    [refresh],
  );

  function openReader(docId: string, ordinal?: number) {
    setReader({ docId, ordinal, query: ask.phase === "done" ? ask.query : undefined });
  }

  function askAbout(doc: Doc | null) {
    setScopeId(doc?.id ?? null);
    setQuestion("");
    clearAsk();
    resetAnswer();
    askRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    askRef.current?.focus({ preventScroll: true });
  }

  function askAboutPassage(doc: Doc, passage: string) {
    setReader(null);
    setScopeId(doc.id);
    clearAsk();
    resetAnswer();
    setQuestion(passage ? `What does this part say: “${firstWords(passage, 10)}”` : "");
    window.setTimeout(() => {
      askRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
      askRef.current?.focus({ preventScroll: true });
    }, 50);
  }

  const hits = ask.phase === "done" ? ask.results : null;
  const lead = (
    <>
      Add files, notes or web pages, then ask a question and see exactly which passages (short pieces of your text) your agents would read.{" "}
      <span className="text-foreground">{loading ? "Looking at your documents." : error ? "" : libraryLine(docs.length, passageCount)}</span>
    </>
  );

  return (
    <Room id="documents">
      <RoomHeader
        lead={lead}
        tour={{ id: "documents", steps: TOUR }}
        actions={
          <span data-tour="add">
            <Button size="lg" icon="plus" onClick={() => addRef.current?.show("menu")}>
              Add something
            </Button>
          </span>
        }
      />

      <div ref={mapRef} className="mt-10 scroll-mt-20 sm:mt-12" data-tour="map">
        <KnowledgeMap
          docs={docs}
          loading={loading}
          error={error}
          onRetry={() => {
            setLoading(true);
            void refresh();
          }}
          details={details}
          hits={hits}
          question={ask.phase === "idle" ? null : ask.query}
          searching={ask.phase === "loading"}
          recentIds={recent}
          scopeId={activeScope}
          onOpen={openReader}
          onAdd={() => addRef.current?.show("menu")}
          onSamples={() => addRef.current?.show("samples")}
        />
      </div>

      <AskBar
        ref={askRef}
        value={question}
        onChange={setQuestion}
        onSubmit={(text) => submit(text)}
        busy={ask.phase === "loading"}
        disabled={loading || docs.length === 0}
        examples={examples}
        asked={ask.phase !== "idle"}
        scope={scopeDoc ? { id: scopeDoc.id, filename: scopeDoc.filename } : null}
        onClearScope={() => setScopeId(null)}
      />

      <Findings
        ask={ask}
        docById={docById}
        answer={answer}
        onWrite={(results) => void write(ask.phase === "done" ? ask.query : "", results.map((r) => ({ filename: r.filename, text: r.text })))}
        onStopAnswer={stop}
        onRetry={() => ask.phase === "error" && submit(ask.query, ask.scopeId)}
        onOpen={openReader}
        onAdd={() => addRef.current?.show("text")}
      />

      <div className="mt-14 sm:mt-16">
        <RoomTabs
          ariaLabel="More about documents"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: "library", label: "Your library", count: docs.length || undefined },
            { id: "how", label: "How it works" },
          ]}
        />
        <RoomTabPanel id="library" active={tab === "library"}>
          <div className="mt-6">
            {error && docs.length === 0 ? (
              <EmptyRoom
                icon="alert-triangle"
                title="Your library did not load."
                body={error}
                action={
                  <Button
                    variant="secondary"
                    icon="refresh"
                    onClick={() => {
                      setLoading(true);
                      void refresh();
                    }}
                  >
                    Try again
                  </Button>
                }
              />
            ) : loading ? (
              <p role="status" className="py-10 text-center text-sm text-muted">
                Loading your library…
              </p>
            ) : (
              <Library
                docs={docs}
                details={details}
                onOpen={(id) => openReader(id)}
                onAsk={askAbout}
                onChanged={() => {
                  clearAsk();
                  resetAnswer();
                  setScopeId((id) => (id && docs.some((d) => d.id === id) ? id : null));
                  void refresh();
                }}
                onAdd={() => addRef.current?.show("menu")}
              />
            )}
          </div>
        </RoomTabPanel>
        <RoomTabPanel id="how" active={tab === "how"}>
          <div className="mt-6">
            <HowItWorks onAdd={() => addRef.current?.show("menu")} />
          </div>
        </RoomTabPanel>
      </div>

      <AddDrawer
        ref={addRef}
        existingNames={docs.map((d) => d.filename)}
        onAdded={onAdded}
        // The drawer first gives the focus back, then the next place takes it.
        onAsk={(doc) => window.setTimeout(() => askAbout(doc), 60)}
        onRead={(id) => window.setTimeout(() => openReader(id), 60)}
      />

      {reader ? (
        <Reader
          key={`${reader.docId}-${reader.ordinal ?? "x"}`}
          target={reader}
          known={docById.get(reader.docId) ?? null}
          onClose={() => setReader(null)}
          onAskPassage={askAboutPassage}
          onGone={() => {
            setReader(null);
            void refresh();
          }}
        />
      ) : null}

      {dropping ? (
        <div
          aria-hidden
          className="pointer-events-none fixed inset-0 z-[70] flex items-center justify-center bg-black/65 p-6 backdrop-blur-[2px]"
        >
          <div className="room-panel flex max-w-sm flex-col items-center gap-3 border-dashed px-10 py-9 text-center">
            <span className="stage-tile flex h-14 w-14 items-center justify-center">
              <span className="room-ink h-7 w-7">
                <Icon name="file-up" className="block h-full w-full" />
              </span>
            </span>
            <p className="font-display text-[28px] leading-tight text-foreground">Let go to add it.</p>
            <p className="text-sm text-muted">PDF, TXT or MD files, up to 5 MB each.</p>
          </div>
        </div>
      ) : null}
    </Room>
  );
}
