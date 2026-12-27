/**
 * Skaffer en innlogget admin-økt før innholdstestene (se miljo.ts for hvorfor og hvordan).
 * Innloggingen bruker et engangstoken gjennom /auth/confirm, så oppsettet tester samtidig at admin
 * faktisk kommer inn på den stengte siden.
 */
import { expect, test as setup } from "@playwright/test";
import { ADMIN_STATE_PATH, adminSessionMode } from "./miljo";
import { createEphemeralAdmin, loginPath } from "./testadmin";

setup("logg inn som admin", async ({ page }) => {
  const mode = adminSessionMode();
  if (mode.kind === "not-needed") {
    // Siden er åpen (Supabase ikke konfigurert): innholdstestene kjører uten innlogging.
    await page.context().storageState({ path: ADMIN_STATE_PATH });
    return;
  }
  if (mode.kind === "unavailable") throw new Error(mode.reason);

  if (mode.kind === "ephemeral") {
    await createEphemeralAdmin(mode.url, mode.serviceRoleKey, mode.email);
  }
  await page.goto(await loginPath(mode, mode.email, "/admin"));
  await page.waitForURL((url) => url.pathname.startsWith("/admin"), { timeout: 20_000 });
  await expect(page.getByText(/Trenger oppmerksomhet/i)).toBeVisible();
  await page.context().storageState({ path: ADMIN_STATE_PATH });
});
