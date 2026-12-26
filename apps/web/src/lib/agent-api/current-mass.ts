import "server-only";
import {
  MASS_UNAVAILABLE,
  type DataUnavailable,
  type IngredientCurrentMass,
  type IngredientMassFact,
} from "@etisk-mat/agent-api";
import { proxyNutritionConfidence, type Ingredient } from "@etisk-mat/domain";
import type { MassAttribute } from "@etisk-mat/matvaretabellen";
import { knownIngredient } from "@/data/ingredient-catalogue";
import type { BorrowExpansion } from "@/data/ingredient-data-borrow";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { massFactProvenanceFor, type MassFactProvenance } from "@/data/ingredient-mass-provenance";
import { loadBorrowExpansionStrict } from "@/lib/supabase/ingredient-data-borrow";

const toFact = (value: number, provenance: MassFactProvenance | undefined): IngredientMassFact => ({
  value,
  source: provenance?.sourceTitle ?? null,
  basis: provenance?.evidence?.claim ?? null,
  standIn: provenance?.standIn ?? false,
  confidence: provenance?.evidence?.confidence ?? null,
});

/** Tettheten et datalån ga (ADR 0130), med utlånerens kilde. Null når tettheten ikke er lånt. */
function borrowedDensityFact(
  own: Ingredient,
  expansion: BorrowExpansion,
): IngredientMassFact | null {
  const borrowed = expansion.borrowedDensityByIngredientId.get(own.id);
  if (own.densityGramPerMl !== undefined || !borrowed || borrowed.fromId === own.id) return null;
  const lender = knownIngredient(borrowed.fromId);
  const fact = toFact(
    borrowed.value,
    lender && massFactProvenanceFor(lender).find((p) => p.attribute === "densityGramPerMl"),
  );
  const info = expansion.borrowInfoFor(own.id);
  const sameFood =
    info?.nutritionMatch === "same_food" && info.nutritionFrom?.id === borrowed.fromId;
  return {
    ...fact,
    basis: [`Lånt fra «${lender?.canonicalName ?? borrowed.fromId}».`, fact.basis]
      .filter(Boolean)
      .join(" "),
    standIn: !sameFood,
    confidence:
      fact.confidence === null || sameFood
        ? fact.confidence
        : proxyNutritionConfidence(fact.confidence),
  };
}

/** Ingrediensen med sine egne importerte tall, uten datalån og lagrede rader. */
export function ingredientWithOwnWeights(ingredient: Ingredient): Ingredient {
  const id = ingredientIdentity.canonicalIdForRow(ingredient);
  return knownIngredient(id) ?? { ...ingredient, id };
}

/**
 * Vektene oppskriftene og ingredienssiden regner med for ingrediensen nå (#700): ingrediensens egne, ellers
 * fra et datalån eller en lagret Matvaretabellen-rad. Kan databasen ikke leses, svares `unavailable`, så en
 * lesefeil ikke ser ut som en manglende vekt.
 */
export async function currentMassFor(
  ingredient: Ingredient,
): Promise<IngredientCurrentMass | DataUnavailable> {
  const expansion = await loadBorrowExpansionStrict();
  if (expansion === null) return MASS_UNAVAILABLE;
  const own = ingredientWithOwnWeights(ingredient);
  const effective = expansion.applyBorrowedDensity(own);
  const provenance = massFactProvenanceFor(
    effective,
    expansion.snapshotMassSourcesByIngredientId.get(own.id),
  );
  const factFor = (attribute: MassAttribute) => {
    const value = effective[attribute];
    if (value === undefined) return null;
    return toFact(
      value,
      provenance.find((item) => item.attribute === attribute),
    );
  };
  return {
    densityGramPerMl: borrowedDensityFact(own, expansion) ?? factFor("densityGramPerMl"),
    gramPerPiece: factFor("gramPerPiece"),
  };
}
