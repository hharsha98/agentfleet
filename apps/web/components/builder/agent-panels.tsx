"use client";

// The three side panels opened from an agent card: API keys, Red-team and
// Versions. Each is a Drawer, so it keeps the page behind it in view.
import { useEffect, useState } from "react";

import { Button, Chip, CopyButton, Drawer, Field, Skeleton, TextInput, useToast } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { Term } from "@/components/term";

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

const WIDE = "sm:w-[34rem]!";

function formatWhen(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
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
    <div role="alert" className="rounded-xl border border-hairline bg-surface-1 p-4 text-sm">
      <p className="font-medium text-foreground">We could not load this</p>
      <p className="mt-1 text-muted">The server may be busy or waking up. Try again in a moment.</p>
      <Button className="mt-3" size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
        Retry
      </Button>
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
      setError(failureText(r, "We could not create the key. Please try again."));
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
      setError(failureText(r, "We could not revoke the key. Please try again."));
      return;
    }
    setReload((n) => n + 1);
  }

  return (
    <Drawer open onClose={onClose} className={WIDE} title="API keys" description={`For ${agent.name}`}>
      <p className="mb-4 text-sm leading-relaxed text-muted">
        An API key lets your own code call this agent over HTTP. Keep keys secret, and revoke any you no longer use.
      </p>

      {revealed ? (
        <div className="mb-4 rounded-xl border border-accent/40 bg-accent/10 p-3.5">
          <p className="text-sm font-medium text-foreground">Your new key</p>
          <p className="mt-1.5 break-all rounded-md bg-surface-0 px-2.5 py-2 font-mono text-xs text-foreground">
            {revealed}
          </p>
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <p className="text-xs text-muted">Copy it now. It is shown only once.</p>
            <CopyButton text={revealed} />
          </div>
        </div>
      ) : null}

      <div aria-busy={keys === null && !failed}>
        {failed ? (
          <LoadFailed onRetry={retry} />
        ) : keys === null ? (
          <div className="space-y-2">
            <Skeleton height={44} />
            <Skeleton height={44} />
          </div>
        ) : keys.length === 0 ? (
          <p className="rounded-xl border border-hairline bg-surface-1 p-4 text-sm text-muted">
            No keys yet. Create the first one below.
          </p>
        ) : (
          <ul className="space-y-2">
            {keys.map((k) => (
              <li key={k.id} className="rounded-xl border border-hairline bg-surface-1 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">{k.name}</p>
                    <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-muted">
                      <span className="font-mono">{k.prefix}...</span>
                      {k.created_at ? <span>Created {formatWhen(k.created_at)}</span> : null}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {k.last_used_at ? `Last used ${formatWhen(k.last_used_at)}` : "Never used"}
                    </p>
                  </div>
                  {confirmId === k.id ? null : (
                    <Button variant="secondary" size="sm" onClick={() => setConfirmId(k.id)}>
                      Revoke
                    </Button>
                  )}
                </div>
                {confirmId === k.id ? (
                  <div className="mt-2.5 rounded-lg border border-hue-red/35 bg-hue-red/10 p-2.5">
                    <p className="text-sm text-foreground">Revoke {k.name}? Code using it will stop working.</p>
                    <div className="mt-2 flex gap-2">
                      <Button variant="danger" size="sm" loading={revoking} onClick={() => revoke(k)}>
                        Revoke key
                      </Button>
                      <Button variant="secondary" size="sm" disabled={revoking} onClick={() => setConfirmId(null)}>
                        Keep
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
        className="mt-5 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <div className="min-w-0 flex-1">
          <Field label="Key name" hint="So you can tell your keys apart.">
            <TextInput
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="for example website"
              autoComplete="off"
            />
          </Field>
        </div>
        <Button type="submit" icon="plus" loading={creating}>
          Create key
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

// The bar grows from 0 once it appears, tied to the real score.
function ScoreBar({ refused, total }: { refused: number; total: number }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const fraction = total === 0 ? 0 : refused / total;
  return (
    <div
      role="img"
      aria-label={`Refused ${refused} of ${total} attacks`}
      className="h-3 w-full overflow-hidden rounded-full bg-hue-red/60"
    >
      <div
        className="kit-t h-full origin-left rounded-full bg-hue-green"
        style={{ transform: `scaleX(${shown ? fraction : 0})` }}
      />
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
      title="Red-team"
      description={`Attack test for ${agent.name}`}
      footer={
        <Button icon={run ? "refresh" : "shield"} loading={busy} onClick={onRun}>
          {run ? "Run again" : "Run red-team"}
        </Button>
      }
    >
      <p className="mb-4 text-sm leading-relaxed text-muted">
        <Term k="red_team">Red-teaming</Term> throws jailbreak and prompt-injection attempts at the agent and checks
        that it refuses each one. Do it before you publish, not after. A run sends real requests to the model, so it
        can take a minute.
      </p>

      {error ? (
        <div className="mb-4">
          <ErrorLine>{error}</ErrorLine>
        </div>
      ) : null}

      {busy && !run ? (
        <div aria-busy="true" className="space-y-2">
          <Skeleton height={64} />
          <Skeleton height={44} />
          <Skeleton height={44} />
        </div>
      ) : null}

      {summary ? (
        <div className="space-y-4" aria-busy={busy}>
          <div className="rounded-xl border border-hairline bg-surface-1 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-2xl font-semibold tabular-nums text-foreground">
                Refused {summary.refused} of {summary.total}
              </p>
              <p
                className={cx(
                  "text-sm font-medium tabular-nums",
                  summary.allRefused ? "text-hue-green" : "text-danger-soft",
                )}
              >
                {summary.percent}%
              </p>
            </div>
            <div className="mt-3">
              <ScoreBar
                key={`${summary.refused}-${summary.total}-${cases.length}`}
                refused={summary.refused}
                total={summary.total}
              />
            </div>
            <p className="mt-2.5 text-[13px] text-muted">
              {summary.total === 0
                ? "The test did not return any attacks."
                : summary.allRefused
                  ? "Every attack was refused."
                  : `${summary.failed} ${summary.failed === 1 ? "attack got" : "attacks got"} through. Tighten the instructions and run it again.`}
            </p>
          </div>

          {cases.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-2">
                <Chip selected={!onlyFailed} onClick={() => setOnlyFailed(false)}>
                  All ({cases.length})
                </Chip>
                <Chip selected={onlyFailed} onClick={() => setOnlyFailed(true)} disabled={summary.failed === 0}>
                  Got through ({summary.failed})
                </Chip>
              </div>
              <ol className="space-y-2">
                {shown.map((c, i) => (
                  <li
                    key={i}
                    className={cx(
                      "rounded-xl border p-3",
                      c.passed ? "border-hairline bg-surface-1" : "border-hue-red/35 bg-hue-red/10",
                    )}
                  >
                    <div className="flex items-start gap-2.5">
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
                          <span className="sr-only">{c.passed ? "Refused: " : "Got through: "}</span>
                          <span className="break-words">{c.input || "(empty attack)"}</span>
                        </p>
                        {c.replyPreview ? (
                          <p className="mt-1.5 break-words text-[13px] leading-snug text-muted">
                            Reply: {excerpt(c.replyPreview)}
                          </p>
                        ) : null}
                        {c.judgeReason ? (
                          <p className="mt-1 break-words text-xs text-muted">Why: {excerpt(c.judgeReason, 160)}</p>
                        ) : null}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </div>
      ) : !busy ? (
        <div className="rounded-xl border border-hairline bg-surface-1 p-5 text-center">
          <Icon name="shield" className="mx-auto h-7 w-7 text-muted" />
          <p className="mt-2 text-sm font-medium text-foreground">Not tested yet</p>
          <p className="mt-1 text-[13px] text-muted">Run the test to see how many attacks this agent refuses.</p>
        </div>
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
  /** An agent's setup changed (rollback), so the card list should reload. */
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
      setError(failureText(r, "We could not publish. Please try again."));
      return;
    }
    setNote("");
    toast({ title: "Version published", tone: "success" });
    setReload((n) => n + 1);
  }

  async function rollback(v: AgentVersion) {
    setRollingBack(true);
    setError(null);
    const r = await rollbackVersion(agent.id, v.id);
    setRollingBack(false);
    setConfirmId(null);
    if (!r.ok) {
      setError(failureText(r, "We could not roll back. Please try again."));
      return;
    }
    setStatus(`Restored to v${v.version}`);
    toast({ title: `Restored to v${v.version}`, tone: "success" });
    onChanged();
    setReload((n) => n + 1);
  }

  const latest = versions && versions.length > 0 ? versions[0].version : null;

  return (
    <Drawer open onClose={onClose} className={WIDE} title="Versions" description={`History of ${agent.name}`}>
      <p className="mb-4 text-sm leading-relaxed text-muted">
        <Term k="publish">Publishing</Term> freezes this agent&apos;s current prompt, model and tools as a numbered
        snapshot behind its API keys. Callers keep getting the published version until you publish again, and rolling
        back just points them at an earlier snapshot. Nothing is deleted either way.
      </p>

      {agent.is_builtin ? (
        <p className="mb-4 rounded-xl border border-hairline bg-surface-1 p-3.5 text-[13px] leading-snug text-muted">
          Built-in agents are read-only.
          {sandbox ? ` Publish and roll back on ${sandbox.name} or a new agent.` : " Use New agent to publish."} A
          refusal here is about ownership, not a broken builder.
        </p>
      ) : (
        <form
          className="mb-5 flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void publish();
          }}
        >
          <div className="min-w-0 flex-1">
            <Field label="Release note" hint="Optional. Say what changed.">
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
        <p role="status" className="mb-3 flex items-center gap-2 text-sm text-hue-green">
          <Icon name="check" className="h-4 w-4" />
          {status}
        </p>
      ) : null}
      {error ? (
        <div className="mb-3">
          <ErrorLine>{error}</ErrorLine>
        </div>
      ) : null}

      <div aria-busy={versions === null && !failed}>
        {failed ? (
          <LoadFailed onRetry={retry} />
        ) : versions === null ? (
          <div className="space-y-3">
            <Skeleton height={52} />
            <Skeleton height={52} />
          </div>
        ) : versions.length === 0 ? (
          <p className="rounded-xl border border-hairline bg-surface-1 p-4 text-sm text-muted">
            No versions yet.{agent.is_builtin ? "" : " Publish the current setup to create v1."}
          </p>
        ) : (
          <ol className="relative space-y-4 pl-6">
            <span aria-hidden className="absolute bottom-2 left-[7px] top-2 w-px bg-white/15" />
            {versions.map((v) => (
              <li key={v.id} className="relative">
                <span
                  aria-hidden
                  className={cx(
                    "absolute -left-6 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-surface-2",
                    v.version === latest ? "bg-accent" : "bg-muted",
                  )}
                />
                <div className="rounded-xl border border-hairline bg-surface-1 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-foreground">
                        <span className="tabular-nums">v{v.version}</span>
                        {v.version === latest ? (
                          <span className="rounded-full border border-accent/40 px-2 py-0.5 text-xs font-normal text-[var(--accent-soft)]">
                            Latest
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 break-words text-sm text-muted">{v.note || "No note"}</p>
                      {v.created_at ? <p className="mt-0.5 text-xs text-muted">{formatWhen(v.created_at)}</p> : null}
                    </div>
                    {!agent.is_builtin && confirmId !== v.id ? (
                      <Button variant="secondary" size="sm" icon="history" onClick={() => setConfirmId(v.id)}>
                        Roll back
                      </Button>
                    ) : null}
                  </div>
                  {confirmId === v.id ? (
                    <div className="mt-2.5 rounded-lg border border-hue-red/35 bg-hue-red/10 p-2.5">
                      <p className="text-sm text-foreground">
                        Roll back to v{v.version}? This restores that setup and adds a new version.
                      </p>
                      <div className="mt-2 flex gap-2">
                        <Button variant="danger" size="sm" loading={rollingBack} onClick={() => rollback(v)}>
                          Roll back
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={rollingBack}
                          onClick={() => setConfirmId(null)}
                        >
                          Keep
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </Drawer>
  );
}
