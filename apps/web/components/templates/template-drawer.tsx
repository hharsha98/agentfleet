"use client";

import { CopyButton, Drawer } from "@/components/kit";
import { toolWords } from "@/lib/studio-presets";

import { examplesFor, type Template } from "./meta";
import { InstallControls, type InstallStatus } from "./template-card";

export function TemplateDrawer({
  template,
  status,
  onClose,
  onInstall,
}: {
  template: Template | null;
  status: InstallStatus;
  onClose: () => void;
  onInstall: (slug: string) => void;
}) {
  const t = template;
  return (
    <Drawer
      open={t !== null}
      onClose={onClose}
      title={t?.name ?? "Template"}
      description={t?.description}
      footer={t ? <InstallControls template={t} status={status} onInstall={onInstall} /> : undefined}
    >
      {t ? (
        <div className="space-y-6">
          <section>
            <h3 className="text-sm font-semibold">Tools it can use</h3>
            {t.tools.length === 0 ? (
              <p className="mt-1.5 text-sm text-muted">None. It works only from the text you give it.</p>
            ) : (
              <ul className="mt-1.5 space-y-1 text-sm">
                {t.tools.map((tool) => (
                  <li key={tool} className="text-foreground">
                    {toolWords(tool)}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h3 className="text-sm font-semibold">Try these tasks</h3>
            <p className="mt-0.5 text-[13px] text-muted">Examples to paste into the agent after you install it.</p>
            <ul className="mt-2 space-y-2">
              {examplesFor(t).map((ex) => (
                <li
                  key={ex}
                  className="flex items-start justify-between gap-2 rounded-lg border border-hairline bg-surface-0/50 py-2 pl-3 pr-2"
                >
                  <p className="min-w-0 break-words text-sm text-foreground">{ex}</p>
                  <CopyButton text={ex} label="Copy" />
                </li>
              ))}
            </ul>
          </section>

          <section>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">The full prompt</h3>
              {t.system_prompt ? <CopyButton text={t.system_prompt} label="Copy prompt" /> : null}
            </div>
            <p className="mt-0.5 text-[13px] text-muted">
              This is the instruction the agent follows. After you install it, it is your copy to edit.
            </p>
            <pre className="mt-2 whitespace-pre-wrap break-words rounded-lg border border-hairline bg-surface-0/50 p-3 font-sans text-[13px] leading-relaxed text-foreground">
              {t.system_prompt || "No prompt text was sent for this template."}
            </pre>
          </section>
        </div>
      ) : null}
    </Drawer>
  );
}
