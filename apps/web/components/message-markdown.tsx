/* eslint-disable @typescript-eslint/no-unused-vars -- `node` is destructured only to keep it off the DOM element */
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// Renders an assistant message's text as Markdown. Raw HTML is NOT enabled
// (no rehype-raw), so tags in the text stay escaped; react-markdown's default
// URL handling also drops javascript: links.
const linkClass = "text-accent underline underline-offset-2 hover:opacity-80";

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
  pre: ({ node: _node, ...props }) => (
    <pre
      className="my-2 overflow-x-auto rounded border border-hairline bg-surface-2 p-2 font-mono text-xs leading-relaxed [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-xs"
      {...props}
    />
  ),
  table: ({ node: _node, ...props }) => (
    <div className="my-2 overflow-x-auto">
      <table className="border-collapse text-xs" {...props} />
    </div>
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

export function MessageMarkdown({ text }: { text: string }) {
  return (
    <div className="whitespace-normal break-words">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {text}
      </ReactMarkdown>
    </div>
  );
}
