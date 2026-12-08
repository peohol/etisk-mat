/**
 * Adminperspektivet fra testbatteriet (docs/plans/produksjonsklargjoring.md, A1–A10).
 *
 * A10 (fail-closed): /admin skal ALDRI rendre admin-innhold for en uinnlogget/ikke-listet bruker –
 * side-vakten (`requireAdminPage`) sender til innlogging. Admin-dashbordet (A1) testes som innlogget
 * admin i innlogget-admin/admin-dashbord.spec.ts.
 */
import { expect, test } from "@playwright/test";
import { siteIsClosed } from "../support/miljo";

test.describe("A10 – adminflaten er fail-closed", () => {
  test.skip(
    !siteIsClosed,
    "Supabase ikke konfigurert – ingen innlogging/admin-vakt i dette miljøet.",
  );

  for (const path of ["/admin", "/admin/recipes/new", "/admin/pipeline", "/admin/gaps"]) {
    test(`uinnlogget besøk på ${path} sendes til innlogging`, async ({ page }) => {
      await page.goto(path);
      // Side-vakten redirecter til /konto?neste=… – admin-innhold skal aldri vises.
      await page.waitForURL(/\/konto/);
      await expect(page.locator("body")).not.toContainText("Trenger oppmerksomhet");
    });
  }
});
