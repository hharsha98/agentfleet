import assert from "node:assert/strict";
import test from "node:test";

import { SAMPLE_MEETINGS, composeNotesRequest, parseAction, parseNotes, toChecklist } from "./notes";

const ANSWER = `## Decisions
- Launch discount is 10 percent for the first week.

## Action items
- [ ] Finish checkout testing (owner: Tom, due: Thursday)
- [ ] Ask Sam about the returns rules (owner: Priya, due: Monday)
- [ ] Write the launch email
- [x] Book the room (Owner: Maya)

## Open questions
- Does the cookie banner need an update?
- None`;

test("sections and action details are read", () => {
  const n = parseNotes(ANSWER);
  assert.ok(n);
  assert.equal(n.decisions.length, 1);
  assert.equal(n.questions.length, 1);
  assert.deepEqual(n.actions[0], { text: "Finish checkout testing", owner: "Tom", due: "Thursday" });
  assert.deepEqual(n.actions[2], { text: "Write the launch email", owner: undefined, due: undefined });
  assert.equal(n.actions[3].owner, "Maya");
});

test("owner and date are only taken when the answer says so", () => {
  assert.deepEqual(parseAction("Call the printer"), { text: "Call the printer", owner: undefined, due: undefined });
  assert.equal(parseAction("Send invoice, owner: Ana; due: 3 Feb").due, "3 Feb");
});

test("no sections, no notes", () => {
  assert.equal(parseNotes("Here is a summary of the meeting."), null);
  assert.equal(parseNotes(""), null);
});

test("copy as checklist", () => {
  const n = parseNotes(ANSWER);
  assert.ok(n);
  assert.equal(toChecklist(n, new Set([0])).split("\n")[0], "- [x] Finish checkout testing (owner: Tom, due: Thursday)");
  assert.equal(toChecklist(n).split("\n")[2], "- [ ] Write the launch email");
});

test("the request holds the notes and the chosen sections", () => {
  const r = composeNotesRequest("Anna: hi", ["Decisions"]);
  assert.match(r, /heading "Decisions"/);
  assert.doesNotMatch(r, /Open questions/);
  assert.match(r, /~~~\nAnna: hi\n~~~/);
  assert.match(composeNotesRequest(SAMPLE_MEETINGS[0].text, []), /owner: name, due: date/);
  assert.equal(SAMPLE_MEETINGS.length, 3);
});

import { crmStatus, parseCrm } from "./notes";

// The stand-in AI's answer in the shape the meeting-notes agent is told to write.
const CRM = `## Meeting notes: Acme

- **Attendee:** Jane Miller
- **Company:** Acme
- **Outcome:** positive; they want to move forward.
- **Next steps:** Send the demo invite; share pricing by Friday
- **Objections:** none raised beyond timing.
- **Competitors mentioned:** none.

> The CRM is not configured in this environment, so nothing was filed.`;

test("CRM notes become cards, and empty ones are left out", () => {
  const c = parseCrm(CRM);
  assert.ok(c);
  assert.deepEqual(c.cards.map((x) => x.title), ["Who was there", "What was decided", "To do"]);
  assert.deepEqual(c.cards[0].items, ["Jane Miller", "Company: Acme"]);
  assert.deepEqual(c.cards[2].items, ["Send the demo invite", "share pricing by Friday"]);
});

test("headings work too, and a lone line is not enough", () => {
  const c = parseCrm("### Attendees\n- Sam\n- Lee\n\n### Next steps\n- Call back Monday\n\n### Objections\nPrice is high.");
  assert.deepEqual(c?.cards.map((x) => x.title), ["Who was there", "To do", "Objections"]);
  assert.equal(parseCrm("- **Company:** Acme"), null);
  assert.equal(parseCrm("Thanks for the call."), null);
});

test("the CRM line comes from the tool's result", () => {
  assert.match(crmStatus([{ tool: "push_to_crm", preview: "CRM is not configured (set X). Contact that would be upserted" }]) ?? "", /not connected/);
  assert.equal(crmStatus([{ tool: "push_to_crm", preview: "Upserted contact to HubSpot (id 5)" }]), "Saved to the CRM.");
  assert.equal(crmStatus([{ tool: "web_search", preview: "x" }]), undefined);
  assert.equal(crmStatus([]), undefined);
});
