"use server";

import { revalidatePath } from "next/cache";
import { IngredientGapDimension } from "@etisk-mat/domain";
import { AGENT_FILLABLE_GAP_DIMENSIONS } from "@etisk-mat/agent-api";
import { assertAdminAction } from "@/lib/supabase/admin-auth";
import {
  getIngredientGapHintRepository,
  loadGapHintsForIngredient,
} from "@/lib/supabase/ingredient-gap-hint";
import { getIngredientAdminEvidenceRepository } from "@/lib/supabase/ingredient-admin-evidence";
import { loadAgentGapFillEntries } from "@/data/agent-gap-fill-suggestions";
import { buildGapFillEvidence } from "@/data/gap-fill-evidence";
import { saveIngredientWelfareSource } from "@/app/ingredienser/[slug]/admin-data-actions";

/**
 * Admin-handlinger for «fyll hull»-forslag (ADR 0113/0147). Godkjenning MATERIALISERER den
 * deterministiske, kildebelagte verdien til `EvidenceItem`-er i Supabase, som skåringen leser LIVE –
 * så et godkjent forslag teller umiddelbart, uten deploy eller terminal. Tallet kommer alltid fra kode
 * mot en godkjent kilde (prinsipp 9); admin gjør bare selve godkjenningen. Begge handlinger er admin-gatet.
 */

export type GapFillActionResult = { ok: true } | { ok: false; error: string };

function revalidate(slug?: string): void {
  revalidatePath("/admin/gaps");
  if (slug) revalidatePath(`/ingredienser/${slug}`);
}

/** Godkjenn et forslag: legg den kildebelagte verdien inn (live) og lukk hullet. */
export async function approveGapFill(input: {
  ingredientId: string;
  dimension: string;
  slug?: string;
}): Promise<GapFillActionResult> {
  await assertAdminAction();
  const dimension = IngredientGapDimension.safeParse(input.dimension);
  if (!dimension.success) return { ok: false, error: "Ukjent kategori." };
  // Klima og dyrevelferd fylles av systemet selv og kontrolleres uavhengig (ADR 0177, trinn A).
  if ((AGENT_FILLABLE_GAP_DIMENSIONS as readonly string[]).includes(dimension.data)) {
    return {
      ok: false,
      error: "Dette fylles nå automatisk av systemet. Du kan endre verdien på ingredienssiden.",
    };
  }

  const entry = loadAgentGapFillEntries().find(
    (candidate) =>
      candidate.ingredientId === input.ingredientId && candidate.dimension === dimension.data,
  );
  if (!entry) return { ok: false, error: "Fant ikke forslaget lenger. Last siden på nytt." };

  // Dyrevelferd har sitt eget spor (ADR 0136/0138): agentens oppslagsnøkkel ER kildedyret, og velferds-
  // skåren beregnes deterministisk fra dyrets rubrikk. Godkjenning legger kildedyret i registeret
  // (`ingredient_welfare_sources`) via den eksisterende, vakt-sikrede handlingen – IKKE som et
  // `enter_data`-bevis. Alle vaktene (animalsk ingrediens, ikke-norsk meieri, gyldig dyr) gjenbrukes.
  if (dimension.data === "welfare") {
    const rationale = entry.rationale.trim();
    const result = await saveIngredientWelfareSource({
      ingredientId: entry.ingredientId,
      slug: input.slug ?? "",
      sourceAnimal: entry.lookupKey,
      rationale: rationale.length > 0 ? rationale : `Kildedyr for «${entry.ingredientName}».`,
    });
    if (!result.ok) return result;
    // Lukk hintet (velferd finnes nå, så hullet forsvinner av seg selv). Best-effort – blokkerer ikke.
    try {
      await getIngredientGapHintRepository()?.delete(entry.ingredientId, dimension.data);
    } catch {
      // Ignorer: kildedyret er lagret; en gjenliggende hint-rad er kun kosmetikk.
    }
    revalidate(input.slug);
    return { ok: true };
  }

  let items;
  try {
    items = buildGapFillEvidence(entry, new Date().toISOString());
  } catch {
    return { ok: false, error: "Klarte ikke å bygge dataen fra kilden." };
  }
  if (items.length === 0) {
    return { ok: false, error: "Dette forslaget kan ikke legges inn herfra." };
  }

  const evidenceRepo = getIngredientAdminEvidenceRepository();
  if (!evidenceRepo) return { ok: false, error: "Databasen er ikke tilgjengelig akkurat nå." };
  try {
    await evidenceRepo.replaceFor(entry.ingredientId, dimension.data, items);
  } catch {
    return { ok: false, error: "Klarte ikke å lagre. Prøv igjen." };
  }

  // Lukk hintet (dataen finnes nå, så hullet forsvinner av seg selv). Best-effort – blokkerer ikke.
  try {
    await getIngredientGapHintRepository()?.delete(entry.ingredientId, dimension.data);
  } catch {
    // Ignorer: verdien er lagret; en gjenliggende hint-rad er kun kosmetikk.
  }

  revalidate(input.slug);
  return { ok: true };
}

/** «Ikke nå»: skjul forslaget (bevar ev. kommentar/kilde admin la inn). */
export async function dismissGapFill(input: {
  ingredientId: string;
  dimension: string;
  slug?: string;
}): Promise<GapFillActionResult> {
  await assertAdminAction();
  const dimension = IngredientGapDimension.safeParse(input.dimension);
  if (!dimension.success) return { ok: false, error: "Ukjent kategori." };

  const repo = getIngredientGapHintRepository();
  if (!repo) return { ok: false, error: "Databasen er ikke tilgjengelig akkurat nå." };

  // Bevar en ev. eksisterende kommentar/kilde-lenke når vi skjuler (samme som ingredienssidens «skjul»).
  const existing = (await loadGapHintsForIngredient(input.ingredientId)).get(dimension.data);
  try {
    await repo.upsert({
      ingredientId: input.ingredientId,
      dimension: dimension.data,
      status: "dismissed",
      ...(existing?.comment ? { comment: existing.comment } : {}),
      ...(existing?.sourceUrl ? { sourceUrl: existing.sourceUrl } : {}),
    });
  } catch {
    return { ok: false, error: "Klarte ikke å skjule. Prøv igjen." };
  }

  revalidate(input.slug);
  return { ok: true };
}
