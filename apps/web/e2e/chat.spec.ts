import { test, expect } from "@playwright/test";

// "llm" project — needs the LLM proxy (http://localhost:3001) up. Skippable
// entirely via `E2E_SKIP_LLM=1` (see playwright.config.ts), since these
// tests stream real model output and can be slower/flakier than the
// deterministic suite.

test("sending a message streams an assistant reply and shows a usage line", async ({ page }) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: "Switch", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Creative Writer/ }).click();

  await page.getByPlaceholder(/^Message /).fill("Reply with exactly the word OK.");
  await page.getByRole("button", { name: "Send", exact: true }).click();

  const messageList = page.locator("div.space-y-5.overflow-y-auto");
  const assistantBubble = messageList.locator("> div").last();

  // The usage line ("It read 1,215 tokens and wrote 310.") only renders once the stream's "done"
  // event lands, so waiting on it is also our signal streaming finished.
  await expect(page.getByText(/It read [\d,]+ tokens and wrote [\d,]+/)).toBeVisible({ timeout: 60_000 });
  await expect(assistantBubble).not.toBeEmpty();
});

test("code in a reply is a card that opens the file panel", async ({
  page,
}) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: "Switch", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: /Creative Writer/ }).click();

  const prompt = [
    "Reply with exactly three fenced code blocks and no other commentary:",
    '1) a fence tagged python containing: print("hi")',
    "2) a fence tagged vega-lite containing a minimal valid Vega-Lite JSON spec",
    "3) a fence tagged markdown containing: # Hello",
    "Use triple backticks for every fence, nothing outside the fences.",
  ].join("\n");

  await page.getByPlaceholder(/^Message /).fill(prompt);
  await page.getByRole("button", { name: "Send", exact: true }).click();

  await expect(page.getByText(/It read [\d,]+ tokens and wrote [\d,]+/)).toBeVisible({ timeout: 60_000 });

  // LLM output isn't guaranteed to produce exactly three fenced blocks, so this
  // only requires one file card (see components/results/message-parts.ts).
  await page.getByRole("button", { name: /^Open the / }).first().click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Download" })).toBeVisible();
});
