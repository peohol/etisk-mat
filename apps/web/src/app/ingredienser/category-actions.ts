"use server";

import { revalidatePath } from "next/cache";
import type { FoodCategory } from "@etisk-mat/domain";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getFoodCategoryRepository } from "@/lib/supabase/food-category";

/*
 * Server actions for admin-redigering av matvarekategoriene på ingrediensoversikten (innholdsfortegnelse
 * + gruppering). Rent presentasjonslag: rører ALDRI den semantiske `IngredientCategory`-enum-en eller
 * noe deterministisk tall (prinsipp 9). Alle actions krever admin og persisterer via de atomiske RPC-ene.
 */

export type CategoryActionResult = { ok: true } | { ok: false; error: string };
export type CreateCategoryResult =
  | { ok: true; category: FoodCategory }
  | { ok: false; error: string };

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
 * Flytt ÉN ingrediens til ÉN kategori (fra dra-og-slipp mellom seksjonene). Lagrer en eksplisitt
 * plassering som overstyrer standardplasseringen. Endrer BARE hvordan ingrediensen grupperes i
 * oversikten – aldri den semantiske kategorien eller skåringen.
 */
export async function moveIngredientToCategory(input: {
  ingredientId: string;
  foodCategoryId: string;
}): Promise<CategoryActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  const foodCategoryId = input.foodCategoryId.trim();
  if (ingredientId.length === 0) return { ok: false, error: "Fant ikke ingrediensen." };
  if (foodCategoryId.length === 0) return { ok: false, error: "Fant ikke kategorien." };

  const repo = getFoodCategoryRepository();
  if (!repo) return { ok: false, error: DB_UNAVAILABLE };

  try {
    await repo.setPlacement(ingredientId, foodCategoryId);
  } catch {
    return { ok: false, error: "Klarte ikke å flytte ingrediensen. Prøv igjen." };
  }
  revalidate();
  return { ok: true };
}
