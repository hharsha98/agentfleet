"use client";

import { useRef, useState, type DragEvent } from "react";

import { Icon } from "@/components/landing/icons";

type DropzoneProps = {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  /** The one hidden file input of the add drawer (it stays mounted). */
  openPicker: () => void;
};

// A drop area that is also a real button: Enter or Space opens the file picker.
export function Dropzone({ onFiles, disabled = false, openPicker }: DropzoneProps) {
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);

  function onDragEnter(e: DragEvent) {
    e.preventDefault();
    if (disabled) return;
    depth.current += 1;
    setDragging(true);
  }
  function onDragLeave(e: DragEvent) {
    e.preventDefault();
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  }
  function onDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation(); // the page also listens for drops; this one is handled here
    depth.current = 0;
    setDragging(false);
    if (disabled) return;
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) onFiles(files);
  }

  return (
    <div
      onDragEnter={onDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      className={`kit-t rounded-2xl border border-dashed ${
        dragging ? "border-[var(--room)] bg-[color-mix(in_oklab,var(--room)_14%,transparent)]" : "border-white/20 bg-white/[0.03] hover:border-white/35"
      } ${disabled ? "opacity-60" : ""}`}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={openPicker}
        className="kit-focus flex min-h-40 w-full cursor-pointer flex-col items-center justify-center gap-2.5 rounded-2xl px-4 py-7 text-center disabled:cursor-not-allowed"
      >
        <span aria-hidden className="stage-tile flex h-12 w-12 items-center justify-center">
          <span className="room-ink h-6 w-6">
            <Icon name="file-up" className="block h-full w-full" />
          </span>
        </span>
        <span className="text-[15px] font-medium text-foreground">{dragging ? "Let go to add your files" : "Drop files here, or choose them"}</span>
        <span className="text-[13px] text-muted">PDF, TXT or MD, up to 5 MB each. Several at once is fine.</span>
      </button>
    </div>
  );
}
