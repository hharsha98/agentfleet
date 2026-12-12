"use client";

import { useState, type ReactNode } from "react";

import { Icon, type IconName } from "@/components/landing/icons";
import {
  Button,
  ChipGroup,
  ChoiceGrid,
  CopyButton,
  Drawer,
  DownloadButton,
  ElapsedTime,
  Field,
  IconButton,
  Kbd,
  LinkButton,
  Segmented,
  Select,
  Skeleton,
  SkeletonText,
  Slider,
  StatusPill,
  Stepper,
  TextArea,
  TextInput,
  Toggle,
  useToast,
  type Status,
} from "@/components/kit";

// Reference page for the kit. Not linked from the nav. Every component, in
// every state, fully interactive. Sample values below are labelled as samples.

const NEW_ICONS: IconName[] = [
  "mic", "mic-off", "upload", "check", "x", "alert-triangle", "info", "copy",
  "download", "chevron-down", "chevron-right", "arrow-right", "refresh", "calendar",
  "timer", "flask", "eye", "lock", "wand", "link", "external-link", "filter",
  "square", "volume", "video", "bookmark", "trash", "plus", "minus", "send",
  "sliders", "star", "thumbs-up", "thumbs-down", "history", "user", "bot",
  "file-up", "scale", "webhook", "zap", "layers", "target",
];

const STATUSES: Status[] = ["idle", "queued", "running", "done", "failed", "not-run", "sample", "recorded"];

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-xl border border-hairline bg-surface-1 p-5 sm:p-6">
      <h2 id={id} className="text-base font-semibold text-foreground">
        {title}
      </h2>
      {note ? <p className="mt-1 max-w-2xl text-[13px] leading-snug text-muted">{note}</p> : null}
      <div className="mt-5 flex flex-col gap-5">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-muted">{label}</p>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export default function KitPage() {
  const { toast } = useToast();

  const [loading, setLoading] = useState(false);
  const [choice, setChoice] = useState<string | null>("review");
  const [choice3, setChoice3] = useState<string | null>(null);
  const [seg3, setSeg3] = useState("week");
  const [seg2, setSeg2] = useState("plain");
  const [single, setSingle] = useState<string[]>(["Short"]);
  const [multi, setMulti] = useState<string[]>(["Sales", "Legal"]);
  const [custom, setCustom] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [flavour, setFlavour] = useState("balanced");
  const [level, setLevel] = useState(3);
  const [on, setOn] = useState(true);
  const [off, setOff] = useState(false);
  const [step, setStep] = useState(1);
  const [drawer, setDrawer] = useState(false);
  const [pending, setPending] = useState(true);
  const [runStart, setRunStart] = useState(() => Date.now());
  const [runEnd, setRunEnd] = useState<number | undefined>(undefined);
  const [sampleStart] = useState(() => Date.now());

  const nameError = name.length > 0 && name.trim().length < 3 ? "Use at least 3 characters." : undefined;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Component kit</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
          Every building block, in every state. Press, tab, type and resize this page to try them. Values marked
          &quot;sample&quot; are made up for the demo.
        </p>
      </header>

      <Section id="k-buttons" title="Buttons" note="Four looks, three sizes. Loading keeps the button the same width.">
        <Row label="Primary">
          <Button>Run mission</Button>
          <Button icon="play">With icon</Button>
          <Button iconRight="arrow-right">Icon on the right</Button>
          <Button loading>Saving</Button>
          <Button disabled>Disabled</Button>
        </Row>
        <Row label="Secondary">
          <Button variant="secondary">Cancel</Button>
          <Button variant="secondary" icon="refresh">Retry</Button>
          <Button variant="secondary" loading>Saving</Button>
          <Button variant="secondary" disabled>Disabled</Button>
        </Row>
        <Row label="Ghost">
          <Button variant="ghost">Skip</Button>
          <Button variant="ghost" icon="eye">Preview</Button>
          <Button variant="ghost" disabled>Disabled</Button>
        </Row>
        <Row label="Danger">
          <Button variant="danger" icon="trash">Remove</Button>
          <Button variant="danger" disabled>Disabled</Button>
        </Row>
        <Row label="Sizes">
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
        </Row>
        <Row label="Loading you can toggle">
          <Button
            loading={loading}
            onClick={() => {
              setLoading(true);
              window.setTimeout(() => setLoading(false), 1800);
            }}
          >
            Press me
          </Button>
          <span className="text-[13px] text-muted">The width does not change while it spins.</span>
        </Row>
        <Row label="Icon buttons (each one needs a label for screen readers)">
          <IconButton icon="copy" aria-label="Copy" />
          <IconButton icon="download" aria-label="Download" variant="secondary" />
          <IconButton icon="trash" aria-label="Remove" variant="danger" />
          <IconButton icon="plus" aria-label="Add" variant="primary" />
          <IconButton icon="refresh" aria-label="Refresh" loading />
          <IconButton icon="x" aria-label="Close" disabled />
        </Row>
        <Row label="Link buttons">
          <LinkButton href="/kit" variant="primary" iconRight="arrow-right">Primary link</LinkButton>
          <LinkButton href="/kit" variant="secondary">Secondary link</LinkButton>
          <LinkButton href="/kit" variant="ghost" icon="external-link">Ghost link</LinkButton>
        </Row>
      </Section>

      <Section
        id="k-choice"
        title="Choice cards"
        note="Pick one. Use the arrow keys, Home and End once a card has focus. Hover lifts the card on a mouse only."
      >
        <p id="k-choice-label" className="text-sm font-medium text-foreground">What should the agents do?</p>
        <ChoiceGrid
          labelledBy="k-choice-label"
          value={choice}
          onChange={setChoice}
          options={[
            { value: "research", title: "Research a topic", description: "Collect sources and summarise them.", icon: "search", hue: "blue" },
            { value: "review", title: "Review a document", description: "Check it and list the problems.", icon: "file-text", hue: "violet", meta: "Takes a few minutes" },
            { value: "monitor", title: "Watch for changes", description: "Tell me when something moves.", icon: "radar", hue: "cyan" },
            { value: "plan", title: "Plan a launch", description: "Not available right now.", icon: "rocket", hue: "amber", disabled: true },
          ]}
        />
        <p id="k-choice3-label" className="text-sm font-medium text-foreground">Three columns, nothing selected yet</p>
        <ChoiceGrid
          labelledBy="k-choice3-label"
          columns={3}
          value={choice3}
          onChange={setChoice3}
          options={[
            { value: "a", title: "Fast", description: "Smaller model, quick answers.", icon: "zap", hue: "amber" },
            { value: "b", title: "Careful", description: "Bigger model, slower.", icon: "scale", hue: "green" },
            { value: "c", title: "Custom", description: "You choose the settings.", icon: "sliders" },
          ]}
        />
      </Section>

      <Section id="k-seg" title="Segmented control" note="Two to five options with a sliding marker. Arrow keys move the choice.">
        <Row label="Three options">
          <Segmented ariaLabel="Time range" value={seg3} onChange={setSeg3} options={[{ value: "day", label: "Day" }, { value: "week", label: "Week" }, { value: "month", label: "Month" }]} />
        </Row>
        <Row label="Three options, one disabled">
          <Segmented ariaLabel="View" value={seg2} onChange={setSeg2} options={[{ value: "plain", label: "Plain" }, { value: "story", label: "Story" }, { value: "raw", label: "Raw", disabled: true }]} />
        </Row>
      </Section>

      <Section id="k-chips" title="Chips" note="Toggle buttons. Single pick, many picks, or let people add their own (press Enter).">
        <Row label="Single select">
          <ChipGroup ariaLabel="Length" value={single} onChange={setSingle} options={["Short", "Medium", "Long"]} />
        </Row>
        <Row label="Multi select">
          <ChipGroup ariaLabel="Teams" multi value={multi} onChange={setMulti} options={["Sales", "Legal", "Finance", "Support"]} />
        </Row>
        <Row label="With your own chips (up to 3)">
          <ChipGroup ariaLabel="Topics" multi allowCustom maxCustom={3} value={custom} onChange={setCustom} options={["Pricing", "Hiring"]} />
        </Row>
      </Section>

      <Section id="k-fields" title="Form fields" note="Labels, hints and errors are wired to the control for screen readers.">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Mission name" hint="Type fewer than 3 characters to see the error." required error={nameError}>
            <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="Quarterly review" />
          </Field>
          <Field label="Disabled field">
            <TextInput disabled value="You cannot edit this" readOnly />
          </Field>
          <Field label="Model style" hint="A styled native select.">
            <Select value={flavour} onChange={(e) => setFlavour(e.target.value)}>
              <option value="fast">Fast</option>
              <option value="balanced">Balanced</option>
              <option value="careful">Careful</option>
            </Select>
          </Field>
          <Field label="How many agents?">
            <Slider min={1} max={6} value={level} onChange={setLevel} formatValue={(v) => `${v} agent${v === 1 ? "" : "s"}`} />
          </Field>
        </div>
        <Field label="Notes" hint="Grows as you type, up to a limit, then scrolls.">
          <TextArea autoGrow maxHeight={180} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything the agents should know" />
        </Field>
        <Row label="Toggles">
          <Toggle checked={on} onChange={setOn} label="Email me when it finishes" />
          <Toggle checked={off} onChange={setOff} label="Use the saved sample" />
          <Toggle checked={false} onChange={() => {}} label="Disabled switch" disabled />
        </Row>
      </Section>

      <Section id="k-stepper" title="Stepper" note="Wide screens show every step. Under 640 px it becomes one short line.">
        <Stepper steps={["Pick", "Customize", "Run", "Review"]} current={step} />
        <Row label="Move through the steps">
          <Button variant="secondary" size="sm" disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>Back</Button>
          <Button size="sm" iconRight="arrow-right" disabled={step === 3} onClick={() => setStep((s) => Math.min(3, s + 1))}>Next</Button>
        </Row>
      </Section>

      <Section id="k-toast" title="Toasts" note="Bottom right (bottom centre on phones). They close after 5 seconds, wait while you hover or focus them, and have a close button.">
        <Row label="Tones">
          <Button variant="secondary" onClick={() => toast({ title: "Saved", description: "Your changes are stored.", tone: "success" })}>Success</Button>
          <Button variant="secondary" onClick={() => toast({ title: "Could not run", description: "The server did not answer. Try again.", tone: "error" })}>Error</Button>
          <Button variant="secondary" onClick={() => toast({ title: "Heads up", description: "This is a sample message.", tone: "info" })}>Info</Button>
          <Button variant="secondary" onClick={() => toast({ title: "Report ready", tone: "success", action: { label: "Open", href: "/kit" } })}>With a link</Button>
          <Button variant="secondary" onClick={() => toast({ title: "Mission stopped", tone: "info", action: { label: "Undo", onClick: () => toast({ title: "Restored", tone: "success" }) } })}>With an action</Button>
        </Row>
      </Section>

      <Section id="k-drawer" title="Drawer" note="A side sheet on wide screens, a bottom sheet on phones. Focus stays inside, Escape closes it, and focus returns to this button.">
        <Row label="Open it">
          <Button variant="secondary" icon="layers" onClick={() => setDrawer(true)}>Open drawer</Button>
        </Row>
        <Drawer
          open={drawer}
          onClose={() => setDrawer(false)}
          title="Run details"
          description="Sample content to show how the sheet behaves."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDrawer(false)}>Cancel</Button>
              <Button onClick={() => { setDrawer(false); toast({ title: "Applied", tone: "success" }); }}>Apply</Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <Field label="Label"><TextInput placeholder="Anything" /></Field>
            <Field label="Choice"><Select defaultValue="b"><option value="a">First</option><option value="b">Second</option></Select></Field>
            <p className="text-[13px] leading-relaxed text-muted">
              Press <Kbd>Tab</Kbd> to move around. Focus loops inside the sheet. Press <Kbd>Esc</Kbd> to close it.
            </p>
            <SkeletonText lines={4} />
          </div>
        </Drawer>
      </Section>

      <Section id="k-status" title="Status and time" note="Each state has its own shape and colour. Only Running pulses. Not run and Failed never look alike.">
        <Row label="All states">
          {STATUSES.map((s) => (
            <StatusPill key={s} status={s} />
          ))}
        </Row>
        <Row label="Elapsed time (real, counts up once a second)">
          <StatusPill status={runEnd === undefined ? "running" : "done"} />
          <ElapsedTime startedAt={runStart} endedAt={runEnd} className="text-sm text-foreground" />
          <Button variant="secondary" size="sm" icon="square" disabled={runEnd !== undefined} onClick={() => setRunEnd(Date.now())}>Stop</Button>
          <Button variant="ghost" size="sm" icon="refresh" onClick={() => { setRunStart(Date.now()); setRunEnd(undefined); }}>Restart</Button>
        </Row>
        <Row label="Sample of a finished run (65 seconds, made up)">
          <ElapsedTime startedAt={sampleStart} endedAt={sampleStart + 65_000} className="text-sm text-foreground" />
        </Row>
      </Section>

      <Section id="k-result" title="Result actions" note="Copy puts the text on your clipboard. Download saves it as a file.">
        <Row label="Sample text">
          <CopyButton text="Sample result text from the kit page." />
          <DownloadButton text="Sample result text from the kit page." filename="kit-sample.txt" />
          <DownloadButton text={'{"sample": true}'} filename="kit-sample.json" mime="application/json" label="Download JSON" variant="ghost" />
        </Row>
      </Section>

      <Section id="k-skeleton" title="Skeletons" note="Only while a real request is pending. A slow, soft fade, and none at all if you prefer reduced motion.">
        <Row label="Pretend a request is pending">
          <Toggle checked={pending} onChange={setPending} label="Loading" />
        </Row>
        <div aria-busy={pending} className="flex items-start gap-3 rounded-xl border border-hairline bg-surface-0 p-4">
          {pending ? (
            <>
              <Skeleton width={40} height={40} round />
              <div className="flex-1">
                <Skeleton width="40%" height={14} className="mb-3" />
                <SkeletonText lines={3} />
              </div>
            </>
          ) : (
            <>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-hairline bg-white/[0.04] text-muted"><Icon name="user" className="h-5 w-5" /></span>
              <div>
                <p className="text-sm font-medium text-foreground">Sample card</p>
                <p className="mt-1 text-[13px] leading-snug text-muted">This is what replaces the placeholders once the request finishes.</p>
              </div>
            </>
          )}
        </div>
      </Section>

      <Section id="k-kbd" title="Keyboard keys">
        <Row label="Inline hints">
          <span className="text-sm text-muted">Press <Kbd>Enter</Kbd> to add, <Kbd>Esc</Kbd> to close, <Kbd>Shift</Kbd> + <Kbd>Tab</Kbd> to go back.</span>
        </Row>
      </Section>

      <Section id="k-icons" title="New icons" note="Added to the shared icon set. They use the same thin rounded line style as the old ones.">
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
          {NEW_ICONS.map((n) => (
            <li key={n} className="flex flex-col items-center gap-1.5 rounded-lg border border-hairline bg-surface-0 px-2 py-3">
              <Icon name={n} className="h-5 w-5 text-foreground" />
              <span className="max-w-full truncate text-[11px] text-muted">{n}</span>
            </li>
          ))}
        </ul>
      </Section>
    </main>
  );
}
