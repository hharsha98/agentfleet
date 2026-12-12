"use client";

import { CopyButton } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon, type IconName } from "@/components/landing/icons";

import {
  analyze,
  buildPieces,
  verdictFor,
  type Analysis,
  type Finding,
  type ScanResponse,
  type Verdict,
} from "./logic";

const VERDICT_LOOK: Record<Verdict["level"], { icon: IconName; box: string; tile: string }> = {
  clean: {
    icon: "check",
    box: "border-hue-green/35 bg-hue-green/10",
    tile: "border-hue-green/35 bg-hue-green/15 text-ok-soft",
  },
  pii: {
    icon: "user",
    box: "border-hue-amber/35 bg-hue-amber/10",
    tile: "border-hue-amber/35 bg-hue-amber/15 text-warn-soft",
  },
  injection: {
    icon: "alert-triangle",
    box: "border-hue-red/40 bg-hue-red/10",
    tile: "border-hue-red/40 bg-hue-red/15 text-danger-soft",
  },
  both: {
    icon: "alert-triangle",
    box: "border-hue-red/40 bg-hue-red/10",
    tile: "border-hue-red/40 bg-hue-red/15 text-danger-soft",
  },
};

// Highlights use more than colour: injection is bold with a wavy underline,
// personal data is bold with a dashed underline, and both carry a hidden
// label for screen readers.
const MARK_INJECTION =
  "rounded-sm bg-hue-red/25 px-0.5 font-semibold text-foreground underline decoration-wavy decoration-danger-soft decoration-1 underline-offset-[3px]";
const MARK_PII =
  "rounded-sm bg-hue-amber/25 px-0.5 font-semibold text-foreground underline decoration-dashed decoration-warn-soft decoration-1 underline-offset-[3px]";

function HighlightedText({ text, analysis }: { text: string; analysis: Analysis }) {
  const pieces = buildPieces(text, analysis.spans);
  return (
    <pre className="max-h-[26rem] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-hairline bg-surface-0 p-4 font-mono text-[13px] leading-relaxed text-foreground">
      {pieces.map((p, i) =>
        p.kind ? (
          <mark key={i} className={p.kind === "injection" ? MARK_INJECTION : MARK_PII} title={(p.rules ?? []).join(", ")}>
            <span className="sr-only">
              {p.kind === "injection" ? `Flagged as injection (${(p.rules ?? []).join(", ")}): ` : "Personal data: "}
            </span>
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </pre>
  );
}

function MaskedText({ masked }: { masked: string }) {
  const parts = masked.split(/(\[(?:EMAIL|CARD|IBAN|SSN|PHONE)\])/g);
  return (
    <pre className="max-h-[26rem] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-hairline bg-surface-0 p-4 font-mono text-[13px] leading-relaxed text-foreground">
      {parts.map((part, i) =>
        /^\[(?:EMAIL|CARD|IBAN|SSN|PHONE)\]$/.test(part) ? (
          <mark key={i} className="rounded-sm bg-hue-amber/25 px-0.5 font-semibold text-foreground">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </pre>
  );
}

function FindingCard({ finding }: { finding: Finding }) {
  const isInjection = finding.kind === "injection";
  return (
    <li className="rounded-xl border border-hairline bg-surface-0 p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cx(
            "inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium",
            isInjection
              ? "border-hue-red/40 bg-hue-red/15 text-danger-soft"
              : "border-hue-amber/35 bg-hue-amber/12 text-warn-soft",
          )}
        >
          <Icon name={isInjection ? "alert-triangle" : "user"} className="h-3.5 w-3.5" />
          {isInjection ? "Injection" : "Personal data"}
        </span>
        <p className="text-sm font-medium">{finding.title}</p>
      </div>
      <p className="mt-1.5 text-[13px] leading-snug text-muted">{finding.explain}</p>
      <p className="mt-2 text-xs text-muted">
        Caught by rule{" "}
        <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-foreground">{finding.rule}</code>
      </p>
      {finding.matches.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Matched text">
          {finding.matches.map((m, i) => (
            <li
              key={`${m}-${i}`}
              className="max-w-full truncate rounded-md border border-hairline bg-surface-2 px-2 py-0.5 font-mono text-xs"
              title={m}
            >
              {m}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-muted">The server reported this rule. The exact spot is not marked.</p>
      )}
    </li>
  );
}

export function ScanResults({
  text,
  scan,
  stale,
}: {
  /** The exact text that was scanned. */
  text: string;
  scan: ScanResponse;
  /** True when the editor has changed since this scan. */
  stale: boolean;
}) {
  const analysis = analyze(text, scan);
  const verdict = verdictFor(scan);
  const look = VERDICT_LOOK[verdict.level];
  const maskedDiffers = scan.pii.masked !== text;

  return (
    <div className="mt-6">
      <div role="status" className={cx("flex items-start gap-3 rounded-xl border p-4", look.box)}>
        <span
          aria-hidden
          className={cx("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border", look.tile)}
        >
          <Icon name={look.icon} className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-base font-semibold">{verdict.headline}</p>
          <p className="mt-0.5 text-sm leading-snug text-foreground">{verdict.detail}</p>
          <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-muted">
            <span>
              Injection rules matched: <strong className="text-foreground">{analysis.injectionCount}</strong>
            </span>
            <span>
              Personal data masked: <strong className="text-foreground">{analysis.piiCount}</strong>
            </span>
          </p>
        </div>
      </div>

      {stale && (
        <p className="mt-3 flex items-start gap-1.5 text-[13px] text-muted">
          <Icon name="info" className="mt-px h-4 w-4 shrink-0" />
          You changed the text after this scan. Scan again to update the result.
        </p>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Your text, with the flagged parts marked</h3>
            {analysis.positioned && (
            <p className="flex flex-wrap items-center gap-3 text-xs text-muted" aria-label="Legend">
              <span className="flex items-center gap-1.5">
                <span aria-hidden className={cx(MARK_INJECTION, "inline-block h-4 w-6")} />
                Injection
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden className={cx(MARK_PII, "inline-block h-4 w-6")} />
                Personal data
              </span>
            </p>
            )}
          </div>
          <HighlightedText text={text} analysis={analysis} />
          {!analysis.positioned && (
            <p className="mt-2 text-xs text-muted">
              This server doesn&apos;t report positions, so findings are listed below without highlights.
            </p>
          )}
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">With personal data masked</h3>
            <CopyButton text={scan.pii.masked} size="sm" variant="ghost" label="Copy" />
          </div>
          <MaskedText masked={scan.pii.masked} />
          <p className="mt-2 text-xs text-muted">
            {maskedDiffers
              ? "This is what the masking step produces from your text."
              : "Nothing to mask, so the text is unchanged."}
          </p>
        </div>
      </div>

      {analysis.findings.length > 0 && (
        <div className="mt-5">
          <h3 className="mb-2 text-sm font-semibold">
            What was found <span className="font-normal tabular-nums text-muted">({analysis.findings.length})</span>
          </h3>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {analysis.findings.map((f) => (
              <FindingCard key={f.id} finding={f} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
