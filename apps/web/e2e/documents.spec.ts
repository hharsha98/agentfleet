import { readFileSync } from "node:fs";
import path from "node:path";

import { test, expect } from "@playwright/test";

// Deterministic project: no LLM call. The API's local embedding model loads
// lazily on first use, so the first add can take a while.

const UNIQUE = `Harbour notes ${Date.now()}`;

test("add a note, find a passage, open the reader, delete it", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/documents");

  // Add a text note.
  await page.getByRole("button", { name: "Add something" }).first().click();
  await page.getByRole("button", { name: /Paste some text/ }).click();
  await page.getByLabel("Title").fill(UNIQUE);
  await page
    .getByLabel(/^Text/)
    .fill("The harbour ferry leaves at nine and the lighthouse keeper brings fresh bread on Tuesdays.");
  await page.getByRole("button", { name: "Save to my documents" }).click();
  await expect(page.getByText(/is now \d+ passages? on your map/)).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("Escape");

  // It shows on the map, and a question finds its passage.
  await expect(page.locator(`[data-tile][aria-label^="${UNIQUE}"]`)).toBeVisible();
  await page.locator("#ask-field").fill("When does the ferry leave?");
  await page.locator("#ask-field").press("Enter");
  await expect(page.getByText("Found in your files")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/passages? from \d+ documents? match/)).toBeVisible();

  // Open it in the reader at the found passage.
  await page.getByRole("button", { name: "Open in the document" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  // Delete it from the library (behind the three-dots menu, with a confirmation).
  const card = page.getByRole("listitem").filter({ hasText: UNIQUE });
  await card.getByRole("button", { name: /More for/ }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).first().click();
  await card.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(UNIQUE)).toHaveCount(0, { timeout: 15_000 });
});

test("add a file by choosing it, and refuse a wrong file type", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/documents?add=1");
  await page.locator('input[type="file"]').setInputFiles([
    { name: "sample.txt", mimeType: "text/plain", buffer: readFileSync(path.join(__dirname, "fixtures/sample.txt")) },
    { name: "picture.png", mimeType: "image/png", buffer: Buffer.from("not text") },
  ]);
  await expect(page.getByText(/picture\.png is not a PDF, TXT or MD file/)).toBeVisible();
  await expect(page.getByText(/Ready\. \d+ passages?/)).toBeVisible({ timeout: 60_000 });
});

test("an internal web address is refused in plain words", async ({ page }) => {
  await page.goto("/documents?add=1");
  await page.getByRole("button", { name: /A web page/ }).click();
  await page.getByLabel("Web address").fill("http://127.0.0.1:8000/health");
  await page.getByRole("button", { name: "Read this page" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(/internal addresses are blocked|cannot be read/i);
});
