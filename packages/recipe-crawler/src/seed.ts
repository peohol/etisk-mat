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
  // MERK (2026-06-17): «Cookbook:Hummus» er en ingrediens-/oversiktsside UTEN ingrediensliste eller
  // fremgangsmåte, og lenker ikke til en egen oppskriftsside (kun til ingrediensen «Chickpea»). Den
  // stoppes derfor i ekstraksjons-steget («ingen komplett oppskrift funnet»). Beholdt her til
  // repo-eier kan peke den til en faktisk hummus-oppskriftsside. Se wikibooks-import-logg.md.
  {
    title: "Cookbook:Hummus",
    note: "Oversiktsside (ingen oppskrift); avventer en konkret oppskriftstittel.",
  },
  // Frøet pekte opprinnelig på «Cookbook:Tabbouleh», som er en disambiguerings-/oversiktsside uten
  // ingrediensliste; den faktiske oppskriften er «Tabbouleh I» (lenket fra oversiktssida). Rettet
  // 2026-06-17 (Wikibooks-import-batch) – se docs/runbooks/wikibooks-import-logg.md.
  { title: "Cookbook:Tabbouleh I", note: "Plantebasert urtesalat (bulgur/persille/tomat/sitron)." },
  { title: "Cookbook:Bruschetta", note: "Plantebasert (brød/tomat/hvitløk/olivenolje)." },
  { title: "Cookbook:Pico de Gallo", note: "Plantebasert frisk salsa (tomat/løk/chili/lime)." },
  // «Cookbook:Salsa» er en ingrediens-/oversiktsside; den faktiske oppskriften er «Salsa (recipe)».
  { title: "Cookbook:Salsa (recipe)", note: "Plantebasert tomatsalsa." },
  { title: "Cookbook:Spicy Tomato Soup", note: "Suppe med vanlige råvarer (kan inneholde fløte)." },
  { title: "Cookbook:Coleslaw I", note: "Kålsalat med dressing – tester sammensatte mengder." },
  { title: "Cookbook:Mashed Potatoes", note: "Potetmos (smør/melk) – tester meieri-velferd." },
  // Egg/meieri-retter (tester dyrevelferds- + etikk-dimensjonen).
  { title: "Cookbook:Scrambled Eggs", note: "Eggerøre – tester velferd via egg." },
  // «Cookbook:Pancake» er en oversiktsside (varianter), ikke én oppskrift; «Pancakes (North
  // American)» er den konkrete oppskriften.
  {
    title: "Cookbook:Pancakes (North American)",
    note: "Klassisk basisoppskrift med egg/melk/mel.",
  },
  {
    title: "Cookbook:Banana Bread I",
    note: "Bakst med egg/meieri – tester velferd + bakemengder.",
  },
  {
    title: "Cookbook:Cheese Omelette",
    note: "Egg + ost – animalsk, tester velferd og enkel fremgangsmåte.",
  },
  // Batch 2 (2026-07-01, Fase A – bevis at agentene lager gode oppskrifter). Alle VERIFISERT som
  // faktiske oppskriftssider ({{recipe}} + ingrediensliste + fremgangsmåte) mot en.wikibooks.org.
  // Utvalget er variert: plantebasert (belgvekster/korn), egg og meieri – for å teste alle
  // skåringsdimensjoner og pipeline-veiene (bløtlegging, frityr, delenheter, meieri-velferd).
  {
    title: "Cookbook:Fried Rice",
    note: "Ris + grønnsaker + egg – varmebehandlet flertrinnsrett, tester egg-velferd.",
  },
  {
    title: "Cookbook:Falafel",
    note: "Plantebasert (kikerter/urter/krydder), frityr – tester bløtlegging + krydder-mengder.",
  },
  {
    title: "Cookbook:Red Lentil Soup",
    note: "Plantebasert linsesuppe – tester belgvekst-næring og suppe-aggregering.",
  },
  {
    title: "Cookbook:Caprese Salad",
    note: "Meieri (mozzarella) + tomat/basilikum – tester meieri-velferd i en enkel rå rett.",
  },
  {
    title: "Cookbook:Oat Porridge",
    note: "Havregrøt (korn + melk) – tester korn-næring og meieri-velferd.",
  },
  // Batch 3 (2026-07-02, produksjonsklargjøring Fase 3/5 – kalibreringsbevis etter matcher-/
  // utstyrslaget, ADR 0153/0154). Alle VERIFISERT som faktiske oppskriftssider (ingrediensliste +
  // fremgangsmåte) mot en.wikibooks.org sitt API 2026-07-02. Variert: meieri (velferd), kokt
  // grønnsaksuppe (kjele/utstyr) og rå grønnsaksrett (mengder + krydder).
  {
    title: "Cookbook:Tzatziki",
    note: "Yoghurt/agurk/hvitløk – tester meieri-velferd og rå tilbereding.",
  },
  {
    title: "Cookbook:Vegetable Soup",
    note: "Kokt grønnsaksuppe – tester kjele/utstyrslaget og suppe-aggregering.",
  },
  {
    title: "Cookbook:Gazpacho",
    note: "Rå spansk tomatsuppe – tester mange grønnsaker, blender/utstyr og krydder-matching.",
  },
] as const;

/** Bygger den kanoniske leservennlige side-URL-en fra en MediaWiki-tittel (mellomrom → understrek). */
export function cookbookPageUrl(title: string, origin = WIKIBOOKS_COOKBOOK_ORIGIN): string {
  return `${origin}/wiki/${encodeURI(title.replace(/ /g, "_"))}`;
}
