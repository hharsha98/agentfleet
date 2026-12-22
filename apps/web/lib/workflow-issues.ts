// Plain-words copy for the nine things the workflow checker can report.
//
// The checker (apps/api/app/services/workflow_compiler.py) answers with a short
// internal code per finding. This module is the one place each code becomes a
// sentence a first-time visitor can act on, plus the next thing to click. The
// codes themselves are never shown. Codes are the complete set documented on
// WorkflowIssue in apps/api/app/schemas.py:
//   problems: duplicate_id, empty, self_loop, dangling_edge, unknown_agent, cycle
//   tips:     orphan_node, wide_fan_in, empty_instruction
export type WorkflowIssueCopy = {
  /** What is wrong, in one sentence. */
  sentence: string;
  /** The next click that fixes it. Named after real controls in the builder. */
  fix: string;
};

const ISSUE_COPY: Record<string, WorkflowIssueCopy> = {
  // --- problems (nothing will run) ------------------------------------------
  duplicate_id: {
    sentence: "Two steps are mixed up with each other, so the app cannot tell them apart.",
    fix: "Delete one of them and add it again.",
  },
  empty: {
    sentence: "There are no steps yet, so there is nothing to run.",
    fix: "Press Add a step, or start from one of the three ideas on the canvas.",
  },
  self_loop: {
    sentence: "A step is waiting for its own result.",
    fix: "Select it and switch off the step that links back to it under Uses results from.",
  },
  dangling_edge: {
    sentence: "A link points at a step that is no longer there.",
    fix: "Select the step the link starts from and switch the missing one off under Uses results from.",
  },
  unknown_agent: {
    sentence: "A step uses an agent that no longer exists.",
    fix: "Select the step and press Change to pick another agent.",
  },
  cycle: {
    sentence: "These steps wait for each other in a loop, so none of them can go first.",
    fix: "Select one of them and switch off a step under Uses results from.",
  },

  // --- tips (it still runs, but check it) -----------------------------------
  orphan_node: {
    sentence: "A step is not linked to anything, so it runs on its own at the very start.",
    fix: "If it should wait for another step, select it and switch that step on under Uses results from.",
  },
  wide_fan_in: {
    sentence: "A step waits for four or more others, and only the first part of each result reaches it.",
    fix: "Add a step in the middle that sums some of them up first, or drop the least important links.",
  },
  empty_instruction: {
    sentence: "A step has no instruction, so its agent only sees the name of the step.",
    fix: "Select the step and write what it should do.",
  },
};

// A fallback rather than a throw: the API owns this list and could add a code
// before the web app knows it.
const UNKNOWN: WorkflowIssueCopy = {
  sentence: "The checker found something it could not explain in plain words.",
  fix: "Look at the highlighted steps and try changing them.",
};

export function issueCopy(code: string): WorkflowIssueCopy {
  return ISSUE_COPY[code] ?? UNKNOWN;
}
