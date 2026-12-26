import "server-only";
import { isWelfareRelevant, WelfareSourceAnimal, type Clarification } from "@etisk-mat/domain";
import { NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { knownIngredient } from "@/data/ingredient-catalogue";
import { welfareAnimalRejection, welfareRubricMissingReason } from "@etisk-mat/domain";
import { canonicalIngredientId } from "@/data/ingredient-id-bridge";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";
import { withForeignDairyProxyNote } from "@/lib/agent-api/agent-fill";
import { ruleAllowsForeignDairyProxy } from "@/lib/agent-api/gap-rules";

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

export interface WelfareSourceOptions {
  /**
   * En avgjort regel (`grants: ["foreign_dairy_proxy"]`) lar importert meieri få norsk melkeku som
   * stedfortreder. Bare melkeku er da lov, og begrunnelsen får en fast merknad.
   */
  foreignDairyProxyAllowed?: boolean;
}

/**
 * Hvorfor ingrediensen ikke kan få et kildedyr, eller null når den kan. Delt av lagringen og agent-API-ets
 * hulloversikt, så et hull som ikke kan fylles aldri vises som fyllbart.
 */
export function welfareSourceIneligibility(
  ingredientId: string,
  options: WelfareSourceOptions = {},
): string | null {
  if (NON_NORWEGIAN_DAIRY_IDS.has(ingredientId)) {
    return options.foreignDairyProxyAllowed
      ? null
      : "Dette er et utenlandsk meieriprodukt (f.eks. parmesan). De norske dyrevelferdsvurderingene gjelder ikke for det.";
  }
  const known = knownIngredient(ingredientId);
  const rubricMissing = known && welfareRubricMissingReason(known);
  if (rubricMissing) return rubricMissing;
  if (!eligibleWelfareIngredientIds().has(ingredientId)) {
    const ingredient = knownIngredient(ingredientId);
    if (ingredient !== undefined && isWelfareRelevant(ingredient)) {
      return "Ingrediensen er eller kan være animalsk, men er ikke kjøtt, fisk, egg eller meieri alene (som honning). Vi har ingen velferdskilde som gjelder den, så ingredienssiden viser «Ikke vurdert». Oppskrifter regnes uten den når utslaget er lite, ellers med en skår lånt fra lignende dyr.";
    }
    return "Fant ikke ingrediensen, eller den er ikke animalsk (dyrevelferd gjelder bare dyr).";
  }
  return null;
}

/**
 * Hvorfor agenter ikke kan fylle et velferdshull, gitt redaksjonens regler, eller null når de kan. Delt av
 * hulloversikten og `isLastingWelfareGap`, så de aldri er uenige.
 */
export function welfareGapBlockedReason(
  gap: { ingredientId: string; slug: string; category: string },
  rules: readonly Clarification[],
): string | null {
  return welfareSourceIneligibility(gap.ingredientId, {
    foreignDairyProxyAllowed: ruleAllowsForeignDairyProxy(rules, gap),
  });
}

/**
 * Kan hullet aldri fylles med et kildedyr (honning)? Bare da kan en oppskrift gjøres synlig med en skår som
 * er regnet uten ingrediensen eller lånt (#756). Kjøtt, egg og norsk meieri skal ha skåren til sitt eget dyr,
 * så hullet stopper også når dyret ennå mangler rubrikk og agentene derfor ikke kan fylle det (storfe, #760).
 */
export function isLastingWelfareGap(
  gap: { ingredientId: string; slug: string; category: string },
  rules: readonly Clarification[],
): boolean {
  return (
    welfareGapBlockedReason(gap, rules) !== null &&
    !eligibleWelfareIngredientIds().has(gap.ingredientId)
  );
}

export async function storeWelfareSource(
  input: {
    ingredientId: string;
    sourceAnimal: string;
    rationale: string;
  },
  options: WelfareSourceOptions = {},
): Promise<WelfareSourceStoreResult> {
  const ingredientId = canonicalIngredientId(input.ingredientId);
  const proxy = NON_NORWEGIAN_DAIRY_IDS.has(ingredientId) && options.foreignDairyProxyAllowed;
  const givenRationale = input.rationale.trim();
  const rationale =
    proxy && givenRationale.length > 0 ? withForeignDairyProxyNote(givenRationale) : givenRationale;

  if (ingredientId.length === 0) {
    return { ok: false, code: "invalid_input", error: "Fant ikke ingrediensen." };
  }
  const ineligible = welfareSourceIneligibility(ingredientId, options);
  if (ineligible) return { ok: false, code: "ineligible", error: ineligible };
  const parsedAnimal = WelfareSourceAnimal.safeParse(input.sourceAnimal);
  if (!parsedAnimal.success) {
    return {
      ok: false,
      code: "invalid_lookup",
      error: "Velg hvilket dyr ingrediensen kommer fra.",
    };
  }
  if (proxy && parsedAnimal.data !== "melkeku") {
    return {
      ok: false,
      code: "invalid_lookup",
      error: "Regelen for importert meieri gjelder bare norsk melkeku som stedfortreder.",
    };
  }
  const rejection = welfareAnimalRejection(
    knownIngredient(ingredientId)?.category,
    parsedAnimal.data,
  );
  if (rejection) return { ok: false, code: "invalid_lookup", error: rejection };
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
