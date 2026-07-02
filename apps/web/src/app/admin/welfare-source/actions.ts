"use server";

import { revalidatePath } from "next/cache";
import { WelfareSourceAnimal } from "@etisk-mat/domain";
import { NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";

export type WelfareSourceActionResult = { ok: true } | { ok: false; error: string };

/**
 * Lagre (upsert) ÉN kildedyr-klassifisering (ADR 0136 / ADR 0131-speil): hvilket dyr en animalsk
 * ingrediens stammer fra – avgjør hvilken deterministiske velferdsrubrikk som brukes. Én klassifisering
 * per ingrediens; lagring overskriver en tidligere. Ingen `provenanceRunId` her – manuelle oppføringer
 * har ingen agent-kjøring (den settes kun av auto-klassifiseringen, ADR 0138).
 */
export async function saveWelfareSource(input: {
  ingredientId: string;
  sourceAnimal: string;
  rationale: string;
}): Promise<WelfareSourceActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  const rationale = input.rationale.trim();

  if (ingredientId.length === 0) {
    return { ok: false, error: "Velg ingrediensen som skal klassifiseres." };
  }
  if (NON_NORWEGIAN_DAIRY_IDS.has(ingredientId)) {
    return {
      ok: false,
      error:
        "Denne ingrediensen er et utenlandsk meieriprodukt (f.eks. parmesan). De norske velferdsrubrikkene gjelder ikke for den.",
    };
  }
  if (!eligibleWelfareIngredientIds().has(ingredientId)) {
    return {
      ok: false,
      error: "Fant ikke ingrediensen, eller den er ikke animalsk (velferd gjelder bare dyr).",
    };
  }
  const parsedAnimal = WelfareSourceAnimal.safeParse(input.sourceAnimal);
  if (!parsedAnimal.success) {
    return { ok: false, error: "Velg et gyldig kildedyr." };
  }
  if (rationale.length === 0) {
    return { ok: false, error: "Skriv en kort begrunnelse for kildedyr-vurderingen." };
  }

  const repo = getIngredientWelfareSourceRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };

  try {
    await repo.upsert({ ingredientId, sourceAnimal: parsedAnimal.data, rationale });
  } catch {
    return { ok: false, error: "Klarte ikke å lagre kildedyr-klassifiseringen." };
  }

  revalidatePath("/admin/welfare-source");
  return { ok: true };
}

/** Fjern ÉN kildedyr-klassifisering (atomisk enkeltrad-sletting). */
export async function deleteWelfareSource(input: {
  ingredientId: string;
}): Promise<WelfareSourceActionResult> {
  await assertAdminAction();
  const repo = getIngredientWelfareSourceRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.delete(input.ingredientId.trim());
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne kildedyr-klassifiseringen." };
  }
  revalidatePath("/admin/welfare-source");
  return { ok: true };
}
