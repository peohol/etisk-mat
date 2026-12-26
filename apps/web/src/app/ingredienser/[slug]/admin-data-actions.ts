"use server";

import { revalidatePath } from "next/cache";
import { IngredientCategory, isCategoryCorrection } from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientAdminStateRepository } from "@/lib/supabase/ingredient-admin-state";
import { getIngredientDataBorrowRepository } from "@/lib/supabase/ingredient-data-borrow";
import { getIngredientDisplayOverrideRepository } from "@/lib/supabase/ingredient-display-override";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { storeWelfareSource } from "@/lib/welfare-source-store";
import { cancelPendingFillReviewOrLog } from "@/lib/agent-api/cancel-fill-review";
import { storeDataBorrow } from "@/lib/data-borrow-store";
import { loadPipelineReference } from "@/data/published-recipes";
import { knownIngredient } from "@/data/ingredient-catalogue";
import { canonicalIngredientId, deleteOnAllIds } from "@/data/ingredient-id-bridge";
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
  await cancelPendingFillReviewOrLog(
    canonicalIngredientId(input.ingredientId),
    "nutrition",
    "Datalån endret av redaktør.",
  );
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
    await deleteOnAllIds(input.ingredientId, (id) => repo.delete(id));
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne lånet. Prøv igjen." };
  }
  // Redaktøren har endret verdien selv: en ventende kontroll av en agentfylling gjelder ikke lenger.
  await cancelPendingFillReviewOrLog(
    canonicalIngredientId(input.ingredientId),
    "nutrition",
    "Datalån fjernet av redaktør.",
  );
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
  await cancelPendingFillReviewOrLog(
    canonicalIngredientId(input.ingredientId),
    "welfare",
    "Kildedyr endret av redaktør.",
  );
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
    await deleteOnAllIds(input.ingredientId, (id) => repo.delete(id));
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne valget. Prøv igjen." };
  }
  // Redaktøren har endret verdien selv: en ventende kontroll av en agentfylling gjelder ikke lenger.
  await cancelPendingFillReviewOrLog(
    canonicalIngredientId(input.ingredientId),
    "welfare",
    "Kildedyr fjernet av redaktør.",
  );
  revalidateIngredient(input.slug);
  return { ok: true };
}

// ── Visningsnavn + kategori (ADR 0152) ────────────────────────────────────────

/**
 * Lagre (upsert) ÉT visningsoverlegg: nytt visningsnavn og kategori for én ingrediens. Overlegget
 * legges oppå seed-ingrediensen per forespørsel («DB vinner, seed som fallback») og gjelder overalt, også
 * i skåringen (#608) – aldri lenken (slug) eller deterministiske tall. Én per ingrediens.
 */
export async function saveIngredientDisplay(input: {
  ingredientId: string;
  slug: string;
  displayName: string;
  category: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const ingredientId = canonicalIngredientId(input.ingredientId);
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
  const known = knownIngredient(ingredientId);
  if (known && !isCategoryCorrection(known.category, parsedCategory.data)) {
    return {
      ok: false,
      error:
        "Kjøtt, fisk, egg og meieri kan ikke bytte kategori her, fordi den styrer allergener, vegansk-merking og dyrevelferd. Vil du vise ingrediensen under en annen overskrift, dra den dit i ingrediensoversikten.",
    };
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
    await deleteOnAllIds(input.ingredientId, (id) => repo.delete(id));
  } catch {
    return { ok: false, error: "Klarte ikke å tilbakestille. Prøv igjen." };
  }
  revalidateIngredient(input.slug);
  return { ok: true };
}

// ── Sletting av ubrukt ingrediens (ADR 0167/#608) ──────────────────────────────

/**
 * Slett en ingrediens som ikke trengs lenger. Gjelder ALLE ingredienser, uansett opprinnelse.
 * `ingredientDeletability` (delt med admin-tilleggene på selve siden) er den autoritative vakten
 * server-siden – vi stoler ikke på en forhåndsberegnet UI-verdi.
 *
 * Slettingen er ÉN rad i slett-overlegget (`ingredient_admin_state`). Den skjuler ingrediensen overalt:
 * katalog, søk, hull, agent-API og nye oppskrifter i pipelinen. Databaseraden, redaktørens navn og
 * kategori, bilde, datalån og kildedyr blir liggende uten virkning, så `restoreIngredient` gir alt
 * tilbake. Var ingrediensen UTLÅNER, beskjæres lånene ved lesing (`dropBorrowsFromDeletedLenders`, ADR
 * 0174), og låntakerne står med hull til de fylles eller slettingen angres.
 */
export async function deleteUnusedIngredient(input: {
  ingredientId: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const ingredientId = canonicalIngredientId(input.ingredientId);
  if (!ingredientId) return { ok: false, error: "Fant ikke ingrediensen." };

  const { deletable } = ingredientDeletability({
    ingredientId,
    recipes: await publishedRecipes(),
    recipeIngredientIds: loadPipelineReference().recipeIngredientIds,
  });
  if (!deletable) {
    return {
      ok: false,
      error: "Ingrediensen trengs fortsatt et annet sted og kan ikke slettes.",
    };
  }

  const repo = getIngredientAdminStateRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.markDeleted({ ingredientKey: ingredientId, createdAt: new Date().toISOString() });
  } catch {
    return { ok: false, error: "Klarte ikke å slette ingrediensen. Prøv igjen." };
  }
  revalidateIngredient("");
  return { ok: true };
}

/** Angre en sletting: ingrediensen er tilbake med alt redaktøren hadde lagt inn. */
export async function restoreIngredient(input: {
  ingredientId: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const repo = getIngredientAdminStateRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await deleteOnAllIds(input.ingredientId, (id) => repo.restore(id));
  } catch {
    return { ok: false, error: "Klarte ikke å angre slettingen. Prøv igjen." };
  }
  revalidateIngredient("");
  return { ok: true };
}
