"use server";

import { revalidatePath } from "next/cache";
import type { Ingredient } from "@etisk-mat/domain";
import { WelfareSourceAnimal } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { loadPipelineReference } from "@/data/published-recipes";

// Kildedyr-klassifisering gjelder KUN animalske ingredienser (kjøtt, fisk/skalldyr, egg, meieri) –
// speiler `ANIMAL_CATEGORIES` i `welfareScoreV1`. En plante-ingrediens ville uansett ikke fått
// velferdsskår (formelen gater på kategori), så vi holder dem ute av registeret for tydelighet.
const ANIMAL_CATEGORIES: ReadonlySet<Ingredient["category"]> = new Set([
  "kjøtt",
  "fisk_skalldyr",
  "egg",
  "meieri",
]);

// Utenlandske meieriprodukter (f.eks. parmesan/Parmigiano Reggiano) er BEVISST utelatt: de norske
// Animalia-velferdsrubrikkene gjelder ikke for dem, og seed-stien filtrerer dem bort med nøyaktig
// `NON_NORWEGIAN_DAIRY_IDS` (ADR 0136). Vi gjenbruker samme regel her så admin ikke kan gjeninnføre den
// feil-provenansen seed-stien unngår (Codex P2). Kategorifiltrering alene ville sluppet dem inn.
function isEligibleAnimalIngredient(ingredient: Ingredient): boolean {
  return (
    ANIMAL_CATEGORIES.has(ingredient.category) && !NON_NORWEGIAN_DAIRY_IDS.has(ingredient.id)
  );
}

// Ingrediensen som klassifiseres kan være en korpus-ingrediens (Matvaretabellen) ELLER et pipeline-
// utkast (f.eks. `ing-kjernemelk`). Vi krever at id-en finnes her og er en KVALIFISERT animalsk
// ingrediens, så navnet alltid kan slås opp (ingen rå id lagret) og klassifiseringen faktisk gir en
// riktig-provenanset velferdsskår.
const ANIMAL_INGREDIENT_IDS: ReadonlySet<string> = new Set<string>(
  [...matvaretabellenImport.ingredients, ...loadPipelineReference().ingredientDrafts]
    .filter(isEligibleAnimalIngredient)
    .map((ingredient) => ingredient.id),
);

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
  if (!ANIMAL_INGREDIENT_IDS.has(ingredientId)) {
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
