/* eslint-disable @typescript-eslint/no-unused-vars -- `node` is destructured only to keep it off the DOM element */
import { createContext, isValidElement, useContext, useMemo, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";

import { ScrollBox } from "@/components/kit/scroll-box";
import { ChartBlock, CodeBlock, MermaidBlock, OnItsWay, ShownAbove } from "@/components/results/doc-blocks";
import { readFences } from "@/components/results/fences";
import { extractHeadings } from "@/components/results/markdown-toc";
import { blocksShownAbove, type Shown } from "@/components/results/shown-above";
import type { LinkedHighlight } from "@/components/results/use-linked-highlight";

// Renders an assistant message's text as Markdown. Raw HTML is NOT enabled
// (no rehype-raw), so tags in the text stay escaped; react-markdown's default
// URL handling also drops javascript: links.
const linkClass = "text-accent underline underline-offset-2 hover:opacity-80";
const PLUGINS = [remarkGfm];

const components: Components = {
  p: ({ node: _node, ...props }) => <p className="my-1.5 first:mt-0 last:mb-0" {...props} />,
  ul: ({ node: _node, ...props }) => (
    <ul className="my-1.5 list-disc space-y-0.5 pl-5 first:mt-0 last:mb-0" {...props} />
  ),
  ol: ({ node: _node, ...props }) => (
    <ol className="my-1.5 list-decimal space-y-0.5 pl-5 first:mt-0 last:mb-0" {...props} />
  ),
  h1: ({ node: _node, ...props }) => (
    <h3 className="mb-1 mt-3 text-sm font-semibold first:mt-0" {...props} />
  ),
  h2: ({ node: _node, ...props }) => (
    <h3 className="mb-1 mt-3 text-sm font-semibold first:mt-0" {...props} />
  ),
  h3: ({ node: _node, ...props }) => (
    <h3 className="mb-1 mt-3 text-sm font-semibold first:mt-0" {...props} />
  ),
  h4: ({ node: _node, ...props }) => (
    <h4 className="mb-1 mt-2 text-sm font-semibold first:mt-0" {...props} />
  ),
  h5: ({ node: _node, ...props }) => (
    <h5 className="mb-1 mt-2 text-sm font-semibold first:mt-0" {...props} />
  ),
  h6: ({ node: _node, ...props }) => (
    <h6 className="mb-1 mt-2 text-sm font-semibold text-muted first:mt-0" {...props} />
  ),
  strong: ({ node: _node, ...props }) => <strong className="font-semibold" {...props} />,
  a: ({ node: _node, ...props }) => (
    <a className={linkClass} target="_blank" rel="noopener noreferrer" {...props} />
  ),
  // Images are never loaded: a model-written image URL is fetched by the
  // browser without a click and can carry chat text to another site. Show a link.
  img: ({ src, alt }) => (
    <a
      className={linkClass}
      href={typeof src === "string" ? src : undefined}
      target="_blank"
      rel="noopener noreferrer"
    >
      {alt ? `Image: ${alt}` : "Image"}
    </a>
  ),
  // Inline code is a small dark chip. A fenced block without a language has no
  // class either, so `pre` below turns the chip look off for its own <code>.
  code: ({ node: _node, className, ...props }) => (
    <code
      className={`${className ? `${className} ` : ""}rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.85em]`}
      {...props}
    />
  ),
  pre: ({ children }) => (
    <ScrollBox
      as="pre"
      label="Code"
      className="my-2 rounded border border-hairline bg-surface-2 p-2 font-mono text-xs leading-relaxed [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-xs"
    >
      {children}
    </ScrollBox>
  ),
  table: ({ node: _node, ...props }) => (
    <ScrollBox label="Table" className="my-2">
      <table className="border-collapse text-xs" {...props} />
    </ScrollBox>
  ),
  th: ({ node: _node, ...props }) => (
    <th className="border border-hairline px-2 py-1 text-left font-semibold" {...props} />
  ),
  td: ({ node: _node, ...props }) => <td className="border border-hairline px-2 py-1" {...props} />,
  blockquote: ({ node: _node, ...props }) => (
    <blockquote className="my-2 border-l-2 border-hairline pl-3 text-muted" {...props} />
  ),
  hr: ({ node: _node, ...props }) => <hr className="my-3 border-hairline" {...props} />,
};

// -- The reading version -----------------------------------------------------------------------
// Used for a finished answer on a page of its own (the agent studio): 16 px
// text at a comfortable line length, real headings (the page's own h1 is the
// agent's name, so the answer starts at h2), calm spacing for lists and
// tables, code blocks with a language and a copy button, and charts.

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

export type LensHides = Shown & {
  /** Where the quiet line points to. */
  anchorId: string;
};

type DocumentContext = {
  /** Heading ids by the line the heading starts on. */
  idByLine: Map<number, string>;
  link?: LinkedHighlight;
  anchorId: string;
  /** Blocks a lens above already shows, by the line they start on. */
  hidden: Map<number, string>;
  /** Drawing and chart blocks whose closing fence has not arrived, by start line, with the lines so far. */
  unfinished: Map<number, number>;
  /** True while the answer is still being written. */
  streaming: boolean;
};

// The parts below never change, only this context does. So an answer that is
// still being written, or a source that is pointed at, updates the page in
// place: charts keep standing and selected text stays selected.
const DocumentParts = createContext<DocumentContext>({
  idByLine: new Map(),
  anchorId: "",
  hidden: new Map(),
  unfinished: new Map(),
  streaming: false,
});

type Positioned = { node?: { position?: { start: { line: number } } }; children?: ReactNode };

function DocumentHeading({ level, node, children }: Positioned & { level: 2 | 3 }) {
  const { idByLine } = useContext(DocumentParts);
  const id = node?.position ? idByLine.get(node.position.start.line) : undefined;
  const Tag = level === 2 ? "h2" : "h3";
  return (
    <Tag
      id={id}
      className={
        level === 2
          ? "mb-3 mt-10 scroll-mt-24 text-[20px] font-medium leading-snug tracking-tight text-foreground first:mt-0"
          : "mb-2 mt-7 scroll-mt-24 text-[17px] font-medium leading-snug text-foreground first:mt-0"
      }
    >
      {children}
    </Tag>
  );
}

function DocumentLink({ href, children }: { href?: string; children?: ReactNode }) {
  const { link } = useContext(DocumentParts);
  const lit = href ? (link?.sourceActive(href) ?? false) : false;
  return (
    <a
      className={`${linkClass} rounded-sm transition-colors duration-150 ${lit ? "bg-accent/25 text-foreground no-underline" : ""}`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onMouseEnter={href ? () => link?.hoverSource(href) : undefined}
      onMouseLeave={href ? () => link?.hoverSource(null) : undefined}
    >
      {children}
    </a>
  );
}

function DocumentPre({ node, children }: Positioned) {
  const { hidden, anchorId, unfinished, streaming } = useContext(DocumentParts);
  const child = Array.isArray(children) ? children[0] : children;
  if (!isValidElement<{ className?: string; children?: ReactNode }>(child)) return <pre className="my-5">{children}</pre>;
  const shown = node?.position ? hidden.get(node.position.start.line) : undefined;
  if (shown === "") return null;
  if (shown) return <ShownAbove what={shown} anchorId={anchorId} />;
  const lang = /language-([\w-]+)/.exec(child.props.className ?? "")?.[1];
  const code = textOf(child.props.children).replace(/\n$/, "");
  const isChart = lang === "vega-lite" || lang === "vegalite";
  // An open fence changes with every word: draw only once it is closed.
  const lines = node?.position ? unfinished.get(node.position.start.line) : undefined;
  if (lines !== undefined && (isChart || lang === "mermaid")) {
    return streaming ? <OnItsWay what={isChart ? "chart" : "drawing"} lines={lines} /> : <CodeBlock lang={lang} code={code} />;
  }
  if (isChart) return <ChartBlock source={code} />;
  if (lang === "mermaid") return <MermaidBlock source={code} />;
  return <CodeBlock lang={lang} code={code} />;
}

/** A line like "The main risks are:" goes together with its list, when a card above shows both. */
function DocumentParagraph({ node, children }: Positioned) {
  const { hidden } = useContext(DocumentParts);
  if (node?.position && hidden.get(node.position.start.line) === "") return null;
  return <p className="my-4 first:mt-0 last:mb-0">{children}</p>;
}

// `rest` keeps the number an ordered list starts with ("3." after a paragraph).
function DocumentList({ ordered, node, children, ...rest }: Positioned & { ordered: boolean; start?: number }) {
  const { hidden, anchorId } = useContext(DocumentParts);
  const shown = node?.position ? hidden.get(node.position.start.line) : undefined;
  if (shown) return <ShownAbove what={shown} anchorId={anchorId} />;
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag {...rest} className={`my-4 space-y-2 pl-6 marker:text-muted first:mt-0 last:mb-0 ${ordered ? "list-decimal" : "list-disc"}`}>
      {children}
    </Tag>
  );
}

const h2 = (props: Positioned) => <DocumentHeading level={2} {...props} />;
const h3 = (props: Positioned) => <DocumentHeading level={3} {...props} />;

const documentComponents: Components = {
  p: DocumentParagraph,
  ul: (props) => <DocumentList ordered={false} {...props} />,
  ol: (props) => <DocumentList ordered {...props} />,
  h1: h2,
  h2,
  h3,
  h4: h3,
  h5: h3,
  h6: h3,
  strong: ({ node: _node, ...props }) => <strong className="font-semibold text-foreground" {...props} />,
  a: ({ href, children }) => <DocumentLink href={href}>{children}</DocumentLink>,
  img: components.img,
  code: ({ node: _node, className, ...props }) => (
    <code
      className={`${className ? `${className} ` : ""}rounded-md bg-white/[0.08] px-1.5 py-0.5 font-mono text-[0.88em]`}
      {...props}
    />
  ),
  pre: DocumentPre,
  table: ({ node: _node, ...props }) => (
    <ScrollBox label="Table" className="my-6 rounded-xl border border-hairline">
      <table className="w-full border-collapse text-[15px]" {...props} />
    </ScrollBox>
  ),
  thead: ({ node: _node, ...props }) => <thead className="bg-white/[0.04]" {...props} />,
  th: ({ node: _node, ...props }) => (
    <th className="min-w-28 px-4 py-2.5 text-left text-[13px] font-medium text-muted" {...props} />
  ),
  td: ({ node: _node, ...props }) => (
    <td className="min-w-28 border-t border-hairline px-4 py-2.5 align-top" {...props} />
  ),
  blockquote: ({ node: _node, ...props }) => (
    <blockquote className="my-5 border-l-2 border-white/20 pl-4 text-muted" {...props} />
  ),
  hr: ({ node: _node, ...props }) => <hr className="my-8 border-hairline" {...props} />,
};

export function MessageMarkdown({
  text,
  variant = "compact",
  idPrefix = "",
  link,
  hides,
  streaming = false,
}: {
  text: string;
  variant?: "compact" | "document";
  /** Makes heading ids unique when several answers share a page. */
  idPrefix?: string;
  /** Lights up a link whose source is hovered elsewhere (document variant). */
  link?: LinkedHighlight;
  /** Blocks a lens already shows: they are left out here, with one quiet line. */
  hides?: LensHides;
  /** The answer is still being written: an open drawing waits for its closing fence. */
  streaming?: boolean;
}) {
  const document = variant === "document";
  const idByLine = useMemo(
    () => (document ? new Map(extractHeadings(text, idPrefix).map((h) => [h.line, h.id])) : new Map<number, string>()),
    [document, text, idPrefix],
  );
  const unfinished = useMemo(() => {
    const map = new Map<number, number>();
    if (!document) return map;
    for (const f of readFences(text)) {
      const l = f.lang.toLowerCase();
      if (!f.closed && (l === "mermaid" || l === "vega-lite" || l === "vegalite")) {
        map.set(f.line, f.body ? f.body.split("\n").length : 0);
      }
    }
    return map;
  }, [document, text]);
  if (!document) {
    return (
      <div className="whitespace-normal break-words">
        <ReactMarkdown remarkPlugins={PLUGINS} components={components}>
          {text}
        </ReactMarkdown>
      </div>
    );
  }
  return (
    <DocumentParts value={{ idByLine, link, anchorId: hides?.anchorId ?? "", hidden: blocksShownAbove(text, hides), unfinished, streaming }}>
      <div className="max-w-[70ch] whitespace-normal break-words text-[16px] leading-[1.7] text-foreground/95">
        <ReactMarkdown remarkPlugins={PLUGINS} components={documentComponents}>
          {text}
        </ReactMarkdown>
      </div>
    </DocumentParts>
  );
}
