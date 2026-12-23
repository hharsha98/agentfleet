import { test, expect, type Page } from "@playwright/test";

// Deterministic project: the ⌘K / Ctrl+K command palette is pure client
// routing, no LLM or API dependency.

// The shortcut works as soon as the page's own code runs, which can be a
// moment after the page is drawn: press it again until the palette answers.
async function openPalette(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Command palette" });
  await expect(async () => {
    if (!(await dialog.isVisible())) await page.keyboard.press("ControlOrMeta+k");
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  return dialog;
}

test("command palette opens, filters, and navigates via Enter", async ({ page }) => {
  await page.goto("/");
  const dialog = await openPalette(page);

  const input = page.getByPlaceholder("Jump to…");
  // People type what they call it, not what the button says.
  await input.fill("kanban");
  await expect(page.getByRole("option", { name: /Missions/ })).toBeVisible();
  await expect(page.getByRole("option")).toHaveCount(1);

  await input.fill("voice");
  await expect(page.getByRole("option", { name: /Voice/ })).toBeVisible();
  // Filtering to "voice" should leave exactly the Voice command.
  await expect(page.getByRole("option")).toHaveCount(1);

  await input.press("Enter");
  await expect(page).toHaveURL(/\/voice$/);
  await expect(dialog).not.toBeVisible();
});

test("command palette closes on Escape after reopening", async ({ page }) => {
  await page.goto("/");
  const dialog = await openPalette(page);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();

  // Reopen after the first close to confirm the listener still works.
  await page.keyboard.press("ControlOrMeta+k");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
});
