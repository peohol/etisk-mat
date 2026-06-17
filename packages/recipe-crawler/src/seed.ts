/**
 * Kuratert frøliste for Wikibooks Cookbook-crawlingen (ADR 0086).
 *
 * Vi henter et LITE, håndplukket utvalg – ikke samlingen som sådan (databasevern, ADR 0051). Hver
 * tittel er VERIFISERT (via søk mot en.wikibooks.org, 2026-06-17) å være en faktisk OPPSKRIFTSSIDE
 * (rett med ingredienser + fremgangsmåte) – ikke en ingrediens-, teknikk-, utstyrs- eller
 * kategoriside (f.eks. `Cookbook:Lentil`, `Cookbook:Potato Masher`, `Cookbook:Cooking Techniques`).
 * Utvalget er bevisst variert: mest plantebasert (publiserer med helse/miljø/etikk), pluss noen med
 * egg/meieri for å teste dyrevelferds-/etikk-dimensjonen.
 *
 * Crawleren følger `#REDIRECT` (ADR 0087), så en tittel som peker videre (f.eks. `Cookbook:Scrambled
 * Eggs` → «Basic Scrambled Eggs») løses til den kanoniske siden. En tittel som ikke finnes
 * rapporteres og hoppes trygt over (ingen oppdiktede oppskrifter); skulle en side likevel ikke være
 * en komplett oppskrift, stopper ekstraksjons-steget den («ingen komplett oppskrift funnet»).
 */

export const WIKIBOOKS_COOKBOOK_ORIGIN = "https://en.wikibooks.org";

export interface CookbookSeed {
  /** MediaWiki-sidetittel, inkludert «Cookbook:»-navnerommet. */
  title: string;
  /** Kort norsk merknad om hvorfor den er valgt (kun for logg/dok). */
  note: string;
}

export const WIKIBOOKS_COOKBOOK_SEED: readonly CookbookSeed[] = [
  // Plantebaserte retter (skåres på helse/miljø/etikk).
  { title: "Cookbook:Guacamole", note: "Plantebasert, få ingredienser (avokado/løk/lime)." },
  { title: "Cookbook:Hummus", note: "Plantebasert basisrett, godt dekket i Matvaretabellen." },
  { title: "Cookbook:Tabbouleh", note: "Plantebasert urtesalat (bulgur/persille/tomat/sitron)." },
  { title: "Cookbook:Bruschetta", note: "Plantebasert (brød/tomat/hvitløk/olivenolje)." },
  { title: "Cookbook:Pico de Gallo", note: "Plantebasert frisk salsa (tomat/løk/chili/lime)." },
  { title: "Cookbook:Salsa", note: "Plantebasert tomatsalsa." },
  { title: "Cookbook:Spicy Tomato Soup", note: "Suppe med vanlige råvarer (kan inneholde fløte)." },
  { title: "Cookbook:Coleslaw I", note: "Kålsalat med dressing – tester sammensatte mengder." },
  { title: "Cookbook:Mashed Potatoes", note: "Potetmos (smør/melk) – tester meieri-velferd." },
  // Egg/meieri-retter (tester dyrevelferds- + etikk-dimensjonen).
  { title: "Cookbook:Scrambled Eggs", note: "Eggerøre – tester velferd via egg." },
  { title: "Cookbook:Pancake", note: "Klassisk basisoppskrift med egg/melk/mel." },
  { title: "Cookbook:Banana Bread I", note: "Bakst med egg/meieri – tester velferd + bakemengder." },
] as const;

/** Bygger den kanoniske leservennlige side-URL-en fra en MediaWiki-tittel (mellomrom → understrek). */
export function cookbookPageUrl(title: string, origin = WIKIBOOKS_COOKBOOK_ORIGIN): string {
  return `${origin}/wiki/${encodeURI(title.replace(/ /g, "_"))}`;
}
