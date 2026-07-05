"use server";

import { revalidatePath } from "next/cache";
import type { EvidenceItem } from "@etisk-mat/domain";
import { IngredientCategory, WelfareSourceAnimal, isUuid } from "@etisk-mat/domain";
import { NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { EntityNotFoundError, SupabaseIngredientRepository } from "@etisk-mat/repository";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getIngredientDataBorrowRepository } from "@/lib/supabase/ingredient-data-borrow";
import { getIngredientDisplayOverrideRepository } from "@/lib/supabase/ingredient-display-override";
import { getIngredientGapHintRepository } from "@/lib/supabase/ingredient-gap-hint";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { getIngredientAdminStateRepository } from "@/lib/supabase/ingredient-admin-state";
import { loadPipelineReference } from "@/data/published-recipes";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";
import { isIngredientUsed, resolveIngredientStorageId } from "@/data/ingredient-registry";
import { publishedRecipes } from "@/lib/recipe-data";

/*
 * Server actions for admin-verktøyene DIREKTE på ingredienssiden (ADR 0152): datalån («lån data fra
 * en lignende ingrediens»), kildedyr for animalske ingredienser, og sletting av ubrukte ingredienser.
 * Flyttet hit fra de tidligere sidene /admin/data-borrow, /admin/welfare-source og
 * /admin/ingredient-registry – admin gjør nå alt der ingrediensen faktisk vises.
 */

export type IngredientAdminActionResult = { ok: true } | { ok: false; error: string };

/** Revalider flatene som viser ingrediensdata. Tåler tom slug (kall fra andre flater). */
function revalidateIngredient(slug: string): void {
  if (slug) revalidatePath(`/ingredienser/${encodeURIComponent(slug)}`);
  revalidatePath("/ingredienser");
  revalidatePath("/admin/gaps");
}

// ── Datalån (ADR 0130/0131) ───────────────────────────────────────────────────

// Utlånerne MÅ være ekte korpus-ingredienser (Matvaretabellen) – de har kildebelagt næring/tetthet og
// en ingrediensside «lånt fra X»-lenken kan peke på (sporbarhet). Repositoryet håndhever dette
// autoritativt; vi sjekker også her for en vennlig feilmelding.
const LENDER_CORPUS_IDS: ReadonlySet<string> = new Set(
  matvaretabellenImport.ingredients.map((ingredient) => ingredient.id),
);

// En utlåner må FAKTISK ha dataene som lånes – ellers ville lånet vist seg vellykket, men vært en
// no-op når det konsumeres.
const LENDER_DENSITY_BY_ID = new Map<string, number | undefined>(
  matvaretabellenImport.ingredients.map((i) => [i.id, i.densityGramPerMl] as const),
);
const LENDERS_WITH_NUTRITION: ReadonlySet<string> = new Set(
  (matvaretabellenImport.evidence as EvidenceItem[])
    .filter(
      (item) =>
        item.subjectType === "ingredient" && item.dimension === "health" && Boolean(item.subjectId),
    )
    .map((item) => item.subjectId as string),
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

/**
 * Lagre (upsert) ÉT datalån: ingrediensen på siden låner næring og/eller vekt (tetthet) fra ÉN
 * utlåner-ingrediens. Ett lån per ingrediens – lagring overskriver et tidligere lån.
 */
export async function saveIngredientDataBorrow(input: {
  ingredientId: string;
  slug: string;
  lenderId: string;
  borrowNutrition: boolean;
  borrowDensity: boolean;
  rationale: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  const lenderId = input.lenderId.trim();
  const rationale = input.rationale.trim();

  if (ingredientId.length === 0 || !BORROWER_CORPUS_IDS.has(ingredientId)) {
    return { ok: false, error: "Fant ikke ingrediensen i registeret." };
  }
  if (lenderId.length === 0) {
    return { ok: false, error: "Velg ingrediensen det skal lånes fra." };
  }
  if (!LENDER_CORPUS_IDS.has(lenderId)) {
    return {
      ok: false,
      error: "Ingrediensen det lånes fra må være en ingrediens med egne, kildebelagte data.",
    };
  }
  if (ingredientId === lenderId) {
    return { ok: false, error: "En ingrediens kan ikke låne fra seg selv." };
  }
  if (!input.borrowNutrition && !input.borrowDensity) {
    return { ok: false, error: "Velg om det skal lånes næringsinnhold, vekt eller begge." };
  }
  if (input.borrowNutrition && !LENDERS_WITH_NUTRITION.has(lenderId)) {
    return {
      ok: false,
      error: "Ingrediensen du vil låne næringsinnhold fra mangler selv næringsdata. Velg en annen.",
    };
  }
  if (input.borrowDensity && !lenderHasDensity(lenderId)) {
    return {
      ok: false,
      error: "Ingrediensen du vil låne vekt fra mangler selv vektdata. Velg en annen.",
    };
  }
  if (rationale.length === 0) {
    return {
      ok: false,
      error: "Skriv en kort begrunnelse for at de to ingrediensene er like nok.",
    };
  }

  const repo = getIngredientDataBorrowRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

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
    return { ok: false, error: "Klarte ikke å lagre lånet. Prøv igjen." };
  }

  // Et næringslån fyller nærings-hullet, så et ev. innsendt «fyll hull»-hint lukkes best-effort.
  if (input.borrowNutrition) {
    try {
      await getIngredientGapHintRepository()?.delete(ingredientId, "nutrition");
    } catch {
      // Ignorer: lånet er lagret; en gjenliggende hint-rad er kun kosmetikk.
    }
  }

  revalidateIngredient(input.slug);
  return { ok: true };
}

/** Fjern ÉT datalån (atomisk enkeltrad-sletting). */
export async function deleteIngredientDataBorrow(input: {
  ingredientId: string;
  slug: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.delete(input.ingredientId.trim());
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne lånet. Prøv igjen." };
  }
  revalidateIngredient(input.slug);
  return { ok: true };
}

// ── Kildedyr (ADR 0136/0131-speil) ────────────────────────────────────────────

/**
 * Lagre (upsert) ÉN kildedyr-klassifisering: hvilket dyr en animalsk ingrediens stammer fra – avgjør
 * hvilken deterministiske velferdsvurdering som brukes. Én klassifisering per ingrediens.
 */
export async function saveIngredientWelfareSource(input: {
  ingredientId: string;
  slug: string;
  sourceAnimal: string;
  rationale: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  const rationale = input.rationale.trim();

  if (ingredientId.length === 0) {
    return { ok: false, error: "Fant ikke ingrediensen." };
  }
  if (NON_NORWEGIAN_DAIRY_IDS.has(ingredientId)) {
    return {
      ok: false,
      error:
        "Dette er et utenlandsk meieriprodukt (f.eks. parmesan). De norske dyrevelferdsvurderingene gjelder ikke for det.",
    };
  }
  if (!eligibleWelfareIngredientIds().has(ingredientId)) {
    return {
      ok: false,
      error: "Fant ikke ingrediensen, eller den er ikke animalsk (dyrevelferd gjelder bare dyr).",
    };
  }
  const parsedAnimal = WelfareSourceAnimal.safeParse(input.sourceAnimal);
  if (!parsedAnimal.success) {
    return { ok: false, error: "Velg hvilket dyr ingrediensen kommer fra." };
  }
  if (rationale.length === 0) {
    return { ok: false, error: "Skriv en kort begrunnelse for valget." };
  }

  const repo = getIngredientWelfareSourceRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  try {
    await repo.upsert({ ingredientId, sourceAnimal: parsedAnimal.data, rationale });
  } catch {
    return { ok: false, error: "Klarte ikke å lagre valget. Prøv igjen." };
  }

  revalidateIngredient(input.slug);
  return { ok: true };
}

/** Fjern ÉN kildedyr-klassifisering (atomisk enkeltrad-sletting). */
export async function deleteIngredientWelfareSource(input: {
  ingredientId: string;
  slug: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();
  const repo = getIngredientWelfareSourceRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.delete(input.ingredientId.trim());
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne valget. Prøv igjen." };
  }
  revalidateIngredient(input.slug);
  return { ok: true };
}

// ── Visningsnavn + kategori (ADR 0152) ────────────────────────────────────────

/**
 * Lagre (upsert) ÉT visningsoverlegg: nytt visningsnavn og kategori for én ingrediens. Overlegget
 * legges oppå seed-ingrediensen per forespørsel («DB vinner, seed som fallback») og endrer BARE hvordan
 * ingrediensen presenteres – aldri lenken (slug) eller deterministiske tall. Én per ingrediens.
 */
export async function saveIngredientDisplay(input: {
  ingredientId: string;
  slug: string;
  displayName: string;
  category: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  const displayName = input.displayName.trim();

  if (ingredientId.length === 0) {
    return { ok: false, error: "Fant ikke ingrediensen." };
  }
  if (displayName.length === 0) {
    return { ok: false, error: "Skriv et visningsnavn." };
  }
  const parsedCategory = IngredientCategory.safeParse(input.category);
  if (!parsedCategory.success) {
    return { ok: false, error: "Velg en gyldig kategori." };
  }

  const repo = getIngredientDisplayOverrideRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  try {
    await repo.upsert({ ingredientId, displayName, category: parsedCategory.data });
  } catch {
    return { ok: false, error: "Klarte ikke å lagre. Prøv igjen." };
  }

  revalidateIngredient(input.slug);
  return { ok: true };
}

/** Fjern ÉT visningsoverlegg (tilbakestill til opprinnelig navn/kategori). Atomisk enkeltrad-sletting. */
export async function resetIngredientDisplay(input: {
  ingredientId: string;
  slug: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();
  const repo = getIngredientDisplayOverrideRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.delete(input.ingredientId.trim());
  } catch {
    return { ok: false, error: "Klarte ikke å tilbakestille. Prøv igjen." };
  }
  revalidateIngredient(input.slug);
  return { ok: true };
}

// ── Sletting av ubrukt ingrediens ─────────────────────────────────────────────

/**
 * Slett en ingrediens som ikke brukes i noen oppskrift. Gjelder ALLE ingredienser, uansett opprinnelse
 * (ADR 0167) – ingen er unntatt som «innebygd». Bruk-vakt her + fremmednøkkel i databasen som
 * autoritativ stopper.
 *
 * Katalog-/korpus-ingredienser (Matvaretabellen + pipeline-utkast) vises fra committede fixtures, ikke
 * fra en databaserad admin alene kan fjerne. For disse: slett databaseraden når (hvis) den finnes
 * (`EntityNotFoundError` er ikke en feil her – ingrediensen kan mangle en egen rad ennå), og lagre i
 * tillegg et permanent slett-overlegg (`ingredient_admin_state`) som filtrerer den bort fra katalogen
 * for godt.
 */
export async function deleteUnusedIngredient(input: {
  ingredientId: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  if (!ingredientId) return { ok: false, error: "Fant ikke ingrediensen." };

  const isCatalogOrigin = !isUuid(ingredientId);
  const storageId = resolveIngredientStorageId(ingredientId);

  if (isIngredientUsed(storageId, await publishedRecipes())) {
    return {
      ok: false,
      error: "Ingrediensen er i bruk i minst én oppskrift og kan ikke slettes.",
    };
  }

  const client = createSupabaseAdminClient();
  if (!client) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  try {
    await SupabaseIngredientRepository.fromSupabaseClient(client).delete(storageId);
  } catch (error) {
    if (!isCatalogOrigin || !(error instanceof EntityNotFoundError)) {
      return {
        ok: false,
        error: "Klarte ikke å slette ingrediensen (den kan være i bruk et sted). Prøv igjen.",
      };
    }
    // Katalog-ingrediensen har ingen egen databaserad ennå – overlegget under er nok til å skjule den.
  }

  if (isCatalogOrigin) {
    const overlayRepo = getIngredientAdminStateRepository();
    if (!overlayRepo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
    try {
      await overlayRepo.markDeleted({ ingredientKey: ingredientId, createdAt: new Date().toISOString() });
    } catch {
      return { ok: false, error: "Klarte ikke å slette ingrediensen. Prøv igjen." };
    }
  }

  revalidatePath("/ingredienser");
  revalidatePath("/admin/gaps");
  return { ok: true };
}
