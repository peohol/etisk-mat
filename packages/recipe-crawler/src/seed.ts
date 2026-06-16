/**
 * Kuratert frøliste for Wikibooks Cookbook-crawlingen (ADR 0086).
 *
 * Vi henter et LITE, håndplukket utvalg – ikke samlingen som sådan (databasevern, ADR 0051). Disse
 * fem er enkle basisoppskrifter som egner seg godt for et første gjennomløp av agent-pipelinen. Den
 * faktiske sidetittelen verifiseres ved første live henting (leser-stien `?action=raw` følges med
 * manuell `#REDIRECT`-håndtering, ADR 0087); en tittel som ikke finnes rapporteres og hoppes trygt
 * over (ingen oppdiktede oppskrifter).
 */

export const WIKIBOOKS_COOKBOOK_ORIGIN = "https://en.wikibooks.org";

export interface CookbookSeed {
  /** MediaWiki-sidetittel, inkludert «Cookbook:»-navnerommet. */
  title: string;
  /** Kort norsk merknad om hvorfor den er valgt (kun for logg/dok). */
  note: string;
}

export const WIKIBOOKS_COOKBOOK_SEED: readonly CookbookSeed[] = [
  { title: "Cookbook:Guacamole", note: "Enkel, plantebasert, få ingredienser." },
  { title: "Cookbook:Hummus", note: "Plantebasert basisrett, godt dekket i Matvaretabellen." },
  { title: "Cookbook:Basic Vinaigrette", note: "Minimal dressing – tester få-ingrediens-flyten." },
  { title: "Cookbook:Tomato Soup", note: "Enkel suppe med vanlige råvarer." },
  { title: "Cookbook:Pancake", note: "Klassisk basisoppskrift med egg/melk/mel." },
] as const;

/** Bygger den kanoniske leservennlige side-URL-en fra en MediaWiki-tittel (mellomrom → understrek). */
export function cookbookPageUrl(title: string, origin = WIKIBOOKS_COOKBOOK_ORIGIN): string {
  return `${origin}/wiki/${encodeURI(title.replace(/ /g, "_"))}`;
}
