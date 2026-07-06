"use server";

import { revalidatePath } from "next/cache";
import type { EvidenceItem } from "@etisk-mat/domain";
import { IngredientCategory, WelfareSourceAnimal, isFixtureId } from "@etisk-mat/domain";
import { NON_NORWEGIAN_DAIRY_IDS } from "@etisk-mat/impact";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import { SupabaseIngredientAdminStateRepository, SupabaseIngredientRepository } from "@etisk-mat/repository";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  getIngredientDataBorrowRepository,
  loadIngredientDataBorrows,
} from "@/lib/supabase/ingredient-data-borrow";
import { getIngredientDisplayOverrideRepository } from "@/lib/supabase/ingredient-display-override";
import { getIngredientGapHintRepository } from "@/lib/supabase/ingredient-gap-hint";
import { getIngredientAdminEvidenceRepository } from "@/lib/supabase/ingredient-admin-evidence";
import {
  buildManualEnvironmentEvidence,
  MANUAL_ENVIRONMENT_INDICATORS,
  type EnvironmentIndicatorKey,
} from "@/data/manual-environment-evidence";
import { getIngredientWelfareSourceRepository } from "@/lib/supabase/ingredient-welfare-source";
import { loadPipelineReference } from "@/data/published-recipes";
import { eligibleWelfareIngredientIds } from "@/data/welfare-source-eligibility";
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

// ── Egendefinert miljøkilde (ADR 0170) ────────────────────────────────────────

/**
 * Lagre (upsert) EGENDEFINERTE miljøtall for én ingrediens fra en oppgitt kilde. For ingredienser der
 * standard-datasettet (P&N) ikke gir et forsvarlig avtrykk, kan admin legge inn tallene selv fra en
 * vitenskapelig kilde – da får ingrediensen en miljøskår i stedet for «ikke vurdert». Tallet skrives av et
 * menneske fra en navngitt kilde (ikke av en språkmodell), materialiseres som `EvidenceItem`-er i
 * `ingredient_admin_evidence`, og overstyrer standard miljødata for ingrediensen (kilden mangler
 * `sourceRecordId`, se `ingredient-impact.ts`). Erstatter en ev. tidligere egendefinert kilde/«fyll hull».
 */
export async function saveIngredientEnvironmentSource(input: {
  ingredientId: string;
  slug: string;
  sourceTitle: string;
  sourceUrl?: string;
  values: Partial<Record<EnvironmentIndicatorKey, number>>;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();

  const ingredientId = input.ingredientId.trim();
  const sourceTitle = input.sourceTitle.trim();
  if (ingredientId.length === 0) return { ok: false, error: "Fant ikke ingrediensen." };
  if (sourceTitle.length === 0) {
    return { ok: false, error: "Skriv hva kilden heter (tittel eller referanse)." };
  }
  const sourceUrl = input.sourceUrl?.trim();
  if (sourceUrl && !/^https?:\/\//i.test(sourceUrl)) {
    return { ok: false, error: "Kilde-lenken må starte med http:// eller https://" };
  }

  // Behold kun gyldige tall (ikke-negative, endelige). Minst ett må være fylt inn.
  const values: Partial<Record<EnvironmentIndicatorKey, number>> = {};
  for (const spec of MANUAL_ENVIRONMENT_INDICATORS) {
    const value = input.values[spec.key];
    if (value === undefined || value === null) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
      return { ok: false, error: `«${spec.label}» må være et tall som ikke er negativt.` };
    }
    values[spec.key] = value;
  }
  if (Object.keys(values).length === 0) {
    return { ok: false, error: "Fyll inn minst ett miljøtall fra kilden." };
  }

  let items;
  try {
    items = buildManualEnvironmentEvidence({
      ingredientId,
      source: { sourceTitle, ...(sourceUrl ? { sourceUrl } : {}), values },
      now: new Date().toISOString(),
    });
  } catch {
    return { ok: false, error: "Klarte ikke å bygge dataen. Sjekk tallene og prøv igjen." };
  }

  const repo = getIngredientAdminEvidenceRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.replaceFor(ingredientId, "environment", items);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre. Prøv igjen." };
  }

  // Lukk et ev. miljø-hint (dataen finnes nå). Best-effort – blokkerer ikke.
  try {
    await getIngredientGapHintRepository()?.delete(ingredientId, "environment");
  } catch {
    // Ignorer: verdiene er lagret; en gjenliggende hint-rad er kun kosmetikk.
  }

  revalidateIngredient(input.slug);
  return { ok: true };
}

/** Fjern den egendefinerte miljøkilden (tilbakestill til standard/«ikke vurdert»). */
export async function deleteIngredientEnvironmentSource(input: {
  ingredientId: string;
  slug: string;
}): Promise<IngredientAdminActionResult> {
  await assertAdminAction();
  const repo = getIngredientAdminEvidenceRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig i dette miljøet." };
  try {
    await repo.deleteFor(input.ingredientId.trim(), "environment");
  } catch {
    return { ok: false, error: "Klarte ikke å fjerne. Prøv igjen." };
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
    dbBorrows,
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

  revalidatePath("/ingredienser");
  revalidatePath("/admin/gaps");
  return { ok: true };
}
