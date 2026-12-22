"use client";

// "When something happens": the webhook side, explained as a doorbell.
// Another program rings, the fleet starts working. One picture, one form, one list.

import Link from "next/link";
import { useId, useMemo, useRef, useState } from "react";

import {
  missionHref,
  parseApiDate,
  relativeTime,
} from "@/components/dash/format";
import {
  Button,
  CopyButton,
  ScrollBox,
  Skeleton,
  TextArea,
  TextInput,
} from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import {
  EmptyRoom,
  LitButton,
  LitCard,
  Stage,
  row,
  type StageLink,
  type StageNode,
} from "@/components/room";

import { createWebhook, deleteWebhook, sendWebhookTest } from "./actions";
import {
  DOORBELL_IDEAS,
  PAYLOAD_TOKEN,
  SAMPLES,
  curlExample,
  hookUrl,
  insertToken,
  isJustNow,
  splitPayload,
} from "./hook-text";
import type { Webhook, WebhookCreated } from "./types";

type Ring = {
  state: "idle" | "ringing" | "started" | "failed";
  runId?: string;
  message?: string;
  hook?: string;
};

const CAPTION =
  "Another program rings your address. The fleet reads what it sent and starts a mission.";

/** The task as people read it: the placeholder shows as a small pill. */
function TaskText({ text }: { text: string }) {
  return (
    <>
      {splitPayload(text).map((p, i) =>
        p.token ? (
          <span
            key={i}
            className="mx-0.5 inline-block rounded-full border border-[color-mix(in_oklab,var(--room)_45%,transparent)] bg-[color-mix(in_oklab,var(--room)_14%,transparent)] px-2 text-[12px] leading-5 room-ink"
          >
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function DoorbellPicture({ ring }: { ring: Ring }) {
  const spots = row(3, { y: 46, from: 16, to: 84 });
  const { state } = ring;
  const nodes: StageNode[] = [
    {
      id: "event",
      label: "Something happens",
      icon: "inbox",
      x: spots[0].x,
      y: spots[0].y,
      size: "md",
      state: state === "idle" ? "idle" : "done",
      caption:
        "A new order, a support mail, a sign-up: anything another program can notice.",
    },
    {
      id: "bell",
      label: "It rings your address",
      icon: "bell",
      x: spots[1].x,
      y: spots[1].y,
      size: "lg",
      state:
        state === "ringing" ? "active" : state === "idle" ? "idle" : "done",
      caption:
        "Each doorbell has its own address and a secret. Only programs that know the secret can ring it.",
    },
    {
      id: "mission",
      label: "The fleet starts a mission",
      icon: "zap",
      x: spots[2].x,
      y: spots[2].y,
      size: "md",
      state:
        state === "started" ? "done" : state === "failed" ? "failed" : "idle",
      caption:
        "What came in is put into your task, and the fleet gets to work on it.",
    },
  ];
  const links: StageLink[] = [
    {
      from: "event",
      to: "bell",
      state:
        state === "idle" ? "idle" : state === "ringing" ? "active" : "done",
    },
    {
      from: "bell",
      to: "mission",
      state: state === "started" ? "done" : "idle",
    },
  ];
  const caption =
    state === "ringing"
      ? "Ringing the bell now."
      : state === "started"
        ? "The fleet started working. The mission is running."
        : state === "failed"
          ? "The bell rang, but the fleet could not start. See the note below."
          : CAPTION;
  return (
    <Stage
      nodes={nodes}
      links={links}
      ariaLabel="How a doorbell works: something happens, it rings your address, the fleet starts a mission"
      caption={caption}
      height="240px"
      tilt={false}
      footer={
        state === "started" && ring.runId ? (
          <Link
            href={missionHref(ring.runId)}
            className="kit-focus inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-3 text-[13px] text-foreground"
          >
            Open the mission
            <Icon name="arrow-right" className="h-4 w-4" />
          </Link>
        ) : null
      }
    />
  );
}

function SecretCard({
  hook,
  onDone,
}: {
  hook: WebhookCreated;
  onDone: () => void;
}) {
  return (
    <div
      role="status"
      className="room-rise rounded-2xl border border-[color-mix(in_oklab,var(--room)_45%,transparent)] bg-[color-mix(in_oklab,var(--room)_9%,#15151b)] p-5 sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="stage-tile flex h-10 w-10 shrink-0 items-center justify-center">
          <span className="room-ink h-5 w-5">
            <Icon name="key" className="block h-full w-full" />
          </span>
        </span>
        <div className="min-w-0">
          <h3 className="font-display text-[26px] leading-tight text-foreground">
            {hook.name} is ready.
          </h3>
          <p className="mt-1 text-[15px] leading-relaxed text-muted">
            Copy the secret now. It is shown only once, and nobody can show it
            to you again. A program needs it to ring this doorbell.
          </p>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-2 rounded-xl border border-hairline bg-[#0c0c12] py-2 pl-4 pr-2">
        <code
          data-testid="secret"
          className="min-w-0 flex-1 break-all font-mono text-[15px] text-foreground"
        >
          {hook.secret}
        </code>
        <CopyButton
          text={hook.secret}
          label="Copy secret"
          variant="secondary"
        />
      </div>
      <div className="mt-4">
        <Button variant="secondary" size="sm" onClick={onDone}>
          I have copied it
        </Button>
      </div>
    </div>
  );
}

function CreateDoorbell({
  onCreated,
}: {
  onCreated: (hook: WebhookCreated | null) => void;
}) {
  const [name, setName] = useState("");
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const caret = useRef({ start: 0, end: 0 });
  const id = useId();

  const canCreate = !busy && name.trim().length > 0 && task.trim().length > 0;

  function remember(el: HTMLTextAreaElement) {
    caret.current = { start: el.selectionStart, end: el.selectionEnd };
  }

  function addToken() {
    const next = insertToken(task, caret.current.start, caret.current.end);
    setTask(next.text);
    caret.current = { start: next.cursor, end: next.cursor };
    requestAnimationFrame(() => {
      const el = document.getElementById(
        `${id}-task`,
      ) as HTMLTextAreaElement | null;
      el?.focus();
      el?.setSelectionRange(next.cursor, next.cursor);
    });
  }

  async function create() {
    if (!canCreate) return;
    setBusy(true);
    setError(null);
    const result = await createWebhook({
      name: name.trim(),
      goal_template: task.trim(),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setName("");
    setTask("");
    onCreated(
      result.value && typeof result.value.secret === "string"
        ? result.value
        : null,
    );
  }

  return (
    <form
      aria-label="New doorbell"
      onSubmit={(e) => {
        e.preventDefault();
        void create();
      }}
      className="room-panel p-5 sm:p-6"
    >
      <h2 className="text-base font-medium text-foreground">Add a doorbell</h2>
      <p className="mt-1 text-[13px] text-muted">
        Start from an idea, or write your own.
      </p>

      <div
        className="mt-4 flex flex-wrap gap-2"
        role="group"
        aria-label="Ideas"
      >
        {DOORBELL_IDEAS.map((idea) => (
          <LitButton
            key={idea.key}
            selected={task === idea.task}
            onClick={() => {
              setName(idea.name);
              setTask(idea.task);
            }}
            className="rounded-lg px-3.5 py-2.5 text-sm text-foreground"
          >
            {idea.title}
          </LitButton>
        ))}
      </div>

      <div className="mt-5 space-y-4">
        <div>
          <label
            htmlFor={`${id}-name`}
            className="mb-1.5 block text-sm text-foreground"
          >
            What is this doorbell for?
          </label>
          <TextInput
            id={`${id}-name`}
            value={name}
            maxLength={120}
            placeholder="Name, for example: New support mail"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label
            htmlFor={`${id}-task`}
            className="mb-1.5 block text-sm text-foreground"
          >
            What should the fleet do?
          </label>
          <TextArea
            id={`${id}-task`}
            autoGrow
            maxHeight={220}
            rows={3}
            value={task}
            placeholder="Describe the task. Add the message that came in with the button below."
            onChange={(e) => {
              setTask(e.target.value);
              remember(e.target);
            }}
            onSelect={(e) => remember(e.currentTarget)}
            onKeyUp={(e) => remember(e.currentTarget)}
            onClick={(e) => remember(e.currentTarget)}
          />
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
            <Button
              size="sm"
              variant="secondary"
              icon="plus"
              onClick={addToken}
            >
              Add the message that came in
            </Button>
            <span className="text-[13px] text-muted">
              It becomes{" "}
              <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-foreground">
                {PAYLOAD_TOKEN}
              </code>{" "}
              in your task.
            </span>
          </div>
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 text-sm text-danger-soft"
        >
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}

      <div className="mt-5">
        <Button type="submit" icon="bell" loading={busy} disabled={!canCreate}>
          Create
        </Button>
      </div>
    </form>
  );
}

function DoorbellRow({
  hook,
  origin,
  now,
  onChanged,
  onRemoved,
  onRing,
}: {
  hook: Webhook;
  origin: string;
  now: Date;
  onChanged: () => void;
  onRemoved: (id: string) => void;
  onRing: (r: Ring) => void;
}) {
  const [sample, setSample] = useState(SAMPLES[1].key);
  const [message, setMessage] = useState(SAMPLES[1].text);
  const [ringing, setRinging] = useState(false);
  const [started, setStarted] = useState<{ runId: string } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const url = hookUrl(origin, hook.id);
  const curl = curlExample(url);
  const last = parseApiDate(hook.last_triggered_at);

  async function ring() {
    if (ringing) return;
    setRinging(true);
    setProblem(null);
    setStarted(null);
    onRing({ state: "ringing", hook: hook.id });
    const result = await sendWebhookTest(hook.id, message);
    setRinging(false);
    if (result.ok) {
      setStarted({ runId: result.runId });
      onRing({ state: "started", runId: result.runId, hook: hook.id });
      onChanged();
    } else {
      setProblem(result.message);
      onRing({ state: "failed", message: result.message, hook: hook.id });
    }
  }

  async function remove() {
    setDeleting(true);
    setProblem(null);
    const result = await deleteWebhook(hook.id);
    if (result.ok) {
      onRemoved(hook.id);
      return;
    }
    setDeleting(false);
    setProblem(result.message);
  }

  return (
    <li className="list-none">
      <LitCard className="rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <h3 className="truncate text-base font-medium text-foreground">
              {hook.name}
            </h3>
            <p className="mt-1 line-clamp-2 break-words text-[13px] leading-6 text-muted">
              <TaskText text={hook.goal_template} />
            </p>
          </div>
          <span className="text-[13px] text-muted">
            {last ? (
              <>
                Rang{" "}
                <span className="tabular-nums text-foreground">
                  {isJustNow(last, now) ? "just now" : relativeTime(last, now)}
                </span>
              </>
            ) : (
              "Has not rung yet"
            )}
          </span>
        </div>

        <div className="mt-4 border-t border-hairline pt-4">
          <p className="text-sm font-medium text-foreground">
            Ring the bell yourself
          </p>
          <p className="mt-0.5 text-[13px] text-muted">
            Pick a sample message and press the button. Watch the picture above.
          </p>
          <div
            className="mt-3 flex flex-wrap gap-2"
            role="group"
            aria-label="Sample messages"
          >
            {SAMPLES.map((s) => (
              <LitButton
                key={s.key}
                selected={sample === s.key}
                onClick={() => {
                  setSample(s.key);
                  setMessage(s.text);
                }}
                className="rounded-lg px-3 py-2 text-[13px] text-foreground"
              >
                {s.title}
              </LitButton>
            ))}
          </div>
          <TextArea
            aria-label="The message that rings the bell"
            autoGrow
            maxHeight={140}
            rows={2}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              setSample("");
            }}
            className="mt-3 text-[13px]"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              icon="bell"
              loading={ringing}
              onClick={() => void ring()}
            >
              Ring the bell
            </Button>
            {started ? (
              <Link
                href={missionHref(started.runId)}
                className="kit-focus inline-flex h-10 items-center gap-1.5 rounded-lg text-sm text-foreground underline underline-offset-2 sm:h-8"
              >
                <Icon name="check" className="h-4 w-4 text-ok-soft" />
                The fleet started working. Open the mission
              </Link>
            ) : null}
          </div>
        </div>

        <details className="group mt-4">
          <summary className="kit-focus flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-lg text-[13px] text-muted hover:text-foreground">
            <Icon
              name="chevron-right"
              className="h-4 w-4 group-open:rotate-90"
            />
            For developers
          </summary>
          <div className="mt-2 space-y-3">
            <div className="flex items-center gap-2 rounded-lg border border-hairline bg-surface-0/50 py-1.5 pl-3 pr-1.5">
              <Icon name="link" className="h-4 w-4 shrink-0 text-muted" />
              <code
                className="min-w-0 flex-1 truncate font-mono text-xs text-foreground"
                title={url}
              >
                {url}
              </code>
              <CopyButton text={url} label="Copy address" />
            </div>
            <p className="text-[13px] text-muted">
              Send the secret in an{" "}
              <code className="font-mono text-xs text-foreground">
                Authorization: Bearer
              </code>{" "}
              header. It starts with{" "}
              <code className="font-mono text-xs text-foreground">
                {hook.secret_prefix}
              </code>
              .
            </p>
            <ScrollBox as="pre" label="Example call" className="rounded-lg border border-hairline bg-surface-0/50 px-3 py-2 font-mono text-xs leading-relaxed text-foreground">
              {curl}
            </ScrollBox>
            <CopyButton text={curl} label="Copy example" />
          </div>
        </details>

        <div className="mt-3 flex justify-end gap-2">
          {confirming ? (
            <>
              <Button
                size="sm"
                variant="danger"
                icon="trash"
                loading={deleting}
                onClick={() => void remove()}
              >
                Yes, delete
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={deleting}
                onClick={() => setConfirming(false)}
              >
                Keep it
              </Button>
            </>
          ) : (
            <Button
              size="sm"
              variant="ghost"
              icon="trash"
              onClick={() => setConfirming(true)}
            >
              Delete
            </Button>
          )}
        </div>

        {problem ? (
          <p
            role="alert"
            className="mt-3 flex items-start gap-2 text-[13px] text-danger-soft"
          >
            <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
            {problem}
          </p>
        ) : null}
      </LitCard>
    </li>
  );
}

export function DoorbellTab({
  webhooks,
  error,
  origin,
  now,
  onChanged,
  onRemoved,
  onRetry,
}: {
  webhooks: Webhook[] | null;
  error: string | null;
  origin: string;
  now: Date;
  onChanged: () => void;
  /** Called with the id as soon as the server has deleted a doorbell. */
  onRemoved: (id: string) => void;
  onRetry: () => void;
}) {
  const [ring, setRing] = useState<Ring>({ state: "idle" });
  // Secrets that were not copied yet: a new doorbell must not hide an older one.
  const [secrets, setSecrets] = useState<WebhookCreated[]>([]);
  const pictureRef = useRef<HTMLDivElement>(null);
  const picture = useMemo(() => <DoorbellPicture ring={ring} />, [ring]);

  // The picture is the show: bring it into view when a bell is rung from far down the list.
  function onRing(next: Ring) {
    setRing(next);
    const el = pictureRef.current;
    if (next.state !== "ringing" || !el) return;
    const box = el.getBoundingClientRect();
    if (box.top >= 56 && box.bottom <= window.innerHeight) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  }

  function created(hook: WebhookCreated | null) {
    if (hook) setSecrets((list) => [...list.filter((h) => h.id !== hook.id), hook]);
    onChanged();
  }

  return (
    <div className="space-y-10">
      <div ref={pictureRef} data-tour="doorbell-picture">
        {picture}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:items-start">
        <div className="space-y-5">
          {secrets.map((hook) => (
            <SecretCard
              key={hook.id}
              hook={hook}
              onDone={() => setSecrets((list) => list.filter((h) => h.id !== hook.id))}
            />
          ))}
          <CreateDoorbell onCreated={created} />
        </div>

        <section aria-labelledby="doorbells-title">
          <h2
            id="doorbells-title"
            className="mb-4 text-xl font-medium tracking-tight text-foreground"
          >
            Your doorbells
          </h2>
          {webhooks === null && !error ? (
            <div
              className="space-y-3"
              aria-busy="true"
              aria-label="Loading your doorbells"
            >
              <Skeleton height={190} className="rounded-xl" />
            </div>
          ) : webhooks === null ? (
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-xl border border-hue-red/35 bg-hue-red/10 p-4"
            >
              <p className="flex items-start gap-2 text-sm text-danger-soft">
                <Icon
                  name="alert-triangle"
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                {error}
              </p>
              <Button
                size="sm"
                variant="secondary"
                icon="refresh"
                onClick={onRetry}
              >
                Try again
              </Button>
            </div>
          ) : webhooks.length === 0 ? (
            <EmptyRoom
              icon="bell"
              title="No doorbells yet."
              body="Add one on the left. You get an address and a secret, and anything that rings it starts a mission."
            />
          ) : (
            <>
              {error ? (
                <p className="mb-3 text-[13px] text-danger-soft">{error}</p>
              ) : null}
              <ul className="space-y-3">
                {webhooks.map((w) => (
                  <DoorbellRow
                    key={w.id}
                    hook={w}
                    origin={origin}
                    now={now}
                    onChanged={onChanged}
                    onRemoved={onRemoved}
                    onRing={onRing}
                  />
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
