import { z } from "zod";
import { CookedForm } from "./cookedForm";
import { GramPerPieceBySize, VariantWeight } from "./variantWeight";
import { Allergen } from "./allergen";
import { Id, IsoDateTime, LifecycleStatus, Slug } from "./common";
import { SourceMetadata } from "./source";

/** Grovkategori for en ingrediens. */
export const IngredientCategory = z.enum([
  "korn",
  "grønnsak",
  "frukt",
  "belgfrukt",
  "nøtter_frø",
  "meieri",
  "kjøtt",
  "fisk_skalldyr",
  "egg",
  "fett_olje",
  "krydder_urter",
  "sauser_smakstilsetninger",
  "tørrvarer_bakevarer",
  "annet",
]);
export type IngredientCategory = z.infer<typeof IngredientCategory>;

const ANIMAL_CATEGORIES: ReadonlySet<IngredientCategory> = new Set<IngredientCategory>([
  "kjøtt",
  "fisk_skalldyr",
  "egg",
  "meieri",
]);

/**
 * Kategorier der varen er ett dyreslag alene (kjøtt, fisk, egg, meieri). Animalske varer finnes også i
 * andre kategorier (honning, majones); bruk `animalOriginOf` for kostmerker og dyrevelferd (#714).
 */
export function isAnimalCategory(category: IngredientCategory): boolean {
  return ANIMAL_CATEGORIES.has(category);
}

/**
 * Animalsk opphav:
 * - `none`: uten animalske råvarer
 * - `varies`: den vanlige varen er uten, men noen merker har melk eller egg (loff)
 * - `uncertain`: innholdet er ukjent og kan være animalsk (pesto, buljong, en navnløs krydderblanding)
 * - `vegetarian`: har egg, melk eller honning
 * - `non_vegetarian`: har kjøtt, fisk eller andre produkter fra slakt
 */
export const AnimalOrigin = z.enum(["none", "varies", "uncertain", "vegetarian", "non_vegetarian"]);
export type AnimalOrigin = z.infer<typeof AnimalOrigin>;

/** Norsk bokmål-etiketter for ingredienskategorier. */
export const INGREDIENT_CATEGORY_LABELS_NB: Record<IngredientCategory, string> = {
  korn: "Korn",
  grønnsak: "Grønnsak",
  frukt: "Frukt",
  belgfrukt: "Belgfrukt",
  nøtter_frø: "Nøtter og frø",
  meieri: "Meieri",
  kjøtt: "Kjøtt",
  fisk_skalldyr: "Fisk og skalldyr",
  egg: "Egg",
  fett_olje: "Fett og olje",
  krydder_urter: "Krydder og urter",
  sauser_smakstilsetninger: "Sauser, pastaer, smakstilsetninger og væsker",
  tørrvarer_bakevarer: "Tørrvarer og bakevarer",
  annet: "Annet",
};

/** Alternativt navn/synonym for en ingrediens. */
export const IngredientAlias = z.object({
  id: Id,
  ingredientId: Id,
  alias: z.string().min(1),
  /** BCP-47 språkkode. Standard er norsk bokmål. */
  locale: z.string().min(2).default("nb-NO"),
  source: SourceMetadata.optional(),
});
export type IngredientAlias = z.infer<typeof IngredientAlias>;

export const Ingredient = z
  .object({
    id: Id,
    /** Kanonisk navn på norsk bokmål. */
    canonicalName: z.string().min(1),
    slug: Slug,
    category: IngredientCategory,
    /**
     * Tetthet for volum<->masse-konvertering (gram per ml).
     * Kreves for å regne ts/ss/ml om til gram. Valgfritt i v1.
     */
    densityGramPerMl: z.number().positive().optional(),
    /**
     * Standardvekt per stykk i gram, brukt for å regne `stk` om til gram.
     * Faktatall som bør ha attributt-provenance (se AttributeProvenance). Valgfritt.
     */
    gramPerPiece: z.number().positive().optional(),
    /**
     * Kildens vekt for små og store stykker (potet: 30 og 100 g), når den har egne mål for størrelsene (#918).
     * Leses med `gramPerPieceFor`, som velger etter hva oppskriften sier. Valgfritt og additivt.
     */
    gramPerPieceBySize: GramPerPieceBySize.optional(),
    /** Varianter som veier noe annet enn varen ellers (bakepotet, makaroni). Leses med `weightFactsOfLine`. */
    variantWeights: z.array(VariantWeight).optional(),
    /**
     * Kildebelagte standardvekter per TELT DELENHET (ADR 0099/0123), nøklet på delenhets-etiketten
     * (samme vokabular som `RecipeIngredient.countedUnit`, f.eks. «fedd»/«skive»/«båt»). Verdien er gram
     * per delenhet (f.eks. `{ fedd: 3 }` for hvitløk). Skiller seg fra `gramPerPiece` (hel vare): en
     * delenhet bruker ALDRI hel-vare-vekten (ADR 0099). Utledes fra Matvaretabellens porsjonsdata.
     * Faktatall som bør ha attributt-provenance. Valgfritt og additivt.
     */
    gramPerCountedUnit: z.record(z.string().min(1), z.number().positive()).optional(),
    /**
     * Spiselig andel av varen slik den selges hel, i (0, 1] (Matvaretabellens `ediblePart`, issue #645): 0,46
     * for vannmelon. Er matvaren uten skinn, teller skinnet som avfall (#886): 0,56 for hel kylling.
     * Regner butikkprisen om til pris per spiselig kilo. Utelatt = kilden har den ikke.
     */
    edibleFraction: z.number().positive().max(1).optional(),
    /**
     * Omregningen fra kokt til tørr vare (ris, pasta), når kilden har begge (#932). Tallene ellers på ingrediensen
     * gjelder den tørre varen. Leses med `cookedFormOfLine`.
     */
    cookedForm: CookedForm.optional(),
    description: z.string().optional(),
    /**
     * Kostholdsegenskaper for ingrediensen. Brukes til å utlede oppskriftens
     * kosthold (vegansk/vegetarisk/glutenfri). Valgfritt i v1.
     */
    diet: z
      .object({
        vegansk: z.boolean(),
        vegetarisk: z.boolean(),
        glutenfri: z.boolean(),
      })
      .optional(),
    /**
     * Eksplisitt vurdert animalsk opphav. Valgfritt: når feltet mangler, utledes det DETERMINISTISK av
     * kategori og navn (`animalOriginOf`). En animalsk kategori vinner alltid.
     */
    animalOrigin: AnimalOrigin.optional(),
    /**
     * Allergener (av de 14 merkepliktige, jf. Mattilsynet) ingrediensen inneholder. Valgfritt: når
     * feltet mangler, utledes allergenene DETERMINISTISK fra navn/kategori (`detectAllergens`). Settes
     * eksplisitt når en ingrediens er manuelt allergen-vurdert – da overstyrer den deteksjonen.
     */
    allergens: z.array(Allergen).optional(),
    /** EvidenceItem-id-er som underbygger data om ingrediensen. */
    evidenceIds: z.array(Id).default([]),
    /** Hvilken pipeline-kjøring som produserte/oppdaterte ingrediensen (valgfri kobling). */
    provenanceRunId: Id.optional(),
    /** Livssyklus. `published` krever minst ett bevis (kilde). */
    status: LifecycleStatus.default("draft"),
    /** Markerer eksempel-/placeholderdata på entitetsnivå. */
    isExampleData: z.boolean().default(false),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  })
  .refine((ingredient) => ingredient.status !== "published" || ingredient.evidenceIds.length > 0, {
    message: "Publisert ingrediens må ha minst ett EvidenceItem (kilde).",
    path: ["evidenceIds"],
  })
  .refine((ingredient) => ingredient.status !== "published" || !ingredient.isExampleData, {
    message: "Eksempeldata kan ikke ha status 'published'.",
    path: ["status"],
  });
export type Ingredient = z.infer<typeof Ingredient>;
