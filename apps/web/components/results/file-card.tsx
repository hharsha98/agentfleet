"use client";

// Code or a document inside a chat answer: its first lines, a copy button and
// "Open" for all of it. While it is being written, the newest lines show.

import { Button, CopyButton, ScrollBox } from "@/components/kit";
import { cx } from "@/components/kit/kit-logic";
import { Icon } from "@/components/landing/icons";
import { MessageMarkdown } from "@/components/message-markdown";

import { fileWords, type MessageFile } from "./message-parts";

const PREVIEW = 8;

export function FileCard({ file, writing = false, onOpen }: { file: MessageFile; writing?: boolean; onOpen: () => void }) {
  const words = fileWords(file);
  const lines = file.source.split("\n");
  const preview = (writing ? lines.slice(-PREVIEW) : lines.slice(0, PREVIEW)).join("\n");
  const cut = !writing && lines.length > PREVIEW;
  const fade = cut && "[mask-image:linear-gradient(to_bottom,black_60%,transparent)]";
  return (
    <figure className="my-4 overflow-hidden rounded-xl border border-hairline bg-[#0d0d12]">
      <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-hairline py-2 pl-3 pr-2">
        <Icon name={file.kind === "document" ? "file-text" : "code"} className="room-ink h-[18px] w-[18px] shrink-0" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
          {words.title}
          <span className="ml-2 text-[13px] font-normal tabular-nums text-muted">{writing ? `${words.length} so far` : words.length}</span>
        </span>
        {writing ? null : (
          <span className="flex items-center gap-1">
            <CopyButton text={file.source} variant="ghost" className="min-w-[5.5rem]" />
            <Button size="sm" variant="secondary" iconRight="arrow-right" onClick={onOpen} aria-label={`Open the ${words.title}`}>
              Open
            </Button>
          </span>
        )}
      </figcaption>
      {file.kind === "document" ? (
        <div className={cx("px-4 py-3 text-[15px] leading-relaxed", fade)}>
          <MessageMarkdown text={preview} />
        </div>
      ) : (
        <ScrollBox as="pre" label="The file" className={cx("m-0 px-4 py-3 font-mono text-[13px] leading-relaxed text-foreground/95", fade)}>
          <code>{preview}</code>
        </ScrollBox>
      )}
    </figure>
  );
}
