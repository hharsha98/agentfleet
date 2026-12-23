// The request each bench sends when nobody touches anything. The studio uses
// these to record one real run per agent with exactly the text the lens expects.

import { composeDataRequest, DEFAULT_QUESTION } from "./analyst/ask-data";
import { defaultArchitectRequest } from "./architect/blocks";
import { composeClaimRequest, EXAMPLE_CLAIMS } from "./fact/verdict";
import { composeNotesRequest, SAMPLE_MEETINGS } from "./meeting/notes";
import { composePlanRequest, DEFAULT_GOAL } from "./plan/plan";
import { composeResearchRequest, DEFAULT_QUESTIONS, DEFAULT_ITEMS, kindFor } from "./research/evidence";
import { composeReviewRequest, SAMPLES } from "./review/findings";
import { composeVideoRequest, DEFAULT_VIDEO_BRIEF } from "./youtube/video-logic";
import { composeWriterRequest, defaultWriterState } from "./writer/writer-logic";

export function defaultRequestFor(slug: string): string | null {
  switch (slug) {
    case "system-architect":
      return defaultArchitectRequest();
    case "data-analyst":
    case "sql-analytics":
      return composeDataRequest(DEFAULT_QUESTION);
    case "youtube-research":
      return composeVideoRequest(DEFAULT_VIDEO_BRIEF);
    case "fact-checker":
      return composeClaimRequest(EXAMPLE_CLAIMS[0]);
    case "code-reviewer":
      return composeReviewRequest(SAMPLES[0].code, ["Bugs", "Security"], SAMPLES[0].language);
    case "deep-research":
    case "market-intelligence":
    case "clinical-research":
    case "patent-scout":
    case "competitor-monitor":
    case "web-navigator":
      return composeResearchRequest(slug, {
        question: DEFAULT_QUESTIONS[slug],
        output: "report",
        depth: "normal",
        recency: "any",
        items: DEFAULT_ITEMS[kindFor(slug)],
      });
    case "creative-writer":
    case "outreach":
      return composeWriterRequest(slug, defaultWriterState(slug));
    case "meeting-notes":
      return composeNotesRequest(SAMPLE_MEETINGS[0].text, ["Decisions", "Action items", "Open questions"]);
    case "orchestrator":
      return composePlanRequest(DEFAULT_GOAL, 5);
    default:
      return null;
  }
}
