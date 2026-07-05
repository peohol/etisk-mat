import { z } from "zod";
import { Id } from "./common";
import { IngredientCategory } from "./ingredient";
import type { Ingredient } from "./ingredient";

/**
 * Admin-redigerbart VISNINGSNAVN og KATEGORI for én ingrediens (ADR 0152-mønster).
 *
 * Bakgrunn: ingrediensene stammer fra Matvaretabellen-korpuset (innebygd i koden) eller fra pipeline-
 * utkast/databasen. En innholdsredaktør trenger å kunne rette et upresist visningsnavn (f.eks.
 * «Melk, lettmelk 1,0 %» → «Lettmelk») eller en feil grovkategori uten kode eller ny deploy. Denne
 * modellen speiler datalån/kildedyr (ADR 0130/0131/0136): et redigerbart overlegg i databasen som
 * legges OPPÅ seed-ingrediensen per forespørsel («DB vinner, seed som fallback»).
 *
 * VIKTIG: overlegget endrer bare hvordan ingrediensen PRESENTERES (navn + kategori). Det rører ALDRI
 * `slug` (URL-nøkkelen holdes stabil så lenker/oppslag ikke brekker) og ingen deterministiske tall
 * (næring/pris/miljø). Minst ett av `displayName`/`category` må være satt – et tomt overlegg er
 * meningsløst.
 */
export const IngredientDisplayOverride = z
  .object({
    /** Ingrediensen overlegget gjelder (korpus-/utkast-id på fixture-form, f.eks. `ing-mvt-melk`). */
    ingredientId: Id,
    /** Nytt visningsnavn (kanonisk navn) på norsk bokmål. Utelates når bare kategorien overstyres. */
    displayName: z.string().min(1).optional(),
    /** Ny grovkategori. Utelates når bare navnet overstyres. */
    category: IngredientCategory.optional(),
  })
  .refine((override) => override.displayName !== undefined || override.category !== undefined, {
    message: "Overlegget må endre minst ett av visningsnavn eller kategori.",
    path: ["displayName"],
  });
export type IngredientDisplayOverride = z.infer<typeof IngredientDisplayOverride>;

/**
 * Legger et visningsoverlegg OPPÅ en ingrediens: setter nytt navn og/eller kategori når overlegget
 * har dem, ellers uendret. Ren og idempotent (samme overlegg gir samme resultat). `slug` og alle
 * øvrige felter (næring, tetthet, status …) bevares. Returnerer den samme ingrediensen uendret når
 * `override` mangler, så kalleren trygt kan kalle den for hver ingrediens.
 */
export function applyIngredientDisplayOverride(
  ingredient: Ingredient,
  override: IngredientDisplayOverride | undefined,
): Ingredient {
  if (override === undefined) return ingredient;
  return {
    ...ingredient,
    ...(override.displayName !== undefined ? { canonicalName: override.displayName } : {}),
    ...(override.category !== undefined ? { category: override.category } : {}),
  };
}

/**
 * Bygger et raskt oppslag (ingrediens-id → overlegg) fra en liste overlegg. Siste forekomst per
 * ingrediens vinner (skal ikke skje – `ingredientId` er primærnøkkel i databasen – men vær robust).
 */
export function indexIngredientDisplayOverrides(
  overrides: readonly IngredientDisplayOverride[],
): Map<string, IngredientDisplayOverride> {
  const byId = new Map<string, IngredientDisplayOverride>();
  for (const override of overrides) byId.set(override.ingredientId, override);
  return byId;
}
