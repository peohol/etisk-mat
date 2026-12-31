/**
 * Oppgavetallene i menyen følger med når en handling er ferdig, uten sidebytte eller ny lasting.
 * Tallene er simulert, og skjemaet sendes tomt, så testen endrer ingenting i databasen.
 */
import { expect, test } from "@playwright/test";
import { siteIsClosed } from "../support/miljo";

test.describe("oppgavetallene i adminmenyen", () => {
  test.skip(!siteIsClosed, "Supabase ikke konfigurert – ingen innlogging/admin i dette miljøet.");

  test("oppdateres når en handling på siden er ferdig", async ({ page }) => {
    let questions = 2;
    await page.route("**/api/admin/oppgaver", (route) =>
      route.fulfill({
        json: { isAdmin: true, counts: { gaps: 0, questions, images: 0, total: questions } },
      }),
    );
    await page.goto("/admin/recipes/new");
    const adminMenu = page.locator(".emd-adminnav .em-navbadge");
    const mainMenu = page.locator(".emd-navtrigger .em-navbadge");
    await expect(adminMenu).toHaveText("2");
    await expect(mainMenu).toHaveText("2");

    questions = 1;
    await page.locator("#ny-oppskrift button[type=submit]").click();
    await expect(page).toHaveURL(/status=empty/);
    await expect(adminMenu).toHaveText("1");
    await expect(mainMenu).toHaveText("1");
  });
});
