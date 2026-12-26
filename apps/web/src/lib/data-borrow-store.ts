import "server-only";
import { isNutritionLender, matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { getIngredientDataBorrowRepository } from "@/lib/supabase/ingredient-data-borrow";
import { getIngredientGapHintRepository } from "@/lib/supabase/ingredient-gap-hint";
import { canonicalIngredientId } from "@/data/ingredient-id-bridge";
import { loadPipelineReference } from "@/data/published-recipes";

/**
 * Lagrer ÉTT datalån (ADR 0130/0131) med alle vaktene: kjent låntaker, utlåner med egne kildebelagte
 * data, ikke lån fra seg selv, utlåneren har faktisk dataene som lånes, og en begrunnelse. Delt av
 * admin-handlingen på ingredienssiden og agent-API-ets «fyll hull» for næring (ADR 0177), så begge
 * veiene har nøyaktig samme regler (samme mønster som `storeWelfareSource`). Tilgangskontroll gjør kalleren.
 */

export type DataBorrowStoreCode = "invalid_lookup" | "invalid_input" | "unavailable" | "error";

export type DataBorrowStoreResult =
  { ok: true } | { ok: false; code: DataBorrowStoreCode; error: string };

// Utlånerne MÅ være ekte korpus-ingredienser (Matvaretabellen) – de har kildebelagt næring/tetthet og
// en ingrediensside «lånt fra X»-lenken kan peke på (sporbarhet). Repositoryet håndhever dette
// autoritativt; vi sjekker også her for en vennlig feilmelding.
export const LENDER_CORPUS_IDS: ReadonlySet<string> = new Set(
  matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
);

const LENDER_DENSITY_BY_ID = new Map<string, number | undefined>(
  matvaretabellenImport.ingredients.map((i) => [i.id, i.densityGramPerMl] as const),
);

function lenderHasDensity(lenderId: string): boolean {
  const density = LENDER_DENSITY_BY_ID.get(lenderId);
  return density !== undefined && Number.isFinite(density) && density > 0;
}

// Låntakeren kan være en hvilken som helst ingrediens i korpuset ELLER et pipeline-utkast.
const BORROWER_CORPUS_IDS: ReadonlySet<string> = new Set<string>([
  ...matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
  ...loadPipelineReference().ingredientDrafts.map((ingredient) => ingredient.id),
]);

/** Kan ingrediensen låne data (finnes i korpuset eller som pipeline-utkast)? */
export function isKnownBorrower(ingredientId: string): boolean {
  return BORROWER_CORPUS_IDS.has(ingredientId);
}

const fail = (code: DataBorrowStoreCode, error: string): DataBorrowStoreResult => ({
  ok: false,
  code,
  error,
});

export async function storeDataBorrow(input: {
  ingredientId: string;
  lenderId: string;
  borrowNutrition: boolean;
  borrowDensity: boolean;
  rationale: string;
}): Promise<DataBorrowStoreResult> {
  const ingredientId = canonicalIngredientId(input.ingredientId);
  const lenderId = canonicalIngredientId(input.lenderId);
  const rationale = input.rationale.trim();

  if (ingredientId.length === 0 || !isKnownBorrower(ingredientId)) {
    return fail("invalid_input", "Fant ikke ingrediensen i registeret.");
  }
  if (lenderId.length === 0) {
    return fail("invalid_lookup", "Velg ingrediensen det skal lånes fra.");
  }
  if (!LENDER_CORPUS_IDS.has(lenderId)) {
    return fail(
      "invalid_lookup",
      "Ingrediensen det lånes fra må være en ingrediens med egne, kildebelagte data.",
    );
  }
  if (ingredientId === lenderId) {
    return fail("invalid_lookup", "En ingrediens kan ikke låne fra seg selv.");
  }
  if (!input.borrowNutrition && !input.borrowDensity) {
    return fail("invalid_input", "Velg om det skal lånes næringsinnhold, vekt eller begge.");
  }
  if (input.borrowNutrition && !isNutritionLender(lenderId)) {
    return fail(
      "invalid_lookup",
      "Ingrediensen du vil låne næringsinnhold fra mangler selv næringsdata. Velg en annen.",
    );
  }
  if (input.borrowDensity && !lenderHasDensity(lenderId)) {
    return fail(
      "invalid_lookup",
      "Ingrediensen du vil låne vekt fra mangler selv vektdata. Velg en annen.",
    );
  }
  if (rationale.length === 0) {
    return fail(
      "invalid_input",
      "Skriv en kort begrunnelse for at de to ingrediensene er like nok.",
    );
  }

  const repo = getIngredientDataBorrowRepository();
  if (!repo) return fail("unavailable", "Databasen er ikke tilgjengelig i dette miljøet.");

  try {
    await repo.upsert(
      {
        ingredientId,
        ...(input.borrowNutrition ? { nutritionFromId: lenderId } : {}),
        ...(input.borrowDensity ? { densityFromId: lenderId } : {}),
        rationale,
      },
      LENDER_CORPUS_IDS,
    );
  } catch {
    return fail("error", "Klarte ikke å lagre lånet. Prøv igjen.");
  }

  // Et næringslån fyller nærings-hullet, så et ev. innsendt «fyll hull»-hint lukkes best-effort.
  if (input.borrowNutrition) {
    try {
      await getIngredientGapHintRepository()?.delete(ingredientId, "nutrition");
    } catch {
      // Ignorer: lånet er lagret; en gjenliggende hint-rad er kun kosmetikk.
    }
  }
  return { ok: true };
}
