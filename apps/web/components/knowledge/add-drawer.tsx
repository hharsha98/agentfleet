"use client";

// "Add something": four ways in. Files (several at once), a pasted note, a web
// page, or a ready-made sample pack. Every file shows its real state.

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  Button,
  Drawer,
  ElapsedTime,
  Field,
  TextArea,
  TextInput,
  useToast,
} from "@/components/kit";
import { Icon, type IconName } from "@/components/landing/icons";
import { LitButton } from "@/components/room";
import { HUE_CLASS, roomById } from "@/lib/rooms";

import {
  addTextDocument,
  addWebDocument,
  fetchSampleFile,
  getDocument,
  uploadDocument,
  type Doc,
} from "./api";
import { Dropzone } from "./dropzone";
import {
  ALLOWED_EXTENSIONS,
  displayName,
  firstWords,
  fmtBytes,
  MAX_NOTE_CHARS,
  MAX_TITLE_CHARS,
  plural,
  shorten,
  validateFile,
} from "./logic";
import {
  missingFiles,
  SAMPLE_PACKS,
  type SampleFile,
  type SamplePack,
} from "./samples";

export type AddView = "menu" | "file" | "text" | "web" | "samples";

export type AddHandle = {
  show: (view?: AddView) => void;
  addFiles: (files: File[]) => void;
};

type QueueItem = {
  id: number;
  name: string;
  size: number | null;
  state: "waiting" | "reading" | "ready" | "failed";
  startedAt?: number;
  endedAt?: number;
  chunks?: number;
  message?: string;
  doc?: Doc;
};

type Work = { id: number; file?: File; sample?: SampleFile };

const WAYS: {
  view: Exclude<AddView, "menu">;
  icon: IconName;
  title: string;
  body: string;
}[] = [
  {
    view: "file",
    icon: "file-up",
    title: "A file",
    body: "PDF, TXT or MD, up to 5 MB. Drop several at once.",
  },
  {
    view: "text",
    icon: "pencil",
    title: "Paste some text",
    body: "Notes, a policy, an email. Give it a title.",
  },
  {
    view: "web",
    icon: "globe",
    title: "A web page",
    body: "Paste an address and we read the page for you.",
  },
  {
    view: "samples",
    icon: "sparkle",
    title: "A sample pack",
    body: "Three ready examples with invented content.",
  },
];

const VIEW_TITLE: Record<AddView, string> = {
  menu: "Add something",
  file: "Add files",
  text: "Paste some text",
  web: "Read a web page",
  samples: "Take a sample pack",
};

type Props = {
  existingNames: string[];
  onAdded: (docs: Doc[]) => void;
  /** Ask about this document, or about everything when it is null. */
  onAsk: (doc: Doc | null) => void;
  onRead: (id: string) => void;
};

/** What to do with something that was just added. */
function NextSteps({ doc, onAsk, onRead, again, onAgain }: { doc: Doc; onAsk: (doc: Doc) => void; onRead: (id: string) => void; again: string; onAgain: () => void }) {
  return (
    <div className="mt-5 flex flex-wrap gap-2">
      <Button icon="search" onClick={() => onAsk(doc)}>
        Ask about it
      </Button>
      <Button variant="secondary" onClick={() => onRead(doc.id)}>
        Read it
      </Button>
      <Button variant="ghost" icon="plus" onClick={onAgain}>
        {again}
      </Button>
    </div>
  );
}

export const AddDrawer = forwardRef<AddHandle, Props>(function AddDrawer(
  { existingNames, onAdded, onAsk, onRead },
  ref,
) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<AddView>("menu");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const pending = useRef<Work[]>([]);
  const running = useRef(false);
  const onAddedRef = useRef(onAdded);
  useEffect(() => {
    onAddedRef.current = onAdded;
  });

  const patch = useCallback((id: number, change: Partial<QueueItem>) => {
    setItems((all) => all.map((i) => (i.id === id ? { ...i, ...change } : i)));
  }, []);

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    const added: Doc[] = [];
    try {
      for (
        let work = pending.current.shift();
        work;
        work = pending.current.shift()
      ) {
        patch(work.id, { state: "reading", startedAt: Date.now() });
        let file = work.file;
        if (!file && work.sample) {
          const fetched = await fetchSampleFile(
            work.sample.path,
            work.sample.filename,
          );
          if (!fetched.ok) {
            patch(work.id, {
              state: "failed",
              message: fetched.message,
              endedAt: Date.now(),
            });
            continue;
          }
          file = fetched.value;
        }
        if (!file) continue;
        const res = await uploadDocument(file);
        if (res.ok) {
          added.push(res.value);
          patch(work.id, {
            state: "ready",
            chunks: res.value.chunk_count,
            doc: res.value,
            endedAt: Date.now(),
          });
          onAddedRef.current([res.value]);
        } else {
          patch(work.id, {
            state: "failed",
            message: res.message,
            endedAt: Date.now(),
          });
        }
      }
    } finally {
      running.current = false;
    }
    if (added.length > 0) {
      toast({
        title:
          added.length === 1
            ? `Added ${shorten(displayName(added[0].filename), 40)}`
            : `Added ${plural(added.length, "document")}`,
        description: "They are on your map now. Ask something about them.",
        tone: "success",
      });
    }
  }, [patch, toast]);

  const enqueue = useCallback(
    (
      works: {
        name: string;
        size: number | null;
        file?: File;
        sample?: SampleFile;
      }[],
    ) => {
      const queued: QueueItem[] = [];
      for (const w of works) {
        const id = nextId.current++;
        queued.push({ id, name: w.name, size: w.size, state: "waiting" });
        pending.current.push({ id, file: w.file, sample: w.sample });
      }
      setItems((all) => [...all, ...queued]);
      void pump();
    },
    [pump],
  );

  const addFiles = useCallback(
    (files: File[]) => {
      const good: File[] = [];
      const bad: string[] = [];
      for (const f of files) {
        const problem = validateFile(f);
        if (problem) bad.push(problem);
        else good.push(f);
      }
      setProblems(bad);
      setView("file");
      setOpen(true);
      if (good.length > 0)
        enqueue(good.map((f) => ({ name: f.name, size: f.size, file: f })));
    },
    [enqueue],
  );

  useImperativeHandle(
    ref,
    () => ({
      show: (v = "menu") => {
        setView(v);
        setOpen(true);
        if (v === "file") inputRef.current?.click(); // still inside the click that asked for it
      },
      addFiles,
    }),
    [addFiles],
  );

  function openPicker() {
    inputRef.current?.click();
  }

  function addPack(pack: SamplePack) {
    const todo = missingFiles(pack, existingNames).filter(
      (f) =>
        !items.some(
          (i) =>
            i.name === f.filename &&
            (i.state === "waiting" || i.state === "reading"),
        ),
    );
    if (todo.length === 0) return;
    enqueue(todo.map((f) => ({ name: f.filename, size: null, sample: f })));
  }

  const busy = items.some(
    (i) => i.state === "waiting" || i.state === "reading",
  );
  const title = VIEW_TITLE[view];
  const readyDocs = items.flatMap((i) => (i.doc ? [i.doc] : []));
  const ask = (doc: Doc | null) => {
    setOpen(false);
    onAsk(doc);
  };
  const read = (id: string) => {
    setOpen(false);
    onRead(id);
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ALLOWED_EXTENSIONS.join(",")}
        tabIndex={-1}
        aria-label="Choose files to add"
        className="sr-only"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length > 0) addFiles(files);
        }}
      />
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={
          view === "menu" ? "Pick the way that is easiest for you." : undefined
        }
        className="sm:w-[34rem]!"
        footer={
          <>
            <Button
              variant={busy ? "ghost" : "secondary"}
              onClick={() => setOpen(false)}
            >
              {busy ? "Close, it keeps working" : "Done"}
            </Button>
            <span aria-hidden className="w-12 shrink-0" />
          </>
        }
      >
        <div className={HUE_CLASS[roomById("documents").hue]}>
          {view !== "menu" ? (
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2 mb-4"
              onClick={() => setView("menu")}
            >
              All the ways to add
            </Button>
          ) : null}

          {view === "menu" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {WAYS.map((w) => (
                <LitButton
                  key={w.view}
                  className="flex flex-col items-start gap-3 p-4"
                  onClick={() => {
                    setView(w.view);
                    if (w.view === "file") openPicker();
                  }}
                >
                  <span
                    aria-hidden
                    className="stage-tile flex h-11 w-11 items-center justify-center"
                  >
                    <span className="room-ink h-5 w-5">
                      <Icon name={w.icon} className="block h-full w-full" />
                    </span>
                  </span>
                  <span>
                    <span className="block text-[15px] font-medium text-foreground">
                      {w.title}
                    </span>
                    <span className="mt-1 block text-[13px] leading-snug text-muted">
                      {w.body}
                    </span>
                  </span>
                </LitButton>
              ))}
            </div>
          ) : null}

          {view === "file" ? (
            <div>
              <Dropzone onFiles={addFiles} openPicker={openPicker} />
              {problems.length > 0 ? (
                <ul
                  role="alert"
                  className="mt-3 space-y-1.5 text-[13px] text-danger-soft"
                >
                  {problems.map((p) => (
                    <li key={p} className="flex items-start gap-1.5">
                      <Icon
                        name="alert-triangle"
                        className="mt-px h-4 w-4 shrink-0"
                      />
                      {p}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {view === "text" ? (
            <TextForm onSaved={(d) => onAddedRef.current([d])} onAsk={ask} onRead={read} />
          ) : null}
          {view === "web" ? (
            <WebForm onSaved={(d) => onAddedRef.current([d])} onAsk={ask} onRead={read} />
          ) : null}

          {view === "samples" ? (
            <ul className="space-y-3">
              {SAMPLE_PACKS.map((pack) => {
                const todo = missingFiles(pack, existingNames);
                const added = todo.length === 0;
                const working = items.some(
                  (i) =>
                    pack.files.some((f) => f.filename === i.name) &&
                    (i.state === "waiting" || i.state === "reading"),
                );
                return (
                  <li
                    key={pack.id}
                    className="lit flex items-start gap-3 p-4"
                    style={{ ["--room" as string]: `var(--hue-${pack.hue})` }}
                  >
                    <span
                      aria-hidden
                      className="stage-tile flex h-11 w-11 shrink-0 items-center justify-center"
                      style={{ ["--node" as string]: `var(--hue-${pack.hue})` }}
                    >
                      <span
                        className="h-5 w-5"
                        style={{
                          color: "color-mix(in oklab, var(--node) 55%, white)",
                        }}
                      >
                        <Icon
                          name={pack.icon}
                          className="block h-full w-full"
                        />
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium text-foreground">
                        {pack.title}
                      </p>
                      <p className="mt-0.5 text-[13px] leading-snug text-muted">
                        {pack.blurb}
                      </p>
                      <p className="mt-1.5 text-xs text-muted">
                        {plural(pack.files.length, "short file")}
                      </p>
                      <div className="mt-3">
                        {added ? (
                          <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ok-soft">
                            <Icon name="check" className="h-4 w-4" />
                            Added to your documents
                          </span>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            icon="plus"
                            loading={working}
                            onClick={() => addPack(pack)}
                          >
                            Add this pack
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {items.length > 0 && (view === "file" || view === "samples") ? (
            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[13px] font-medium text-muted">
                  Your files
                </h3>
                {!busy ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setItems([])}
                  >
                    Clear the list
                  </Button>
                ) : null}
              </div>
              <ul aria-live="polite" className="divide-y divide-white/[0.07]">
                {items.map((item) => (
                  <QueueRow key={item.id} item={item} />
                ))}
              </ul>
              {!busy && readyDocs.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button icon="search" onClick={() => ask(readyDocs.length === 1 ? readyDocs[0] : null)}>
                    {readyDocs.length === 1 ? "Ask about it" : "Ask about them"}
                  </Button>
                  {readyDocs.length === 1 ? (
                    <Button variant="secondary" onClick={() => read(readyDocs[0].id)}>
                      Read it
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </Drawer>
    </>
  );
});

const STATE_TEXT: Record<QueueItem["state"], string> = {
  waiting: "Waiting",
  reading: "Reading it",
  ready: "Ready",
  failed: "Did not work",
};

function QueueRow({ item }: { item: QueueItem }) {
  const live = item.state === "reading";
  return (
    <li className="flex items-start gap-3 py-3">
      <span
        aria-hidden
        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center"
      >
        {item.state === "ready" ? (
          <Icon name="check" className="h-5 w-5 text-ok-soft" />
        ) : item.state === "failed" ? (
          <Icon name="alert-triangle" className="h-5 w-5 text-danger-soft" />
        ) : (
          <span
            className={`block h-2 w-2 rounded-full ${live ? "kit-pulse bg-[var(--room)]" : "bg-white/30"}`}
          />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-foreground" title={item.name}>
          {displayName(item.name)}
        </p>
        <p
          className={`text-[13px] ${item.state === "failed" ? "text-danger-soft" : "text-muted"}`}
        >
          {item.state === "failed" && item.message
            ? item.message
            : STATE_TEXT[item.state]}
          {item.state === "ready" && item.chunks !== undefined
            ? `. ${plural(item.chunks, "passage")}`
            : ""}
          {item.size !== null && item.state !== "failed" ? `, ${fmtBytes(item.size)}` : ""}
        </p>
      </div>
      {item.startedAt ? (
        <span className="shrink-0 pt-0.5 text-xs text-muted">
          <ElapsedTime startedAt={item.startedAt} endedAt={item.endedAt} />
        </span>
      ) : null}
    </li>
  );
}

type FormProps = { onSaved: (doc: Doc) => void; onAsk: (doc: Doc) => void; onRead: (id: string) => void };

function TextForm({ onSaved, onAsk, onRead }: FormProps) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Doc | null>(null);
  const ready = title.trim().length > 0 && text.trim().length > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    const res = await addTextDocument(title, text);
    setBusy(false);
    if (res.ok) {
      setSaved(res.value);
      onSaved(res.value);
    } else {
      setError(res.message);
    }
  }

  if (saved) {
    return (
      <div role="status">
        <span
          aria-hidden
          className="stage-tile flex h-12 w-12 items-center justify-center"
        >
          <Icon name="check" className="h-6 w-6 text-ok-soft" />
        </span>
        <p className="mt-4 font-display text-[26px] leading-tight text-foreground">
          Saved.
        </p>
        <p className="mt-1 text-sm text-muted">
          “{shorten(displayName(saved.filename), 50)}” is now{" "}
          {plural(saved.chunk_count, "passage")} on your map.
        </p>
        <NextSteps
          doc={saved}
          onAsk={onAsk}
          onRead={onRead}
          again="Add another note"
          onAgain={() => {
            setSaved(null);
            setTitle("");
            setText("");
          }}
        />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Title" hint="A short name so you can find it again.">
        <TextInput
          value={title}
          maxLength={MAX_TITLE_CHARS}
          placeholder="For example: Notes from the Monday call"
          onChange={(e) => setTitle(e.target.value)}
        />
      </Field>
      <Field
        label="Text"
        hint={`${text.length.toLocaleString("en-US")} of ${MAX_NOTE_CHARS.toLocaleString("en-US")} characters`}
      >
        <TextArea
          value={text}
          rows={9}
          maxLength={MAX_NOTE_CHARS}
          placeholder="Paste or type anything your agents should be able to read."
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      {error ? (
        <p
          role="alert"
          className="flex items-start gap-1.5 text-[13px] text-danger-soft"
        >
          <Icon name="alert-triangle" className="mt-px h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
      <Button type="submit" icon="check" loading={busy} disabled={!ready}>
        Save to my documents
      </Button>
    </form>
  );
}

function WebForm({ onSaved, onAsk, onRead }: FormProps) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ doc: Doc; first: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!url.trim() || busy) return;
    setBusy(true);
    setStartedAt(Date.now());
    setError(null);
    const res = await addWebDocument(url);
    if (res.ok) {
      const detail = await getDocument(res.value.id);
      setSaved({
        doc: res.value,
        first:
          detail.ok && detail.value.passages[0]
            ? firstWords(detail.value.passages[0].text, 30)
            : "",
      });
      onSaved(res.value);
    } else {
      setError(res.message);
    }
    setBusy(false);
  }

  if (saved) {
    return (
      <div role="status">
        <p className="room-ink text-[13px] font-medium">Read and saved</p>
        <p className="mt-1 font-display text-[26px] leading-tight text-foreground">
          {shorten(saved.doc.filename, 70)}
        </p>
        <p className="mt-1 text-sm text-muted">
          {plural(saved.doc.chunk_count, "passage")} on your map.
        </p>
        {saved.first ? (
          <p className="mt-4 border-l border-white/20 pl-3 text-sm leading-relaxed text-foreground/90">
            {saved.first}
          </p>
        ) : null}
        <NextSteps
          doc={saved.doc}
          onAsk={onAsk}
          onRead={onRead}
          again="Add another page"
          onAgain={() => {
            setSaved(null);
            setUrl("");
          }}
        />
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field
        label="Web address"
        hint="Public pages only. Addresses inside a company network are not allowed."
      >
        <TextInput
          type="url"
          inputMode="url"
          value={url}
          placeholder="https://example.com/article"
          className="font-mono text-[13px]"
          onChange={(e) => setUrl(e.target.value)}
        />
      </Field>
      {error ? (
        <p
          role="alert"
          className="flex items-start gap-1.5 text-[13px] text-danger-soft"
        >
          <Icon name="alert-triangle" className="mt-px h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          icon="globe"
          loading={busy}
          disabled={!url.trim()}
        >
          Read this page
        </Button>
        {busy && startedAt ? (
          <span className="text-xs text-muted">
            Reading <ElapsedTime startedAt={startedAt} />
          </span>
        ) : null}
      </div>
    </form>
  );
}
