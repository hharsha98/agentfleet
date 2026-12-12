"use client";

import { useState } from "react";

import { Icon } from "@/components/landing/icons";
import { Button, CopyButton, Field, StatusPill, TextArea, useToast } from "@/components/kit";
import { failureText, missionHref, parseApiDate, relativeTime } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

import { sendWebhookTest } from "./actions";
import type { Webhook } from "./types";

/** Same sample the server uses when no payload is sent. */
export const SAMPLE_PAYLOAD =
  "Customer: my charging card was charged twice for one session on 3 Dec. Please refund one of them.";

export function hookUrl(origin: string, id: string): string {
  return `${origin}/api/v1/hooks/${id}`;
}

/** curl example reading the secret from a shell variable, never the real secret. */
export function curlExample(url: string): string {
  return `curl -X POST ${url} \\\n  -H "Authorization: Bearer $WEBHOOK_SECRET" \\\n  -d '{"payload":"..."}'`;
}

export function WebhookCard({
  webhook,
  origin,
  now,
  onChanged,
}: {
  webhook: Webhook;
  origin: string;
  now: Date;
  onChanged: () => void;
}) {
  const { toast } = useToast();
  const [testOpen, setTestOpen] = useState(false);
  const [payload, setPayload] = useState(SAMPLE_PAYLOAD);
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const url = hookUrl(origin, webhook.id);
  const curl = curlExample(url);
  const last = parseApiDate(webhook.last_triggered_at);

  async function send() {
    if (sending) return;
    setSending(true);
    setError(null);
    const result = await sendWebhookTest(webhook.id, payload);
    setSending(false);
    if (result.ok) {
      toast({
        title: "Test sent",
        description: webhook.name,
        tone: "success",
        action: { label: "Open mission", href: missionHref(result.runId) },
      });
      onChanged();
    } else {
      setError(result.message);
    }
  }

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/v1/webhooks/${webhook.id}`, { method: "DELETE" });
      if (res.ok) {
        onChanged();
        return;
      }
      setError(await failureText(res, "Could not delete the webhook"));
    } catch {
      setError("Could not reach the server. Try again.");
    }
    setDeleting(false);
  }

  return (
    <li className="rounded-xl border border-hairline bg-surface-1 p-4 sm:p-5">
      <div className="min-w-0">
        <h3 className="truncate text-base font-semibold tracking-tight">{webhook.name}</h3>
        <p className="mt-1 line-clamp-2 break-words text-sm text-muted">{webhook.goal_template}</p>
      </div>

      <div className="mt-3 flex items-center gap-2 rounded-lg border border-hairline bg-surface-0/50 py-1.5 pl-3 pr-1.5">
        <Icon name="link" className="h-4 w-4 shrink-0 text-muted" />
        <code className="min-w-0 flex-1 truncate font-mono text-xs text-foreground" title={url}>
          {url}
        </code>
        <CopyButton text={url} label="Copy URL" />
      </div>

      <details className="group mt-3">
        <summary className="kit-focus flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-lg text-[13px] text-muted hover:text-foreground">
          <Icon name="chevron-right" className="h-4 w-4 group-open:rotate-90" />
          curl example
        </summary>
        <div className="mt-1 space-y-2">
          <pre className="overflow-x-auto rounded-lg border border-hairline bg-surface-0/50 px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground">
            {curl}
          </pre>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">Set WEBHOOK_SECRET to the secret shown once when you created the webhook (export WEBHOOK_SECRET=…).</p>
            <CopyButton text={curl} label="Copy curl" />
          </div>
        </div>
      </details>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
          <code className="font-mono text-xs">{webhook.secret_prefix}…</code>
          {last ? (
            <span>
              Last triggered <span className="tabular-nums text-foreground">{relativeTime(last, now)}</span>
            </span>
          ) : (
            <StatusPill status="not-run" label="Not triggered yet" />
          )}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon="send"
            aria-expanded={testOpen}
            onClick={() => setTestOpen((v) => !v)}
          >
            Send test
          </Button>
          {confirming ? (
            <>
              <Button size="sm" variant="danger" icon="trash" loading={deleting} onClick={() => void remove()}>
                Yes, delete
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={deleting}>
                Keep
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirming(true)}>
              Delete
            </Button>
          )}
        </div>
      </div>

      {confirming && !deleting ? (
        <p className="mt-2 text-[13px] text-muted" role="status">
          Delete this webhook? Anything that calls it will stop working. This cannot be undone.
        </p>
      ) : null}

      {testOpen ? (
        <div className="kit-fade-in mt-3 space-y-3 border-t border-hairline pt-3">
          <Field
            label="Sample payload"
            hint="Pretend an outside system sent this. It replaces {payload} in your goal. This is a made-up ticket; edit it freely."
          >
            <TextArea
              autoGrow
              maxHeight={180}
              value={payload}
              maxLength={4000}
              onChange={(e) => setPayload(e.target.value)}
            />
          </Field>
          <Button size="sm" icon="play" loading={sending} onClick={() => void send()}>
            Start test mission
          </Button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="mt-2 flex items-start gap-2 text-[13px] text-danger-soft">
          <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </li>
  );
}
