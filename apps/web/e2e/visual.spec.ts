import { test, expect } from "@playwright/test";

// Visual regression: compares the login page against a committed baseline image.
// Baselines are machine/OS/font dependent — regenerate with --update-snapshots.
test("login page matches its visual baseline", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveScreenshot("login.png", { maxDiffPixelRatio: 0.02 });
});
