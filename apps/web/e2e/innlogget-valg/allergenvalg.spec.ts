/**
 * Et allergen leseren velger bort, skal gjelde på neste side uansett hvor fort leseren går videre
 * (#737). Med Supabase lagres valget på kontoen til testadmin-en, uten i nettleseren.
 *
 * Eget prosjekt som kjører etter innholdstestene: valgene ligger på den felles testadmin-en og ville
 * ellers skjult oppskrifter for dem. Hver test rydder opp etter seg ved å slå av «Husk valgene mine».
 */
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_STATE_PATH, siteIsClosed } from "../support/miljo";

const ALLERGEN = "Svoveldioksid og sulfitt";

// Én om gangen: testene deler kontoen.
test.describe.configure({ mode: "default" });

const isSave = (request: { method(): string }) => request.method() === "POST";

/** Filteret i oppskriftslista viser de valgte allergenene. */
async function expectFilter(page: Page, active: boolean, allergen = ALLERGEN) {
  await expect(page.getByRole("heading", { name: "Oppskrifter", level: 1 })).toBeVisible();
  const rail = page.locator("aside.emd-rail");
  await expect(rail.getByRole("checkbox", { name: "Vis allergeninfo" })).toBeEnabled();
  await expect(rail.getByText(allergen, { exact: true })).toHaveCount(active ? 1 : 0);
}

/** Går videre med en vanlig lenke i menyen, uten at siden lastes på nytt. */
async function followRecipesLink(page: Page) {
  await page.getByRole("button", { name: "Utforsk" }).click();
  await page.locator('a[href="/oppskrifter"]:visible').first().click();
}

const chooseAllergen = async (page: Page, allergen = ALLERGEN) => {
  await page.goto("/allergener");
  await page.getByRole("checkbox", { name: allergen }).check();
};

test.describe("valget gjelder på neste side", () => {
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.goto("/allergener");
    const remember = page.getByRole("checkbox", { name: "Husk valgene mine" });
    await expect(remember).toBeEnabled();
    // Et valg som ikke kom frem, lagres på nytt når siden åpnes. La det bli ferdig før vi glemmer alt.
    await page.waitForLoadState("networkidle");
    const deleted = siteIsClosed
      ? page.waitForResponse((response) => isSave(response.request()))
      : null;
    await remember.uncheck();
    await deleted;
  });

  test("når leseren følger en lenke med en gang", async ({ page }) => {
    await chooseAllergen(page);
    await followRecipesLink(page);
    await expectFilter(page, true);
  });

  test("når neste side lastes på nytt med en gang, og når valget fjernes igjen", async ({
    page,
  }) => {
    await chooseAllergen(page);
    await page.goto("/oppskrifter");
    await expectFilter(page, true);

    await page.goto("/allergener");
    await page.getByRole("checkbox", { name: ALLERGEN }).uncheck();
    await page.goto("/oppskrifter");
    await expectFilter(page, false);
  });

  test("når lagringen på kontoen ikke kommer frem", async ({ page }) => {
    await page.route("**/*", (route) =>
      isSave(route.request()) ? route.abort() : route.fallback(),
    );
    await chooseAllergen(page);
    await followRecipesLink(page);
    await expectFilter(page, true);
    await page.goto("/hva-kan-jeg-lage");
    await page.goto("/oppskrifter");
    await expectFilter(page, true);

    // Når lagringen virker igjen, kommer valget på kontoen av seg selv, uten at leseren gjør noe.
    test.skip(!siteIsClosed, "Uten innlogging er det ingen konto å lagre på.");
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.goto("/oppskrifter", { waitUntil: "networkidle" });
    await page.evaluate(() => window.localStorage.clear());
    await page.goto("/oppskrifter");
    await expectFilter(page, true);
  });

  test("når det er gjort på en annen enhet mens siden sto åpen her", async ({ page, browser }) => {
    test.skip(!siteIsClosed, "Uten innlogging er det ingen konto å dele valg på.");
    await chooseAllergen(page, "Lupin");
    await page.waitForLoadState("networkidle");

    const phone = await browser.newContext({ storageState: ADMIN_STATE_PATH });
    const phonePage = await phone.newPage();
    await chooseAllergen(phonePage);
    await phonePage.waitForLoadState("networkidle");
    await phone.close();

    await page.getByRole("checkbox", { name: "Selleri" }).check();
    await page.goto("/oppskrifter");
    for (const allergen of ["Lupin", ALLERGEN, "Selleri"]) await expectFilter(page, true, allergen);
  });
});

test.describe("før siden er klar", () => {
  test.use({ javaScriptEnabled: false });

  test("kan ingenting velges, så et valg ikke går tapt", async ({ page }) => {
    await page.goto("/allergener");
    await expect(page.getByRole("checkbox", { name: ALLERGEN })).toBeDisabled();
  });
});
