import assert from "node:assert/strict";
import test from "node:test";

import { fitScale, layoutAll, MIN_READABLE, pickDense, pickLayout } from "./choose-direction";
import { parseMermaid } from "./parse-mermaid";

function diagram(src: string) {
  const r = parseMermaid(src);
  assert.ok(r.ok);
  return r.diagram;
}

const CHAIN = diagram("flowchart LR\nA[Web app] --> B[API] --> C[Worker] --> D[Database]\nC --> E[Queue]");
const WIDE_FAN = diagram(
  "flowchart TB\nA[Gateway] --> B1[One]\nA --> B2[Two]\nA --> B3[Three]\nA --> B4[Four]\nA --> B5[Five]\nA --> B6[Six]\nA --> B7[Seven]",
);

test("both directions are laid out, and the pick never loses to the other one", () => {
  for (const d of [CHAIN, WIDE_FAN]) {
    const both = layoutAll(d)[0];
    for (const width of [340, 560, 730, 1100]) {
      const p = pickLayout(both, width, 620);
      const other = p.direction === "LR" ? both.TB : both.LR;
      assert.ok(p.fit >= fitScale(other, width, 620) - 1e-9, `width ${width}`);
    }
  }
});

test("a narrow frame turns a long chain upright, a wide frame keeps it sideways", () => {
  const both = layoutAll(CHAIN)[0];
  assert.equal(pickLayout(both, 340, 720).direction, "TB");
  assert.equal(pickLayout(both, 1400, 400).direction, "LR");
});

test("a tie goes to the direction the author wrote", () => {
  const both = layoutAll(CHAIN)[0];
  const same = { LR: both.LR, TB: both.LR };
  assert.equal(pickLayout(same, 800, 600, "LR").direction, "LR");
  assert.equal(pickLayout(same, 800, 600, "TB").direction, "TB");
});

const BIG = diagram(
  "flowchart TB\nsubgraph U[People]\nA[Web app]\nB[Phone app]\nend\nsubgraph F[Front door]\nC[Login]\nD[API gateway]\nend\nsubgraph S[Services]\nE[Backend]\nG[AI assistant]\nend\nsubgraph D2[Data]\nH[Database]\nI[Cache]\nend\nA --> C\nB --> C\nC --> D\nD --> E\nD --> G\nE --> H\nE --> I",
);

test("denser spacing is tried in order and the first readable one wins", () => {
  const all = layoutAll(BIG);
  assert.equal(all.length, 3);
  // Tighter spacing makes the drawing shorter.
  assert.ok(all[2].TB.height < all[0].TB.height);
  for (const [w, h] of [[570, 620], [730, 620], [1100, 620]] as const) {
    const p = pickDense(all, w, h);
    if (p.readable) {
      assert.ok(p.fit >= MIN_READABLE);
      for (let l = 0; l < p.level; l++) assert.ok(pickLayout(all[l], w, h).fit < MIN_READABLE, `level ${l} would have fit at ${w}`);
    } else {
      assert.equal(p.level, 2);
    }
  }
});

test("when nothing is readable the tightest spacing is returned, flagged unreadable", () => {
  const p = pickDense(layoutAll(BIG), 120, 200);
  assert.equal(p.readable, false);
  assert.equal(p.level, 2);
});
