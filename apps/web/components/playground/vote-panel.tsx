"use client";

// After both answers are in: which one was better? Your vote is kept in this
// browser (not on the server), and a saved duel is the one thing that goes to
// the experiments list.

import { Button, Field, TextInput } from "@/components/kit";
import { LitButton } from "@/components/room";

import { scoreSentence, voteSentence, type Score, type Vote } from "./duel-logic";

const CHOICES: { value: Vote; title: string; blurb: string }[] = [
  { value: "a", title: "A", blurb: "The first answer" },
  { value: "b", title: "B", blurb: "The second answer" },
  { value: "both", title: "Both good", blurb: "I would use either" },
  { value: "neither", title: "Both bad", blurb: "Neither helped" },
];

export function VotePanel({
  vote,
  onVote,
  score,
  models,
  revealed,
  saveTitle,
  onSaveTitle,
  titleHint,
  saving,
  saved,
  onSave,
  onAgain,
  onSwap,
  canSave,
  blindHidden,
}: {
  vote: Vote | null;
  onVote: (v: Vote) => void;
  score: Score;
  /** The model in the first and second lane. */
  models: [string, string];
  revealed: boolean;
  saveTitle: string;
  onSaveTitle: (t: string) => void;
  titleHint: string;
  saving: boolean;
  saved: boolean;
  onSave: () => void;
  onAgain: () => void;
  onSwap: () => void;
  canSave: boolean;
  blindHidden: boolean;
}) {
  const sentences = revealed ? models.map((m) => scoreSentence(score, m)).filter((s): s is string => s !== null) : [];
  return (
    <div className="room-panel p-5 sm:p-6" data-tour="vote">
      <h3 className="font-display text-[30px] leading-tight text-foreground">Which answer is better?</h3>
      <p className="mt-1 text-[13px] text-muted">
        {blindHidden ? "The names are hidden. Judge only by the answers." : "Your vote stays in this browser and builds a small score."}
      </p>
      <div role="group" aria-label="Which answer is better?" className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {CHOICES.map((c) => (
          <LitButton
            key={c.value}
            selected={vote === c.value}
            onClick={() => onVote(c.value)}
            className="flex min-h-[72px] flex-col items-start justify-center rounded-xl px-4 py-3"
          >
            <span className="text-[15px] font-medium text-foreground">{c.title}</span>
            <span className="text-xs text-muted">{c.blurb}</span>
          </LitButton>
        ))}
      </div>

      {vote ? (
        <div className="mt-4 text-sm" role="status">
          <p className="text-foreground">{voteSentence(vote)}</p>
          {sentences.map((s) => (
            <p key={s} className="mt-1 text-muted">
              {s}
            </p>
          ))}
          <p className="mt-1 text-muted">{score.duels === 1 ? "That was your first duel here." : `${score.duels} duels judged here so far.`}</p>
        </div>
      ) : null}

      <div className="mt-6 flex flex-col gap-4 border-t border-hairline pt-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-end lg:max-w-xl">
          <Field label="Name this duel" className="min-w-0 flex-1">
            <TextInput value={saveTitle} onChange={(e) => onSaveTitle(e.target.value)} placeholder={titleHint} maxLength={200} />
          </Field>
          <Button variant="secondary" icon={saved ? "check" : "bookmark"} loading={saving} disabled={!canSave || saved} onClick={onSave}>
            {saved ? "Saved" : "Save this duel"}
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" icon="refresh" onClick={onAgain}>
            Run it again
          </Button>
          <Button variant="ghost" size="sm" icon="git-branch" onClick={onSwap}>
            Swap sides
          </Button>
        </div>
      </div>
    </div>
  );
}
