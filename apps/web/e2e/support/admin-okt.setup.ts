/**
 * Skaffer en innlogget admin-økt før innholdstestene (se miljo.ts for hvorfor og hvordan).
 * Innloggingen går gjennom den ordinære /konto-flyten – ingen bakdører – så oppsettet tester
 * samtidig at admin faktisk kommer inn på den stengte siden.
 */
import { randomBytes } from "node:crypto";
import { expect, test as setup } from "@playwright/test";
import { ADMIN_STATE_PATH, adminSessionMode } from "./miljo";
import { createEphemeralAdmin } from "./testadmin";

setup("logg inn som admin", async ({ page }) => {
  const mode = adminSessionMode();
  if (mode.kind === "not-needed") {
    // Siden er åpen (Supabase ikke konfigurert): innholdstestene kjører uten innlogging.
    await page.context().storageState({ path: ADMIN_STATE_PATH });
    return;
  }
  if (mode.kind === "unavailable") throw new Error(mode.reason);

  let password: string;
  if (mode.kind === "ephemeral") {
    password = randomBytes(24).toString("base64url");
    await createEphemeralAdmin(mode.url, mode.serviceRoleKey, mode.email, password);
  } else {
    password = mode.password;
  }

  await page.goto("/konto?neste=/admin");
  await page
    .getByLabel(/e-post/i)
    .first()
    .fill(mode.email);
  await page
    .getByLabel(/passord/i)
    .first()
    .fill(password);
  await page.getByRole("button", { name: /^logg inn$/i }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/admin"), { timeout: 20_000 });
  await expect(page.getByText(/Trenger oppmerksomhet/i)).toBeVisible();
  await page.context().storageState({ path: ADMIN_STATE_PATH });
});
