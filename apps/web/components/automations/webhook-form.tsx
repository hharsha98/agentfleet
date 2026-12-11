"use client";

import { useState } from "react";

import { Icon } from "@/components/landing/icons";
import { Button, Chip, CopyButton, Field, TextArea, TextInput } from "@/components/kit";
import { MicButton } from "@/components/mic-button";
import { failureText } from "@/components/dash/format";
import { apiFetch } from "@/lib/api";

import type { WebhookCreated } from "./types";

const GOAL_EXAMPLES = [
  "Triage this support ticket and suggest a reply: {payload}",
  "Summarize this message in two sentences: {payload}",
];

export function WebhookForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<WebhookCreated | null>(null);

  const canCreate = !busy && name.trim().length > 0 && goal.trim().length > 0;

  async function create() {
    if (!canCreate) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch("/api/v1/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), goal_template: goal.trim() }),
      });
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as WebhookCreated | null;
        if (body && typeof body.secret === "string") setCreated(body);
        setName("");
        setGoal("");
        onCreated();
      } else {
        setError(await failureText(res, "Could not create the webhook"));
      }
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
        className="space-y-4 rounded-xl border border-hairline bg-surface-0/40 p-4 sm:p-5"
      >
        <div>
          <h3 className="text-base font-semibold tracking-tight">New webhook</h3>
          <p className="mt-0.5 text-[13px] text-muted">
            Get a web address that starts a mission whenever another tool calls it.
          </p>
        </div>

        <Field label="Name" required>
          <TextInput
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name (e.g. Zendesk ticket triage)"
            maxLength={120}
          />
        </Field>

        <div className="space-y-2">
          <Field
            label="What should the agents do?"
            hint="Write {payload} where the incoming message should go."
            required
          >
            <div className="relative">
              <TextArea
                autoGrow
                maxHeight={200}
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Goal template, e.g. Triage this ticket: {payload}"
                maxLength={2000}
                className="pb-10"
              />
              <MicButton
                className="absolute bottom-2 right-2 py-1"
                onTranscript={(t) => setGoal((v) => (v ? `${v} ${t}` : t))}
              />
            </div>
          </Field>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Example goal templates">
            {GOAL_EXAMPLES.map((g) => (
              <Chip key={g} onClick={() => setGoal(g)} selected={goal === g}>
                {g}
              </Chip>
            ))}
          </div>
        </div>

        {error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-hue-red/35 bg-hue-red/10 px-3 py-2 text-sm text-danger-soft"
          >
            <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        ) : null}

        <Button type="submit" icon="plus" loading={busy} disabled={!canCreate && !busy}>
          Create
        </Button>
      </form>

      {created ? (
        <div className="kit-fade-in space-y-3 rounded-xl border border-hue-green/40 bg-hue-green/[0.06] p-4" role="status">
          <p className="flex items-start gap-2 text-sm font-medium">
            <Icon name="key" className="mt-0.5 h-4 w-4 shrink-0 text-hue-green" />
            Webhook created. Copy the secret now, it won&apos;t be shown again.
          </p>
          <div className="flex items-center gap-2 rounded-lg border border-hairline bg-surface-0 py-1.5 pl-3 pr-1.5">
            <code className="min-w-0 flex-1 truncate font-mono text-xs">{created.secret}</code>
            <CopyButton text={created.secret} label="Copy secret" />
          </div>
          <div className="flex justify-end">
            <Button size="sm" variant="ghost" onClick={() => setCreated(null)}>
              I saved it
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
