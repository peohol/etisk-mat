/**
 * U9/U10 fra testbatteriet: auth-flyt + favoritter/handleliste for INNLOGGET bruker.
 *
 * Gated på E2E_USER_EMAIL (en eksisterende, vanlig testbruker i Supabase Auth):
 * uten dem hopper testene ærlig over seg selv. Vi REGISTRERER bevisst ikke nye brukere automatisk
 * (ett-miljø-oppsettet: dette er live-databasen – ingen testkonto-søppel).
 */
import { expect, test } from "@playwright/test";
import { authAdminAccess, siteIsClosed } from "../support/miljo";
import { loginPath } from "../support/testadmin";

const USER_EMAIL = process.env.E2E_USER_EMAIL;
const access = authAdminAccess();

test.describe("U9 – innlogging", () => {
  test.skip(
    !siteIsClosed,
    "Supabase ikke konfigurert – innlogging er ikke tilgjengelig i dette miljøet.",
  );

  test("kontosiden laster med innloggingsskjema", async ({ page }) => {
    const response = await page.goto("/konto");
    expect(response?.ok()).toBe(true);
    await expect(page.getByLabel(/e-post/i).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Send kode" })).toBeVisible();
  });

  test.describe("med testbruker (krever E2E_USER_EMAIL)", () => {
    test.skip(
      !USER_EMAIL || !access,
      "E2E_USER_EMAIL ikke satt – innloggede flyter hoppes ærlig over.",
    );

    test("bruker kan logge inn og se konto, favoritter og handleliste (U9/U10)", async ({
      page,
    }) => {
      await page.goto(await loginPath(access!, USER_EMAIL as string, "/konto"));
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
