/** Next skjuler feilmeldingen fra tjeneren i produksjon, men sender `digest` videre til feilsiden. */
export const CATALOGUE_UNAVAILABLE_DIGEST = "CATALOGUE_UNAVAILABLE";

/**
 * Databasen svarer ikke, så vi vet ikke hvilke oppskrifter som er synlige (issue #721). Da skal siden si
 * fra, aldri gjette: filene inneholder også oppskrifter som ikke er gjort synlige.
 */
export class CatalogueUnavailableError extends Error {
  readonly digest = CATALOGUE_UNAVAILABLE_DIGEST;

  constructor(cause?: unknown) {
    super("Oppskriftskatalogen kan ikke hentes fra databasen.", { cause });
    this.name = "CatalogueUnavailableError";
  }
}

/**
 * Kalles når databasen ikke er konfigurert. Lokalt og i CI er det meningen, og hele korpuset kan vises. På
 * nettstedet er det en feil i oppsettet, og behandles som at databasen er nede.
 */
export function assertDatabaseOptional(): void {
  if (process.env.VERCEL) throw new CatalogueUnavailableError();
}
