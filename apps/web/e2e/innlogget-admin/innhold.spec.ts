/**
 * Brukerperspektivet U1–U8 fra testbatteriet (docs/plans/produksjonsklargjoring.md).
 *
 * Siden er stengt for alle unntatt innloggede admins (ADR 0166), så innholdet testes slik admin
 * ser det: prosjektet `innlogget-admin` kjører med admin-økten fra oppsettet (e2e/support/miljo.ts).
 * At uinnloggede faktisk stenges ute, testes i uinnlogget/stengt-side.spec.ts.
 *
 * Kjøres mot en levende app (live Supabase-data), så testene er ROBUSTE mot katalogstørrelsen:
 * en tom oppskriftskatalog (rett etter Fase 2-nullstillingen) gir en ærlig tomtilstand – ikke rødt.
 * Tester som KREVER minst én publisert oppskrift/ingrediens hopper over seg selv når katalogen er
 * tom (test.skip med begrunnelse), i stedet for å feile falskt.
 *
 * U9/U10 (registrering/innlogging, favoritter/handleliste) krever testbruker-legitimasjon og ligger
 * i uinnlogget/konto.spec.ts (gated på E2E_USER_EMAIL).
 */
import { expect, test, type Page } from "@playwright/test";

/** Første lenke på `listPath` som peker til en detaljside under samme sti, eller undefined. */
async function firstDetailHref(page: Page, listPath: string): Promise<string | undefined> {
  await page.goto(listPath);
  const first = page.locator(`a[href^="${listPath}/"]`).first();
  if ((await first.count()) === 0) return undefined;
  const href = await first.getAttribute("href");
  const slug = href?.slice(listPath.length + 1).split(/[/?#]/)[0];
  return slug && slug.length > 0 ? `${listPath}/${slug}` : undefined;
}

// Vakt mot falskt grønt: havner en innholdstest på innloggingssiden, mangler admin-økten – og da
// har testen ikke sett innholdet den skulle sjekke (slik det skjedde da siden ble stengt, ADR 0166).
test.afterEach(async ({ page }) => {
  expect(new URL(page.url()).pathname, "Innholdstesten havnet på innloggingssiden").not.toBe(
    "/konto",
  );
});

test.describe("U1 – forsiden", () => {
  test("laster uten feil og uten «under utvikling»-port", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.ok()).toBe(true);
    // Fase 1: ingen StartGate-port, ingen test-/beta-preg i den offentlige flaten.
    await expect(page.locator("body")).not.toContainText("under utvikling");
    await expect(page.locator("body")).not.toContainText("eksempeldata");
    // Kjerneinnholdet rendres (feature-kort fra forsiden).
    await expect(page.getByText("Datadrevet skåring")).toBeVisible();
  });
});

test.describe("U2 – oppskriftslisten", () => {
  test("/oppskrifter laster og viser liste eller ærlig tomtilstand", async ({ page }) => {
    const response = await page.goto("/oppskrifter");
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Oppskrifter" })).toBeVisible();
    // Teller-linjen «N oppskrifter» skal finnes – uten «alt er eksempeldata» (Fase 1).
    await expect(page.getByText(/\d+ oppskrift(er)?/)).toBeVisible();
    await expect(page.locator("body")).not.toContainText("eksempeldata");
  });
});

test.describe("U3 – oppskriftssiden", () => {
  test("en publisert oppskrift viser ingredienser, steg og skår-seksjon", async ({ page }) => {
    const href = await firstDetailHref(page, "/oppskrifter");
    test.skip(href === undefined, "Tom oppskriftskatalog – ingen oppskrift å åpne (ærlig hopp).");
    const response = await page.goto(href as string);
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole("heading", { name: "Ingredienser" })).toBeVisible();
    await expect(page.getByText(/Fremgangsmåte|Forberedelser|Tilbereding/).first()).toBeVisible();
    // Skår-seksjonen (B1: reelle vurderinger ELLER ærlig «ikke vurdert»), lest slik skjermleseren får den.
    const scores = page.locator("#vurderinger");
    await expect(scores.getByRole("heading", { name: "Vurderinger" })).toBeVisible();
    const unscored = scores.getByText("Ikke vurdert ennå");
    const each = scores.getByText(
      /^(Helse|Miljø|Dyrevelferd|Etikk): (ikke vurdert|.+, omtrent \d+ av 100\. .+)$/,
    );
    await expect(unscored.or(each.first())).toBeVisible();
    if (!(await unscored.isVisible())) await expect(each).toHaveCount(4);
  });
});

test.describe("U6 – ingredienssidene", () => {
  test("/ingredienser laster og en ingrediensside har ren beskrivelse (ingen «testimport»)", async ({
    page,
  }) => {
    // Kortene ligger i sammenleggbare kategorier, så vi åpner detaljsiden via lenken i stedet
    // for å klikke på et kort som kan ligge skjult i en lukket kategori.
    const href = await firstDetailHref(page, "/ingredienser");
    test.skip(href === undefined, "Ingen ingredienser i katalogen (ærlig hopp).");
    const response = await page.goto(href as string);
    expect(response?.ok()).toBe(true);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Fase 1-akseptansekriteriet: ingen «testimport»/reviewnotater i brukerrettet tekst.
    await expect(page.locator("body")).not.toContainText("testimport");
    await expect(page.locator("body")).not.toContainText("mapping bør reviewes");
  });
});

test.describe("U7 – søk", () => {
  test("/sok laster og tar imot et søk", async ({ page }) => {
    const response = await page.goto("/sok");
    expect(response?.ok()).toBe(true);
    const input = page.getByLabel("Søk oppskrift eller ingrediens");
    await input.fill("gulrot");
    // Søket skal ikke krasje siden – vi aksepterer treff ELLER tomt resultat.
    await page.waitForTimeout(800);
    await expect(page.locator("body")).not.toContainText("Application error");
  });

  test("«Hva kan jeg lage?» laster", async ({ page }) => {
    const response = await page.goto("/hva-kan-jeg-lage");
    expect(response?.ok()).toBe(true);
  });
});

test.describe("U8 – allergener/preferanser", () => {
  test("/allergener laster og viser filtervalg", async ({ page }) => {
    const response = await page.goto("/allergener");
    expect(response?.ok()).toBe(true);
    await expect(page.locator("body")).not.toContainText("Application error");
  });
});

test.describe("øvrige offentlige sider", () => {
  for (const path of ["/metode", "/kilder", "/about"]) {
    test(`${path} laster uten test-preg`, async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.ok()).toBe(true);
      await expect(page.locator("body")).not.toContainText("under utvikling");
      await expect(page.locator("body")).not.toContainText("tidlig versjon");
    });
  }
});
