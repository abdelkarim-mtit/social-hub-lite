import { test, expect } from "@playwright/test";

// End-to-end golden path through the real browser + real stack:
// register (API) → log in (UI) → dashboard → navigate → log out.
// 127.0.0.1 (not localhost) so we hit our API on IPv4, not another app on ::1.
const API = process.env.E2E_API_URL ?? "http://127.0.0.1:3001/api";

test("login, see dashboard, navigate and log out", async ({ page, request }) => {
  const email = `e2e_${Date.now()}@teste.dev`;
  const password = "senha12345";

  // Bootstrap a user through the public (open) registration API.
  const reg = await request.post(`${API}/auth/register`, {
    data: { email, name: "E2E Tester", password },
  });
  expect(reg.ok()).toBeTruthy();

  // Log in through the real UI (English is the default language).
  await page.goto("/");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  // Lands on the dashboard (fully i18n — English is the default).
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();

  // Navigate the sidebar — links are translated (.first(): mobile nav duplicates).
  await page.getByRole("link", { name: "Clients" }).first().click();
  await expect(page.getByRole("heading", { name: "Clients" })).toBeVisible();

  await page.getByRole("link", { name: "Team" }).first().click();
  await expect(page.getByRole("heading", { name: "Team" })).toBeVisible();

  // Log out → back to the login screen.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
});
