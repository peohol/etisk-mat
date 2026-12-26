import { cache } from "react";
import { canonicalizeRows, type EvidenceItem } from "@etisk-mat/domain";
import { SupabaseIngredientAdminEvidenceRepository } from "@etisk-mat/repository";
import { ingredientIdentity } from "@/data/ingredient-id-bridge";
import { createSupabaseAdminClient } from "./admin";
import { loadPipelineReference } from "@/data/published-recipes";
import {
  expandAdminEvidence,
  scoredDbAdminEvidenceByIngredientId,
  type AdminEvidenceExpansion,
} from "@/data/admin-evidence-expansion";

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

/** Alle lagrede admin-bevis, på den ene ingrediens-id-en (#608). Tom liste når Supabase mangler eller kallet feiler – kaster aldri. */
export async function loadIngredientAdminEvidence(): Promise<EvidenceItem[]> {
  const repo = getIngredientAdminEvidenceRepository();
  if (!repo) return [];
  try {
    return canonicalizeRows(await repo.list(), ingredientIdentity, {
      idOf: (item) => item.subjectId ?? "",
      withId: (item, subjectId) => ({ ...item, subjectId }),
      discriminator: (item) => item.dimension ?? "",
    });
  } catch {
    return [];
  }
}

/**
 * DB-bevisene gruppert per ingrediens-id, for én forespørsel, til ingredienssiden, hull-oversikten og
 * agent-API-et. Bare dimensjonene skåringen bruker (`relevantDbAdminEvidence`, i dag klima): eldre
 * redaktørpriser i tabellen teller ikke i oppskriftene, og skal derfor heller ikke skjule et prishull
 * (#628, «én regel, alle veier»). Request-memoisert (`react`-cache): samme kart innen én forespørsel.
 */
export const loadActiveAdminEvidenceByIngredientId = cache(
  async (): Promise<ReadonlyMap<string, EvidenceItem[]>> => {
    return scoredDbAdminEvidenceByIngredientId(await loadIngredientAdminEvidence());
  },
);

/**
 * Bevisene oppskriftsskåringen bruker for én forespørsel: DB-bevisene foran de committede filbevisene
 * (samme ingrediens og dimensjon). Uten databasen gjelder filbevisene alene.
 */
export const loadActiveAdminEvidenceExpansion = cache(async (): Promise<AdminEvidenceExpansion> => {
  return expandAdminEvidence(
    loadPipelineReference().adminEvidence,
    await loadIngredientAdminEvidence(),
  );
});
