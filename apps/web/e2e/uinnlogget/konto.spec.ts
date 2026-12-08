/**
 * U9/U10 fra testbatteriet: auth-flyt + favoritter/handleliste for INNLOGGET bruker.
 *
 * Gated på E2E_USER_EMAIL/E2E_USER_PASSWORD (en eksisterende, vanlig testbruker i Supabase Auth):
 * uten dem hopper testene ærlig over seg selv. Vi REGISTRERER bevisst ikke nye brukere automatisk
 * (ett-miljø-oppsettet: dette er live-databasen – ingen testkonto-søppel).
 */
import { expect, test } from "@playwright/test";
import { siteIsClosed } from "../support/miljo";

const USER_EMAIL = process.env.E2E_USER_EMAIL;
const USER_PASSWORD = process.env.E2E_USER_PASSWORD;

test.describe("U9 – innlogging", () => {
  test.skip(
    !siteIsClosed,
    "Supabase ikke konfigurert – innlogging er ikke tilgjengelig i dette miljøet.",
  );

  test("kontosiden laster med innloggings-/registreringsskjema", async ({ page }) => {
    const response = await page.goto("/konto");
    expect(response?.ok()).toBe(true);
    await expect(page.getByLabel(/e-post/i).first()).toBeVisible();
    await expect(page.getByLabel(/passord/i).first()).toBeVisible();
  });

  test.describe("med testbruker (krever E2E_USER_EMAIL/-PASSWORD)", () => {
    test.skip(
      !USER_EMAIL || !USER_PASSWORD,
      "E2E_USER_EMAIL/E2E_USER_PASSWORD ikke satt – innloggede flyter hoppes ærlig over.",
    );

    test("bruker kan logge inn og se konto, favoritter og handleliste (U9/U10)", async ({
      page,
    }) => {
      await page.goto("/konto");
      await page
        .getByLabel(/e-post/i)
        .first()
        .fill(USER_EMAIL as string);
      await page
        .getByLabel(/passord/i)
        .first()
        .fill(USER_PASSWORD as string);
      await page.getByRole("button", { name: /logg inn/i }).click();
      // Innlogget tilstand: kontosiden viser ikke lenger innloggingsskjemaet.
      await expect(page.getByRole("button", { name: /logg ut/i })).toBeVisible({
        timeout: 15_000,
      });
      // U10: favoritter + handleliste laster for innlogget bruker (lagres på tvers av økter).
      // Mens siden er stengt (ADR 0166) ser heller ikke innloggede ikke-admins innhold – de skal
      // havne tilbake på kontosiden.
      for (const path of ["/favoritter", "/handleliste"]) {
        const response = await page.goto(path);
        expect(response?.ok()).toBe(true);
        const landed = new URL(page.url()).pathname;
        expect(landed).toBe(siteIsClosed ? "/konto" : path);
        await expect(page.locator("body")).not.toContainText("Application error");
      }
    });
  });
});
