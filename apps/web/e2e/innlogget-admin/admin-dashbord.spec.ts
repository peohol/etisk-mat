/**
 * A1 fra testbatteriet: admin ser dashbordet. Kjøres med admin-økten fra oppsettet
 * (e2e/support/miljo.ts) – innloggingen selv gikk gjennom den ordinære /konto-flyten der.
 */
import { expect, test } from "@playwright/test";
import { siteIsClosed } from "../support/miljo";

test.describe("A1 – admin-dashbordet", () => {
  test.skip(!siteIsClosed, "Supabase ikke konfigurert – ingen innlogging/admin i dette miljøet.");

  test("innlogget admin ser dashbordet", async ({ page }) => {
    const response = await page.goto("/admin");
    expect(response?.ok()).toBe(true);
    expect(new URL(page.url()).pathname).toBe("/admin");
    await expect(page.getByText(/Trenger oppmerksomhet/i)).toBeVisible();
  });
});
