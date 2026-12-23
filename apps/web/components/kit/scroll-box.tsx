"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A box for something wider than the page, such as a table or code: it scrolls
 * sideways inside itself. Only while there really is more to see, the keyboard
 * can stop on it (the arrow keys then move it) and its name is read out.
 */
export function ScrollBox({
  label,
  as: Tag = "div",
  className = "",
  children,
}: {
  /** What is inside, for people who cannot see it: "Sample rows". */
  label: string;
  as?: "div" | "pre";
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement & HTMLPreElement>(null);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const look = () => setMore(el.scrollWidth > el.clientWidth + 1);
    look();
    if (typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver(look);
    sizes.observe(el);
    if (el.firstElementChild) sizes.observe(el.firstElementChild);
    return () => sizes.disconnect();
  }, []);

  return (
    <Tag
      ref={box}
      className={`kit-focus overflow-x-auto ${className}`}
      {...(more ? { tabIndex: 0, role: "region", "aria-label": `${label}. Scrolls sideways.` } : null)}
    >
      {children}
    </Tag>
  );
}
