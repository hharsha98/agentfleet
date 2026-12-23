"use client";

// The canvas: React Flow showing the graph the builder owns. It keeps no copy
// of the graph. It turns the graph into steps and links, reports what the
// person did (select, drag, link, delete) and lets the parent decide. The one
// thing it remembers is how big each step measured and where a step is while
// it is being dragged.
//
// Component-scoped CSS import, so React Flow's stylesheet only ships with this
// lazy chunk and not with every route.
import "@xyflow/react/dist/style.css";

import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeChange,
  type NodeChange,
  type Viewport,
} from "@xyflow/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MutableRefObject,
  type ReactNode,
} from "react";

import { canConnect, STEP_H, STEP_W, type Point, type StepOrder, type WorkflowGraph } from "./graph-model";
import { StepNodeView, type StepFlowNode } from "./step-node";
import { fitViewport, panToReveal } from "./viewport-logic";
import styles from "./builder.module.css";

// A module-level constant: React Flow rebuilds every step when this object changes.
const nodeTypes = { step: StepNodeView };

const flowVars = {
  "--xy-background-color": "transparent",
  "--xy-connectionline-stroke": "var(--room)",
  "--xy-attribution-background-color": "transparent",
} as CSSProperties;

export type CanvasApi = {
  /** Frame the whole workflow (never below 80% zoom). */
  fit: () => void;
  /** Centre one step in the part of the canvas the side panel leaves free. */
  focusStep: (id: string) => void;
  /** Slide the camera only as far as needed to show one step fully. */
  reveal: (id: string) => void;
};

export type BuilderCanvasProps = {
  graph: WorkflowGraph;
  order: StepOrder;
  nameOf: (slug: string) => string;
  selectedId: string | null;
  /** Plain-words reasons per step id, from the last check. */
  problems: Record<string, string>;
  /** Width in pixels of the side panel that covers the canvas (0 when closed). */
  coverRight: number;
  apiRef: MutableRefObject<CanvasApi | null>;
  onSelect: (id: string | null) => void;
  onMove: (positions: Record<string, Point>) => void;
  onConnect: (source: string, target: string) => void;
  onDelete: (stepIds: string[], linkIds: string[]) => void;
  onAddAfter: (id: string) => void;
  /** A link was dragged out and dropped on empty canvas. `page` is where, relative to the canvas box. */
  onDropIntoSpace: (afterId: string, flow: Point, page: Point) => void;
  /** Drawn on top of the canvas (the empty-canvas ideas). */
  children?: ReactNode;
};

export default function BuilderCanvas(props: BuilderCanvasProps) {
  return (
    <ReactFlowProvider>
      <Inner {...props} />
    </ReactFlowProvider>
  );
}

function Inner({
  graph,
  order,
  nameOf,
  selectedId,
  problems,
  coverRight,
  apiRef,
  onSelect,
  onMove,
  onConnect,
  onDelete,
  onAddAfter,
  onDropIntoSpace,
  children,
}: BuilderCanvasProps) {
  const rf = useReactFlow<StepFlowNode, Edge>();
  const boxRef = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});
  const [dragging, setDragging] = useState<Record<string, Point>>({});
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const dragStart = useRef<Point | null>(null);

  const onAddAfterRef = useRef(onAddAfter);
  useEffect(() => {
    onAddAfterRef.current = onAddAfter;
  });
  const stableAddAfter = useCallback((id: string) => onAddAfterRef.current(id), []);

  const nodes = useMemo<StepFlowNode[]>(
    () =>
      graph.nodes.map((step) => {
        const name = nameOf(step.agent_slug);
        const number = order.numberById[step.id];
        const dim = connectingFrom !== null && step.id !== connectingFrom && !canConnect(graph, connectingFrom, step.id);
        return {
          id: step.id,
          type: "step",
          position: dragging[step.id] ?? step.position,
          selected: step.id === selectedId,
          className: dim ? styles.dim : undefined,
          measured: sizes[step.id],
          ariaLabel: `Step ${number}, ${step.title.trim() || name}. Press Enter to select it.`,
          data: { step, agentName: name, number, problem: problems[step.id], onAddAfter: stableAddAfter },
        };
      }),
    [graph, order, nameOf, selectedId, problems, dragging, sizes, connectingFrom, stableAddAfter],
  );

  const edges = useMemo<Edge[]>(
    () =>
      graph.edges.map((e) => {
        const lit = selectedId !== null && (e.source === selectedId || e.target === selectedId);
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          selected: e.id === selectedEdge,
          className: lit ? styles.edgeLit : undefined,
          interactionWidth: 28,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 16,
            height: 16,
            color: lit ? "#9fe0e0" : "rgb(255 255 255 / 0.4)",
          },
        };
      }),
    [graph.edges, selectedId, selectedEdge],
  );

  const size = useCallback(() => {
    const el = boxRef.current;
    return { width: el?.clientWidth ?? 0, height: el?.clientHeight ?? 0 };
  }, []);

  const fit = useCallback(() => {
    const view = size();
    if (graph.nodes.length === 0) {
      void rf.setViewport({ x: Math.max(24, view.width * 0.08), y: view.height * 0.5 - STEP_H / 2, zoom: 1 }, { duration: 0 });
      return;
    }
    const xs = graph.nodes.map((n) => n.position.x);
    const ys = graph.nodes.map((n) => n.position.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const next: Viewport = fitViewport(
      { x, y, width: Math.max(...xs) + STEP_W - x, height: Math.max(...ys) + STEP_H - y },
      view,
      { minZoom: 0.8, maxZoom: 1, pad: 44 },
    );
    void rf.setViewport(next, { duration: 280 });
  }, [graph.nodes, rf, size]);

  const focusStep = useCallback(
    (id: string) => {
      const n = graph.nodes.find((s) => s.id === id);
      if (!n) return;
      const zoom = Math.max(rf.getZoom(), 0.9);
      // Centre the step in the part of the canvas the side panel leaves free.
      void rf.setCenter(n.position.x + STEP_W / 2 + coverRight / 2 / zoom, n.position.y + STEP_H / 2, {
        zoom,
        duration: 320,
      });
    },
    [graph.nodes, rf, coverRight],
  );

  const reveal = useCallback(
    (id: string) => {
      const n = graph.nodes.find((s) => s.id === id);
      if (!n) return;
      const view = rf.getViewport();
      const { dx, dy } = panToReveal(
        { x: n.position.x, y: n.position.y, width: STEP_W, height: STEP_H },
        view,
        size(),
        coverRight,
      );
      if (dx !== 0 || dy !== 0) void rf.setViewport({ ...view, x: view.x + dx, y: view.y + dy }, { duration: 260 });
    },
    [graph.nodes, rf, coverRight, size],
  );

  // The picture is fitted once when it starts (onInit). When the first steps arrive later
  // (an example or a saved workflow finished loading), fit again so the whole workflow is in view.
  const started = useRef(false);
  const lastCount = useRef(graph.nodes.length);
  useEffect(() => {
    const count = graph.nodes.length;
    if (started.current && lastCount.current === 0 && count > 0) fit();
    lastCount.current = count;
  }, [graph.nodes.length, fit]);

  useEffect(() => {
    apiRef.current = { fit, focusStep, reveal };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, fit, focusStep, reveal]);

  // A selected step is never left hidden behind the side panel.
  const lastRevealed = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedId) {
      lastRevealed.current = null;
      return;
    }
    if (lastRevealed.current === selectedId) return;
    lastRevealed.current = selectedId;
    reveal(selectedId);
  }, [selectedId, reveal]);

  function handleNodesChange(changes: NodeChange<StepFlowNode>[]) {
    let sizeUpdate: Record<string, { width: number; height: number }> | null = null;
    let dragUpdate: Record<string, Point | null> | null = null;
    for (const c of changes) {
      if (c.type === "dimensions" && c.dimensions) {
        const known = sizes[c.id];
        if (!known || known.width !== c.dimensions.width || known.height !== c.dimensions.height) {
          sizeUpdate = { ...(sizeUpdate ?? {}), [c.id]: c.dimensions };
        }
      } else if (c.type === "position" && c.position && c.dragging) {
        dragUpdate = { ...(dragUpdate ?? {}), [c.id]: c.position };
      } else if (c.type === "select") {
        if (c.selected) onSelect(c.id);
        else if (c.id === selectedId) onSelect(null);
      }
    }
    if (sizeUpdate) setSizes((s) => ({ ...s, ...sizeUpdate }));
    if (dragUpdate) setDragging((d) => ({ ...d, ...(dragUpdate as Record<string, Point>) }));
  }

  function handleEdgesChange(changes: EdgeChange[]) {
    for (const c of changes) {
      if (c.type !== "select") continue;
      if (c.selected) setSelectedEdge(c.id);
      else setSelectedEdge((cur) => (cur === c.id ? null : cur));
    }
  }

  return (
    <div ref={boxRef} className="absolute inset-0" data-tour="wf-canvas">
      <ReactFlow<StepFlowNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        colorMode="dark"
        style={flowVars}
        onInit={() => {
          started.current = true;
          fit();
        }}
        onNodesChange={handleNodesChange}
        onEdgesChange={handleEdgesChange}
        nodesDraggable
        nodesConnectable
        elementsSelectable
        snapToGrid
        snapGrid={[16, 16]}
        nodeDragThreshold={3}
        connectionRadius={40}
        minZoom={0.3}
        maxZoom={1.6}
        // The page keeps its scroll wheel: zoom with the buttons, a pinch, or Ctrl with the wheel.
        zoomOnScroll={false}
        panOnScroll={false}
        preventScrolling={false}
        zoomActivationKeyCode={["Control", "Meta"]}
        deleteKeyCode={["Backspace", "Delete"]}
        isValidConnection={(c) => canConnect(graph, c.source ?? "", c.target ?? "")}
        onConnect={(c) => onConnect(c.source, c.target)}
        onConnectStart={(event, params) => {
          setConnectingFrom(params.nodeId);
          const e = "touches" in event ? event.touches[0] : event;
          dragStart.current = { x: e.clientX, y: e.clientY };
        }}
        onConnectEnd={(event, state) => {
          setConnectingFrom(null);
          const e = "changedTouches" in event ? event.changedTouches[0] : event;
          const from = dragStart.current;
          dragStart.current = null;
          if (!from || state.isValid || state.toNode || state.fromHandle?.type !== "source" || !state.fromNode) return;
          // A plain click on the dot is not a drag into empty space.
          if (Math.hypot(e.clientX - from.x, e.clientY - from.y) < 28) return;
          const box = boxRef.current?.getBoundingClientRect();
          onDropIntoSpace(
            state.fromNode.id,
            rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }),
            { x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) },
          );
        }}
        onNodeDragStop={(_, __, dragged) => {
          const positions: Record<string, Point> = {};
          for (const n of dragged) positions[n.id] = n.position;
          onMove(positions);
          setDragging({});
        }}
        onDelete={({ nodes: gone, edges: goneEdges }) =>
          onDelete(
            gone.map((n) => n.id),
            goneEdges.map((e) => e.id),
          )
        }
        onNodeClick={(_, node) => onSelect(node.id)}
        onPaneClick={() => onSelect(null)}
        fitViewOptions={{ minZoom: 0.8, maxZoom: 1 }}
      >
        <Background variant={BackgroundVariant.Lines} gap={36} lineWidth={1} color="rgb(255 255 255 / 0.045)" />
        {/* An empty canvas has nothing to zoom. */}
        {nodes.length > 0 ? <Controls showInteractive={false} position="bottom-left" onFitView={fit} /> : null}
      </ReactFlow>
      {children}
    </div>
  );
}
