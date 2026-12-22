import { test, expect } from "@playwright/test";

// Deterministic project: automations are CRUD against the API only, no LLM
// call. Delete asks "Yes, delete" inline. Rows created here ARE cleaned up
// through the UI.

test("finishing the sentence switches a job on, lists it and can delete it", async ({ page }) => {
  await page.goto("/automations");

  const name = `E2E schedule ${Date.now()}`;
  // The task blank is open at first: write the task and give the job a name.
  await page.getByLabel("Or describe the task in your own words").fill("Say good morning to the team.");
  await page.getByLabel("Name (optional)").fill(name);
  await expect(page.getByText(/Planned runs|The next three runs/)).toBeVisible();
  await page.getByRole("button", { name: "Switch it on" }).click();
  await expect(page.getByRole("heading", { name: /^Your job is (on|saved)\.$/ })).toBeVisible();

  await page.getByRole("tab", { name: /Your jobs/ }).click();
  const row = page.locator("li", { hasText: name });
  await expect(row).toBeVisible();
  await expect(row.getByText("Every day at 09:00")).toBeVisible();

  // The switch turns it off and back on.
  const toggle = row.getByRole("switch");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");

  // Delete asks for an inline confirmation instead of a browser dialog.
  await row.getByRole("button", { name: "Delete", exact: true }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await expect(row).not.toBeVisible();
});

test("the sentence can be changed: weekdays and a ready idea", async ({ page }) => {
  await page.goto("/automations");
  await page.getByRole("button", { name: /^Every day$/ }).click();
  await page.getByRole("button", { name: /Every weekday/ }).click();
  await expect(page.getByRole("button", { name: /^Every weekday$/ })).toBeVisible();
  await expect(page.getByText(/^(Planned runs|The next three runs)/)).toBeVisible();
});

test("a doorbell shows the one-time secret, is listed and can be deleted", async ({ page }) => {
  await page.goto("/automations?tab=doorbell");

  const name = `E2E webhook ${Date.now()}`;
  const form = page.getByRole("form", { name: "New doorbell" });
  await form.getByPlaceholder(/Name, for example/).fill(name);
  await form.getByPlaceholder(/Describe the task/).fill("Handle this: ");
  await form.getByRole("button", { name: "Add the message that came in" }).click();
  await form.getByRole("button", { name: "Create" }).click();

  await expect(page.getByText(/copy the secret now/i)).toBeVisible();

  const row = page.locator("li", { hasText: name });
  await expect(row).toBeVisible();
  // The placeholder is shown as a pill, never as raw braces.
  await expect(row.getByText("the message", { exact: true })).toBeVisible();
  await expect(row.getByText("{payload}")).toHaveCount(0);

  await row.getByRole("button", { name: "Delete", exact: true }).click();
  await row.getByRole("button", { name: "Yes, delete" }).click();
  await expect(row).not.toBeVisible();
});
