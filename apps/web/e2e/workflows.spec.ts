import { test, expect, type Page } from "@playwright/test";

// Deterministic project: saving and checking a workflow are plain CRUD plus a
// compile check in the API, no AI involved. This spec must NEVER press the
// real Run button (it starts a mission and spends AI tokens). Where Run is
// tested, the confirmation is cancelled with "Not now".
//
// Everything is addressed by role and name, so a restyle does not break it.
// The agent picker keeps data-testid="agent-palette".

async function deleteFromYours(page: Page, name: string) {
  await page.goto("/workflows?tab=yours");
  const card = page.getByRole("heading", { name, exact: true }).locator("xpath=ancestor::div[contains(@class,'lit')][1]");
  await card.getByRole("button", { name: `Delete ${name}` }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Yes, delete it" }).click();
  await expect(page.getByRole("heading", { name, exact: true })).toHaveCount(0);
}

test("the list page shows the machine, the examples and the way to build", async ({ page }) => {
  await page.goto("/workflows");
  await expect(page.getByRole("heading", { level: 1, name: /Chain agents together/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Run this one" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open and change it" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Build your own" })).toBeVisible();

  // Another example changes the machine.
  const second = page.getByRole("button", { name: "Competitor teardown", exact: true });
  await second.click();
  await expect(second).toHaveAttribute("aria-pressed", "true");

  await expect(page.getByRole("tab", { name: "Examples" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open", exact: true }).first()).toBeVisible();
});

test("the preview plays without calling anything and says so", async ({ page }) => {
  await page.goto("/workflows");
  await page.getByRole("button", { name: "Play a preview" }).click();
  await expect(page.getByText("Preview, nothing is running")).toBeVisible();
});

test("Run asks first, and Not now stops it", async ({ page }) => {
  await page.goto("/workflows");
  await page.getByRole("button", { name: "Run this one" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Not now" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/workflows/);
});

test("/workflows/new opens an unsaved builder and does not create a row", async ({ page }) => {
  await page.goto("/workflows/new");
  await expect(page).toHaveURL(/\/workflows\/new$/);
  await expect(page.locator(".react-flow")).toBeVisible();
  await expect(page.getByText("Not saved yet")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where do you want to start?" })).toBeVisible();
  await expect(page.getByPlaceholder("Workflow name")).toHaveValue("");
});

test("builds from a starter, saves, checks, and leaves nothing behind", async ({ page }) => {
  const name = `E2E workflow ${Date.now()}`;
  await page.goto("/workflows/new");
  await page.getByRole("button", { name: /Research, check, write/ }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(3);
  await expect(page.getByTestId("order-sentence")).toContainText("then");

  await page.getByPlaceholder("Workflow name").fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows\/(?!new$)[^/]+$/);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Check", exact: true }).click();
  await expect(page.getByRole("region", { name: "Check result" })).toContainText(/All good|to fix/);
  await expect(page.locator('[data-node-invalid="true"]')).toHaveCount(0);

  await deleteFromYours(page, name);
});

test("adds a step from the picker, undoes it and redoes it", async ({ page }) => {
  await page.goto("/workflows/new");
  await page.getByRole("button", { name: "Add a step" }).first().click();
  const palette = page.getByTestId("agent-palette");
  await expect(palette.getByRole("button").first()).toBeVisible();
  await palette.getByRole("button").first().click();
  await expect(page.locator(".react-flow__node")).toHaveCount(1);

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.locator(".react-flow__node")).toHaveCount(1);
});

test("a selected step opens the side panel with the connection toggles", async ({ page }) => {
  await page.goto("/workflows/new");
  await page.getByRole("button", { name: /Research, check, write/ }).click();
  await page.locator(".react-flow__node").nth(1).click();
  await expect(page.getByText("What should this step do?")).toBeVisible();
  await expect(page.getByTestId("connect-select")).toBeVisible();
  await expect(page.getByTestId("outgoing-edges")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByText("What should this step do?")).toHaveCount(0);
});

test("leaving with unsaved changes asks first", async ({ page }) => {
  await page.goto("/workflows/new");
  await page.getByRole("button", { name: /Watch a competitor/ }).click();
  await page.getByRole("link", { name: "All workflows" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Leave without saving?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Stay here" }).click();
  await expect(page).toHaveURL(/\/workflows\/new$/);
});

test("a phone gets a real step list editor", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/workflows/new");
  await expect(page.locator(".react-flow")).toHaveCount(0);
  await page.getByRole("button", { name: /Research, check, write/ }).click();
  const steps = page.getByRole("list").filter({ has: page.getByRole("button", { name: /^\d/ }) });
  await expect(steps).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a step" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Check", exact: true })).toBeVisible();
});
