/**
 * Nettleseren får bare kjøre appens egne skript (CSP med nonce). Testene går gjennom sidene og feiler hvis
 * noe appen trenger, blir stoppet, og sjekker at et skript som er smuglet inn, faktisk stoppes.
 */
import { expect, test, type Page } from "@playwright/test";

const PAGES = [
  ...["/", "/oppskrifter", "/ingredienser", "/sok?q=havre", "/hva-kan-jeg-lage", "/allergener"],
  ...["/favoritter", "/handleliste", "/kalender", "/metode", "/kilder", "/about", "/konto"],
  ...["/admin", "/admin/bilder", "/admin/sporsmal", "/finnes-ikke"],
];

/** Alt nettleseren stopper på denne siden. */
function collectBlocked(page: Page): string[] {
  const blocked: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) blocked.push(message.text());
  });
  return blocked;
}

for (const path of PAGES) {
  test(`ingenting appen trenger, blir stoppet på ${path}`, async ({ page }) => {
    const blocked = collectBlocked(page);
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toMatch(/script-src [^;]*'nonce-/);
    // Gir appen tid til å starte og hente det den henter etter at siden er lastet.
    await page.waitForTimeout(1000);
    expect(blocked).toEqual([]);
  });
}

test("matlagingsmodus virker til siste steg", async ({ page }) => {
  await page.goto("/oppskrifter");
  const recipe = page.locator('a[href^="/oppskrifter/"]').first();
  test.skip((await recipe.count()) === 0, "Tom oppskriftskatalog – ingen oppskrift å åpne.");
  const path = (await recipe.getAttribute("href"))!.split(/[?#]/)[0];

  const blocked = collectBlocked(page);
  await page.goto(`${path}/cook`);
  const progress = page.getByText(/^Steg \d+ av \d+$/);
  const total = Number((await progress.innerText()).split(" ").at(-1));
  for (let step = 2; step <= total; step++) {
    await page.keyboard.press("ArrowDown");
    await expect(progress).toHaveText(`Steg ${step} av ${total}`);
  }
  expect(blocked).toEqual([]);
});

test("et skript som er smuglet inn på siden, kjører ikke", async ({ page }) => {
  const blocked = collectBlocked(page);
  await page.goto("/metode");
  await page.evaluate(() => {
    const smuggled = document.createElement("div");
    smuggled.innerHTML = '<img src="/finnes-ikke.png" onerror="document.title = \'kapret\'">';
    document.body.append(smuggled);
  });
  await expect.poll(() => blocked.length).toBeGreaterThan(0);
  expect(await page.title()).not.toBe("kapret");
});
