/** Lys og mørk modus: følger enheten, huskes, og er på plass før siden er ferdig lastet. */
import { expect, test } from "@playwright/test";

test("følger enheten til man velger selv, og husker valget", async ({ page }) => {
  const html = page.locator("html");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/konto");
  await expect(html).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Automatisk" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await page.getByRole("button", { name: "Lyst" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");

  // Leses så snart HTML-en er der. Ellers kunne siden blinket i feil farge først.
  await page.goto("/konto", { waitUntil: "commit" });
  await page.locator("body").waitFor({ state: "attached" });
  expect(await html.getAttribute("data-theme")).toBe("light");
});
