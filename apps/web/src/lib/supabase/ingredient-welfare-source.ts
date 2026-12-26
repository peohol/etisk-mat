import { cache } from "react";
import type { IngredientWelfareSource } from "@etisk-mat/domain";
import { SupabaseIngredientWelfareSourceRepository } from "@etisk-mat/repository";
import { INGREDIENT_WELFARE_SOURCES } from "@etisk-mat/impact";
import {
  expandWelfareSources,
  unionWelfareSources,
  SEED_WELFARE_EXPANSION,
  type WelfareEvidenceExpansion,
} from "@/data/ingredient-welfare-source";
import { onCanonicalIngredientId } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + lesehjelper for kildedyr-klassifiseringer (ADR 0136 / ADR 0131-speil), backet av Supabase
 * via service-role (omgår RLS – tabellen har RLS på uten policyer). Returnerer `null`/tom liste når
 * Supabase ikke er konfigurert (lokal dev/CI), slik at flatene degraderer pent. Samme mønster som
 * `ingredient-data-borrow.ts`.
 */
export function getIngredientWelfareSourceRepository(): SupabaseIngredientWelfareSourceRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientWelfareSourceRepository.fromSupabaseClient(client) : null;
}

/** Alle lagrede kildedyr-klassifiseringer, ordnet etter ingrediens-id. `null` når de ikke kan leses (fail closed). */
export async function loadIngredientWelfareSourcesStrict(): Promise<
  IngredientWelfareSource[] | null
> {
  const repo = getIngredientWelfareSourceRepository();
  if (!repo) return null;
  try {
    return onCanonicalIngredientId(await repo.list());
  } catch {
    return null;
  }
}

/** Som over, men tom liste når Supabase mangler eller kallet feiler – kaster aldri. */
export async function loadIngredientWelfareSources(): Promise<IngredientWelfareSource[]> {
  return (await loadIngredientWelfareSourcesStrict()) ?? [];
}

/**
 * Den AKTIVE velferdsbevis-utvidelsen for én forespørsel (ADR 0131): DB-klassifiseringene union-et med
 * kode-seedet (DB vinner per ingrediens), avledet til velferdsbevis via `buildPipelineWelfareEvidence`.
 * Faller tilbake til den DELTE seed-utvidelsen når Supabase mangler eller er tomt – da returneres
 * `SEED_WELFARE_EXPANSION` (samme map-objekt som det statiske `pipelineWelfareEvidenceByIngredientId`,
 * så oppførselen er IDENTISK på den raske stien). Brukes av ingredienssiden og oppskriftsskåringen så
 * admin-innlagte kildedyr faktisk slår ut i velferds-/etikkskåren – uten ny deploy.
 *
 * Request-memoisert (`react`-cache): samme utvidelses-OBJEKT returneres innen én forespørsel, så
 * nedstrøms referanse-memoisering (oppskriftsskåring) gjør avledningen kun én gang per forespørsel.
 * Speiler `loadActiveBorrowExpansion` (datalån) NØYAKTIG.
 */
export const loadActiveWelfareExpansion = cache(async (): Promise<WelfareEvidenceExpansion> => {
  return welfareExpansionFrom(await loadIngredientWelfareSources());
});

/** Velferdsbevis-utvidelsen for et sett DB-klassifiseringer (DB vinner over kode-seedet). */
export function welfareExpansionFrom(
  fromDb: readonly IngredientWelfareSource[],
): WelfareEvidenceExpansion {
  if (fromDb.length === 0) return SEED_WELFARE_EXPANSION;
  return expandWelfareSources(unionWelfareSources(INGREDIENT_WELFARE_SOURCES, fromDb));
}
