import { z } from "zod";
import { EvidenceItem, foldDiacritics } from "@etisk-mat/domain";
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
export const POORE_NEMECEK_PRODUCT_NAMES: readonly string[] = SNAPSHOT.products.map((p) => p.product);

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
    ["watersc", "l_water_scarcity", lWaterScarcityPerKg, `${lWaterScarcityPerKg} L-ekv per kg (knapphetsvektet vann)`],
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

// Nøkkelord (norsk) → P&N-produktkategori. Brukes til å FORESLÅ en kategori; mennesket bekrefter.
const KEYWORD_PRODUCT: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(havre|havregryn)\b/, "Oatmeal"],
  [/\b(hvete|hvetemel|mel|pasta|lasagne|spaghetti|brød|rug)\b/, "Wheat & Rye (Bread)"],
  [/\b(ris)\b/, "Rice"],
  [/\b(potet)\b/, "Potatoes"],
  [/\b(linse|bønne|kikert|belg)\b/, "Other Pulses"],
  [/\b(ert)\b/, "Peas"],
  [/\b(tofu|soya|soyabønne|edamame|miso|tempeh|plantebasert)\b/, "Tofu"],
  [/\b(rapsolje|raps)\b/, "Rapeseed Oil"],
  [/\b(olivenolje|oliven)\b/, "Olive Oil"],
  [/\b(solsikkeolje|solsikke)\b/, "Sunflower Oil"],
  [/\b(palmeolje|palme)\b/, "Palm Oil"],
  [/\b(tomat)\b/, "Tomatoes"],
  [/\b(løk|hvitløk|purre|sjalott)\b/, "Onions & Leeks"],
  [/\b(gulrot|rotgrønnsak|sellerirot|kålrot|pastinakk|rødbet)\b/, "Root Vegetables"],
  [/\b(brokkoli|blomkål|kål|grønnkål|rosenkål)\b/, "Brassicas"],
  [/\b(squash|aubergine|paprika|agurk|salat|spinat)\b/, "Other Vegetables"],
  [/\b(appelsin|sitron|lime|sitrus|grapefrukt)\b/, "Citrus Fruit"],
  [/\b(banan)\b/, "Bananas"],
  [/\b(eple)\b/, "Apples"],
  [/\b(bær|drue|jordbær|blåbær|bringebær)\b/, "Berries & Grapes"],
  [/\b(kaffe)\b/, "Coffee"],
  [/\b(sjokolade|kakao)\b/, "Dark Chocolate"],
  [/\b(melk)\b/, "Milk"],
  [/\b(ost|parmesan|gulost)\b/, "Cheese"],
  [/\b(egg)\b/, "Eggs"],
  [/\b(laks|ørret|oppdrett|fisk)\b/, "Fish (farmed)"],
  [/\b(reke|skalldyr|krabbe)\b/, "Crustaceans (farmed)"],
  [/\b(kylling|fjørfe|kalkun)\b/, "Poultry Meat"],
  [/\b(svin|gris)\b/, "Pig Meat"],
  [/\b(storfe|biff|oksekjøtt|ku)\b/, "Bovine Meat (dairy herd)"],
  [/\b(lam|sau)\b/, "Lamb & Mutton"],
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
// bevisst med --product, men ingenting fabrikkeres automatisk.
const NO_POORE_NEMECEK_MATCH =
  /\b(salt|pepper|muskat|muskatnott|muskatnøtt|kanel|krydder|urt|urter|basilikum|persille|oregano|timian|dill|smor|smør|margarin|vann)\b/;

/**
 * Foreslår en P&N-produktkategori for en ingrediens ut fra navn (nøkkelord) og evt. kategori
 * (fallback). Best-effort – P&N har grove kategorier, så forslaget MÅ bekreftes av et menneske.
 * Returnerer `undefined` når ingenting passer eller varen er et dokumentert hull (krever da
 * eksplisitt `--product`).
 */
// Diakritikk-foldede varianter (ADR 0086-oppfølging): auto-innhentingen mater nå ASCII-slugger
// («hvitlok», «lok») som ellers bommet på de aksentuerte nøkkelordene (/løk/). Vi folder både
// mønstrene (én gang) og søkenavnet, så «hvitlok» treffer «hvitløk»-regelen.
const FOLDED_KEYWORD_PRODUCT: ReadonlyArray<readonly [RegExp, string]> = KEYWORD_PRODUCT.map(
  ([pattern, product]) => [new RegExp(foldDiacritics(pattern.source), pattern.flags), product] as const,
);
const FOLDED_NO_MATCH = new RegExp(
  foldDiacritics(NO_POORE_NEMECEK_MATCH.source),
  NO_POORE_NEMECEK_MATCH.flags,
);

export function suggestPooreNemecekProduct(
  ingredientName: string,
  category?: IngredientCategory,
): string | undefined {
  const normalized = foldDiacritics(ingredientName.toLowerCase().normalize("NFC"));
  if (FOLDED_NO_MATCH.test(normalized)) return undefined;
  for (const [pattern, product] of FOLDED_KEYWORD_PRODUCT) {
    if (pattern.test(normalized) && PRODUCT_BY_NAME.has(product)) return product;
  }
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
