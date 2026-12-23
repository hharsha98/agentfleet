import assert from "node:assert/strict";
import test from "node:test";

import { NAME_LIMIT, nameRoom, STAGE_SIZES, stageScale } from "@/components/room/stage-layout";

import { planStage, type Spot } from "./stage-places";

type Rect = { who: string; left: number; right: number; top: number; bottom: number };

const TOOL_NAMES = ["Web search", "Page reader", "Your documents", "Sales database", "YouTube", "Slack", "CRM", "Another tool"];
const SITE_NAMES = ["clinicaltrials.gov", "analyticsvidhya.com", "a-very-long-website-name.example.org", "heise.de", "youtube.com"];

/** The tile and its name as the picture draws them: 8 px gap, 13 px letters (12 on a phone). */
function drawn(who: string, spot: Omit<Spot, "nameWidth"> & { nameWidth?: number }, size: "sm" | "md" | "lg", w: number, h: number, oneLine: boolean) {
  const scale = stageScale(w);
  const half = STAGE_SIZES[scale].tile[size] / 2;
  const x = (spot.x / 100) * w;
  const y = (spot.y / 100) * h;
  const phone = scale === "small";
  const limit = Math.min(size === "lg" ? NAME_LIMIT.lg : phone ? NAME_LIMIT.phone : NAME_LIMIT.md, nameRoom(spot.x, w, spot.nameWidth));
  const text = who.length * (phone ? 6.5 : 7) + 12;
  const lines = !oneLine && text > limit ? 2 : 1;
  const width = Math.min(text, limit);
  const tile: Rect = { who: `tile ${who}`, left: x - half, right: x + half, top: y - half, bottom: y + half };
  const name: Rect = { who: `name ${who}`, left: x - width / 2, right: x + width / 2, top: y + half + 8, bottom: y + half + 8 + lines * 16.25 + 4 };
  return [tile, name];
}

function clashes(rects: Rect[], w: number, h: number): string[] {
  const out: string[] = [];
  rects.forEach((a, i) => {
    if (a.top < 0 || a.bottom > h || a.left < 0 || a.right > w) out.push(`${a.who} leaves the picture`);
    for (const b of rects.slice(i + 1)) {
      if (a.who.slice(5) === b.who.slice(5)) continue;
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0) out.push(`${a.who} / ${b.who}`);
    }
  });
  return out;
}

/** The smallest and the largest height the picture can have, without its caption bar. */
function heights(css: string, bar: number): number[] {
  return [...css.matchAll(/(\d+)px/g)].map((m) => Number(m[1]) - bar);
}

for (const compact of [false, true]) {
  for (let count = 1; count <= 8; count++) {
    test(`${compact ? "phone" : "wide"}: ${count} tools, nothing covers anything`, () => {
      const plan = planStage(count, { compact, sources: true });
      assert.equal(plan.items.length, count);
      for (const w of compact ? [312, 342, 382, 470, 496, 528, 591] : [544, 592, 720, 864, 880, 975, 1160]) {
        for (const h of heights(plan.height, compact ? 60 : 48)) {
          const rects = [
            ...drawn("Meeting Notes to CRM", plan.agent, "lg", w, h, true),
            ...plan.items.flatMap((s, i) => drawn(TOOL_NAMES[i], s, "md", w, h, false)),
            ...plan.slots.flatMap((s, i) => drawn(SITE_NAMES[i], s, "sm", w, h, true)),
          ];
          assert.deepEqual(clashes(rects, w, h), [], `${w} x ${h}`);
        }
      }
    });
  }
}

test("up to three tools leave room for what they find, more tools do not", () => {
  assert.equal(planStage(1, { compact: false, sources: true }).slots.length, 3);
  assert.equal(planStage(3, { compact: false, sources: true }).slots.length, 5);
  assert.equal(planStage(4, { compact: false, sources: true }).slots.length, 0);
  assert.equal(planStage(3, { compact: true, sources: true }).slots.length, 0);
  assert.equal(planStage(3, { compact: false, sources: false }).slots.length, 0);
});
