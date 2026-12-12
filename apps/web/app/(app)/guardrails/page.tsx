"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { Panel } from "@/components/dash/panel";
import { HowItWorks, type ExplainerStep } from "@/components/explainer";
import { EXAMPLES } from "@/components/guardrails/examples";
import {
  parseScanResponse,
  scanErrorMessage,
  type ScanResponse,
} from "@/components/guardrails/logic";
import { ScanResults } from "@/components/guardrails/scan-results";
import { Button, ChoiceGrid, ElapsedTime, Field, Skeleton, TextArea } from "@/components/kit";
import { Icon } from "@/components/landing/icons";
import { MicButton } from "@/components/mic-button";
import { PageHeader } from "@/components/page-header";
import { Term } from "@/components/term";
import { apiFetch } from "@/lib/api";

const MAX_CHARS = 20000; // same cap as the server

type ScanState =
  | { phase: "idle" }
  | { phase: "loading"; startedAt: number }
  | { phase: "error"; message: string }
  | { phase: "done"; text: string; scan: ScanResponse };

export default function GuardrailsPage() {
  const [text, setText] = useState("");
  const [exampleKey, setExampleKey] = useState<string | null>(null);
  const [state, setState] = useState<ScanState>({ phase: "idle" });
  const latest = useRef(0);

  async function scan() {
    const body = text;
    if (!body.trim() || state.phase === "loading") return;
    const ticket = ++latest.current;
    setState({ phase: "loading", startedAt: Date.now() });
    try {
      const res = await apiFetch("/api/v1/guardrails/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: body }),
      });
      if (ticket !== latest.current) return;
      if (res.ok) {
        const parsed = parseScanResponse(await res.json().catch(() => null));
        setState(
          parsed
            ? { phase: "done", text: body, scan: parsed }
            : { phase: "error", message: "The server sent back something we could not read. Please try again." },
        );
      } else {
        const detail = await res
          .json()
          .then((b: { detail?: unknown }) => b?.detail)
          .catch(() => undefined);
        setState({ phase: "error", message: scanErrorMessage(res.status, detail) });
      }
    } catch {
      if (ticket !== latest.current) return;
      setState({ phase: "error", message: scanErrorMessage(null) });
    }
  }

  // Picking an example replaces the text and clears the old result, so what is
  // on screen always belongs to the text in the box.
  function pickExample(key: string) {
    const example = EXAMPLES.find((e) => e.key === key);
    if (!example) return;
    latest.current++;
    setExampleKey(key);
    setText(example.text);
    setState({ phase: "idle" });
  }

  function onEdit(value: string) {
    setText(value);
    const current = EXAMPLES.find((e) => e.key === exampleKey);
    if (current && current.text !== value) setExampleKey(null);
  }

  function clear() {
    latest.current++;
    setText("");
    setExampleKey(null);
    setState({ phase: "idle" });
  }

  const loading = state.phase === "loading";

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        icon={<Icon name="shield" />}
        hue="red"
        title="Guardrails"
        description="Agents screen retrieved text for hidden instructions and can mask personal data. Paste any text here to see exactly what those checks catch."
      />

      <div className="mt-6">
        <Panel
          title="Try the checks"
          description="Pick an example or paste your own text, then press Scan."
          delay={0}
          hue="red"
        >
          <p id="guardrail-examples" className="mb-2 text-sm font-medium">
            Start from an example
          </p>
          <ChoiceGrid
            labelledBy="guardrail-examples"
            columns={3}
            value={exampleKey}
            onChange={pickExample}
            options={EXAMPLES.map((e) => ({
              value: e.key,
              title: e.title,
              description: e.description,
              icon: e.icon,
              hue: e.hue,
              meta: e.meta,
            }))}
          />

          <div className="mt-5">
            <Field label="Text to scan" hint="Paste an email, a ticket, a web page, anything an agent might read.">
              <div className="relative">
                <TextArea
                  autoGrow
                  maxHeight={360}
                  rows={8}
                  maxLength={MAX_CHARS}
                  value={text}
                  placeholder="Paste text to scan"
                  onChange={(e) => onEdit(e.target.value)}
                  className="pb-11 font-mono text-[13px]"
                />
                <MicButton
                  className="absolute bottom-2 right-2 py-1"
                  onTranscript={(t) => onEdit(text ? text + " " + t : t)}
                />
              </div>
            </Field>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <Button icon="search" loading={loading} disabled={!text.trim()} onClick={scan}>
                {loading ? "Scanning" : "Scan"}
              </Button>
              <Button variant="ghost" disabled={loading || (!text && state.phase === "idle")} onClick={clear}>
                Clear
              </Button>
              <span className="ml-auto text-xs tabular-nums text-muted">
                {text.length.toLocaleString()} / {MAX_CHARS.toLocaleString()} characters
              </span>
            </div>
          </div>

          <div aria-live="polite">
            {state.phase === "loading" && (
              <div aria-busy="true" className="mt-6">
                <p className="mb-3 text-sm text-muted">
                  Scanning <ElapsedTime startedAt={state.startedAt} className="text-xs" />
                </p>
                <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                  <Skeleton height={140} className="rounded-xl" />
                  <Skeleton height={140} className="rounded-xl" />
                </div>
              </div>
            )}

            {state.phase === "error" && (
              <div role="alert" className="mt-6 rounded-xl border border-hue-red/30 bg-hue-red/10 p-4">
                <p className="flex items-start gap-2 text-sm">
                  <Icon name="alert-triangle" className="mt-0.5 h-4 w-4 shrink-0 text-danger-soft" />
                  {state.message}
                </p>
                <Button className="mt-3" variant="secondary" size="sm" icon="refresh" onClick={scan}>
                  Retry
                </Button>
              </div>
            )}

            {state.phase === "done" && <ScanResults text={state.text} scan={state.scan} stale={state.text !== text} />}

            {state.phase === "idle" && (
              <p className="mt-5 text-sm text-muted">Not scanned yet. Results appear here.</p>
            )}
          </div>
        </Panel>
      </div>

      <HowItWorks
        title="How it works"
        className="mt-4"
        delay={0}
        steps={GUARDRAIL_STEPS}
        hue="red"
      />

      <p className="mt-4 text-sm text-muted">
        These checks are fleet-wide. To probe one agent for jailbreaks, use the{" "}
        <Term k="red_team">red-team</Term> runner on{" "}
        <Link
          href="/agents"
          className="cursor-pointer text-accent transition-opacity duration-200 hover:opacity-80"
        >
          the agent builder
        </Link>
        .
      </p>
    </main>
  );
}

const GUARDRAIL_STEPS: ExplainerStep[] = [
  {
    hue: "red",
    title: "Screen retrieved content",
    description:
      "Web results, documents, and tool output are pattern-matched for smuggled instructions before the model reads them.",
  },
  {
    hue: "red",
    title: "Mask personal data",
    description:
      "Emails, phone numbers, cards, IBANs, and SSNs can be replaced with tokens, so personal data does not land in a log or a reply.",
  },
  {
    hue: "red",
    title: "Flag the turn",
    description:
      "Anything that matches is wrapped in a security notice and shown as a guardrail event on the run, not silently dropped.",
  },
];
