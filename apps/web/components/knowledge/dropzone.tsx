"use client";

import { useRef, useState, type DragEvent } from "react";

import { Icon } from "@/components/landing/icons";
import { cx } from "@/components/kit/kit-logic";

import { ALLOWED_EXTENSIONS } from "./logic";

type DropzoneProps = {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
};

// A drag-and-drop area that is also a real button: Enter or Space opens the
// file picker. The <input type="file"> stays in the page (visually hidden) so
// tests and screen readers can still reach it.
export function Dropzone({ onFiles, disabled = false }: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);

  function pick(list: FileList | null) {
    const files = list ? Array.from(list) : [];
    if (files.length > 0) onFiles(files);
    if (inputRef.current) inputRef.current.value = "";
  }

  function onDragEnter(e: DragEvent) {
    e.preventDefault();
    if (disabled) return;
    depth.current += 1;
    setDragging(true);
  }
  function onDragOver(e: DragEvent) {
    // Needed so the browser allows a drop here.
    e.preventDefault();
  }
  function onDragLeave(e: DragEvent) {
    e.preventDefault();
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    depth.current = 0;
    setDragging(false);
    if (disabled) return;
    pick(e.dataTransfer.files);
  }

  return (
    <div
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={cx(
        "kit-t rounded-xl border border-dashed",
        dragging ? "border-accent bg-accent/10" : "border-white/20 bg-surface-0 hover:border-white/35",
        disabled && "opacity-60",
      )}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className="kit-focus flex min-h-36 w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl px-4 py-6 text-center disabled:cursor-not-allowed"
      >
        <span
          aria-hidden
          className="flex h-11 w-11 items-center justify-center rounded-lg border border-hue-cyan/25 bg-hue-cyan/10 text-hue-cyan"
        >
          <Icon name="file-up" className="h-5 w-5" />
        </span>
        <span className="text-sm font-medium text-foreground">
          {dragging ? "Release to add your files" : "Drop files here, or choose files"}
        </span>
        <span className="text-xs text-muted">
          {ALLOWED_EXTENSIONS.join(", ")} files, up to 5 MB each
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ALLOWED_EXTENSIONS.join(",")}
        tabIndex={-1}
        aria-label="Choose files"
        className="sr-only"
        onChange={(e) => pick(e.target.files)}
      />
    </div>
  );
}
