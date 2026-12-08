/**
 * ADR 0166: hele siden er inntil videre stengt – bare innloggede admins ser innhold. Uinnloggede
 * besøkende skal sendes til innloggingssiden med `neste` satt, og ALDRI se innholdet. Unntakene
 * (innlogging, auth-flyt, robots.txt) må fortsatt virke, ellers kan ingen logge inn.
 *
 * Gjelder bare når Supabase er konfigurert (samme vilkår som middleware); ellers er siden åpen
 * med vilje (lokal utvikling) og testene hopper ærlig over seg selv.
 */
import { expect, test } from "@playwright/test";
import { siteIsClosed } from "../support/miljo";

/** Innholdssider som skal være stengt (et representativt utvalg av hver sidetype). */
const CLOSED_PAGES = [
  "/",
  "/oppskrifter",
  "/ingredienser",
  "/sok",
  "/hva-kan-jeg-lage",
  "/allergener",
  "/metode",
  "/kilder",
  "/about",
  "/favoritter",
  "/handleliste",
  "/sitemap.xml",
] as const;

test.describe("ADR 0166 – siden er stengt for uinnloggede", () => {
  test.skip(
    !siteIsClosed,
    "Supabase ikke konfigurert – siden er åpen med vilje (lokal utvikling).",
  );

  for (const path of CLOSED_PAGES) {
    test(`${path} sender til innlogging uten å vise innhold`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.ok()).toBe(true);
      const landed = new URL(page.url());
      expect(landed.pathname).toBe("/konto");
      expect(landed.searchParams.get("neste")).toBe(path);
      // Det som vises er innloggingssiden – ikke innholdet.
      await expect(page.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
      await expect(page.getByLabel(/e-post/i).first()).toBeVisible();
    });
  }

  test("robots.txt er åpen og ber søkeroboter holde seg unna", async ({ request }) => {
    const response = await request.get("/robots.txt", { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(await response.text()).toMatch(/Disallow:\s*\/\s*$/m);
  });
});
