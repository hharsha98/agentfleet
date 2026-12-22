import { test, expect, type Page } from "@playwright/test";

import { OVERFLOW_NAV_ITEMS, PRIMARY_NAV_ITEMS } from "../lib/app-nav-items";

// Deterministic project: no LLM calls, just page loads and static content.
//
// NOTE (Phase 12 B2): every /chat.../voice page below is now auth-gated
// (proxy.ts), but this whole suite runs signed in via the forged session
// cookie from e2e/auth.setup.ts (see playwright.config.ts's storageState),
// so these page-load checks pass the same as before the gate landed. There
// is still no full Google OAuth round trip driven here — the landing-page
// test below only asserts the sign-in *affordance* renders (the "Continue
// with Google" button). The signed-out path (no cookie) is covered
// separately by auth.spec.ts.

// Next.js always mounts a `<nextjs-portal>` custom element in dev mode (it's
// the dev-tools indicator, present even on a healthy page), so its mere
// presence isn't a signal. Its shadow DOM toast carries `data-error="true"`
// when a build/runtime error is showing, and a full-screen error dialog gets
// a `[data-nextjs-dialog]` node — Playwright's CSS engine pierces open
// shadow roots, so these locators reach inside it directly.
async function expectNoNextErrorOverlay(page: Page) {
  await expect(page.locator('[data-nextjs-toast][data-error="true"]')).toHaveCount(0);
  await expect(page.locator("[data-nextjs-dialog]")).toHaveCount(0);
  await expect(page.getByText(/Unhandled Runtime Error/i)).toHaveCount(0);
}

test("landing page renders the hero and a sign-in affordance", async ({ browser }) => {
  // The rest of this suite runs signed in (see the NOTE above), but this
  // test is specifically checking what an anonymous visitor sees, so it
  // opens its own fresh context rather than using the suite's default
  // (authed) storageState — otherwise UserMenu renders "Sign out" instead
  // of "Continue with Google" here.
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "team of AI agents",
  );
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expectNoNextErrorOverlay(page);
  await context.close();
});

test("changelog shows the release timeline", async ({ page }) => {
  await page.goto("/changelog");
  await expect(page.getByRole("heading", { name: /What.s new/, level: 1 })).toBeVisible();
  await expect(page.locator("ol > li").first()).toBeVisible();
  await expectNoNextErrorOverlay(page);
});

test("voice page: hosted mode (Vapi) shows the not-configured empty state", async ({ page }) => {
  await page.goto("/voice");
  await expect(page.getByRole("button", { name: /Tap and speak/ })).toBeVisible();
  // Browser voice is the default; the hosted flow sits quietly in the settings.
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("radio", { name: /Vapi/ }).click();
  // Config is fetched client-side when that mode opens, give it a moment.
  await expect(page.getByText("Voice is not configured")).toBeVisible({ timeout: 10_000 });
  await expectNoNextErrorOverlay(page);
});

test("voice page: typing a sentence works without a microphone", async ({ page }) => {
  await page.goto("/voice");
  await page.getByLabel("Or type your question").fill("What can you help me with?");
  await page.getByLabel("Or type your question").press("Enter");
  await expect(page.getByRole("list", { name: "Conversation" }).getByText("What can you help me with?")).toBeVisible({
    timeout: 20_000,
  });
  await expectNoNextErrorOverlay(page);
});

test("lab page: the recorded cycle waits, plays and ends with a verdict", async ({ page }) => {
  await page.goto("/lab");
  await expect(page.getByRole("heading", { name: /Watch an agent improve itself/, level: 1 })).toBeVisible();
  await expect(page.getByText(/Press Play to watch a real cycle/)).toBeVisible();
  await page.getByRole("radio", { name: "2x" }).click();
  await page.getByRole("button", { name: "Play the recorded cycle" }).click();
  await expect(page.getByRole("button", { name: "Play again" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "See the verdict" }).click();
  await expect(page.getByTestId("lab-verdict")).toBeVisible();
  await expectNoNextErrorOverlay(page);
});

const pageChecks: Array<{ path: string; check: (page: Page) => Promise<unknown> }> = [
  { path: "/chat", check: (p) => expect(p.getByText(/agents online/)).toBeVisible() },
  {
    path: "/documents",
    check: (p) =>
      expect(p.getByRole("heading", { name: /Give your agents something to read/, level: 1 })).toBeVisible(),
  },
  {
    path: "/missions",
    check: (p) =>
      expect(p.getByPlaceholder(/compare two note-taking apps/)).toBeVisible(),
  },
  {
    path: "/agents",
    check: (p) =>
      expect(p.getByRole("heading", { name: "Meet your agents.", level: 1 })).toBeVisible(),
  },
  {
    path: "/templates",
    check: (p) =>
      expect(p.getByRole("heading", { name: "Add a ready-made agent.", level: 1 })).toBeVisible(),
  },
  {
    path: "/evals",
    check: (p) =>
      expect(p.getByRole("heading", { name: /Give your agents an exam/, level: 1 })).toBeVisible(),
  },
  {
    path: "/guardrails",
    check: (p) =>
      expect(p.getByRole("heading", { name: /Try to trick an agent/, level: 1 })).toBeVisible(),
  },
  {
    path: "/usage",
    check: (p) =>
      expect(p.getByRole("heading", { name: /See what your agents use/, level: 1 })).toBeVisible(),
  },
  {
    path: "/automations",
    check: (p) =>
      expect(p.getByRole("heading", { name: /Let agents work without you/, level: 1 })).toBeVisible(),
  },
  {
    path: "/workflows",
    check: (p) =>
      expect(p.getByRole("heading", { name: /Chain agents together/, level: 1 })).toBeVisible(),
  },
  {
    path: "/playground",
    check: (p) =>
      expect(p.getByRole("heading", { name: /Put two models head to head/, level: 1 })).toBeVisible(),
  },
];

for (const { path, check } of pageChecks) {
  test(`${path} loads with its header and no Next error overlay`, async ({ page }) => {
    await page.goto(path);
    await check(page);
    await expectNoNextErrorOverlay(page);
  });
}

test("browser API config is same-origin /backend, not localhost", async ({
  request,
  page,
}) => {
  // Hosted-demo regression: if public-config tells the browser to call
  // localhost:8000, Chat (RSC) still works and every client page is dead.
  const res = await request.get("/api/public-config");
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { apiUrl: string };
  expect(body.apiUrl).toBe("/backend");
  expect(body.apiUrl).not.toContain("localhost");

  const hitsLocalApi: string[] = [];
  const backendHits: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("localhost:8000")) hitsLocalApi.push(req.url());
    if (req.url().includes("/backend/")) backendHits.push(req.url());
  });
  await page.goto("/missions");
  await expect(page.getByPlaceholder(/compare two note-taking apps/)).toBeVisible();
  await expect
    .poll(() => backendHits.some((u) => u.includes("/backend/api/v1/runs")))
    .toBeTruthy();
  expect(hitsLocalApi).toEqual([]);
});

test("signed-in primary nav exposes Chat, Missions, Workflows, Agents, Documents", async ({
  page,
}) => {
  // Hosted-demo regression: Chat SSE can work while the rest of the product
  // is missing from the shell (older web image, or a header that only
  // painted Chat). Desktop viewport matches this project's Playwright
  // config; phones use the Menu disclosure instead.
  await page.goto("/chat");
  const nav = page.getByRole("navigation", { name: "Primary" });
  for (const item of PRIMARY_NAV_ITEMS) {
    await expect(
      nav.getByRole("link", { name: item.label, exact: true }),
    ).toBeVisible();
  }

  await nav.getByRole("link", { name: "Workflows", exact: true }).click();
  await expect(page).toHaveURL(/\/workflows\/?$/);
  await expect(
    page.getByRole("heading", { name: /Chain agents together/, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Primary" }).getByRole("link", {
      name: "Workflows",
      exact: true,
    }),
  ).toHaveAttribute("aria-current", "page");

  await page
    .getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Agents", exact: true })
    .click();
  await expect(page).toHaveURL(/\/agents\/?$/);
  await expect(
    page.getByRole("heading", { name: "Meet your agents.", level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Build your own" })).toBeVisible();
});

test("Explore menu lists the rooms the primary row does not", async ({
  page,
}) => {
  await page.goto("/chat");
  await page.getByRole("button", { name: "Explore" }).click();
  const explore = page.getByRole("navigation", { name: "Explore" });
  for (const item of OVERFLOW_NAV_ITEMS) {
    const name = item.label;
    await expect(
      explore.getByRole("link", { name, exact: true }),
    ).toBeVisible();
  }
});

test("agent room offers View settings for builtins so Edit is not a 403 trap", async ({
  page,
}) => {
  await page.goto("/agents");
  await expect(
    page.getByRole("heading", { name: "Meet your agents.", level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Build your own" })).toBeVisible();
  // The technical actions sit behind the three-dots menu in the spotlight.
  await page.getByRole("button", { name: /^More about / }).click();
  await page.getByRole("button", { name: /View settings/ }).click();
  await expect(
    page.getByRole("heading", { name: "Built-in agent (read-only)" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish current" })).toHaveCount(0);
});

test("phone Menu lists every primary destination", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/chat");
  await expect(page.getByRole("navigation", { name: "Primary" })).toHaveCount(0);
  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("navigation", { name: "App destinations" });
  for (const item of PRIMARY_NAV_ITEMS) {
    await expect(
      menu.getByRole("link", { name: item.label, exact: true }),
    ).toBeVisible();
  }
});

