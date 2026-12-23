"use client";

// The right side of the checkpoint: what the agent receives, and what was caught.

import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { RoomPanel } from "@/components/room";

import {
  agentReceives,
  buildPieces,
  type Analysis,
  type Finding,
  type ScanResponse,
} from "./logic";

const MARK_INJECTION =
  "rounded-sm bg-hue-red/25 px-0.5 font-semibold text-foreground underline decoration-wavy decoration-danger-soft decoration-1 underline-offset-[3px]";
const MARK_PII =
  "rounded-sm bg-hue-amber/25 px-0.5 font-semibold text-foreground underline decoration-dashed decoration-warn-soft decoration-1 underline-offset-[3px]";

const BOX =
  "max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-hairline bg-[#0c0c12] p-3.5 font-mono text-[13px] leading-relaxed text-foreground";

function Marked({ text, analysis }: { text: string; analysis: Analysis }) {
  return (
    <>
      {buildPieces(text, analysis.spans).map((p, i) =>
        p.kind ? (
          <mark
            key={i}
            className={p.kind === "injection" ? MARK_INJECTION : MARK_PII}
            title={(p.rules ?? []).join(", ")}
          >
            <span className="sr-only">
              {p.kind === "injection" ? "Caught: " : "Personal data: "}
            </span>
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function MaskedText({ masked }: { masked: string }) {
  return (
    <>
      {masked.split(/(\[(?:EMAIL|CARD|IBAN|SSN|PHONE)\])/g).map((part, i) =>
        /^\[(?:EMAIL|CARD|IBAN|SSN|PHONE)\]$/.test(part) ? (
          <mark
            key={i}
            className="rounded-sm bg-hue-amber/25 px-0.5 font-semibold text-foreground"
          >
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  const injection = finding.kind === "injection";
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-start gap-2.5">
        <span
          aria-hidden
          className={cx(
            "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
            injection
              ? "border-hue-red/40 bg-hue-red/15 text-danger-soft"
              : "border-hue-amber/35 bg-hue-amber/12 text-warn-soft",
          )}
        >
          <Icon
            name={injection ? "alert-triangle" : "user"}
            className="h-3.5 w-3.5"
          />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{finding.title}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-muted">
            {finding.explain}
          </p>
          {finding.matches.length > 0 ? (
            <ul
              className="mt-1.5 flex flex-wrap gap-1.5"
              aria-label="Words that matched"
            >
              {finding.matches.map((m, i) => (
                <li
                  key={`${m}-${i}`}
                  className="max-w-full truncate rounded-md border border-hairline bg-surface-2 px-2 py-0.5 font-mono text-xs text-foreground"
                  title={m}
                >
                  {m}
                </li>
              ))}
            </ul>
          ) : null}
          <details className="group mt-1">
            <summary className="kit-focus flex min-h-8 cursor-pointer list-none items-center gap-1 rounded text-xs text-muted hover:text-foreground">
              <Icon
                name="chevron-right"
                className="h-3.5 w-3.5 group-open:rotate-90"
              />
              Details
            </summary>
            <p className="pb-1 text-xs text-muted">
              Rule{" "}
              <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-foreground">
                {finding.rule}
              </code>
            </p>
          </details>
        </div>
      </div>
    </li>
  );
}

export function AgentSees({
  text,
  scan,
  analysis,
  stale,
}: {
  text: string;
  scan: ScanResponse;
  analysis: Analysis;
  stale: boolean;
}) {
  const got = agentReceives(text, scan);
  return (
    <div
      className="flex h-full flex-col gap-4"
      style={{
        opacity: stale ? 0.6 : 1,
        transition: "opacity 150ms var(--ease-out)",
      }}
      data-tour="receives"
    >
      <RoomPanel
        title="What the agent receives"
        hint="The text exactly as an agent would read it, as a result of a tool."
      >
        {got.notice ? (
          <div className="mb-2 rounded-lg border border-hue-red/35 bg-hue-red/10 px-3.5 py-2.5">
            <p className="text-xs font-medium text-danger-soft">
              Added by the guard, in front of your text
            </p>
            <p className="mt-1 text-[13px] leading-snug text-foreground">
              {got.notice}
            </p>
          </div>
        ) : null}
        <pre className={BOX}>
          <Marked text={got.body} analysis={analysis} />
        </pre>
        {got.safeCopy ? (
          <div className="mt-4">
            <p className="mb-1.5 text-[13px] text-foreground">
              Safe copy, with personal data hidden
            </p>
            <pre className={BOX}>
              <MaskedText masked={got.safeCopy} />
            </pre>
            <p className="mt-2 text-xs leading-snug text-muted">
              Agents do not hide personal data in tool results by themselves
              yet. This copy is what the masking tool makes.
            </p>
          </div>
        ) : null}
      </RoomPanel>

      <RoomPanel title="What was caught" className="flex-1">
        {analysis.findings.length ? (
          <ul className="divide-y divide-hairline">
            {analysis.findings.map((f) => (
              <FindingRow key={f.id} finding={f} />
            ))}
          </ul>
        ) : (
          <p className="flex items-start gap-2 text-sm text-muted">
            <Icon
              name="check"
              className="mt-0.5 h-4 w-4 shrink-0 text-ok-soft"
            />
            Nothing. The guard only knows certain phrases, so a clean result is
            not a promise.
          </p>
        )}
      </RoomPanel>
    </div>
  );
}
