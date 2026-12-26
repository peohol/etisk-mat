"use server";

import { revalidatePath } from "next/cache";
import { isCategoryCorrection, type FoodCategory } from "@etisk-mat/domain";
import { knownIngredient } from "@/data/ingredient-catalogue";
import {
  canonicalIngredientId,
  deleteOnAllIds,
  onCanonicalIngredientId,
} from "@/data/ingredient-id-bridge";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getFoodCategoryRepository, loadFoodCategories } from "@/lib/supabase/food-category";
import { getIngredientDisplayOverrideRepository } from "@/lib/supabase/ingredient-display-override";

/*
 * Server actions for admin-redigering av matvarekategoriene på ingrediensoversikten (innholdsfortegnelse
 * + gruppering). Kategoriene er et presentasjonslag; endring av navn/rekkefølge/instruks rører ALDRI
 * den semantiske `IngredientCategory` eller noe deterministisk tall. UNNTAK (ADR 0168, repo-eier-valg):
 * å FLYTTE en ingrediens inn i en STANDARDkategori retter også den bakenforliggende (skårings)kategorien
 * via visningsoverlegget (ADR 0166) – custom-kategorier endrer bare visningen. Alle actions krever admin.
 */

export type CategoryActionResult = { ok: true } | { ok: false; error: string };
export type CreateCategoryResult =
  { ok: true; category: FoodCategory } | { ok: false; error: string };

const MAX_NAME_LENGTH = 80;
const MAX_INSTRUCTIONS_LENGTH = 2000;
const DB_UNAVAILABLE = "Databasen er ikke tilgjengelig i dette miljøet.";

function revalidate(): void {
  revalidatePath("/ingredienser");
}

/** Opprett en ny matvarekategori (nederst i rekkefølgen). */
export async function createFoodCategory(name: string): Promise<CreateCategoryResult> {
  await assertAdminAction();

  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "Skriv et navn på kategorien." };
  }
  if (trimmed.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `Navnet kan være høyst ${MAX_NAME_LENGTH} tegn.` };
  }

  const repo = getFoodCategoryRepository();
  if (!repo) return { ok: false, error: DB_UNAVAILABLE };

  try {
    const category = await repo.createCategory(trimmed);
    revalidate();
    return { ok: true, category };
  } catch {
    return { ok: false, error: "Klarte ikke å opprette kategorien. Prøv igjen." };
  }
}

/** Gi en kategori nytt navn. */
export async function renameFoodCategory(input: {
  id: string;
  name: string;
}): Promise<CategoryActionResult> {
  await assertAdminAction();

  const id = input.id.trim();
  const name = input.name.trim();
  if (id.length === 0) return { ok: false, error: "Fant ikke kategorien." };
  if (name.length === 0) return { ok: false, error: "Skriv et navn på kategorien." };
  if (name.length > MAX_NAME_LENGTH) {
    return { ok: false, error: `Navnet kan være høyst ${MAX_NAME_LENGTH} tegn.` };
  }

  const repo = getFoodCategoryRepository();
  if (!repo) return { ok: false, error: DB_UNAVAILABLE };

  try {
    await repo.renameCategory(id, name);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre navnet. Prøv igjen." };
  }
  revalidate();
  return { ok: true };
}

/** Sett rekkefølgen på kategoriene (fra innholdsfortegnelsens dra-og-slipp). */
export async function reorderFoodCategories(ids: string[]): Promise<CategoryActionResult> {
  await assertAdminAction();

  const cleaned = ids.map((id) => id.trim()).filter((id) => id.length > 0);
  if (cleaned.length === 0) return { ok: false, error: "Fant ingen kategorier å sortere." };

  const repo = getFoodCategoryRepository();
  if (!repo) return { ok: false, error: DB_UNAVAILABLE };

  try {
    await repo.reorderCategories(cleaned);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre rekkefølgen. Prøv igjen." };
  }
  revalidate();
  return { ok: true };
}

/** Sett (eller tøm, ved tom tekst) fritekst-instruksen til agenter for én kategori. */
export async function setFoodCategoryInstructions(input: {
  id: string;
  instructions: string;
}): Promise<CategoryActionResult> {
  await assertAdminAction();

  const id = input.id.trim();
  if (id.length === 0) return { ok: false, error: "Fant ikke kategorien." };
  const instructions = input.instructions.trim();
  if (instructions.length > MAX_INSTRUCTIONS_LENGTH) {
    return { ok: false, error: `Instruksen kan være høyst ${MAX_INSTRUCTIONS_LENGTH} tegn.` };
  }

  const repo = getFoodCategoryRepository();
  if (!repo) return { ok: false, error: DB_UNAVAILABLE };

  try {
    await repo.setAgentInstructions(id, instructions.length > 0 ? instructions : null);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre instruksen. Prøv igjen." };
  }
  revalidate();
  return { ok: true };
}

/**
 * Slett en kategori. «Annet» kan ikke slettes (håndhevet i DB-en). Ingredienser i kategorien flyttes
 * til «Annet» av DB-en før sletting.
 */
export async function deleteFoodCategory(input: { id: string }): Promise<CategoryActionResult> {
  await assertAdminAction();

  const id = input.id.trim();
  if (id.length === 0) return { ok: false, error: "Fant ikke kategorien." };

  const repo = getFoodCategoryRepository();
  if (!repo) return { ok: false, error: DB_UNAVAILABLE };

  try {
    await repo.deleteCategory(id);
  } catch {
    return {
      ok: false,
      error: "Klarte ikke å slette kategorien (kanskje «Annet», som ikke kan slettes). Prøv igjen.",
    };
  }
  revalidate();
  return { ok: true };
}

/**
 * Flytt ÉN ingrediens til ÉN kategori (fra dra-og-slipp mellom seksjonene).
 *
 * - Mål er en STANDARDkategori (har `semanticKey`): rett også den bakenforliggende (skårings)kategorien
 *   via visningsoverlegget (ADR 0166) – bevar et ev. rettet visningsnavn – og fjern en ev. eksplisitt
 *   plassering, så ingrediensen følger den korrigerte standardplasseringen. Slik blir en feilplassert
 *   ingrediens riktig i BÅDE visning og skåring.
 * - Mål er en custom-kategori (ingen skåringsbetydning), eller flyttingen er bare en gruppering (egg under
 *   «Meieri og egg», smør under «Fett og olje», `isCategoryCorrection`): lagre kun en eksplisitt visnings-plassering.
 */
export async function moveIngredientToCategory(input: {
  ingredientId: string;
  foodCategoryId: string;
  slug?: string;
}): Promise<CategoryActionResult> {
  await assertAdminAction();

  const ingredientId = canonicalIngredientId(input.ingredientId);
  const foodCategoryId = input.foodCategoryId.trim();
  if (ingredientId.length === 0) return { ok: false, error: "Fant ikke ingrediensen." };
  if (foodCategoryId.length === 0) return { ok: false, error: "Fant ikke kategorien." };

  const repo = getFoodCategoryRepository();
  if (!repo) return { ok: false, error: DB_UNAVAILABLE };

  // Slå opp målkategorien (autoritativt) for å avgjøre om den er en standard- eller custom-kategori.
  const target = (await loadFoodCategories()).find((category) => category.id === foodCategoryId);
  if (!target) return { ok: false, error: "Fant ikke kategorien." };

  try {
    const own = knownIngredient(ingredientId)?.category;
    if (
      target.semanticKey !== undefined &&
      (own === undefined || isCategoryCorrection(own, target.semanticKey))
    ) {
      const overrideRepo = getIngredientDisplayOverrideRepository();
      if (overrideRepo) {
        // Bevar et ev. eksisterende rettet visningsnavn når vi setter (retter) kategorien.
        const existing = onCanonicalIngredientId(await overrideRepo.list()).find(
          (override) => override.ingredientId === ingredientId,
        );
        await overrideRepo.upsert({
          ingredientId,
          ...(existing?.displayName !== undefined ? { displayName: existing.displayName } : {}),
          category: target.semanticKey,
        });
      }
      await deleteOnAllIds(ingredientId, (id) => repo.deletePlacement(id));
    } else {
      await repo.setPlacement(ingredientId, foodCategoryId);
    }
  } catch {
    return { ok: false, error: "Klarte ikke å flytte ingrediensen. Prøv igjen." };
  }

  revalidate();
  if (input.slug && input.slug.trim().length > 0) {
    revalidatePath(`/ingredienser/${encodeURIComponent(input.slug.trim())}`);
  }
  return { ok: true };
}
