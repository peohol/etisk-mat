/**
 * Tynt klientlag mot Helsedirektoratets Innholdstjeneste-API (normerende innhold: «Kostråd og
 * næringsstoffer» + «Referanseverdier for energi og næringsstoffer»). Kilden er menneskelig godkjent
 * KUN for `scoring_methodology` (kilde-id `src-helsedir-kostrad`, NLOD).
 *
 * ⚠️ API-et er et Azure API Management-endepunkt som krever en ABONNEMENTSNØKKEL (subscription key)
 * fra utvikler.helsedirektoratet.no. Nøkkelen er en hemmelighet og legges ALDRI i repoet (CLAUDE.md):
 * den leses fra miljøet (`HELSEDIR_SUBSCRIPTION_KEY`). Uten nøkkel kaster vi en forklarende feil –
 * vi fabrikkerer ALDRI data. Dette laget er klart til bruk i det øyeblikket repo-eier legger inn en
 * nøkkel; selve innhentingen/mappingen til metodikk-grunnlag er et eget steg.
 *
 * NLOD-krav som MÅ følges i all bruk: oppgi/merk Helsedirektoratet som kilde, ikke fremstå som/på
 * vegne av dem, ikke endre det faglige innholdet, hold deg innenfor loven.
 */

/** Produksjonsbasen for Innholdstjeneste-API-et. QA-basen er api-qa.helsedirektoratet.no/innhold. */
export const HELSEDIR_INNHOLD_BASE = "https://api.helsedirektoratet.no/innhold";

/** Miljøvariabelen som holder Azure APIM-abonnementsnøkkelen. */
export const HELSEDIR_KEY_ENV = "HELSEDIR_SUBSCRIPTION_KEY";

const USER_AGENT =
  "etisk-mat/0.1 (kildebelagt oppskriftsplattform; scoring-methodology-import; +https://www.etiskmat.no)";

/** Kastes når abonnementsnøkkelen mangler – med en klar oppskrift på hva repo-eier må gjøre. */
export class MissingHelsedirKeyError extends Error {
  constructor() {
    super(
      `Mangler abonnementsnøkkel for Helsedirektoratets API. Sett miljøvariabelen ${HELSEDIR_KEY_ENV} ` +
        "(hentes gratis på https://utvikler.helsedirektoratet.no – registrer en bruker, abonner på " +
        "Innholdstjenesten, kopier nøkkelen). Nøkkelen er en hemmelighet og skal ALDRI committes – " +
        "legg den i .env lokalt og som GitHub-secret i miljøet. Ingen data hentes uten nøkkel.",
    );
    this.name = "MissingHelsedirKeyError";
  }
}

/** Leser abonnementsnøkkelen fra miljøet. Returnerer `undefined` hvis den ikke er satt. */
export function readSubscriptionKey(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const value = env[HELSEDIR_KEY_ENV]?.trim();
  return value !== undefined && value.length > 0 ? value : undefined;
}

export interface FetchInnholdOptions {
  /** Sti/ressurs under Innholdstjenesten (f.eks. en produkt-/dokument-id). */
  path: string;
  /** Overstyr basen (test/QA). Default: produksjon. */
  base?: string;
  /** Eksplisitt nøkkel (test). Default: leses fra miljøet. */
  subscriptionKey?: string;
  /** Injiserbar fetch (test). Default: global fetch. */
  fetchImpl?: typeof fetch;
  /** Miljø-kilde (test). Default: process.env. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Henter strukturert innhold fra Innholdstjenesten med abonnementsnøkkel. Kaster
 * `MissingHelsedirKeyError` hvis nøkkelen mangler (ingen nettverkskall), og en forklarende feil ved
 * ikke-2xx-svar (401 = ugyldig/manglende nøkkel). Returnerer det rå JSON-svaret – mapping til
 * metodikk-grunnlag er et eget, senere steg.
 */
export async function fetchInnhold(options: FetchInnholdOptions): Promise<unknown> {
  const key = options.subscriptionKey ?? readSubscriptionKey(options.env);
  if (key === undefined) {
    throw new MissingHelsedirKeyError();
  }
  const base = options.base ?? HELSEDIR_INNHOLD_BASE;
  const url = `${base.replace(/\/$/, "")}/${options.path.replace(/^\//, "")}`;
  const doFetch = options.fetchImpl ?? fetch;
  const response = await doFetch(url, {
    headers: {
      // Azure API Management-konvensjonen for abonnementsnøkkel.
      "Ocp-Apim-Subscription-Key": key,
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
  });
  if (!response.ok) {
    const hint =
      response.status === 401
        ? " (401 = manglende/ugyldig abonnementsnøkkel – sjekk HELSEDIR_SUBSCRIPTION_KEY)"
        : "";
    throw new Error(
      `Helsedirektoratets API (${url}) svarte ${response.status} ${response.statusText}${hint}.`,
    );
  }
  return response.json();
}
