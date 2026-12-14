import { z } from "zod";
import { EvidenceItem, foldDiacritics, NORWEGIAN_INFLECTION_SUFFIX } from "@etisk-mat/domain";
import type { IngredientCategory, SourceMetadata } from "@etisk-mat/domain";
import snapshotJson from "./fixtures/poore-nemecek-retail-weight.json";

/**
 * Poore & Nemecek (2018) miljødata-laget (ADR 0074).
 *
 * Verdiene kommer fra ÉN verifisert kilde: det committede snapshotet
 * `fixtures/poore-nemecek-retail-weight.json` (uttrukket fra datasett S2 «Results - Retail Weight»,
 * kolonnen «Mean», av `scripts/extract-poore-nemecek.py` – verifisert mot de håndtranskriberte
 * fasitverdiene). Innhentingen for en ingrediens er en MAPPING: ingrediens → P&N-produktkategori →
 * de fem per-kg-bevisene. Mappingen er kvalitetsgaten (jf. INGREDIENT_SELECTION i matvaretabellen).
 *
 * Ingen nettverk/runtime-avhengighet: alt leses fra det committede snapshotet.
 */

const TS = "2026-06-10T00:00:00.000Z";

/** Én P&N-produktkategori med de fem per-kg-snittene (Mean) vi bruker. */
export const PooreNemecekProduct = z.object({
  product: z.string().min(1),
  /** kg CO2e per kg produkt (klima, globalt snitt). */
  kgCo2ePerKg: z.number(),
  /** m² landareal per kg produkt per år (globalt snitt). */
  m2LandPerKg: z.number(),
  /** g SO2-ekv per kg (forsuring, globalt snitt). */
  gSo2ePerKg: z.number(),
  /** g PO4-ekv per kg (eutrofiering, globalt snitt). */
  gPo4ePerKg: z.number(),
  /** L-ekv per kg (knapphetsvektet vann / stress-weighted water, globalt snitt). */
  lWaterScarcityPerKg: z.number(),
});
export type PooreNemecekProduct = z.infer<typeof PooreNemecekProduct>;

const PooreNemecekSnapshot = z.object({
  _meta: z
    .object({
      sourceRecordId: z.literal("src-poore-nemecek-2018"),
      sheet: z.string().min(1),
      contentHash: z.string().regex(/^sha256:[0-9a-f]{64}$/),
    })
    .passthrough(),
  products: z.array(PooreNemecekProduct).min(1),
});

const SNAPSHOT = PooreNemecekSnapshot.parse(snapshotJson);

/** Alle P&N-produktkategoriene i snapshotet. */
export const pooreNemecekProducts: readonly PooreNemecekProduct[] = SNAPSHOT.products;

/** Oppslag produktkategori → verdier. */
const PRODUCT_BY_NAME = new Map(SNAPSHOT.products.map((p) => [p.product, p] as const));

/** De gyldige produktnavnene (for CLI/validering). */
export const POORE_NEMECEK_PRODUCT_NAMES: readonly string[] = SNAPSHOT.products.map(
  (p) => p.product,
);

/** Felles kildemetadata for Poore & Nemecek (peker på den godkjente SourceRecord-en). */
export function pooreNemecekSource(id: string): SourceMetadata {
  return {
    id,
    sourceRecordId: "src-poore-nemecek-2018",
    sourceType: "scientific_publication",
    title: "Poore & Nemecek (2018), Science 360:987–992",
    url: "https://www.science.org/doi/10.1126/science.aaq0216",
    publishedAt: "2018-06-01",
    retrievedAt: TS,
    retrievalMethod: "manual",
    reliabilityTier: "high",
    sourceVersion: "Datasett S2, «Results - Retail Weight», Mean",
    license:
      "Faktatall gjengitt med kildehenvisning (DOI 10.1126/science.aaq0216), transkribert fra sources/poore-nemecek-2018-dataset-s2-results.xls.",
  };
}

const VERIFY_ENV =
  "Globalt snitt (Mean) fra Poore & Nemecek 2018, datasett S2 «Results - Retail Weight». Globale snitt; norsk kontekst må vurderes per vare.";

/**
 * Mapping fra en ingrediens til en P&N-produktkategori. `label` er den norske visningsteksten i
 * claim-ene (beholdes for sporbarhet/lesbarhet); `product` er nøkkelen inn i snapshotet.
 */
export interface PooreNemecekSelection {
  readonly ingredientId: string;
  /** P&N-produktkategori (må finnes i snapshotet). */
  readonly product: string;
  /** Norsk visningsetikett brukt i claim-tekstene. */
  readonly label: string;
  /** Begrunnelse for mappingen (spesielt for proxy-valg). */
  readonly rationale?: string;
}

/** Skjema for én auto-hentet mapping – validerer `acquired-environment-selection.json` (ADR 0074). */
export const PooreNemecekSelectionSchema = z.object({
  ingredientId: z.string().min(1),
  product: z.string().min(1),
  label: z.string().min(1),
  rationale: z.string().min(1).optional(),
});

/**
 * Bygger de fem per-kg-miljøbevisene (klima, areal, forsuring, eutrofiering, knapphetsvektet vann)
 * for én ingrediens fra dens P&N-produktkategori. Kaster hvis kategorien ikke finnes i snapshotet.
 */
export function buildPooreNemecekEvidence(selection: PooreNemecekSelection): EvidenceItem[] {
  const product = PRODUCT_BY_NAME.get(selection.product);
  if (product === undefined) {
    throw new Error(
      `Ukjent P&N-produktkategori «${selection.product}» for ${selection.ingredientId}. ` +
        "Må være en av kategoriene i poore-nemecek-retail-weight.json.",
    );
  }
  const { ingredientId, label } = selection;
  const { kgCo2ePerKg, m2LandPerKg, gSo2ePerKg, gPo4ePerKg, lWaterScarcityPerKg } = product;
  const extra: [string, "g_so2e" | "g_po4e" | "l_water_scarcity", number, string][] = [
    ["so2e", "g_so2e", gSo2ePerKg, `${gSo2ePerKg} g SO2e per kg (forsuring)`],
    ["po4e", "g_po4e", gPo4ePerKg, `${gPo4ePerKg} g PO4e per kg (eutrofiering)`],
    [
      "watersc",
      "l_water_scarcity",
      lWaterScarcityPerKg,
      `${lWaterScarcityPerKg} L-ekv per kg (knapphetsvektet vann)`,
    ],
  ];
  return [
    ...extra.map(([key, unit, value, valueLabel]) =>
      EvidenceItem.parse({
        id: `ev-pn-${key}-${ingredientId}`,
        subjectType: "ingredient",
        subjectId: ingredientId,
        claim: `${label}: ${valueLabel} (Poore & Nemecek 2018, globalt snitt)`,
        dimension: "environment",
        value,
        valueUnit: unit,
        valueBasis: "per_kg",
        source: pooreNemecekSource(`srcm-pn-${key}-${ingredientId}`),
        confidence: 0.8,
        retrievedAt: TS,
        notes: VERIFY_ENV,
      }),
    ),
    EvidenceItem.parse({
      id: `ev-pn-co2e-${ingredientId}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `${label}: ${kgCo2ePerKg} kg CO2e per kg (Poore & Nemecek 2018, globalt snitt)`,
      dimension: "environment",
      value: kgCo2ePerKg,
      valueUnit: "kg_co2e",
      valueBasis: "per_kg",
      source: pooreNemecekSource(`srcm-pn-co2e-${ingredientId}`),
      confidence: 0.8,
      retrievedAt: TS,
      notes: VERIFY_ENV,
    }),
    EvidenceItem.parse({
      id: `ev-pn-land-${ingredientId}`,
      subjectType: "ingredient",
      subjectId: ingredientId,
      claim: `${label}: ${m2LandPerKg} m² land per kg/år (Poore & Nemecek 2018, globalt snitt)`,
      dimension: "environment",
      value: m2LandPerKg,
      valueUnit: "m2_land",
      valueBasis: "per_kg",
      source: pooreNemecekSource(`srcm-pn-land-${ingredientId}`),
      confidence: 0.8,
      retrievedAt: TS,
      notes: VERIFY_ENV,
    }),
  ];
}

// Nøkkelord (norsk stamme) → P&N-produktkategori. Brukes til å FORESLÅ en kategori; mennesket
// bekrefter. Hvert ledd er en `|`-separert liste GRUNNSTAMMER (ingen `\b`/bøyning her); matchingen
// gjøres bøynings-TOLERANT i FOLDED_KEYWORD_PRODUCT (ADR 0091), så «kikert» treffer «kikerter»,
// «linse» treffer «linser» osv. – uten at en stamme sluker en ny ordstamme (kålrot ≠ kål, se under).
// REKKEFØLGEN er spesifikk→generell og betydningsbærende (første treff vinner): «kålrot» må stå før/
// rutes til Root Vegetables, ikke fanges av «kål» i Brassicas; «sjokolade»/«kakao» før «melk» osv.
const KEYWORD_PRODUCT: ReadonlyArray<readonly [string, string]> = [
  ["havre|havregryn", "Oatmeal"],
  ["hvete|hvetemel|mel|pasta|lasagne|spaghetti|brød|rug", "Wheat & Rye (Bread)"],
  ["ris", "Rice"],
  ["potet", "Potatoes"],
  ["linse|bønne|kikert|belg|belgfrukt|belgvekst", "Other Pulses"],
  ["ert", "Peas"],
  ["tofu|soya|soyabønne|edamame|miso|tempeh|plantebasert", "Tofu"],
  ["rapsolje|raps", "Rapeseed Oil"],
  ["olivenolje|oliven", "Olive Oil"],
  ["solsikkeolje|solsikke", "Sunflower Oil"],
  ["palmeolje|palme", "Palm Oil"],
  ["tomat", "Tomatoes"],
  ["løk|hvitløk|purre|sjalott", "Onions & Leeks"],
  ["gulrot|rotgrønnsak|sellerirot|kålrot|pastinakk|rødbet", "Root Vegetables"],
  ["brokkoli|blomkål|kål|grønnkål|rosenkål", "Brassicas"],
  ["squash|aubergine|paprika|agurk|salat|spinat", "Other Vegetables"],
  ["appelsin|sitron|lime|sitrus|grapefrukt", "Citrus Fruit"],
  ["banan", "Bananas"],
  ["eple", "Apples"],
  ["bær|drue|jordbær|blåbær|bringebær", "Berries & Grapes"],
  ["kaffe", "Coffee"],
  ["sjokolade|kakao", "Dark Chocolate"],
  ["melk", "Milk"],
  // Ost: bare-ordet «ost» + de vanlige oste-LÅNEORDENE uten «ost»-suffiks (feta, mozzarella, brie …).
  // Disse traff ingenting før og falt tilbake på meieri→«Milk», så de fikk melkas (for gunstige)
  // miljøavtrykk i stedet for ostens (ADR 0159). Sammensatte «-ost»-navn (fetaost, geitost, brieost,
  // gammelost …) dekkes IKKE her – det avsluttende `\b` (ADR 0091) hindrer at f.eks. «brie» matcher
  // «brieost» – de fanges i stedet av den generelle CHEESE_OST_SUFFIX-regelen under. Melk/fløte/rømme/
  // yoghurt/kefir står IKKE her – de skal til «Milk» (melk-nøkkelordet over + meieri-fallbacken).
  // Stammene foldes (chèvre→chevre) i FOLDED_KEYWORD_PRODUCT.
  [
    "ost|feta|mozzarella|brie|ricotta|halloumi|cheddar|camembert|parmesan|gulost|cottage|chevre|gouda|gauda|kremost",
    "Cheese",
  ],
  ["egg", "Eggs"],
  ["laks|ørret|oppdrett|fisk", "Fish (farmed)"],
  ["reke|skalldyr|krabbe", "Crustaceans (farmed)"],
  ["kylling|fjørfe|kalkun", "Poultry Meat"],
  ["svin|gris", "Pig Meat"],
  ["storfe|biff|oksekjøtt|ku", "Bovine Meat (dairy herd)"],
  ["lam|sau", "Lamb & Mutton"],
];

// Fallback per ingredienskategori når navnet ikke gir et nøkkelordstreff.
const CATEGORY_FALLBACK: Partial<Record<IngredientCategory, string>> = {
  grønnsak: "Other Vegetables",
  frukt: "Other Fruit",
  belgfrukt: "Other Pulses",
  korn: "Wheat & Rye (Bread)",
  meieri: "Milk",
  fisk_skalldyr: "Fish (farmed)",
};

// Ingredienser P&N IKKE har en forsvarlig produktkategori for: krydder/urter (spormengder), salt/
// mineraler, meierifett (smør/margarin) og vann. ADR 0074 lister disse som ærlige hull, så matcheren
// foreslår dem ALDRI – de skal til eksplisitt review (Codex P2). En operatør kan fortsatt overstyre
// bevisst med --product, men ingenting fabrikkeres automatisk. Listen er nå LASTBÆRENDE også for
// fullstendighets-gaten (ADR 0091): den (ikke «P&N fant ingenting») avgjør om miljø er N/A.
//
// Stammer (ikke ferdige bøyninger): matchingen er bøynings-tolerant (ADR 0091), så «urt» dekker
// «urter»/«urten», «muskat» dekker «muskatnøtt». MÅ IKKE bli for vid: de avgrensede suffiksene gjør
// at ekte matvarer IKKE blir hull (f.eks. «bønner» fanges ALDRI av et hull-ord). Foldes for
// ASCII-slugger (smor→smør). Tørket krydder i pulverform (chilipulver, kajennepepper) og
// vaniljeekstrakt er med etter redaksjonens regel a76136bb (2026-12-10: klima for salt, vann og tørket
// krydder er «ikke aktuelt»); fersk chili («Chilipepper») er en grønnsak og treffes ikke.
//
// Listen er delt i to (ADR 20261214-0rc7): ENVIRONMENT_NOT_APPLICABLE_STEMS er redaksjonens regel
// a76136bb (klima for salt, vann og tørket krydder er «ikke aktuelt»: bidraget er 0 og summen er
// komplett). Resten (ferske urter, smør/margarin) er ekte hull: varen har et klimaavtrykk vi mangler
// kilde for, så summen er et minstemål.
const ENVIRONMENT_NOT_APPLICABLE_STEMS =
  "salt|havsalt|sjøsalt|pepper|muskat|muskatnøtt|kanel|krydder|laurbær|laurbærblad|korianderfrø|spisskummen|chilipulver|paprikapulver|kajennepepper|cayennepepper|vaniljeekstrakt|vann";
const NO_POORE_NEMECEK_MATCH_STEMS = `${ENVIRONMENT_NOT_APPLICABLE_STEMS}|urt|basilikum|persille|oregano|timian|dill|smør|margarin`;

/**
 * Foreslår en P&N-produktkategori for en ingrediens ut fra navn (nøkkelord) og evt. kategori
 * (fallback). Best-effort – P&N har grove kategorier, så forslaget MÅ bekreftes av et menneske.
 * Returnerer `undefined` når ingenting passer eller varen er et dokumentert hull (krever da
 * eksplisitt `--product`).
 */
// Diakritikk-foldede, bøynings-tolerante mønstre (ADR 0086/0091). To grep i ett:
//  - FOLDING (ADR 0086): auto-innhentingen mater ASCII-slugger («hvitlok», «lok», «smor») som ellers
//    bommet på de aksentuerte stammene; vi folder både stammene (én gang) og søkenavnet.
//  - BØYNING (ADR 0091): vi pakker hver stamme i `\b(?:…)<bøyning>` (NORWEGIAN_INFLECTION_SUFFIX), så
//    «kikert»→«kikerter», «linse»→«linser», «bønne»→«bønner» treffer – men avgrenset, så en stamme
//    ikke sluker en ny ordstamme (kålrot fanges ikke av kål → rutingen bevares).
// Stammene foldes FØR de pakkes, så bøyningssuffiksene (kun a-z) er aksent-frie.
function foldedInflectedPattern(stems: string): RegExp {
  return new RegExp(`\\b(?:${foldDiacritics(stems)})${NORWEGIAN_INFLECTION_SUFFIX}`);
}
const FOLDED_KEYWORD_PRODUCT: ReadonlyArray<readonly [RegExp, string]> = KEYWORD_PRODUCT.map(
  ([stems, product]) => [foldedInflectedPattern(stems), product] as const,
);
const FOLDED_NO_MATCH = foldedInflectedPattern(NO_POORE_NEMECEK_MATCH_STEMS);
// Streng match for «ikke aktuelt» (ingen bøyninger): et feiltreff gir et klimatall som ser komplett
// ut, men er for lavt («Saltet smør», «Laks, saltet»). Hull-lista over beholder det brede mønsteret.
const NOT_APPLICABLE_WORDS: ReadonlySet<string> = new Set(
  foldDiacritics(ENVIRONMENT_NOT_APPLICABLE_STEMS).split("|"),
);

// Generell «-ost»-sammensetning → «Cheese» (ADR 0159). Den eksplisitte navnelista over dekker de
// vanlige ostene, men ikke ETHVERT sammensatt ostenavn: en låneost som «brieost»/«camembertost», eller
// en norsk ost som «gammelost»/«nøkkelost», treffer ikke de bar-formede stammene (det avsluttende
// `\b` i foldedInflectedPattern hindrer at «brie» matcher «brieost»). Denne regelen fanger alle ord
// som ENDER på «ost» (m/bøyning), med ETT bevisst unntak: en «m» rett foran «ost» ekskluderes, slik at
// «-most» (eplemost/druemost/pæremost = juice) IKKE feilklassifiseres som ost. Nesten ingen norsk ost
// har «m» rett foran «ost» (gammelost/mysost/pultost har l/s/t foran) – unntaket «kremost» står derfor
// eksplisitt i navnelista over (fanges før denne regelen). Bare-ordet «ost» og navn UTEN «ost»-suffiks
// (feta/mozzarella/brie …) dekkes også av navnelista. Foldes → ASCII.
const CHEESE_OST_SUFFIX = new RegExp(`[a-ln-z]ost${NORWEGIAN_INFLECTION_SUFFIX}`);

/**
 * Er ingrediensnavnet et DOKUMENTERT miljø-hull (ADR 0074/0091)? Sant for salt/pepper/krydder/urter,
 * smør/margarin og vann (og deres norske bøyninger) – varer P&N bevisst IKKE har en forsvarlig
 * produktkategori for, så miljøbevis ikke kan skaffes. Avgrenset (ikke «alt P&N ikke kan mappe»):
 * ekte matvarer som «bønner» er ALDRI hull. Autoritativ for fullstendighets-gatens N/A-regel (ADR
 * 0091): kun et hull gjør manglende miljø til «ikke skaffbart» (slipper forbi); alt annet uten
 * miljøbevis er et ekte hull (parkerer). Folder navnet, så ASCII-slugger («smor») også treffer.
 */
export function isEnvironmentDocumentedHole(ingredientName: string): boolean {
  return FOLDED_NO_MATCH.test(foldDiacritics(ingredientName.toLowerCase().normalize("NFC")));
}

/**
 * Er miljø «ikke aktuelt» for ingrediensen (redaksjonens regel a76136bb, ADR 20261214-0rc7)? Sant for
 * salt, vann og tørket krydder: bidraget er 0, og en oppskriftssum uten dem er komplett, ikke et
 * minstemål. Alltid en delmengde av `isEnvironmentDocumentedHole`: ferske urter og smør/margarin er
 * hull (mangler), ikke «ikke aktuelt». Streng: hovedleddet eller dets siste ord må være et av ordene,
 * uten bøyning, så «Saltet smør» og «Laks, saltet» ikke blir «ikke aktuelt».
 */
export function isEnvironmentNotApplicable(ingredientName: string): boolean {
  // Hovedleddet er delen før første komma («Pepper, sort, malt» → «pepper»). Det, eller dets siste
  // ord («Italiensk krydder» → «krydder»), må være et av ordene uten bøyning.
  const head = foldDiacritics(ingredientName.toLowerCase().normalize("NFC")).split(",")[0]!.trim();
  const lastWord = head.split(/\s+/).at(-1) ?? "";
  return NOT_APPLICABLE_WORDS.has(head) || NOT_APPLICABLE_WORDS.has(lastWord);
}

export function suggestPooreNemecekProduct(
  ingredientName: string,
  category?: IngredientCategory,
): string | undefined {
  const normalized = foldDiacritics(ingredientName.toLowerCase().normalize("NFC"));
  if (FOLDED_NO_MATCH.test(normalized)) return undefined;
  for (const [pattern, product] of FOLDED_KEYWORD_PRODUCT) {
    if (pattern.test(normalized) && PRODUCT_BY_NAME.has(product)) return product;
  }
  // Enhver «-ost»-sammensetning som ikke alt traff et navn over (og ikke er en «-most»-juice, som
  // fanges av frukt-nøkkelordene før dette punktet) er en ost (ADR 0159).
  if (CHEESE_OST_SUFFIX.test(normalized) && PRODUCT_BY_NAME.has("Cheese")) return "Cheese";
  if (category) {
    const fallback = CATEGORY_FALLBACK[category];
    if (fallback && PRODUCT_BY_NAME.has(fallback)) return fallback;
  }
  return undefined;
}

// P&N-produkt → ingredienskategori. Brukes til å RAFFINERE kategorien for auto-hentede ingredienser
// når Matvaretabellens matvaregruppe-utledning gir det grove «annet» (særlig matvaregruppe 06, som
// blander grønt/frukt/belg). Bare produkter med en entydig kategori er med; produkter uten klar
// kategori (sukker, kaffe, sjokolade, tofu/soyamelk, vin, cassava) utelates → behold «annet».
const PRODUCT_CATEGORY: Readonly<Record<string, IngredientCategory>> = {
  Brassicas: "grønnsak",
  "Onions & Leeks": "grønnsak",
  "Other Vegetables": "grønnsak",
  Potatoes: "grønnsak",
  "Root Vegetables": "grønnsak",
  Tomatoes: "grønnsak",
  Apples: "frukt",
  Bananas: "frukt",
  "Berries & Grapes": "frukt",
  "Citrus Fruit": "frukt",
  "Other Fruit": "frukt",
  "Other Pulses": "belgfrukt",
  Peas: "belgfrukt",
  "Barley (Beer)": "korn",
  "Maize (Meal)": "korn",
  Oatmeal: "korn",
  Rice: "korn",
  "Wheat & Rye (Bread)": "korn",
  Groundnuts: "nøtter_frø",
  Nuts: "nøtter_frø",
  "Olive Oil": "fett_olje",
  "Palm Oil": "fett_olje",
  "Rapeseed Oil": "fett_olje",
  "Soybean Oil": "fett_olje",
  "Sunflower Oil": "fett_olje",
  Cheese: "meieri",
  Milk: "meieri",
  Eggs: "egg",
  "Crustaceans (farmed)": "fisk_skalldyr",
  "Fish (farmed)": "fisk_skalldyr",
  "Bovine Meat (beef herd)": "kjøtt",
  "Bovine Meat (dairy herd)": "kjøtt",
  "Lamb & Mutton": "kjøtt",
  "Pig Meat": "kjøtt",
  "Poultry Meat": "kjøtt",
};

/** Ingredienskategori avledet av en P&N-produktkategori, eller `undefined` når den ikke er entydig. */
export function pooreNemecekProductCategory(product: string): IngredientCategory | undefined {
  return PRODUCT_CATEGORY[product];
}
