import { randomUUID } from "node:crypto";
import {
  buildReviewAuditEntry,
  type ReviewAuditEvent,
  type ReviewResolutionAuditEntry,
  type ReviewResolutionSnapshot,
} from "@etisk-mat/domain";
import { SupabaseReviewResolutionAuditRepository } from "@etisk-mat/repository";
import { createSupabaseAdminClient } from "./admin";

/**
 * Factory + hjelpere for den append-only review-audit-loggen (ADR 0122), backet av Supabase via
 * service-role (omgår RLS). Returnerer `null`/tom liste når Supabase ikke er konfigurert (lokal dev),
 * slik at admin-flaten fungerer read-only uten lager. Samme mønster som `review-resolution.ts`.
 */
export function getReviewResolutionAuditRepository(): SupabaseReviewResolutionAuditRepository | null {
  const client = createSupabaseAdminClient();
  return client ? SupabaseReviewResolutionAuditRepository.fromSupabaseClient(client) : null;
}

/**
 * Skriv en audit-hendelse for en review-beslutning (BEST-EFFORT). Loggen er sekundær til fasit-raden
 * i `review_resolutions`; en feil her skal ALDRI velte selve resolusjons-/angre-handlingen (som
 * allerede er utført). Id (UUID) og tidsstempel settes server-side, aldri fra klienten. No-op uten
 * Supabase. Returnerer `true` hvis en rad ble skrevet.
 */
export async function recordReviewAuditEvent(
  snapshot: ReviewResolutionSnapshot,
  event: ReviewAuditEvent,
): Promise<boolean> {
  const repo = getReviewResolutionAuditRepository();
  if (!repo) return false;
  try {
    const entry = buildReviewAuditEntry(snapshot, event, {
      id: randomUUID(),
      now: new Date().toISOString(),
    });
    await repo.append(entry);
    return true;
  } catch {
    return false;
  }
}

/** Audit-historikken for ett issue, nyeste først (tom liste uten lager / ved feil). */
export async function loadAuditEntriesForIssue(
  issueId: string,
): Promise<ReviewResolutionAuditEntry[]> {
  const repo = getReviewResolutionAuditRepository();
  if (!repo) return [];
  try {
    return await repo.listByIssue(issueId);
  } catch {
    return [];
  }
}

/** Audit-historikken for én kandidat (oppskrift), nyeste først (tom liste uten lager / ved feil). */
export async function loadAuditEntriesForCandidate(
  candidateId: string,
): Promise<ReviewResolutionAuditEntry[]> {
  const repo = getReviewResolutionAuditRepository();
  if (!repo) return [];
  try {
    return await repo.listByCandidate(candidateId);
  } catch {
    return [];
  }
}
