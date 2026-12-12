"use client";

import { useEffect, useRef, useState } from "react";

import { Button, type ButtonSize, type ButtonVariant } from "./buttons";

type ActionProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
};

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers and non-secure pages: fall back to a hidden textarea.
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

export type CopyButtonProps = ActionProps & {
  text: string;
  label?: string;
};

export function CopyButton({ text, label = "Copy", variant = "secondary", size = "sm", className }: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  async function copy() {
    const ok = await writeClipboard(text);
    setState(ok ? "copied" : "failed");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 1500);
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        icon={state === "copied" ? "check" : "copy"}
        onClick={copy}
        className={className ?? "min-w-[6.5rem]"}
      >
        {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : label}
      </Button>
      {/* Announced politely to screen readers. */}
      <span aria-live="polite" className="sr-only">
        {state === "copied" ? "Copied to clipboard" : state === "failed" ? "Could not copy" : ""}
      </span>
    </>
  );
}

export type DownloadButtonProps = ActionProps & {
  text: string;
  filename: string;
  mime?: string;
  label?: string;
};

export function DownloadButton({
  text,
  filename,
  mime = "text/plain",
  label = "Download",
  variant = "secondary",
  size = "sm",
  className,
}: DownloadButtonProps) {
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <Button variant={variant} size={size} icon="download" onClick={download} className={className}>
      {label}
    </Button>
  );
}
