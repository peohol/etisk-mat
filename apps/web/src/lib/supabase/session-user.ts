import type { SupabaseClient, User } from "@supabase/supabase-js";

// Antall NYE forsøk på getUser() ved en forbigående nettverksfeil (i tillegg til det første).
const GET_USER_RETRIES = 2;

/**
 * Brukeren i økten, eller null. Felles for middleware og serverkoden, så de er enige om hvem som er innlogget.
 *
 * `getUser()` validerer øktstokenet mot Supabase Auth over nettverk. En FORBIGÅENDE nettverksfeil
 * (tjenesten kortvarig utilgjengelig, 5xx, tidsavbrudd) gir en `AuthRetryableFetchError` – og siden
 * `auth-js` ikke prøver dette kallet på nytt internt, ville ett blaff vist en faktisk innlogget
 * bruker innloggingsskjemaet. Vi forsøker derfor på nytt et par ganger ved nettopp slike feil.
 *
 * Endelige utfall – «ingen økt» (utlogget) og ugyldig/utløpt token uten gyldig refresh – er IKKE
 * retrybare og gir null med en gang, så utloggede brukere får ingen ekstra ventetid.
 */
export async function getSessionUser(client: SupabaseClient): Promise<User | null> {
  for (let attempt = 0; ; attempt++) {
    const { data, error } = await client.auth.getUser();
    if (!error) return data.user;
    // Bare forbigående nettverksfeil er verdt et nytt forsøk; alt annet er en endelig auth-tilstand.
    if (error.name !== "AuthRetryableFetchError" || attempt >= GET_USER_RETRIES) return null;
    await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
  }
}
