"use client";

// The picture side of the Blueprint table: the blocks and their links, and under
// them one panel that always says what is going on. Two things to play with:
// send one request through the system, or break a part and see who notices.

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { Button } from "@/components/kit";
import { Icon, type IconName } from "@/components/landing/icons";
import { Stage, type StageLink, type StageNode, type StageState } from "@/components/room/stage";

import {
  LAYERS,
  autoLinks,
  blockById,
  blockPositions,
  copiesFor,
  formatUsers,
  readCopiesFor,
  type BlockId,
  type Hint,
} from "./blocks";
import { breakPart, requestStory, type Outage } from "./simulate";

const STEP_MS = 1300;

const TONE: Record<Outage["tone"], { dot: string; word: string }> = {
  bad: { dot: "bg-hue-red", word: "People cannot go on" },
  slow: { dot: "bg-hue-amber", word: "It still works, but worse" },
  fine: { dot: "bg-hue-green", word: "Hardly anyone notices" },
};

function Panel({
  icon,
  dot,
  kicker,
  title,
  children,
  actions,
  progress,
}: {
  icon?: IconName;
  dot?: string;
  kicker?: string;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  /** 0 to 1 while a request is on its way. */
  progress?: number;
}) {
  return (
    <div className="relative min-h-[8.5rem] overflow-hidden rounded-2xl border border-hairline bg-[#101016] p-4 sm:min-h-[6.25rem]">
      {progress === undefined ? null : (
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-0.5 origin-left bg-[var(--room)] transition-transform duration-500 motion-reduce:transition-none"
          style={{ transform: `scaleX(${progress})` }}
        />
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
          {icon ? (
            <span className="stage-tile mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg">
              <span className="room-ink h-[18px] w-[18px]">
                <Icon name={icon} className="block h-full w-full" />
              </span>
            </span>
          ) : null}
          <div className="min-w-0">
            {kicker ? (
              <p className="mb-0.5 flex items-center gap-2 text-[13px] text-muted">
                {dot ? <span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} /> : null}
                {kicker}
              </p>
            ) : null}
            <p className="text-[15px] font-medium leading-snug text-foreground">{title}</p>
            <div className="mt-1 space-y-1 text-sm leading-relaxed text-muted">{children}</div>
          </div>
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

export function BlueprintPicture({
  selection,
  users,
  hints,
  height,
  small = false,
  main,
  onRemove,
  onClear,
  onExample,
}: {
  selection: BlockId[];
  users: number;
  hints: Hint[];
  height: string;
  /** Smaller tiles for a low picture. */
  small?: boolean;
  /** The desk's main button. When given, the picture gets a toolbar on top that holds it. */
  main?: ReactNode;
  onRemove: (id: BlockId) => void;
  onClear: () => void;
  onExample: () => void;
}) {
  const [picked, setPicked] = useState<BlockId | null>(null);
  const [brokenId, setBrokenId] = useState<BlockId | null>(null);
  // The table a request was sent through. Another table means another way, so it stops.
  const [trip, setTrip] = useState<{ table: string; at: number } | null>(null);

  const table = selection.join(",");
  // A part stays broken while the table changes around it: more people mean more copies.
  const broken = brokenId && selection.includes(brokenId) ? brokenId : null;
  const selected = !broken && picked && selection.includes(picked) ? picked : null;
  const story = useMemo(() => requestStory(selection), [selection]);
  const at = trip && trip.table === table ? trip.at : null;
  const onTheWay = at !== null && at < story.length;

  useEffect(() => {
    if (!onTheWay) return;
    const t = window.setTimeout(() => setTrip((cur) => (cur ? { ...cur, at: cur.at + 1 } : cur)), STEP_MS);
    return () => window.clearTimeout(t);
  }, [onTheWay, at]);

  const copies = copiesFor(users);
  const readCopies = readCopiesFor(users);
  const outage = useMemo(() => (broken ? breakPart(selection, broken, users) : null), [selection, broken, users]);

  function send() {
    setPicked(null);
    setBrokenId(null);
    setTrip({ table, at: 0 });
  }

  const sendButton =
    story.length > 1 ? (
      <Button size={main ? "md" : "sm"} variant="secondary" icon="play" onClick={send}>
        Send a request through
      </Button>
    ) : undefined;

  function press(id: BlockId) {
    setTrip(null);
    setBrokenId(null);
    setPicked((cur) => (cur === id && !broken ? null : id));
  }

  const nodes = useMemo<StageNode[]>(() => {
    const spots = blockPositions(selection);
    const stateOf = (id: BlockId): StageState => {
      if (onTheWay && at !== null) return story[at].id === id ? "active" : "idle";
      if (broken === id) return "failed";
      return outage?.lost.includes(id) ? "dim" : "idle";
    };
    return selection.flatMap((id) => {
      const block = blockById(id);
      const spot = spots[id];
      if (!block || !spot) return [];
      const badge = id === "backend" && copies > 1 ? `x${copies}` : id === "db" && readCopies > 0 ? `+${readCopies}` : undefined;
      return [
        {
          id,
          label: block.label,
          icon: block.icon,
          hue: block.hue,
          x: spot.x,
          y: spot.y,
          size: small ? ("sm" as const) : ("md" as const),
          badge,
          caption: block.purpose,
          state: stateOf(id),
        },
      ];
    });
  }, [selection, small, copies, readCopies, onTheWay, at, story, broken, outage]);

  const links = useMemo<StageLink[]>(() => {
    const walked = at === null ? [] : story.slice(0, at + 1);
    return autoLinks(selection).map((l) => {
      const i = walked.findIndex((s) => s.from === l.from && s.id === l.to);
      const touches = selected !== null && (l.from === selected || l.to === selected);
      return { from: l.from, to: l.to, state: i !== -1 && i === at ? "active" : i !== -1 || touches ? "done" : "idle" };
    });
  }, [selection, selected, story, at]);

  function panel() {
    if (onTheWay && at !== null) {
      const step = story[at];
      const block = blockById(step.id);
      return (
        <Panel
          icon={block?.icon}
          kicker={`Step ${at + 1} of ${story.length}`}
          title={block?.label ?? ""}
          progress={(at + 1) / story.length}
          actions={
            main ? undefined : (
              <Button size="sm" variant="secondary" icon="square" onClick={() => setTrip(null)}>
                Stop
              </Button>
            )
          }
        >
          <p>{step.text}</p>
        </Panel>
      );
    }
    if (at !== null && story.length > 0) {
      return (
        <Panel
          icon="check"
          title="There and back in a moment."
          actions={
            <>
              {main ? null : (
                <Button size="sm" variant="secondary" icon="play" onClick={send}>
                  Send another
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={() => setTrip(null)}>
                Close
              </Button>
            </>
          }
        >
          <p>
            One press of a button touched {story.length} of your {selection.length} blocks. Now break one of them: tap it on the
            picture.
          </p>
        </Panel>
      );
    }
    if (broken && outage) {
      const block = blockById(broken);
      return (
        <Panel
          icon={block?.icon}
          dot={TONE[outage.tone].dot}
          kicker={TONE[outage.tone].word}
          title={`If the ${block?.label} breaks`}
          actions={
            <Button size="sm" variant="secondary" icon="refresh" onClick={() => setBrokenId(null)}>
              Repair it
            </Button>
          }
        >
          <p>{outage.text}</p>
          {outage.lost.length > 0 ? <p>Out of reach now: {outage.lost.map((id) => blockById(id)?.label).join(", ")}.</p> : null}
        </Panel>
      );
    }
    if (selected) {
      const block = blockById(selected);
      return (
        <Panel
          icon={block?.icon}
          title={block?.label ?? ""}
          actions={
            <>
              <Button
                size="sm"
                variant="secondary"
                icon="zap"
                onClick={() => {
                  setBrokenId(selected);
                }}
              >
                What if it breaks?
              </Button>
              <Button size="sm" variant="ghost" icon="trash" onClick={() => onRemove(selected)}>
                Remove
              </Button>
            </>
          }
        >
          <p>{block?.purpose}</p>
          {selected === "backend" && copies > 1 ? (
            <p>
              For {formatUsers(users)} people, plan about {copies} copies of it.
            </p>
          ) : null}
          {selected === "db" && readCopies > 0 ? <p>At this size, add {readCopies} read-only copies.</p> : null}
        </Panel>
      );
    }
    return (
      <Panel
        icon="info"
        kicker={hints.length > 0 ? "Rules of thumb, not AI" : undefined}
        title={hints.length > 0 ? "Good to know" : "Try your system before anyone builds it"}
        actions={main ? undefined : sendButton}
      >
        {hints.length > 0 ? (
          hints.map((h) => <p key={h.id}>{h.text}</p>)
        ) : (
          <p>
            {selection.length === 0
              ? "Pick a few blocks first. They connect by themselves."
              : "Send a request through it, or tap a block and break it."}
          </p>
        )}
        {hints.length > 0 && main ? <p className="text-foreground">Tap a block to look closer, or to break it.</p> : null}
      </Panel>
    );
  }

  return (
    <div className="space-y-3" data-tour="blueprint">
      {main ? (
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p className="font-display text-[26px] leading-none text-foreground">Your blueprint</p>
          <div className="flex items-center gap-2">
            {onTheWay ? (
              <Button variant="secondary" icon="square" onClick={() => setTrip(null)}>
                Stop
              </Button>
            ) : (
              sendButton
            )}
            {main}
          </div>
        </div>
      ) : null}
      <Stage
        ariaLabel="Your system, as blocks and links"
        nodes={nodes}
        links={links}
        selectedId={selected}
        onSelect={(id) => press(id as BlockId)}
        height={height}
        tilt={false}
        caption={
          selection.length === 0
            ? "Nothing here yet. Pick a block, or start with an example."
            : `${selection.length} blocks, ${links.length} links. Tap a block to look closer.`
        }
        footer={
          selection.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setPicked(null);
                setBrokenId(null);
                setTrip(null);
                onClear();
              }}
              className="kit-t kit-focus min-h-9 rounded-lg px-2.5 text-[13px] text-muted hover:text-foreground"
            >
              Clear all
            </button>
          ) : undefined
        }
      >
        {LAYERS.map((layer) => (
          <span
            key={layer.id}
            aria-hidden
            className="pointer-events-none absolute left-3 text-[12px] font-medium text-white/45"
            style={{ top: `calc(${layer.y}% - ${small ? 32 : 40}px)` }}
          >
            {layer.label}
          </span>
        ))}
        {selection.length === 0 ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
            <p className="font-display text-3xl text-foreground">An empty table.</p>
            <p className="max-w-xs text-sm text-muted">Start from a ready idea and change it, or pick blocks one by one.</p>
            <Button size="sm" variant="secondary" icon="sparkle" onClick={onExample}>
              Start with an example
            </Button>
          </div>
        ) : null}
      </Stage>
      <div aria-live="polite">{panel()}</div>
    </div>
  );
}
