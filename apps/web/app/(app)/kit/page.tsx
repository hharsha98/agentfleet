"use client";

import { useEffect, useState, type ReactNode } from "react";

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
import {
  EmptyRoom,
  LitButton,
  LitCard,
  LitLink,
  Meter,
  OverflowMenu,
  RecordedTag,
  Ring,
  RoomHeader,
  RoomPreview,
  RoomSection,
  RoomTabPanel,
  RoomTabs,
  Stage,
  Story,
  TourButton,
  orbit,
  useRoomTab,
  waves,
  type StageLink,
  type StageNode,
  type StoryItem,
} from "@/components/room";
import { HUE_CLASS, ROOMS, type RoomId } from "@/lib/rooms";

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


// --- Rooms showcase ---------------------------------------------------------

const ROOM_HUES = ["accent", "blue", "violet", "cyan", "amber", "green", "red"] as const;
type RoomHue = (typeof ROOM_HUES)[number];

function useRoomLight(hue: RoomHue) {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.room = hue;
    return () => {
      delete root.dataset.room;
    };
  }, [hue]);
}

const ARCHITECT_NODES: StageNode[] = (() => {
  const spots = orbit(4, { rx: 33, ry: 31, startDeg: -60 });
  const tools: Array<[string, string, StageNode["icon"], string]> = [
    ["web", "Live web", "globe", "Looks things up on the live web."],
    ["db", "Your data", "database", "Reads the tables you connect."],
    ["code", "Code", "code", "Writes and checks small programs."],
    ["docs", "Documents", "file-text", "Quotes from the files you upload."],
  ];
  return [
    {
      id: "hub",
      label: "System Architect",
      agentSlug: "system-architect",
      x: 50,
      y: 50,
      size: "lg",
      state: "active",
      caption: "System Architect plans the design and picks the right tool for each part.",
    },
    ...tools.map(
      ([id, label, icon, caption], i): StageNode => ({
        id,
        label,
        icon,
        x: spots[i].x,
        y: spots[i].y,
        size: "md",
        state: id === "web" ? "active" : id === "docs" ? "dim" : "idle",
        caption,
      }),
    ),
  ];
})();

const ARCHITECT_LINKS: StageLink[] = [
  { from: "hub", to: "web", state: "active" },
  { from: "hub", to: "db", state: "idle" },
  { from: "hub", to: "code", state: "idle" },
  { from: "hub", to: "docs", state: "idle" },
];

const PLAN_NODES: StageNode[] = (() => {
  const pos = waves([["plan"], ["r1", "r2", "r3"], ["write"], ["check"]], { top: 18, bottom: 78 });
  const mk = (id: string, label: string, slug: string, state: StageNode["state"], caption: string, size: StageNode["size"] = "md"): StageNode => ({
    id,
    label,
    agentSlug: slug,
    x: pos[id].x,
    y: pos[id].y,
    state,
    size,
    caption,
  });
  return [
    mk("plan", "Planner", "orchestrator", "done", "The planner split the goal into three searches."),
    mk("r1", "Deep Research", "deep-research", "done", "Found nine sources and kept the four that agree."),
    mk("r2", "Market Intelligence", "market-intelligence", "active", "Reading price pages right now.", "md"),
    mk("r3", "Patent Scout", "patent-scout", "failed", "Could not open one site. Try again, or skip this search."),
    mk("write", "Creative Writer", "creative-writer", "waiting", "Waiting for you to approve the outline."),
    mk("check", "Fact Checker", "fact-checker", "dim", "Starts after the draft is ready."),
  ];
})();

const PLAN_LINKS: StageLink[] = [
  { from: "plan", to: "r1", state: "done" },
  { from: "plan", to: "r2", state: "done" },
  { from: "plan", to: "r3", state: "done" },
  { from: "r1", to: "write", state: "done" },
  { from: "r2", to: "write", state: "active" },
  { from: "r3", to: "write", state: "idle" },
  { from: "write", to: "check", state: "idle" },
];

const LOOP_NODES: StageNode[] = (() => {
  const spots = orbit(4, { rx: 26, ry: 30, startDeg: -90 });
  const labels: Array<[string, string, StageNode["icon"], StageNode["state"], string]> = [
    ["try", "Try", "play", "done", "The agent tries the task."],
    ["mark", "Get marked", "list-checks", "active", "A second model marks the answer against the rules."],
    ["learn", "Learn", "sparkle", "idle", "The notes from the marks become new instructions."],
    ["again", "Repeat", "refresh", "idle", "Try again with the better instructions."],
  ];
  return labels.map(([id, label, icon, state, caption], i) => ({
    id,
    label,
    icon,
    x: spots[i].x,
    y: spots[i].y,
    size: "md" as const,
    state,
    caption,
  }));
})();

const LOOP_LINKS: StageLink[] = [
  { from: "try", to: "mark", state: "done", bend: 18 },
  { from: "mark", to: "learn", state: "active", bend: 18 },
  { from: "learn", to: "again", state: "idle", bend: 18 },
  { from: "again", to: "try", state: "idle", bend: 18 },
];

const STORY_ITEMS: StoryItem[] = [
  { id: "1", text: "The planner split your goal into three searches.", agentSlug: "orchestrator", tone: "done", at: "4 minutes ago" },
  { id: "2", text: "Deep Research found nine sources and kept the four that agree.", agentSlug: "deep-research", tone: "done", at: "3 minutes ago", detail: "Two of the sources were older than a year, so they were left out." },
  { id: "3", text: "Patent Scout could not open one website.", agentSlug: "patent-scout", tone: "warn", at: "3 minutes ago" },
  { id: "4", text: "Market Intelligence compared prices on four pages.", agentSlug: "market-intelligence", tone: "done", at: "2 minutes ago" },
  { id: "5", text: "Creative Writer drafted the outline.", agentSlug: "creative-writer", tone: "done", at: "2 minutes ago" },
  { id: "6", text: "Fact Checker flagged one number it could not confirm.", agentSlug: "fact-checker", tone: "fail", at: "1 minute ago" },
  { id: "7", text: "Creative Writer is rewriting the second paragraph.", agentSlug: "creative-writer", tone: "live", at: "now" },
];

function RoomsShowcase() {
  const [hue, setHue] = useState<RoomHue>("violet");
  useRoomLight(hue);
  const [selected, setSelected] = useState<string | null>("hub");
  const [tab, setTab] = useRoomTab(["one", "two", "three"], "one", "kit-tab");
  const [pressed, setPressed] = useState(false);

  return (
    <div className={`${HUE_CLASS[hue]} flex flex-col gap-2`}>
      <section aria-labelledby="k-rooms" className="rounded-2xl border border-hairline bg-surface-1/60 p-4 sm:p-5">
        <h2 id="k-rooms" className="text-base font-semibold text-foreground">Rooms</h2>
        <p className="mt-1 max-w-2xl text-[13px] leading-snug text-muted">
          The shared parts every page is built from. Switch the colour to judge all seven lights, here and in the
          background.
        </p>
        <div role="group" aria-label="Room colour" className="mt-4 flex flex-wrap gap-2">
          {ROOM_HUES.map((h) => (
            <LitButton
              key={h}
              hue={h}
              selected={hue === h}
              onClick={() => setHue(h)}
              className="flex h-10 items-center gap-2 px-3 text-sm text-foreground"
            >
              <span aria-hidden className="h-3 w-3 rounded-full" style={{ background: "var(--room)" }} />
              {h === "accent" ? "Home" : h[0].toUpperCase() + h.slice(1)}
            </LitButton>
          ))}
        </div>
      </section>

      <div className="mt-8">
        <RoomHeader
          title="Chain agents together."
          soft="Run the chain in one click."
          lead="This is the header every room has: a serif title, one plain sentence, one main button and a tour. The stage on the right is live."
          actions={<Button iconRight="arrow-right">Open the room</Button>}
          tour={{
            id: "kit-rooms",
            steps: [
              { target: "kit-stage", title: "The stage", body: "A live picture of what this room does. Point at a tile and the line below explains it." },
              { target: "kit-story", title: "The story", body: "The same run told as plain sentences, newest at the bottom." },
              { target: "kit-previews", title: "The pictures", body: "One small picture per room. Hover a card to see it play." },
              { target: "missing-on-purpose", title: "Skipped", body: "This part is not on the page, so the tour skips it." },
            ],
          }}
        >
          <div data-tour="kit-stage">
            <Stage
              nodes={ARCHITECT_NODES.map((n) => ({ ...n, state: selected === n.id && n.id !== "hub" ? "active" : n.state }))}
              links={ARCHITECT_LINKS}
              rings={2}
              selectedId={selected}
              onSelect={setSelected}
              ariaLabel="System Architect and its four tools"
              caption="Point at a tile to see what it does."
              footer={<RecordedTag capturedAt="2026-12-09T10:00:00Z" durationMs={14600} />}
            />
          </div>
        </RoomHeader>
      </div>

      <RoomSection title="Stage as a plan" hint="Left to right in waves. Every state at once: done, working, failed, waiting and not started.">
        <Stage
          nodes={PLAN_NODES}
          links={PLAN_LINKS}
          ariaLabel="A plan in four waves"
          caption="A recorded plan. Point at a tile for its part of the story."
          height="clamp(400px, 38vw, 420px)"
          footer={<RecordedTag kind="sample" />}
        />
      </RoomSection>

      <RoomSection title="Stage as a loop" hint="Four steps that feed each other, with bent links.">
        <Stage
          nodes={LOOP_NODES}
          links={LOOP_LINKS}
          ariaLabel="The improvement loop"
          caption="Try, get marked, learn, repeat."
          height="clamp(320px, 38vw, 380px)"
          tilt={false}
        />
      </RoomSection>

      <RoomSection title="Story" hint="The run as plain sentences. Only the newest line of a live run shimmers.">
        <div data-tour="kit-story" className="room-panel p-5 sm:p-6">
          <Story items={STORY_ITEMS} ariaLabel="What happened in this run" max={5} />
        </div>
      </RoomSection>

      <RoomSection title="Room pictures" hint="One per room. They rest still and play while the card is hovered or focused.">
        <ul data-tour="kit-previews" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {ROOMS.map((r) => (
            <li key={r.id}>
              <LitLink href={r.href} hue={r.hue} className="flex flex-col items-center px-3 pb-3 pt-4 text-center">
                <RoomPreview room={r.id as RoomId} className="h-24 w-full max-w-[170px]" />
                <span className="mt-2 text-sm font-medium text-foreground">{r.label}</span>
                <span className="mt-0.5 text-[13px] leading-snug text-muted">{r.blurb}</span>
              </LitLink>
            </li>
          ))}
        </ul>
      </RoomSection>

      <RoomSection title="Rings, meters and tags">
        <div className="room-panel grid gap-8 p-6 sm:grid-cols-2 lg:grid-cols-4">
          <Ring value={92} label="Exam score" sublabel="23 of 25 questions" />
          <Ring value={null} label="Safety test" sublabel="Not run yet" />
          <div className="flex flex-col justify-center gap-5 sm:col-span-2">
            <Meter value={1240} max={5000} label="Tokens used today" />
            <Meter value={4700} max={5000} label="Close to the limit" hue="amber" />
            <div className="flex flex-wrap gap-2">
              <RecordedTag capturedAt="2026-12-09T10:00:00Z" durationMs={14600} />
              <RecordedTag kind="sample" />
            </div>
          </div>
        </div>
      </RoomSection>

      <RoomSection title="Tabs, lit cards and menus">
        <div className="room-panel p-5 sm:p-6">
          <RoomTabs
            ariaLabel="Example tabs"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "one", label: "Overview", icon: "layers" },
              { id: "two", label: "History", icon: "history", count: 12 },
              { id: "three", label: "Settings", icon: "sliders" },
            ]}
          />
          <RoomTabPanel id="one" active={tab === "one"}>
            <div className="grid gap-3 sm:grid-cols-3">
              <LitCard className="p-4">
                <p className="text-sm font-medium text-foreground">A card that catches the light</p>
                <p className="mt-1 text-[13px] text-muted">Move the pointer over it.</p>
              </LitCard>
              <LitButton selected={pressed} onClick={() => setPressed((v) => !v)} className="p-4">
                <p className="text-sm font-medium text-foreground">A selectable card</p>
                <p className="mt-1 text-[13px] text-muted">{pressed ? "Selected." : "Press to select."}</p>
              </LitButton>
              <LitLink href="/agents" hue="amber" className="p-4">
                <p className="text-sm font-medium text-foreground">A link with its own colour</p>
                <p className="mt-1 text-[13px] text-muted">Opens the Agents room.</p>
              </LitLink>
            </div>
          </RoomTabPanel>
          <RoomTabPanel id="two" active={tab === "two"}>
            <p className="text-sm text-muted">Only the open tab is on the page. The tab is kept in the address.</p>
          </RoomTabPanel>
          <RoomTabPanel id="three" active={tab === "three"}>
            <div className="flex items-center gap-3">
              <p className="text-sm text-muted">Rare actions live behind three dots.</p>
              <OverflowMenu
                label="More actions"
                items={[
                  { label: "Copy link", icon: "link", hint: "Share this view", onSelect: () => {} },
                  { label: "Open the Agents room", icon: "bot", href: "/agents" },
                  { label: "Delete this run", icon: "trash", tone: "danger", hint: "This cannot be undone", onSelect: () => {} },
                ]}
              />
            </div>
          </RoomTabPanel>
        </div>
      </RoomSection>

      <RoomSection title="Empty room" hint="A picture, one sentence and one action. Never a blank box.">
        <div className="grid gap-4 sm:grid-cols-2">
          <EmptyRoom picture="missions" title="No missions yet" body="Give the fleet a goal and the plan shows up here." action={<Button iconRight="arrow-right">Start a mission</Button>} />
          <EmptyRoom icon="file-text" title="Nothing to read yet" body="Upload a file and your agents can quote from it." action={<Button variant="secondary" icon="upload">Add a file</Button>} />
        </div>
      </RoomSection>

      <div className="mt-6 flex items-center gap-3">
        <TourButton
          id="kit-rooms-2"
          steps={[{ target: "kit-stage", title: "A second tour button", body: "Each tour remembers on its own whether you have seen it." }]}
        />
        <span className="text-[13px] text-muted">The small dot on a tour button shows only the first time.</span>
      </div>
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

      <RoomsShowcase />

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
