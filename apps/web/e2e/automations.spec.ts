import { test, expect } from "@playwright/test";

// Deterministic project: automations UI is CRUD against the API only, no
// LLM call. Delete asks "Yes, delete" inline. Both rows created here ARE
// cleaned up via the UI, unlike some other e2e specs in this suite.

test("creating a schedule automation lists it and can be deleted", async ({ page }) => {
  await page.goto("/automations");

  const name = `E2E schedule ${Date.now()}`;
  const scheduleForm = page.locator("form", { has: page.getByText("New automation") });
  await scheduleForm.getByPlaceholder("Name (e.g. Daily competitor scan)").fill(name);
  await scheduleForm
    .getByPlaceholder(/Describe the task/)
    .fill("Say good morning to the team.");
  // The default choice is Daily at 09:00 UTC, so no cron text is needed.
  await scheduleForm.getByRole("button", { name: "Create" }).click();

  const row = page.locator("li", { hasText: name });
  await expect(row).toBeVisible();

  // Delete now asks for an inline confirmation instead of a browser dialog.
  await row.getByRole("button", { name: "Delete", exact: true }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await expect(row).not.toBeVisible();
});

test("creating a webhook lists it, shows the one-time secret, and can be deleted", async ({
  page,
}) => {
  await page.goto("/automations");

  const name = `E2E webhook ${Date.now()}`;
  const webhookForm = page.locator("form", { has: page.getByText("New webhook") });
  await webhookForm.getByPlaceholder("Name (e.g. Zendesk ticket triage)").fill(name);
  await webhookForm.getByPlaceholder(/Goal template/).fill("Handle this: {payload}");
  await webhookForm.getByRole("button", { name: "Create" }).click();

  await expect(page.getByText(/copy the secret now/i)).toBeVisible();

  const row = page.locator("li", { hasText: name });
  await expect(row).toBeVisible();

  // Delete now asks for an inline confirmation instead of a browser dialog.
  await row.getByRole("button", { name: "Delete", exact: true }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await expect(row).not.toBeVisible();
});
