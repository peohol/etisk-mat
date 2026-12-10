import { cache } from "react";
import { groupEvidenceByIngredient, type EvidenceItem } from "@etisk-mat/domain";
import { SupabaseIngredientAdminEvidenceRepository } from "@etisk-mat/repository";
import { ingredientDbIdForFileId, knownIngredientFileIds } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";
import { loadPipelineReference } from "@/data/published-recipes";
import { expandAdminEvidence, type AdminEvidenceExpansion } from "@/data/admin-evidence-expansion";

/**
 * Factory + lesehjelper for admin-godkjente, kildebelagte bevis (ADR 0113/0147), backet av Supabase via
 * service-role (omgår RLS – tabellen har RLS på uten policyer). Returnerer `null`/tom liste når Supabase
 * ikke er konfigurert (lokal dev/CI), så flatene degraderer pent. Samme mønster som
 * `ingredient-welfare-source.ts` / `ingredient-data-borrow.ts`.
 */
export function getIngredientAdminEvidenceRepository(): SupabaseIngredientAdminEvidenceRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseIngredientAdminEvidenceRepository.fromSupabaseClient(client) : null;
}

/** Alle lagrede admin-bevis. Tom liste når Supabase mangler eller kallet feiler – kaster aldri. */
export async function loadIngredientAdminEvidence(): Promise<EvidenceItem[]> {
  const repo = getIngredientAdminEvidenceRepository();
  if (!repo) return [];
  try {
    return await repo.list();
  } catch {
    return [];
  }
}

/**
 * Admin-godkjente bevis gruppert per ingrediens-id, for én forespørsel. Union-es inn i ingrediensens
 * bevis-sett ved siden av de kuraterte datasettene, så et godkjent «fyll hull»-forslag teller LIVE i
 * skåringen – uten deploy. Request-memoisert (`react`-cache): samme kart innen én forespørsel.
 */
export const loadActiveAdminEvidenceByIngredientId = cache(
  async (): Promise<ReadonlyMap<string, EvidenceItem[]>> => {
    return groupEvidenceByIngredient(await loadIngredientAdminEvidence());
  },
);

/**
 * Bevisene oppskriftsskåringen bruker for én forespørsel: DB-bevisene foran de committede filbevisene
 * (samme ingrediens og dimensjon). Uten databasen gjelder filbevisene alene.
 */
export const loadActiveAdminEvidenceExpansion = cache(async (): Promise<AdminEvidenceExpansion> => {
  // Bevis lagret på en live ingrediens' database-id teller på fil-id-en (felles id-bro).
  return expandAdminEvidence(
    loadPipelineReference().adminEvidence,
    await loadIngredientAdminEvidence(),
    {
      fileIds: knownIngredientFileIds(),
      toDbId: ingredientDbIdForFileId,
    },
  );
});
