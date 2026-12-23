"use client";

// A Mermaid flowchart drawn as a real, touchable diagram. The text is parsed
// and laid out by our own code (parse-mermaid, layout-diagram); React Flow only
// provides the pan, zoom and drag. Nothing is invented: every box and link is
// in the source text.

import "@xyflow/react/dist/style.css";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import {
  Background,
  BackgroundVariant,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeChange,
  type NodeProps,
} from "@xyflow/react";

import { Icon, type IconName } from "@/components/landing/icons";
import { Button, CopyButton, IconButton } from "@/components/kit";

import { HUE_HEX, lookFor, type Tone } from "./diagram-icons";
import { LANE_GAP, curveBetween, shiftAlongSide, type Side } from "./edge-geometry";
import { downloadPng, downloadSvg } from "./export-svg";
import { edgeLabels, labelWidth, type PlacedLabel } from "./label-place";
import { layoutAll, MIN_READABLE, pickDense } from "./choose-direction";
import { flowWaves, groupBoxes, type Layout } from "./layout-diagram";
import { parseMermaid, type EdgeStyle, type ParsedDiagram, type Shape } from "./parse-mermaid";
import styles from "./diagram.module.css";

type NodeState = "idle" | "active" | "dim";
type EdgeState = "idle" | "lit" | "hot" | "dim";

type NodeData = {
  lines: string[];
  shape: Shape;
  icon: IconName;
  tone: Tone;
  w: number;
  h: number;
  state: NodeState;
  selected: boolean;
  index: number;
};
type GroupData = { label: string; depth: number; dim: boolean };
type EdgeData = {
  sourceSide: Side;
  targetSide: Side;
  lane: number;
  label?: string;
  /** Where the label really sits (moved off other labels and boxes) and the text drawn there. */
  place?: PlacedLabel;
  style: EdgeStyle;
  arrow: boolean;
  state: EdgeState;
};

type FlowNode = Node<NodeData, "dnode">;
type FlowGroup = Node<GroupData, "dgroup">;
type FlowEdge = Edge<EdgeData, "dedge">;

const SIDES: Side[] = ["top", "bottom", "left", "right"];
const POSITION: Record<Side, Position> = {
  top: Position.Top,
  bottom: Position.Bottom,
  left: Position.Left,
  right: Position.Right,
};

const STROKE: Record<EdgeState, string> = {
  idle: "rgb(255 255 255 / 0.4)",
  lit: "color-mix(in oklab, var(--room, #5b8def) 70%, white)",
  hot: "color-mix(in oklab, var(--room, #5b8def) 55%, white)",
  dim: "rgb(255 255 255 / 0.4)",
};

const hiddenHandle = "!pointer-events-none !h-px !w-px !min-h-0 !min-w-0 !border-0 !bg-transparent !opacity-0";

// -- Parts drawn by React Flow ------------------------------------------------

function nodeRadius(shape: Shape, h: number): string {
  switch (shape) {
    case "stadium":
      return `${h / 2}px`;
    case "circle":
      return "50%";
    case "round":
      return "20px";
    case "hexagon":
      return "24px";
    case "flag":
      return "6px 16px 16px 6px";
    case "subroutine":
      return "8px";
    case "cylinder":
      return "16px";
    default:
      return "14px";
  }
}

function DiagramNodeView({ data }: NodeProps<FlowNode>) {
  const { lines, shape, icon, tone, w, h, state, selected, index } = data;
  const nodeColour = tone === "grey" ? HUE_HEX.grey : `var(--hue-${tone})`;
  const vars = { "--node": nodeColour } as CSSProperties;
  const iconTone = { color: "color-mix(in oklab, var(--node) 55%, white)" } as CSSProperties;
  const label = (
    <span className="min-w-0 flex-1 text-left text-[15px] font-medium leading-[19px] text-foreground">
      {lines.map((l, i) => (
        <span key={i} className="block">
          {l}
        </span>
      ))}
    </span>
  );
  return (
    <div
      className={`stage-node ${styles.nodeIn}`}
      data-selected={selected ? "true" : undefined}
      style={{
        ...vars,
        width: w,
        height: h,
        opacity: state === "dim" ? 0.28 : 1,
        transition: "opacity 200ms var(--ease-out)",
        animationDelay: `${Math.min(index * 30, 300)}ms`,
      }}
    >
      {SIDES.map((side) => (
        <Fragment key={side}>
          <Handle id={`s-${side}`} type="source" position={POSITION[side]} isConnectable={false} className={hiddenHandle} />
          <Handle id={`t-${side}`} type="target" position={POSITION[side]} isConnectable={false} className={hiddenHandle} />
        </Fragment>
      ))}
      {shape === "diamond" ? (
        <div className="relative h-full w-full">
          <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${w} ${h}`} aria-hidden>
            <polygon
              points={`${w / 2},2 ${w - 2},${h / 2} ${w / 2},${h - 2} 2,${h / 2}`}
              fill="color-mix(in oklab, var(--node) 16%, #13131a)"
              stroke="color-mix(in oklab, var(--node) 70%, transparent)"
              strokeWidth={state === "active" || selected ? 2.25 : 1.25}
              strokeLinejoin="round"
            />
          </svg>
          <div className="relative flex h-full items-center justify-center px-9 text-center">
            <span className="text-[15px] font-medium leading-[19px] text-foreground">
              {lines.map((l, i) => (
                <span key={i} className="block">
                  {l}
                </span>
              ))}
            </span>
          </div>
        </div>
      ) : (
        <div
          className="stage-tile relative flex h-full w-full items-center gap-2.5 px-3.5"
          data-state={state === "active" ? "active" : undefined}
          style={{ ...vars, borderRadius: nodeRadius(shape, h), justifyContent: shape === "circle" ? "center" : undefined }}
        >
          {shape === "cylinder" ? <span aria-hidden className={styles.cylinderTop} /> : null}
          {shape === "subroutine" ? (
            <>
              <span aria-hidden className="absolute inset-y-0 left-2.5 w-px bg-white/20" />
              <span aria-hidden className="absolute inset-y-0 right-2.5 w-px bg-white/20" />
            </>
          ) : null}
          {shape === "circle" ? null : (
            <span className="h-[22px] w-[22px] shrink-0" style={iconTone}>
              <Icon name={icon} className="block h-full w-full" />
            </span>
          )}
          {shape === "circle" ? <span className="text-center">{label}</span> : label}
        </div>
      )}
    </div>
  );
}

function DiagramGroupView({ data }: NodeProps<FlowGroup>) {
  return (
    <div
      className="h-full w-full rounded-[20px] border border-dashed border-white/20 bg-white/[0.03]"
      style={{ opacity: data.dim ? 0.35 : 1, transition: "opacity 200ms var(--ease-out)" }}
    >
      <span className="absolute left-4 top-2.5 max-w-[85%] truncate text-[14px] font-medium text-muted">{data.label}</span>
    </div>
  );
}

function DiagramEdgeView({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<FlowEdge>) {
  if (!data) return null;
  const shift = data.lane * LANE_GAP;
  const curve = curveBetween(
    shiftAlongSide({ x: sourceX, y: sourceY }, data.sourceSide, shift),
    data.sourceSide,
    shiftAlongSide({ x: targetX, y: targetY }, data.targetSide, shift),
    data.targetSide,
  );
  const lit = data.state === "lit" || data.state === "hot";
  const width = data.style === "thick" ? 3 : lit ? 2.25 : 1.6;
  const dash = data.style === "dotted" ? "6 5" : undefined;
  const place = data.label ? data.place : undefined;
  const mid = place ? { x: place.x, y: place.y } : curve.mid;
  const shownText = place ? place.text : (data.label ?? "");
  const textWidth = shownText ? labelWidth(shownText) : 0;
  return (
    <g style={{ opacity: data.state === "dim" ? 0.14 : 1, transition: "opacity 200ms var(--ease-out)" }}>
      <path
        id={id}
        d={curve.d}
        className={`${styles.edge} ${data.state === "hot" ? styles.edgeHot : ""}`}
        stroke={STROKE[data.state]}
        strokeWidth={width}
        strokeDasharray={data.state === "hot" ? undefined : dash}
        strokeLinecap="round"
        markerEnd={data.arrow ? `url(#${lit ? "dg-arrow-lit" : "dg-arrow"})` : undefined}
      />
      {data.label ? (
        <g transform={`translate(${mid.x} ${mid.y})`}>
          {place?.cut ? <title>{place.full}</title> : null}
          <rect x={-textWidth / 2} y={-13} width={textWidth} height={26} rx={6} fill="#0c0c12" fillOpacity={0.92} />
          <text y={5} textAnchor="middle" fontSize={14} fill="#d4d4d8">
            {shownText}
          </text>
        </g>
      ) : null}
    </g>
  );
}

const NODE_TYPES = { dnode: DiagramNodeView, dgroup: DiagramGroupView };
const EDGE_TYPES = { dedge: DiagramEdgeView };

// -- Small hooks -----------------------------------------------------------------

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", notify);
      return () => mq.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// -- The board -------------------------------------------------------------------

export type MermaidDiagramProps = {
  source: string;
  /** Sends a follow-up question about one part of the design. */
  onAsk?: (text: string) => void;
};

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();

function Board({
  diagram,
  source,
  onAsk,
}: MermaidDiagramProps & { diagram: ParsedDiagram }) {
  const flow = useReactFlow();
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [playStep, setPlayStep] = useState<number | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [moveMode, setMoveMode] = useState(false);
  const [cut, setCut] = useState(false);
  const [cutLeft, setCutLeft] = useState(false);
  const [note, setNote] = useState("");
  const openerRef = useRef<HTMLElement | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const coarse = useMedia("(pointer: coarse)");
  const calm = useMedia("(prefers-reduced-motion: reduce)");
  const waves = useMemo(() => flowWaves(diagram), [diagram]);

  const interactive = !coarse || moveMode || fullscreen;

  // A tall diagram in a narrow box gets more height, so it does not shrink to dust.
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Both directions are laid out; the one that shows bigger in this width wins.
  const all = useMemo(() => layoutAll(diagram), [diagram]);
  const maxHeight = fullscreen ? 900 : coarse ? 720 : 620;
  const layout: Layout = useMemo(
    () => (boxWidth > 0 ? pickDense(all, boxWidth - 24, maxHeight, diagram.direction).layout : all[0][diagram.direction === "LR" || diagram.direction === "RL" ? "LR" : "TB"]),
    [all, boxWidth, maxHeight, diagram.direction],
  );
  // The frame grows with the drawing: wide enough to show it at a readable size.
  const showScale = Math.min(1.2, Math.max(MIN_READABLE, (boxWidth - 24) / Math.max(layout.width, 1)));
  // A drawing only a little too tall for that gets a taller frame instead of losing its last row.
  const readable = layout.height * MIN_READABLE + 24;
  const stretch = !fullscreen && readable > maxHeight && readable <= maxHeight * (coarse ? 1.12 : 1.3);
  const boxHeight = Math.round(stretch ? readable : Math.min(maxHeight, Math.max(320, layout.height * showScale + 24)));

  // First view: as big as fits, but never so small that text drops below 12 px.
  // A drawing larger than the frame opens where its flow starts, not in an empty corner.
  const fitStart = useCallback(
    (duration = 0) => {
      const el = boxRef.current;
      if (!el) return;
      const bw = el.clientWidth;
      const bh = el.clientHeight;
      if (bw === 0 || bh === 0) return;
      const fitZoom = Math.min(bw / layout.width, bh / layout.height);
      // Full screen is where "see all of it" happens, so it may go below the readable size.
      const zoom = Math.min(1.4, Math.max(fitZoom, fullscreen ? 0.4 : MIN_READABLE));
      const start = layout.nodes.find((n) => n.id === waves.nodeIds[0]?.[0]);
      const place = (box: number, size: number, middle: number) =>
        size <= box ? (box - size) / 2 : Math.min(12, Math.max(box - size - 12, box / 2 - middle));
      const x = place(bw, layout.width * zoom, start ? (start.x + start.w / 2) * zoom : 0);
      const y = place(bh, layout.height * zoom, start ? (start.y + start.h / 2) * zoom : 0);
      setCut(layout.width * zoom > bw + 2 || layout.height * zoom > bh + 2);
      setCutLeft(x < 0);
      flow.setViewport({ x, y, zoom }, { duration });
    },
    [flow, layout, waves, fullscreen],
  );

  // Positions: the layout's, unless the visitor moved a part.
  const placed = useMemo(
    () =>
      layout.nodes.map((n) => ({
        ...n,
        x: positions[n.id]?.x ?? n.x,
        y: positions[n.id]?.y ?? n.y,
      })),
    [layout.nodes, positions],
  );

  // What is lit, and what is dimmed.
  const view = useMemo(() => {
    const nodeActive = new Set<string>();
    const edgeState = new Map<string, EdgeState>();
    let focusing = false;
    if (playStep !== null) {
      focusing = true;
      const last = waves.edgeIds.length;
      const step = calm ? last : playStep;
      waves.nodeIds.slice(0, step + 1).forEach((ids) => ids.forEach((id) => nodeActive.add(id)));
      waves.edgeIds.slice(0, step).forEach((ids, i) => {
        const hot = !calm && i === step - 1 && step <= last;
        ids.forEach((id) => edgeState.set(id, hot ? "hot" : "lit"));
      });
    } else if (selectedId) {
      focusing = true;
      nodeActive.add(selectedId);
      for (const e of layout.edges) {
        if (e.from === selectedId || e.to === selectedId) {
          edgeState.set(e.id, "lit");
          nodeActive.add(e.from);
          nodeActive.add(e.to);
        }
      }
    }
    return { nodeActive, edgeState, focusing };
  }, [playStep, selectedId, waves, calm, layout.edges]);

  const nodes = useMemo<(FlowNode | FlowGroup)[]>(() => {
    const boxes = groupBoxes(diagram.groups, placed, layout.groupPad);
    const groupNodes: FlowGroup[] = layout.groups.flatMap((g) => {
      const b = boxes.get(g.id);
      if (!b) return [];
      const members = placed.filter((n) => n.group === g.id);
      const dim = view.focusing && !members.some((m) => view.nodeActive.has(m.id));
      return [
        {
          id: `group:${g.id}`,
          type: "dgroup" as const,
          position: { x: b.x, y: b.y },
          style: { width: b.w, height: b.h },
          data: { label: g.label, depth: g.depth, dim },
          zIndex: -1 - (5 - Math.min(g.depth, 5)),
          selectable: false,
          draggable: false,
          focusable: false,
          connectable: false,
        },
      ];
    });
    const items: FlowNode[] = placed.map((n, index) => {
      const look = lookFor(n.label, n.shape);
      const active = view.nodeActive.has(n.id);
      const state: NodeState = !view.focusing ? "idle" : active ? "active" : "dim";
      return {
        id: n.id,
        type: "dnode" as const,
        position: { x: n.x, y: n.y },
        ariaLabel: oneLine(n.label),
        data: {
          lines: n.lines,
          shape: n.shape,
          icon: look.icon,
          tone: look.tone,
          w: n.w,
          h: n.h,
          state,
          selected: selectedId === n.id,
          index,
        },
        selected: selectedId === n.id,
        draggable: interactive,
        connectable: false,
        width: n.w,
        height: n.h,
      };
    });
    return [...groupNodes, ...items];
  }, [diagram.groups, placed, layout.groups, layout.groupPad, view, selectedId, interactive]);

  const labelPlaces = useMemo(() => edgeLabels(layout.edges, placed), [layout.edges, placed]);

  const edges = useMemo<FlowEdge[]>(
    () =>
      layout.edges.map((e) => {
        const lit = view.edgeState.get(e.id);
        const state: EdgeState = lit ?? (view.focusing ? "dim" : "idle");
        return {
          id: e.id,
          type: "dedge" as const,
          source: e.from,
          target: e.to,
          sourceHandle: `s-${e.sourceSide}`,
          targetHandle: `t-${e.targetSide}`,
          focusable: false,
          selectable: false,
          data: {
            sourceSide: e.sourceSide,
            targetSide: e.targetSide,
            lane: e.lane,
            label: e.label,
            place: labelPlaces.get(e.id),
            style: e.style,
            arrow: e.arrow,
            state,
          },
        };
      }),
    [layout.edges, view, labelPlaces],
  );

  const onNodesChange = useCallback((changes: NodeChange<FlowNode | FlowGroup>[]) => {
    for (const c of changes) {
      if (c.type === "position" && c.position && !c.id.startsWith("group:")) {
        const { x, y } = c.position;
        setPositions((p) => ({ ...p, [c.id]: { x, y } }));
      } else if (c.type === "select" && !c.id.startsWith("group:")) {
        if (c.selected) {
          setSelectedId(c.id);
          setPlayStep(null);
        } else setSelectedId((cur) => (cur === c.id ? null : cur));
      }
    }
  }, []);

  // Play the flow: one wave of links every 0.7 seconds, then rest.
  useEffect(() => {
    if (playStep === null || calm) return;
    const last = waves.edgeIds.length;
    const t = window.setTimeout(
      () => setPlayStep((s) => (s === null || s >= last ? null : s + 1)),
      playStep >= last ? 1200 : 720,
    );
    return () => window.clearTimeout(t);
  }, [playStep, waves, calm]);

  // A drawing that is cut off follows the flow: the view glides to the part being reached.
  useEffect(() => {
    if (playStep === null || calm || !cut) return;
    const ids = new Set(waves.nodeIds[Math.min(playStep, waves.nodeIds.length - 1)] ?? []);
    const hit = layout.nodes.filter((n) => ids.has(n.id));
    if (hit.length === 0) return;
    const cx = hit.reduce((a, n) => a + n.x + n.w / 2, 0) / hit.length;
    const cy = hit.reduce((a, n) => a + n.y + n.h / 2, 0) / hit.length;
    flow.setCenter(cx, cy, { zoom: flow.getZoom(), duration: 500 });
  }, [playStep, calm, cut, waves, layout.nodes, flow]);

  // The sentence under the buttons: which links are being used right now.
  const playCaption = useMemo(() => {
    if (playStep === null) return "";
    const last = waves.edgeIds.length;
    const step = calm ? last : Math.min(Math.max(playStep, 1), last);
    const names = new Map(layout.nodes.map((n) => [n.id, oneLine(n.label)]));
    const edges = new Map(layout.edges.map((e) => [e.id, e]));
    const parts = (calm ? waves.edgeIds.flat() : waves.edgeIds[step - 1] ?? [])
      .map((id) => edges.get(id))
      .filter((e): e is NonNullable<typeof e> => Boolean(e))
      .map((e) => `${names.get(e.from) ?? e.from} to ${names.get(e.to) ?? e.to}`);
    const shown = parts.length > 3 ? [...parts.slice(0, 3), `and ${parts.length - 3} more`] : parts;
    return calm ? `Every link of the flow is shown. ${shown.join(", ")}` : `Step ${step} of ${last}: ${shown.join(", ")}`;
  }, [playStep, waves, calm, layout.nodes, layout.edges]);

  // Fullscreen: Escape closes, the page behind stops scrolling, focus goes back.
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      openerRef.current?.focus();
    };
  }, [fullscreen]);

  useEffect(() => {
    if (boxWidth === 0) return;
    const t = window.setTimeout(() => fitStart(0), 30);
    return () => window.clearTimeout(t);
    // Only when the frame is first measured or changes mode, not on every resize pixel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullscreen, boxWidth > 0, boxHeight, fitStart]);

  const selected = selectedId ? layout.nodes.find((n) => n.id === selectedId) : undefined;
  const ask = (text: string) => {
    onAsk?.(text);
    if (fullscreen) setFullscreen(false);
  };

  const saveSvg = () => {
    downloadSvg(layout);
    setNote("Picture saved as SVG.");
  };
  const savePng = async () => {
    const ok = await downloadPng(layout);
    setNote(ok ? "Picture saved as PNG." : "This browser could not make a PNG. Try the SVG picture.");
  };

  const hint = coarse
    ? moveMode
      ? "Drag to move, pinch to zoom."
      : "Tap a part to see its links."
    : "Click a part to see its links. Drag a part to move it. Use the buttons to zoom.";

  return (
    <div
      className={
        fullscreen
          ? "fixed inset-0 z-[60] flex flex-col gap-3 bg-[#0a0a10] p-3 sm:p-5"
          : "space-y-3"
      }
    >
      <svg width={0} height={0} aria-hidden className="absolute">
        <defs>
          <marker id="dg-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="rgb(255 255 255 / 0.5)" />
          </marker>
          <marker id="dg-arrow-lit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#c9d6ff" />
          </marker>
        </defs>
      </svg>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon={playStep === null ? "play" : "square"}
          onClick={() => {
            setSelectedId(null);
            setPlayStep((s) => (s === null ? 1 : null));
          }}
          disabled={waves.edgeIds.length === 0}
        >
          {playStep === null ? "Play the flow" : "Stop"}
        </Button>
        <span className="flex-1" />
        {(cut || coarse) && !fullscreen ? (
          <Button
            variant="secondary"
            size="sm"
            icon="maximize"
            onClick={(e) => {
              openerRef.current = e.currentTarget;
              setFullscreen(true);
            }}
          >
            See all of it
          </Button>
        ) : null}
        {/* On a phone the page keeps two clear buttons; zooming lives in the full view. */}
        {coarse && !fullscreen ? null : (
          <>
            <IconButton aria-label="Zoom in" icon="plus" variant="ghost" size="sm" onClick={() => flow.zoomIn({ duration: 180 })} />
            <IconButton aria-label="Zoom out" icon="minus" variant="ghost" size="sm" onClick={() => flow.zoomOut({ duration: 180 })} />
            <IconButton
              aria-label="Fit the whole diagram"
              icon="target"
              variant="ghost"
              size="sm"
              onClick={() => fitStart(240)}
            />
            <IconButton
              aria-label={fullscreen ? "Close full screen" : "Open full screen"}
              icon={fullscreen ? "minimize" : "maximize"}
              variant="ghost"
              size="sm"
              onClick={(e) => {
                openerRef.current = e.currentTarget;
                setFullscreen((v) => !v);
              }}
            />
          </>
        )}
      </div>

      {playStep !== null ? (
        <p role="status" className="mb-2 min-h-10 text-[13px] text-foreground">
          {playCaption}
        </p>
      ) : null}

      <div
        ref={boxRef}
        className={`relative overflow-hidden rounded-2xl border border-hairline ${
          fullscreen ? "min-h-0 flex-1" : ""
        } ${interactive ? "" : styles.pageScroll}`}
        style={{
          height: fullscreen ? undefined : boxHeight,
          background:
            "radial-gradient(70% 80% at 50% 40%, color-mix(in oklab, var(--room, #5b8def) 14%, transparent), transparent 75%), linear-gradient(180deg, #111117, #0c0c12)",
        }}
      >
        <ReactFlow<FlowNode | FlowGroup, FlowEdge>
          className={styles.board}
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={onNodesChange}
          onPaneClick={() => {
            setSelectedId(null);
          }}
          minZoom={0.15}
          maxZoom={1.8}
          nodesConnectable={false}
          edgesFocusable={false}
          nodesDraggable={interactive}
          panOnDrag={interactive}
          zoomOnScroll={false}
          zoomOnPinch={interactive}
          zoomOnDoubleClick={false}
          panOnScroll={false}
          preventScrolling={false}
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          proOptions={{ hideAttribution: false }}
          aria-label="Diagram. Use Tab to move between the parts."
        >
          <Background variant={BackgroundVariant.Dots} gap={26} size={1} color="rgb(255 255 255 / 0.07)" />
        </ReactFlow>
        {cut && !fullscreen ? (
          <>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-y-0 right-0 z-[5] w-14"
              style={{ background: "linear-gradient(90deg, transparent, #0c0c12 90%)" }}
            />
            {cutLeft ? (
              <div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 left-0 z-[5] w-10"
                style={{ background: "linear-gradient(270deg, transparent, #0c0c12 90%)" }}
              />
            ) : null}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-12"
              style={{ background: "linear-gradient(180deg, transparent, #0c0c12 90%)" }}
            />
          </>
        ) : null}
      </div>

      <div className="flex min-h-9 items-center justify-between gap-3">
        <p className="text-[13px] text-muted">{hint}</p>
        {coarse && !fullscreen && cut ? (
          <Button variant="ghost" size="sm" icon={moveMode ? "check" : "compass"} aria-pressed={moveMode} onClick={() => setMoveMode((v) => !v)}>
            {moveMode ? "Done moving" : "Move around"}
          </Button>
        ) : null}
      </div>

      {selected ? (
        <div className="room-rise flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-[#14141b] p-3 sm:gap-3">
          <p className="min-w-0 flex-1 basis-40 text-sm text-foreground">
            <span className="font-medium">{oneLine(selected.label)}</span>
            <span className="ml-2 text-muted">{onAsk ? "Ask about this part" : ""}</span>
          </p>
          {onAsk ? (
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  ask(
                    `In the design above, what is the ${oneLine(selected.label)} for? Explain in two plain sentences, as if to someone new to this.`,
                  )
                }
              >
                What is it for?
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  ask(
                    `In the design above, what happens if the ${oneLine(selected.label)} fails? What would people notice, and how do we make it safer?`,
                  )
                }
              >
                What if it fails?
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  ask(
                    `In the design above, is there a cheaper option for the ${oneLine(selected.label)}? Say what we would give up.`,
                  )
                }
              >
                A cheaper option?
              </Button>
            </div>
          ) : null}
          <IconButton aria-label="Close" icon="x" size="sm" variant="ghost" onClick={() => setSelectedId(null)} />
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <CopyButton text={source} label="Copy diagram code" />
        <Button variant="secondary" size="sm" icon="download" onClick={saveSvg}>
          Picture (SVG)
        </Button>
        <Button variant="secondary" size="sm" icon="download" onClick={savePng}>
          Picture (PNG)
        </Button>
        <span role="status" className="text-[13px] text-muted">
          {note}
        </span>
      </div>
      {diagram.skipped > 0 ? (
        <p className="text-[13px] text-muted">
          {diagram.skipped === 1 ? "One line" : `${diagram.skipped} lines`} of the agent&apos;s drawing could not be read, so a part
          or a link may be missing here. The diagram code has all of it.
        </p>
      ) : null}
    </div>
  );
}

/** Shown when the text is not a flowchart we can draw. */
export function DiagramFallback({ source, reason, kind }: { source: string; reason: string; kind?: string }) {
  const note =
    reason === "unsupported"
      ? `This is ${kind ? `a ${kind}` : "another kind of"} diagram, which cannot be drawn here yet. Here is its code.`
      : reason === "too-big"
        ? "This diagram is too big to draw here. Here is its code."
        : "There was nothing to draw. Here is the code.";
  return (
    <div className="space-y-2">
      <p className="text-[13px] text-muted">{note}</p>
      <pre className="max-h-72 overflow-auto rounded-xl border border-hairline bg-[#0c0c12] p-3 font-mono text-[13px] leading-relaxed text-foreground">
        {source}
      </pre>
      <CopyButton text={source} label="Copy diagram code" />
    </div>
  );
}

export function MermaidDiagram({ source, onAsk }: MermaidDiagramProps) {
  const parsed = useMemo(() => parseMermaid(source), [source]);
  if (!parsed.ok) {
    const failure = parsed;
    return <DiagramFallback source={source} reason={failure.reason} kind={failure.kind} />;
  }
  return (
    <ReactFlowProvider>
      <Board key={source} diagram={parsed.diagram} source={source} onAsk={onAsk} />
    </ReactFlowProvider>
  );
}
