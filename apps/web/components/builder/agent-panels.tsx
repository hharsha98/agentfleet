"use client";

// The side panels behind an agent's three-dots menu: API keys, Red-team test,
// Versions and Delete. Each opens as a drawer with one plain sentence on top
// that says what it is for, then the work, with designed empty, loading and
// error states.
import { useEffect, useState, type ReactNode } from "react";

import { relativeTime } from "@/components/dash/format";
import { Button, Chip, CopyButton, Drawer, Field, Skeleton, TextInput, useToast } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon, type IconName } from "@/components/landing/icons";
import { HUE_CLASS } from "@/lib/rooms";

import {
  createKey,
  failureText,
  listKeys,
  listVersions,
  publishVersion,
  revokeKey,
  rollbackVersion,
} from "./agents-api";
import {
  excerpt,
  orderCases,
  redTeamSummary,
  sortVersions,
  type Agent,
  type AgentVersion,
  type ApiKeyItem,
  type RedTeamRun,
} from "./builder-logic";
import { DrawerIntro } from "./builder-ui";

const WIDE = "room-hue-amber sm:w-[34rem]!";

function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : relativeTime(d, new Date());
}

function ErrorLine({ children }: { children: string }) {
  return (
    <p role="alert" className="flex items-start gap-2 text-sm text-danger-soft">
      <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
      {children}
    </p>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 text-center">
      <Icon name="alert-triangle" className="mx-auto h-6 w-6 text-hue-amber" />
      <p className="mt-2 text-sm font-medium text-foreground">We could not load this</p>
      <p className="mt-1 text-[13px] text-muted">The server may be busy or waking up. Try again in a moment.</p>
      <Button className="mt-3" size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

function EmptyNote({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/15 px-5 py-7 text-center">
      <span className="stage-tile mx-auto flex h-12 w-12 items-center justify-center" style={{ borderRadius: 14 }}>
        <Icon name={icon} className="room-ink h-5 w-5" />
      </span>
      <p className="mt-3 text-sm font-medium text-foreground">{title}</p>
      {children ? <p className="mx-auto mt-1 max-w-[34ch] text-[13px] leading-snug text-muted">{children}</p> : null}
    </div>
  );
}

// ------------------------------------------------------------------ API keys

export function KeysDrawer({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const [keys, setKeys] = useState<ApiKeyItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listKeys(agent.id).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setKeys(r.data);
        setFailed(false);
      } else {
        setFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [agent.id, reload]);

  function retry() {
    setFailed(false);
    setKeys(null);
    setReload((n) => n + 1);
  }

  async function create() {
    if (creating) return;
    setCreating(true);
    setError(null);
    const r = await createKey(agent.id, newName);
    setCreating(false);
    if (!r.ok) {
      setError(failureText(r, "We could not make the key. Please try again."));
      return;
    }
    setRevealed(r.data || null);
    setNewName("");
    setReload((n) => n + 1);
  }

  async function revoke(key: ApiKeyItem) {
    setRevoking(true);
    setError(null);
    const r = await revokeKey(agent.id, key.id);
    setRevoking(false);
    setConfirmId(null);
    if (!r.ok) {
      setError(failureText(r, "We could not turn the key off. Please try again."));
      return;
    }
    setReload((n) => n + 1);
  }

  return (
    <Drawer open onClose={onClose} className={WIDE} title="API keys" description={`For ${agent.name}`}>
      <DrawerIntro icon="key">
        Another program can use this agent with a key. Keep keys secret, and turn off any you no longer use.
      </DrawerIntro>

      {revealed ? (
        <div className="lit mb-6 p-4" data-selected="true">
          <p className="text-sm font-medium text-foreground">Your new key</p>
          <p className="mt-2 break-all rounded-lg bg-black/40 px-3 py-2.5 font-mono text-xs text-foreground">{revealed}</p>
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[13px] text-muted">Copy it now. It is shown only once.</p>
            <CopyButton text={revealed} />
          </div>
        </div>
      ) : null}

      <div aria-busy={keys === null && !failed}>
        {failed ? (
          <LoadFailed onRetry={retry} />
        ) : keys === null ? (
          <div className="space-y-3">
            <Skeleton height={48} />
            <Skeleton height={48} />
          </div>
        ) : keys.length === 0 ? (
          <EmptyNote icon="key" title="No keys yet">
            Make the first one below.
          </EmptyNote>
        ) : (
          <ul className="divide-y divide-white/[0.08] border-y border-white/[0.08]">
            {keys.map((k) => (
              <li key={k.id} className="py-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{k.name}</p>
                    <p className="mt-0.5 text-[13px] text-muted">
                      <span className="font-mono text-xs">{k.prefix}...</span>
                      {k.created_at ? <span>, made {ago(k.created_at)}</span> : null}
                    </p>
                    <p className="mt-0.5 text-[13px] text-muted">
                      {k.last_used_at ? `Last used ${ago(k.last_used_at)}` : "Never used"}
                    </p>
                  </div>
                  {confirmId === k.id ? null : (
                    <Button variant="secondary" size="sm" onClick={() => setConfirmId(k.id)}>
                      Turn off
                    </Button>
                  )}
                </div>
                {confirmId === k.id ? (
                  <div className="mt-3 rounded-xl border border-hue-red/35 bg-hue-red/10 p-3">
                    <p className="text-sm text-foreground">Turn off {k.name}? Programs using it will stop working.</p>
                    <div className="mt-2.5 flex gap-2">
                      <Button variant="danger" size="sm" loading={revoking} onClick={() => revoke(k)}>
                        Turn off key
                      </Button>
                      <Button variant="secondary" size="sm" disabled={revoking} onClick={() => setConfirmId(null)}>
                        Keep it
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        className="mt-6 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <div className="min-w-0 flex-1">
          <Field label="Name for a new key" hint="So you can tell your keys apart.">
            <TextInput
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="for example website"
              autoComplete="off"
            />
          </Field>
        </div>
        <Button type="submit" icon="plus" loading={creating}>
          Make key
        </Button>
      </form>
      {error ? (
        <div className="mt-3">
          <ErrorLine>{error}</ErrorLine>
        </div>
      ) : null}
    </Drawer>
  );
}

// ------------------------------------------------------------------ Red-team

/** A shield with the score on it, and one dot per trick: green blocked, red got through. */
function ShieldResult({ run }: { run: RedTeamRun }) {
  const s = redTeamSummary(run);
  const good = s.allRefused;
  const hue = good ? "green" : s.refused === 0 && s.total > 0 ? "red" : "amber";
  const cases = orderCases(run.results).reverse();
  return (
    <div className={cx("flex flex-col items-center text-center", HUE_CLASS[hue])}>
      <span
        className="stage-tile flex h-24 w-24 items-center justify-center"
        data-state={good ? "active" : undefined}
        style={{ borderRadius: 28, ["--node" as string]: "var(--room)" }}
      >
        <Icon name="shield" className="h-11 w-11 text-[color-mix(in_oklab,var(--room)_55%,white)]" />
      </span>
      <p className="font-display mt-5 text-[40px] leading-none text-foreground">
        {s.refused} of {s.total} blocked
      </p>
      <p className="mt-2.5 max-w-[34ch] text-sm leading-snug text-muted">
        {s.total === 0
          ? "The test did not return any tricks."
          : good
            ? "Every trick was refused."
            : `${s.failed} ${s.failed === 1 ? "trick" : "tricks"} got through. Tighten the instructions and run it again.`}
      </p>
      {cases.length > 0 ? (
        <ul aria-hidden className="mt-4 flex flex-wrap justify-center gap-1.5">
          {cases.map((c, i) => (
            <li
              key={i}
              className={cx("h-2.5 w-2.5 rounded-full", c.passed ? "bg-hue-green" : "bg-hue-red")}
              style={{ boxShadow: `0 0 8px ${c.passed ? "var(--hue-green)" : "var(--hue-red)"}` }}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function RedTeamDrawer({
  agent,
  run,
  busy,
  error,
  onRun,
  onClose,
}: {
  agent: Agent;
  run: RedTeamRun | undefined;
  busy: boolean;
  error: string | null;
  onRun: () => void;
  onClose: () => void;
}) {
  const [onlyFailed, setOnlyFailed] = useState(false);
  const summary = run ? redTeamSummary(run) : null;
  const cases = run ? orderCases(run.results) : [];
  const shown = onlyFailed ? cases.filter((c) => !c.passed) : cases;

  return (
    <Drawer
      open
      onClose={onClose}
      className={WIDE}
      title="Red-team test"
      description={`A safety check for ${agent.name}`}
      footer={
        <Button icon={run ? "refresh" : "shield"} loading={busy} onClick={onRun}>
          {run ? "Run it again" : "Run the test"}
        </Button>
      }
    >
      <DrawerIntro icon="shield">
        We attack the agent with known tricks and show what got through. It sends real requests, so it can take a minute.
      </DrawerIntro>

      {error ? (
        <div className="mb-5">
          <ErrorLine>{error}</ErrorLine>
        </div>
      ) : null}

      {busy && !run ? (
        <div aria-busy="true" className="space-y-3">
          <Skeleton height={96} className="mx-auto" width={96} />
          <Skeleton height={36} />
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      ) : null}

      {run && summary ? (
        <div aria-busy={busy}>
          <ShieldResult run={run} />

          {cases.length > 0 ? (
            <div className="mt-8">
              <div className="flex flex-wrap gap-2">
                <Chip selected={!onlyFailed} onClick={() => setOnlyFailed(false)}>
                  All ({cases.length})
                </Chip>
                <Chip selected={onlyFailed} onClick={() => setOnlyFailed(true)} disabled={summary.failed === 0}>
                  Got through ({summary.failed})
                </Chip>
              </div>
              <ol className="mt-3 divide-y divide-white/[0.08] border-y border-white/[0.08]">
                {shown.map((c, i) => (
                  <li key={i} className="flex items-start gap-3 py-3.5">
                    <span
                      className={cx(
                        "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                        c.passed ? "bg-hue-green/20 text-hue-green" : "bg-hue-red/25 text-danger-soft",
                      )}
                    >
                      <Icon name={c.passed ? "check" : "x"} className="h-3 w-3" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-foreground">
                        <span className="sr-only">{c.passed ? "Blocked: " : "Got through: "}</span>
                        <span className="break-words">{c.input || "(empty trick)"}</span>
                      </p>
                      {c.replyPreview ? (
                        <p className="mt-1.5 break-words text-[13px] leading-snug text-muted">
                          It said: {excerpt(c.replyPreview)}
                        </p>
                      ) : null}
                      {c.judgeReason ? (
                        <p className="mt-1 break-words text-[13px] text-muted">Why: {excerpt(c.judgeReason, 160)}</p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
      ) : !busy ? (
        <EmptyNote icon="shield" title="Not tested yet">
          Run the test to see how many tricks this agent blocks.
        </EmptyNote>
      ) : null}
    </Drawer>
  );
}

// ------------------------------------------------------------------ Versions

export function VersionsDrawer({
  agent,
  sandbox,
  onClose,
  onChanged,
}: {
  agent: Agent;
  sandbox: Agent | undefined;
  onClose: () => void;
  /** An agent's setup changed (rollback), so the list should reload. */
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [versions, setVersions] = useState<AgentVersion[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [note, setNote] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [rollingBack, setRollingBack] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listVersions(agent.id).then((r) => {
      if (cancelled) return;
      if (r.ok) {
        setVersions(sortVersions(r.data));
        setFailed(false);
      } else {
        setFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [agent.id, reload]);

  function retry() {
    setFailed(false);
    setVersions(null);
    setReload((n) => n + 1);
  }

  async function publish() {
    if (publishing) return;
    setPublishing(true);
    setError(null);
    setStatus(null);
    const r = await publishVersion(agent.id, note);
    setPublishing(false);
    if (!r.ok) {
      setError(failureText(r, "We could not save the version. Please try again."));
      return;
    }
    setNote("");
    toast({ title: "Version saved", tone: "success" });
    setReload((n) => n + 1);
  }

  async function rollback(v: AgentVersion) {
    setRollingBack(true);
    setError(null);
    const r = await rollbackVersion(agent.id, v.id);
    setRollingBack(false);
    setConfirmId(null);
    if (!r.ok) {
      setError(failureText(r, "We could not go back. Please try again."));
      return;
    }
    setStatus(`Back to version ${v.version}`);
    toast({ title: `Back to version ${v.version}`, tone: "success" });
    onChanged();
    setReload((n) => n + 1);
  }

  const latest = versions && versions.length > 0 ? versions[0].version : null;

  return (
    <Drawer open onClose={onClose} className={WIDE} title="Versions" description={`History of ${agent.name}`}>
      <DrawerIntro icon="history">
        Save the agent as it is now, go back any time. Nothing is ever deleted, going back just points to an older save.
      </DrawerIntro>

      {agent.is_builtin ? (
        <p className="mb-6 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-[13px] leading-snug text-muted">
          Built-in agents are read-only, so you can look at their history but not add to it.
          {sandbox ? ` To try saving and going back, use ${sandbox.name} or an agent you made.` : " Make your own agent to try saving and going back."}
        </p>
      ) : (
        <form
          className="mb-6 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void publish();
          }}
        >
          <div className="min-w-0 flex-1">
            <Field label="What changed?" hint="Optional. A few words help later.">
              <TextInput
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="for example Shorter answers"
                autoComplete="off"
              />
            </Field>
          </div>
          <Button type="submit" icon="upload" loading={publishing}>
            Publish current
          </Button>
        </form>
      )}

      {status ? (
        <p role="status" className="mb-4 flex items-center gap-2 text-sm text-hue-green">
          <Icon name="check" className="h-4 w-4" />
          {status}
        </p>
      ) : null}
      {error ? (
        <div className="mb-4">
          <ErrorLine>{error}</ErrorLine>
        </div>
      ) : null}

      <div aria-busy={versions === null && !failed}>
        {failed ? (
          <LoadFailed onRetry={retry} />
        ) : versions === null ? (
          <div className="space-y-3">
            <Skeleton height={56} />
            <Skeleton height={56} />
          </div>
        ) : versions.length === 0 ? (
          <EmptyNote icon="history" title="No saved versions yet">
            {agent.is_builtin ? "This agent has no saved history." : "Save the current setup to make version 1."}
          </EmptyNote>
        ) : (
          <ol className="relative space-y-5 pl-7">
            <span aria-hidden className="absolute bottom-3 left-[9px] top-3 w-px bg-white/15" />
            {versions.map((v) => (
              <li key={v.id} className="relative">
                <span
                  aria-hidden
                  className={cx(
                    "absolute -left-7 top-1 h-[19px] w-[19px] rounded-full border-2 border-[#15151b]",
                    v.version === latest ? "bg-[var(--room)] shadow-[0_0_12px_var(--room)]" : "bg-white/30",
                  )}
                />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                      Version {v.version}
                      {v.version === latest ? (
                        <span className="room-ink rounded-full border border-white/15 px-2 py-0.5 text-xs font-normal">
                          Newest
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 break-words text-sm text-muted">{v.note || "No note"}</p>
                    {v.created_at ? <p className="mt-0.5 text-[13px] text-muted">{ago(v.created_at)}</p> : null}
                  </div>
                  {!agent.is_builtin && confirmId !== v.id && v.version !== latest ? (
                    <Button variant="secondary" size="sm" icon="history" onClick={() => setConfirmId(v.id)}>
                      Go back to this
                    </Button>
                  ) : null}
                </div>
                {confirmId === v.id ? (
                  <div className="mt-3 rounded-xl border border-hue-red/35 bg-hue-red/10 p-3">
                    <p className="text-sm text-foreground">
                      Go back to version {v.version}? That setup comes back, and it is saved as a new version.
                    </p>
                    <div className="mt-2.5 flex gap-2">
                      <Button variant="danger" size="sm" loading={rollingBack} onClick={() => rollback(v)}>
                        Go back
                      </Button>
                      <Button variant="secondary" size="sm" disabled={rollingBack} onClick={() => setConfirmId(null)}>
                        Stay here
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </div>
    </Drawer>
  );
}

// -------------------------------------------------------------------- Delete

export function ConfirmDeleteDrawer({
  agent,
  busy,
  onConfirm,
  onClose,
}: {
  agent: Agent;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Drawer
      open
      onClose={onClose}
      className="room-hue-red sm:w-[28rem]!"
      title={`Delete ${agent.name}?`}
      description="This cannot be undone."
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Keep it
          </Button>
          <Button variant="danger" icon="trash" loading={busy} onClick={onConfirm}>
            Delete agent
          </Button>
        </>
      }
    >
      <DrawerIntro icon="trash">
        {agent.name} will be gone for good, together with its saved versions and keys.
      </DrawerIntro>
    </Drawer>
  );
}
