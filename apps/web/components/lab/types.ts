// Types for the Self-Improving Lab API (Contract 5). Every field the backend
// might leave out is typed as optional or nullable so the UI stays defensive.

export type LabAgentName =
  | "Triage"
  | "Writer"
  | "Reviewer"
  | "Evaluator"
  | "Coach"
  | "Lab";

export type LabPhase =
  | "baseline"
  | "team"
  | "evaluate"
  | "coach"
  | "retest"
  | "decide"
  | "finished";

export type LabEventKind =
  | "start"
  | "output"
  | "score"
  | "proposal"
  | "decision"
  | "retry"
  | "guard"
  | "budget"
  | "error";

export type RationaleItem = {
  change: "added" | "removed" | "edited" | string;
  text: string;
  why: string;
};

export type Playbook = {
  id: string;
  generation: number;
  parent_id: string | null;
  rules: string[];
  checklist: string[];
  rationale?: RationaleItem[] | null;
  // champion | candidate | rejected | retired (anything else, e.g. archived, is hidden)
  status: string;
  train_score: number | null;
  heldout_score: number | null;
  cycle_id?: string | null;
  created_at?: string;
  promoted_at?: string | null;
};

export type LabCase = {
  id: string;
  subject: string;
  message: string;
  customer?: string;
};

export type LabLimits = {
  max_calls: number;
  max_tokens: number;
  max_seconds: number;
  cycles_per_day: number;
  cycles_today: number;
};

export type LabState = {
  task: {
    name: string;
    company: string;
    description: string;
    team: { role: string; job: string }[];
    evaluator: string;
    coach: string;
  };
  rubric: { id: string; label: string }[];
  cases: { train: LabCase[]; heldout: LabCase[] };
  champion: Playbook | null;
  generations: Playbook[];
  active_cycle_id: string | null;
  limits: LabLimits;
  models?: { team?: string; coach?: string; judge?: string };
};

export type LabEvent = {
  i: number;
  t?: string;
  elapsed_ms: number;
  phase: LabPhase | string;
  agent: LabAgentName | string;
  case_id?: string | null;
  kind: LabEventKind | string;
  message: string;
  detail?: Record<string, unknown> | null;
};

export type CaseResult = {
  case_id: string;
  split: "train" | "heldout" | string;
  reply: string;
  checks: { id: string; label: string; passed: boolean }[];
  judge: { score: number; max: number; note?: string } | null;
  score: number | null;
  words?: number;
  error?: string | null;
};

export type Verdict = "recommended" | "overfit_warning" | "no_gain" | "failed";

export type CycleScores = {
  champion_train: number | null;
  champion_heldout: number | null;
  candidate_train: number | null;
  candidate_heldout: number | null;
};

export type CycleBudget = {
  calls: number;
  tokens: number;
  seconds: number;
  max_calls: number;
  max_tokens: number;
  max_seconds: number;
};

export type CycleBody = {
  id: string;
  status: "running" | "done" | "stopped" | "failed" | string;
  phase: LabPhase | string;
  started_at?: string;
  finished_at?: string | null;
  elapsed_ms: number;
  events: LabEvent[];
  next_after: number;
  champion_id?: string | null;
  candidate_id: string | null;
  scores: CycleScores;
  verdict: Verdict | null;
  verdict_reason?: string | null;
  case_results?: {
    champion?: Record<string, CaseResult>;
    candidate?: Record<string, CaseResult>;
  } | null;
  budget?: CycleBudget | null;
  summary?: string | null;
  error?: string | null;
  recorded?: boolean;
};

export type RecordedBody = {
  captured_at: string;
  real_duration_ms: number;
  note?: string;
  state_before: LabState;
  // Optional extras a recording may carry; the UI uses them when present.
  state_after?: LabState;
  cycle: CycleBody;
};
