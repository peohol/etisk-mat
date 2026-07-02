/**
 * Adminperspektivet fra testbatteriet (docs/plans/produksjonsklargjoring.md, A1–A10).
 *
 * Uten legitimasjon dekkes A10 (fail-closed): /admin skal ALDRI rendre admin-innhold for en
 * uinnlogget/ikke-listet bruker – side-vakten (`requireAdminPage`) sender til innlogging.
 *
 * A1–A9 krever en admin-testbruker og gates på E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD: uten dem hopper
 * testene ærlig over seg selv (aldri falske rødt uten oppsett). Innloggingen bruker den ordinære
 * /konto-flyten (Supabase Auth) – ingen bakdører.
 */
import { expect, test } from "@playwright/test";

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL;
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD;

test.describe("A10 – adminflaten er fail-closed", () => {
  for (const path of ["/admin", "/admin/recipes/new", "/admin/pipeline", "/admin/gaps"]) {
    test(`uinnlogget besøk på ${path} sendes til innlogging`, async ({ page }) => {
      await page.goto(path);
      // Side-vakten redirecter til /konto?neste=… – admin-innhold skal aldri vises.
      await page.waitForURL(/\/konto/);
      await expect(page.locator("body")).not.toContainText("Trenger oppmerksomhet");
    });
  }
});

test.describe("A1 – admin-dashbordet (krever E2E_ADMIN_EMAIL/-PASSWORD)", () => {
  test.skip(
    !ADMIN_EMAIL || !ADMIN_PASSWORD,
    "E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD ikke satt – admin-flytene hoppes ærlig over.",
  );

  test("admin kan logge inn og se dashbordet", async ({ page }) => {
    await page.goto("/konto?neste=/admin");
    await page.getByLabel(/e-post/i).fill(ADMIN_EMAIL as string);
    await page.getByLabel(/passord/i).fill(ADMIN_PASSWORD as string);
    await page.getByRole("button", { name: /logg inn/i }).click();
    await page.waitForURL(/\/admin/);
    // Dashbordet «Trenger oppmerksomhet» + telletall (A1).
    await expect(page.getByText(/Trenger oppmerksomhet/i)).toBeVisible();
  });
});
