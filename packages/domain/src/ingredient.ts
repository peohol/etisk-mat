import { z } from "zod";
import { Id, IsoDateTime, Slug } from "./common";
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
  "annet",
]);
export type IngredientCategory = z.infer<typeof IngredientCategory>;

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

export const Ingredient = z.object({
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
  description: z.string().optional(),
  /** EvidenceItem-id-er som underbygger data om ingrediensen. */
  evidenceIds: z.array(Id).default([]),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type Ingredient = z.infer<typeof Ingredient>;
