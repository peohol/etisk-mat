import "server-only";
import { WelfareSourceAnimal } from "@etisk-mat/domain";
import { NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";

/**
 * Lagrer kildedyret for én animalsk ingrediens (ADR 0136/0138) med alle vaktene: ikke utenlandsk meieri,
 * animalsk ingrediens, gyldig dyr og en begrunnelse. Delt av admin-handlingen på ingredienssiden og
 * agent-API-ets «fyll hull» (ADR 0177), så begge veiene har nøyaktig samme regler. Tilgangskontroll gjør
 * kalleren (admin-sesjon eller agentnøkkel).
 */

export type WelfareSourceStoreCode =
  "ineligible" | "invalid_lookup" | "invalid_input" | "unavailable" | "error";

export type WelfareSourceStoreResult =
  | { ok: true; sourceAnimal: WelfareSourceAnimal }
  | { ok: false; code: WelfareSourceStoreCode; error: string };

/**
 * Hvorfor ingrediensen ikke kan få et kildedyr, eller null når den kan. Delt av lagringen og agent-API-ets
 * hulloversikt, så et hull som ikke kan fylles aldri vises som fyllbart.
 */
export function welfareSourceIneligibility(ingredientId: string): string | null {
  if (NON_NORWEGIAN_DAIRY_IDS.has(ingredientId)) {
    return "Dette er et utenlandsk meieriprodukt (f.eks. parmesan). De norske dyrevelferdsvurderingene gjelder ikke for det.";
  }
  if (!eligibleWelfareIngredientIds().has(ingredientId)) {
    return "Fant ikke ingrediensen, eller den er ikke animalsk (dyrevelferd gjelder bare dyr).";
  }
  return null;
}

export async function storeWelfareSource(input: {
  ingredientId: string;
  sourceAnimal: string;
  rationale: string;
}): Promise<WelfareSourceStoreResult> {
  const ingredientId = input.ingredientId.trim();
  const rationale = input.rationale.trim();

  if (ingredientId.length === 0) {
    return { ok: false, code: "invalid_input", error: "Fant ikke ingrediensen." };
  }
  const ineligible = welfareSourceIneligibility(ingredientId);
  if (ineligible) return { ok: false, code: "ineligible", error: ineligible };
  const parsedAnimal = WelfareSourceAnimal.safeParse(input.sourceAnimal);
  if (!parsedAnimal.success) {
    return {
      ok: false,
      code: "invalid_lookup",
      error: "Velg hvilket dyr ingrediensen kommer fra.",
    };
  }
  if (rationale.length === 0) {
    return { ok: false, code: "invalid_input", error: "Skriv en kort begrunnelse for valget." };
  }

  const repo = getIngredientWelfareSourceRepository();
  if (!repo) {
    return {
      ok: false,
      code: "unavailable",
      error: "Databasen er ikke tilgjengelig i dette miljøet.",
    };
  }
  try {
    await repo.upsert({ ingredientId, sourceAnimal: parsedAnimal.data, rationale });
  } catch {
    return { ok: false, code: "error", error: "Klarte ikke å lagre valget. Prøv igjen." };
  }
  return { ok: true, sourceAnimal: parsedAnimal.data };
}
