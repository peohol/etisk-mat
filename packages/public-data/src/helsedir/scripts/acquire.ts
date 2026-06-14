/**
 * Innhentings-/beredskapsskript for Helsedirektoratets Innholdstjeneste (scoring_methodology).
 *
 *   pnpm --filter @etisk-mat/public-data acquire-helsedir [--path <ressurs>]
 *
 * Uten abonnementsnøkkel (HELSEDIR_SUBSCRIPTION_KEY) gjør skriptet INGEN nettverkskall: det forklarer
 * nøyaktig hva repo-eier må gjøre for å åpne kilden, og avslutter rent. Med nøkkel + --path gjør det
 * ETT kall som en røyktest (skriver ut topp-nøklene i svaret) – grunnlaget for det senere
 * mapping-steget (kostråd/referanseverdier → metodisk grunnlag for helseskår). Fabrikkerer ALDRI data.
 *
 * NLOD-krav: oppgi Helsedirektoratet som kilde, ikke fremstå som/på vegne av dem, ikke endre det
 * faglige innholdet, hold deg innenfor loven.
 */
import { fetchInnhold, readSubscriptionKey, MissingHelsedirKeyError, HELSEDIR_KEY_ENV } from "../api";

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

async function main(): Promise<number> {
  const path = arg("path");

  if (readSubscriptionKey() === undefined) {
    console.log(
      [
        "BLOKKERT: Helsedirektoratets API krever en abonnementsnøkkel (Azure API Management).",
        "",
        "Slik åpner du kilden (engangsoppsett, repo-eier):",
        "  1. Gå til https://utvikler.helsedirektoratet.no og registrer en bruker.",
        "  2. Abonner på «Innholdstjenesten» og kopier abonnementsnøkkelen (subscription key).",
        `  3. Sett ${HELSEDIR_KEY_ENV}=<nøkkel> i .env lokalt (gitignored) og som GitHub-secret i miljøet.`,
        "     Nøkkelen er en hemmelighet og skal ALDRI committes.",
        "",
        "Kjør skriptet på nytt når nøkkelen er på plass. Ingen data er hentet.",
      ].join("\n"),
    );
    return 0;
  }

  if (path === undefined) {
    console.error('Nøkkel funnet, men mangler ressurs. Bruk: acquire-helsedir --path "<ressurs-id eller -sti>"');
    return 1;
  }

  try {
    const data = await fetchInnhold({ path });
    const keys = data !== null && typeof data === "object" ? Object.keys(data as Record<string, unknown>) : [];
    console.log(`OK: hentet «${path}» fra Innholdstjenesten. Topp-nøkler: ${keys.join(", ") || "(ingen)"}`);
    console.log("Mapping til metodisk grunnlag (helseskår) er et eget steg – se ADR 0077.");
    return 0;
  } catch (error: unknown) {
    if (error instanceof MissingHelsedirKeyError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error("Helsedir-innhenting feilet:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
