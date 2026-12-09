"use server";

import { revalidatePath } from "next/cache";
import type { IngredientDataBorrow } from "@etisk-mat/domain";
import { IngredientCategory, isFixtureId } from "@etisk-mat/domain";
import {
  SupabaseIngredientAdminStateRepository,
  SupabaseIngredientRepository,
} from "@etisk-mat/repository";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getIngredientDataBorrowRepository,
  loadIngredientDataBorrows,
} from "@/lib/supabase/ingredient-data-borrow";
import { getIngredientDisplayOverrideRepository } from "@/lib/supabase/ingredient-display-override";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { storeWelfareSource } from "@/lib/welfare-source-store";
import { cancelPendingFillReviewOrLog } from "@/lib/agent-api/cancel-fill-review";
import { LENDER_CORPUS_IDS, storeDataBorrow } from "@/lib/data-borrow-store";
import { loadPipelineReference } from "@/data/published-recipes";
import { resolveIngredientStorageId } from "@/data/ingredient-registry";
import { publishedRecipes } from "@/lib/recipe-data";
import { ingredientDeletability } from "@/lib/ingredient-deletability-core";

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

/**
 * Lagre (upsert) ÉT datalån: ingrediensen på siden låner næring og/eller vekt (tetthet) fra ÉN
 * utlåner-ingrediens. Ett lån per ingrediens – lagring overskriver et tidligere lån. Vaktene bor i
 * `storeDataBorrow`, delt med agent-API-ets «fyll hull» for næring.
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
  const result = await storeDataBorrow(input);
  if (!result.ok) return { ok: false, error: result.error };
  // Redaktøren har endret verdien selv: en ventende kontroll av en agentfylling gjelder ikke lenger.
  await cancelPendingFillReviewOrLog(input.ingredientId.trim(), "nutrition", "Datalån endret av redaktør.");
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
  // Redaktøren har endret verdien selv: en ventende kontroll av en agentfylling gjelder ikke lenger.
  await cancelPendingFillReviewOrLog(input.ingredientId.trim(), "nutrition", "Datalån fjernet av redaktør.");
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
  const result = await storeWelfareSource(input);
  if (!result.ok) return { ok: false, error: result.error };
  // Redaktøren har endret verdien selv: en ventende kontroll av en agentfylling gjelder ikke lenger.
  await cancelPendingFillReviewOrLog(input.ingredientId.trim(), "welfare", "Kildedyr endret av redaktør.");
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
  // Redaktøren har endret verdien selv: en ventende kontroll av en agentfylling gjelder ikke lenger.
  await cancelPendingFillReviewOrLog(input.ingredientId.trim(), "welfare", "Kildedyr fjernet av redaktør.");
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
 * Slett en ingrediens som ikke trengs lenger. Gjelder ALLE ingredienser, uansett opprinnelse (ADR
 * 0167) – ingen er unntatt som «innebygd». `ingredientDeletability` (delt med admin-tilleggene på
 * selve siden) er den autoritative vakten server-siden – vi stoler ikke på en forhåndsberegnet
 * UI-verdi; fremmednøkkelen i databasen er et siste, uavhengig sikkerhetsnett for direkte oppskrifts-
 * bruk.
 *
 * Katalog-/korpus-ingredienser (Matvaretabellen + pipeline-utkast) vises fra committede fixtures, ikke
 * fra en databaserad admin alene kan fjerne. For disse skrives det permanente slett-overlegget
 * (`ingredient_admin_state`) FØRST – det er overlegget som faktisk skjuler ingrediensen fra katalogen,
 * så en feilende radsletting etterpå skal ikke kunne etterlate en «mislykket sletting» som likevel er
 * usynlig. Selve radslettingen er derfor beste-innsats (ingrediensen kan mangle egen rad ennå, eller et
 * tidligere forsøk kan alt ha fjernet den).
 *
 * Datalån-kaskade (ADR 0174): var ingrediensen UTLÅNER for andre, blokkeres ikke slettingen lenger –
 * i stedet ryddes den bort som utlåner. Runtime-beskjæringen (`dropBorrowsFromDeletedLenders` mot
 * slett-overlegget) skjuler lånet i visningen umiddelbart, og her fjernes/patches i tillegg de
 * PERSISTERTE DB-lånene så de ikke blir liggende som døde rader. Låntakerne står da igjen med hull som
 * fylles på vanlig måte i mangler-systemet.
 */
export async function deleteUnusedIngredient(input: {
  ingredientId: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  if (!ingredientId) return { ok: false, error: "Fant ikke ingrediensen." };

  const isCatalogOrigin = isFixtureId(ingredientId);
  const [dbBorrows, recipes] = await Promise.all([loadIngredientDataBorrows(), publishedRecipes()]);
  const { deletable } = ingredientDeletability({
    ingredientId,
    recipes,
    recipeIngredientIds: loadPipelineReference().recipeIngredientIds,
  });
  if (!deletable) {
    return {
      ok: false,
      error: "Ingrediensen trengs fortsatt et annet sted og kan ikke slettes.",
    };
  }

  const client = createSupabaseAdminClient();
  if (!client) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  const storageId = resolveIngredientStorageId(ingredientId);

  if (isCatalogOrigin) {
    try {
      await SupabaseIngredientAdminStateRepository.fromSupabaseClient(client).markDeleted({
        ingredientKey: ingredientId,
        createdAt: new Date().toISOString(),
      });
    } catch {
      return { ok: false, error: "Klarte ikke å slette ingrediensen. Prøv igjen." };
    }
    try {
      await SupabaseIngredientRepository.fromSupabaseClient(client).delete(storageId);
    } catch {
      // Beste innsats: katalog-ingrediensen kan mangle egen databaserad, eller raden kan alt være
      // fjernet av et tidligere forsøk – overlegget over er alene det som avgjør synligheten nå.
    }
  } else {
    try {
      await SupabaseIngredientRepository.fromSupabaseClient(client).delete(storageId);
    } catch {
      return {
        ok: false,
        error: "Klarte ikke å slette ingrediensen (den kan være i bruk et sted). Prøv igjen.",
      };
    }
  }

  // Datalån-kaskade (ADR 0174): fjern den slettede som UTLÅNER fra lagrede DB-lån. Var den eneste
  // utlåner i et lån, slettes hele lånet; delte den næring/tetthet med en annen utlåner, patches bare
  // den døde delen bort. Beste innsats – runtime-beskjæringen skjuler lånet i visningen uansett.
  await cascadeRemoveLenderFromBorrows(ingredientId, dbBorrows);

  revalidatePath("/ingredienser");
  revalidatePath("/admin/gaps");
  return { ok: true };
}

/**
 * Rydd bort en slettet ingrediens som UTLÅNER fra de lagrede DB-lånene (ADR 0174). For hvert lån som
 * lånte næring og/eller tetthet fra `deletedLenderId`: dør begge delene, slettes hele lån-raden; ellers
 * lagres lånet på nytt uten den døde delen (den gjenværende utlåneren er fortsatt en gyldig korpus-
 * ingrediens). Feil svelges – dette er opprydding, og runtime-beskjæringen dekker visningen alene.
 */
async function cascadeRemoveLenderFromBorrows(
  deletedLenderId: string,
  dbBorrows: readonly IngredientDataBorrow[],
): Promise<void> {
  const affected = dbBorrows.filter(
    (borrow) =>
      borrow.nutritionFromId === deletedLenderId || borrow.densityFromId === deletedLenderId,
  );
  if (affected.length === 0) return;
  const repo = getIngredientDataBorrowRepository();
  if (!repo) return;
  for (const borrow of affected) {
    const nutritionFromId =
      borrow.nutritionFromId === deletedLenderId ? undefined : borrow.nutritionFromId;
    const densityFromId =
      borrow.densityFromId === deletedLenderId ? undefined : borrow.densityFromId;
    try {
      if (nutritionFromId === undefined && densityFromId === undefined) {
        await repo.delete(borrow.ingredientId);
      } else {
        await repo.upsert(
          {
            ingredientId: borrow.ingredientId,
            ...(nutritionFromId ? { nutritionFromId } : {}),
            ...(densityFromId ? { densityFromId } : {}),
            rationale: borrow.rationale,
          },
          LENDER_CORPUS_IDS,
        );
      }
    } catch {
      // Beste innsats: en gjenliggende DB-rad blir uansett beskåret bort i visningen (ADR 0174).
    }
  }
}
