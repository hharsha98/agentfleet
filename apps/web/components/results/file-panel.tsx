"use client";

// The file that was opened from a chat answer: every line of it, with Copy and
// Download. On a laptop it stands beside the chat and can be made wider. On a
// phone it fills the screen and behaves like a dialog.

import { useEffect, useRef, useState } from "react";

import { CopyButton, DownloadButton, IconButton } from "@/components/kit";
import { trapTarget } from "@/components/kit/kit-logic";
import { paletteOpen } from "@/components/kit/palette-open";
import { Icon } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";
import { useMedia } from "@/lib/use-media";

import { fileWords, type MessageFile } from "./message-parts";

const NARROW = "(max-width: 767px)";
const MIN_WIDTH = 340;

const clampWidth = (w: number) => Math.min(window.innerWidth * 0.7, Math.max(MIN_WIDTH, w));

export function FilePanel({ file, onClose }: { file: MessageFile; onClose: () => void }) {
  const narrow = useMedia(NARROW);
  const [width, setWidth] = useState(480);
  const panelRef = useRef<HTMLDivElement>(null);
  const words = fileWords(file);

  // Full screen on a phone means a dialog: focus moves in and stays in, Escape
  // closes, and focus goes back to the button that opened it.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });
  useEffect(() => {
    if (!narrow) return;
    const panel = panelRef.current;
    const opener = document.activeElement as HTMLElement | null;
    const focusables = () => Array.from(panel?.querySelectorAll<HTMLElement>("button, a[href]") ?? []).filter((el) => el.offsetParent !== null);
    (focusables().find((el) => el.dataset.close !== undefined) ?? panel)?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (paletteOpen()) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = focusables();
      const active = items.indexOf(document.activeElement as HTMLElement);
      const target = trapTarget(items.length, active, e.shiftKey) ?? (active === -1 ? 0 : null);
      if (target === null) return;
      e.preventDefault();
      (items[target] ?? panel)?.focus();
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      opener?.focus?.();
    };
  }, [narrow]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal={narrow || undefined}
      aria-label={`${words.title}, ${words.length}`}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (!narrow && e.key === "Escape") onClose();
      }}
      className={
        narrow
          ? "fixed inset-0 z-50 flex flex-col bg-background outline-none"
          : "relative flex h-full shrink-0 flex-col border-l border-hairline bg-background outline-none"
      }
      style={narrow ? undefined : { width }}
    >
      {narrow ? null : (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Width of this panel. Use the left and right arrow keys."
          aria-valuenow={Math.round(width)}
          tabIndex={0}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) setWidth(clampWidth(window.innerWidth - e.clientX));
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") setWidth((w) => clampWidth(w + 40));
            if (e.key === "ArrowRight") setWidth((w) => clampWidth(w - 40));
          }}
          className="kit-focus absolute -left-1 top-0 z-10 h-full w-2 cursor-col-resize touch-none hover:bg-[var(--room)]/30"
        />
      )}

      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-hairline px-4 py-3">
        <Icon name={file.kind === "document" ? "file-text" : "code"} className="room-ink h-5 w-5 shrink-0" />
        <p className="min-w-0 flex-1 truncate text-[15px] font-medium">
          {words.title}
          <span className="ml-2 text-[13px] font-normal tabular-nums text-muted">{words.length}</span>
        </p>
        <IconButton icon="x" size="sm" aria-label="Close this panel" data-close="" onClick={onClose} className="order-2 sm:order-3" />
        <div className="order-3 flex gap-1 max-sm:w-full sm:order-2">
          <CopyButton text={file.source} />
          <DownloadButton text={file.source} filename={words.filename} />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-5">
        {file.kind === "document" ? (
          <MessageMarkdown text={file.source} variant="document" idPrefix="file-" />
        ) : (
          <pre className="m-0 whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-foreground/95">{file.source}</pre>
        )}
      </div>
    </div>
  );
}
