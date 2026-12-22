import { test, expect } from "@playwright/test";

// "llm" project — needs the LLM proxy (http://localhost:3001) up. Skippable
// entirely via `E2E_SKIP_LLM=1` (see playwright.config.ts).

const API_URL = process.env.E2E_API_URL ?? "http://localhost:8000";

test("a duel shows two answers, how they compare and lets you vote", async ({ page }) => {
  // Fetch real, currently-available models from the API rather than
  // hardcoding one that might not exist behind the proxy. Phase 12 B1
  // requires Authorization on every /api/v1/* route, so this mints a token
  // from the web app's own /api/token route first — using `page.request`
  // (not the standalone `request` fixture) so the call carries the page's
  // storageState cookies, i.e. the same forged E2E session the browser use.
  const tokenRes = await page.request.get("/api/token");
  expect(tokenRes.ok()).toBeTruthy();
  const { token } = (await tokenRes.json()) as { token: string };

  const modelsRes = await page.request.get(`${API_URL}/api/v1/playground/models`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(modelsRes.ok()).toBeTruthy();
  const { models } = (await modelsRes.json()) as { models: string[] };
  expect(models.length).toBeGreaterThanOrEqual(2);

  await page.goto("/playground");

  await page.getByRole("textbox", { name: "Or write your own" }).fill("Reply with exactly the word OK.");

  // Surprise me picks two different models from the list.
  await page.getByRole("button", { name: "Surprise me" }).click();

  await page.getByRole("button", { name: "Start the duel" }).last().click();

  // Both sides answer (or one says why not), then the comparison and the vote appear.
  await expect(page.getByRole("heading", { name: "How they compare" })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("region", { name: /^First answer/ })).toBeVisible();
  await expect(page.getByRole("region", { name: /^Second answer/ })).toBeVisible();
  await expect(page.getByRole("group", { name: "Which answer is better?" })).toBeVisible();

  await page.getByRole("button", { name: /Both good/ }).click();
  await expect(page.getByText("You said both were good.")).toBeVisible();
});
