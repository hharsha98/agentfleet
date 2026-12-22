"use client";

import { Button, CopyButton, Drawer } from "@/components/kit";
import { RecordedTag } from "@/components/room";
import { toolWords } from "@/lib/studio-presets";

import { examplesFor, needsSetup, sampleFor, type Template } from "./meta";
import { InstallControls, type InstallStatus } from "./template-card";

export function TemplateDrawer({
  template,
  status,
  onClose,
  onInstall,
  onTry,
}: {
  template: Template | null;
  status: InstallStatus;
  onClose: () => void;
  onInstall: (slug: string) => void;
  /** Adds the agent if needed, then opens it with this task filled in. */
  onTry: (slug: string, task: string) => void;
}) {
  const t = template;
  const sample = t ? sampleFor(t) : null;
  return (
    <Drawer
      open={t !== null}
      onClose={onClose}
      title={t?.name ?? "Template"}
      description={t?.description}
      footer={
        t ? (
          <div className="w-full">
            <InstallControls template={t} status={status} onInstall={onInstall} />
          </div>
        ) : undefined
      }
    >
      {t && sample ? (
        <div className="space-y-7">
          <section aria-labelledby="tpl-example">
            <div className="flex items-center justify-between gap-2">
              <h3 id="tpl-example" className="text-sm font-semibold">What it looks like</h3>
              <RecordedTag kind="sample" />
            </div>
            <p className="mt-3 text-[13px] text-muted">You ask</p>
            <p className="mt-1 text-sm text-foreground">{sample.question}</p>
            <p className="mt-3 text-[13px] text-muted">It answers</p>
            <p className="mt-1 border-l-2 border-white/15 pl-3 text-sm leading-relaxed text-foreground">{sample.answer}</p>
          </section>

          <section aria-labelledby="tpl-tools">
            <h3 id="tpl-tools" className="text-sm font-semibold">Tools it can use</h3>
            {t.tools.length === 0 ? (
              <p className="mt-1.5 text-sm text-muted">None. It works only from the text you give it.</p>
            ) : (
              <ul className="mt-2 list-none space-y-1.5 p-0 text-sm">
                {t.tools.map((tool) => (
                  <li key={tool} className="flex items-center justify-between gap-3 text-foreground">
                    <span>{toolWords(tool)}</span>
                    <span className="text-[13px] text-muted">{needsSetup(tool) ? "Needs setup" : "Ready to use"}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="tpl-try">
            <h3 id="tpl-try" className="text-sm font-semibold">Give it a first job</h3>
            <p className="mt-0.5 text-[13px] text-muted">
              {status.phase === "added" ? "Opens the agent with this job filled in." : "Adds the agent to your fleet and opens it with this job filled in."}
            </p>
            <ul className="mt-3 list-none space-y-3 p-0">
              {examplesFor(t).map((ex) => (
                <li key={ex} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="break-words text-sm leading-relaxed text-foreground">{ex}</p>
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="play"
                    className="mt-3"
                    disabled={status.phase === "busy"}
                    onClick={() => onTry(t.slug, ex)}
                  >
                    Try this
                  </Button>
                </li>
              ))}
            </ul>
          </section>

          <details className="group">
            <summary className="cursor-pointer text-sm font-semibold marker:text-muted">Details: the full instruction</summary>
            <div className="mt-2 flex justify-end">{t.system_prompt ? <CopyButton text={t.system_prompt} label="Copy" /> : null}</div>
            <pre className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-hairline bg-surface-0/50 p-3 font-sans text-[13px] leading-relaxed text-foreground">
              {t.system_prompt || "No instruction text was sent for this template."}
            </pre>
          </details>
        </div>
      ) : null}
    </Drawer>
  );
}
