"use client";

// The row of things you can do with a finished answer: copy it, download it,
// keep it in Documents, hear it read aloud, or have the agent do it every week.
// Save and Read aloud hide themselves when the server or the browser cannot do
// them, so nothing here is a button that does nothing.

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button, CopyButton, DownloadButton, LinkButton, useToast } from "@/components/kit";
import { buildMarkdown, type Source } from "@/components/studio/tool-meta";
import { apiFetch } from "@/lib/api";

import { weeklyHref } from "./format";
import { plainForSpeech, splitForSpeech } from "./speech";

const noop = () => () => {};
const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

// Once the server says it has no such route, every action row on the page stays without the button.
let saveUnavailable = false;

type Voice = "idle" | "speaking" | "paused";

function ReadAloud({ text }: { text: string }) {
  const supported = useSyncExternalStore(noop, canSpeak, () => false);
  const [state, setState] = useState<Voice>("idle");
  const run = useRef(0);

  function stop() {
    run.current += 1;
    window.speechSynthesis.cancel();
    setState("idle");
  }

  // Never keep talking after the page or the answer is gone.
  useEffect(
    () => () => {
      if (canSpeak()) {
        run.current += 1;
        window.speechSynthesis.cancel();
      }
    },
    [],
  );

  if (!supported) return null;

  function start() {
    const pieces = splitForSpeech(plainForSpeech(text));
    if (pieces.length === 0) return;
    const mine = ++run.current;
    window.speechSynthesis.cancel();
    pieces.forEach((piece, i) => {
      const u = new SpeechSynthesisUtterance(piece);
      u.onend = () => {
        if (mine === run.current && i === pieces.length - 1) setState("idle");
      };
      u.onerror = () => {
        if (mine === run.current) setState("idle");
      };
      window.speechSynthesis.speak(u);
    });
    setState("speaking");
  }

  function toggle() {
    if (state === "idle") start();
    else if (state === "speaking") {
      window.speechSynthesis.pause();
      setState("paused");
    } else {
      window.speechSynthesis.resume();
      setState("speaking");
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="secondary" size="sm" icon={state === "speaking" ? "pause" : "volume"} onClick={toggle}>
        {state === "idle" ? "Read aloud" : state === "speaking" ? "Pause" : "Resume"}
      </Button>
      {state !== "idle" ? (
        <Button variant="ghost" size="sm" icon="square" onClick={stop}>
          Stop reading
        </Button>
      ) : null}
    </span>
  );
}

export function AnswerActions({
  agentName,
  agentSlug,
  prompt,
  answer,
  sources,
  modelLabel,
  title,
  ownCopy = false,
}: {
  agentName: string;
  agentSlug: string;
  prompt: string;
  answer: string;
  sources: Source[];
  modelLabel?: string;
  /** Short name for the saved document. */
  title: string;
  /** The result above already has its own copy button. */
  ownCopy?: boolean;
}) {
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);
  const [hideSave, setHideSave] = useState(saveUnavailable);
  const md = buildMarkdown({ agentName, prompt, answer, sources, modelLabel });
  const filename = `${agentSlug}-${new Date().toISOString().slice(0, 10)}.md`;

  async function save() {
    setSaving(true);
    try {
      const res = await apiFetch("/api/v1/documents/text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, text: md }),
      });
      if (res.status === 404 || res.status === 405) {
        saveUnavailable = true;
        setHideSave(true);
        return;
      }
      if (!res.ok) {
        toast({
          tone: "error",
          title: "Could not save it",
          description: "Documents did not accept it just now. Try again in a moment.",
        });
        return;
      }
      toast({
        tone: "success",
        title: "Saved to Documents",
        description: "Your agents can now answer from it.",
        action: { label: "Open Documents", href: "/documents" },
      });
    } catch {
      toast({ tone: "error", title: "Could not save it", description: "We could not reach the server." });
    } finally {
      setSaving(false);
    }
  }

  const weekly = weeklyHref(agentSlug, prompt);

  return (
    <div role="group" aria-label="What to do with this answer" className="flex flex-wrap items-center gap-2">
      {ownCopy ? null : <CopyButton text={answer} label="Copy answer" className="min-w-[8rem]" />}
      <DownloadButton text={md} filename={filename} mime="text/markdown" label="Download" />
      {hideSave ? null : (
        <Button variant="secondary" size="sm" icon="bookmark" loading={saving} onClick={save}>
          Save to Documents
        </Button>
      )}
      <ReadAloud text={answer} />
      <LinkButton href={weekly} variant="secondary" size="sm" icon="calendar">
        Repeat weekly
      </LinkButton>
    </div>
  );
}
