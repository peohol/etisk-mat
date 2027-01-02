import {
  canRescoreCandidate,
  refetchOrderId,
  stepsOrderId,
  type RecipeCandidate,
} from "@etisk-mat/domain";
import { createSupabaseServerClient } from "@etisk-mat/repository";
import type { CliResult } from "./pipelineCli";
import { applyAdaptation } from "./adaptations";
import {
  clearDownstreamResponses,
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
  loadAdaptations,
  resetWorkCopyFromRecipe,
} from "./fileStores";
import { rewriteOrderedSteps } from "./orderedSteps";
import { advanceCandidate, type PipelineStores } from "./steps";

/**
 * Kjører bestilte oppskrifter på nytt når det ikke er noe annet å ta i bruk enn rettet kode (#726).
 *
 * En oppskrift med lagrede løsninger, en beslutning eller nye ingrediensdata flyttes av de andre stegene
 * (`apply-review-issues`, `apply-recipe-reviews`, `resume-held-back`). Er en bestilt oppskrift fortsatt ferdig
 * eller til vurdering, og urørt, etter dem, er den bestilt fordi en feil i koden er rettet. Da skåres og kontrolleres den på
 * nytt gjennom den samme publiseringsgaten. Bestillingene leses fra databasen, aldri fra teksten som fulgte
 * med kjøringen.
 */

/** Eldre bestillinger regnes som mislykket (samme grense som kjøringslåsen, ADR 0181). */
const ORDER_VALID_HOURS = 12;

export interface RerunOrder {
  candidateId: string;
  requestedAt: string;
}

export interface RerunOrdersPort {
  listSince(sinceIso: string): Promise<RerunOrder[]>;
}

export function supabaseRerunOrdersPort(): RerunOrdersPort {
  return {
    async listSince(sinceIso) {
      const { data, error } = await createSupabaseServerClient()
        .from("recipe_rerun_requests")
        .select("candidate_id, requested_at")
        .gte("requested_at", sinceIso)
        .order("requested_at", { ascending: false })
        .limit(1000);
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => ({
        candidateId: String(row.candidate_id),
        requestedAt: String(row.requested_at),
      }));
    },
  };
}

/**
 * Setter en oppskrift som er ferdig eller til vurdering, tilbake til skåring (→ evidence_gathered). Kjøringen
 * starter fra oppskriften slik den er lagret (#798), og de gamle KI-svarene slettes, for de ble laget mot de
 * forrige skårene.
 *
 * `recalculationOnly`: ingenting i oppskriften er rettet, bare koden eller formelen. En ferdig oppskrift beholder da
 * plassen sin på eller utenfor lista over den offentlige katalogen (ADR 0157).
 */
export async function returnToScoring(
  baseDir: string,
  candidate: RecipeCandidate,
  stores: PipelineStores,
  { recalculationOnly = false }: { recalculationOnly?: boolean } = {},
): Promise<void> {
  await resetWorkCopyFromRecipe(baseDir, candidate.id);
  await advanceCandidate(
    candidate,
    "evidence_gathered",
    recalculationOnly && candidate.status === "published" ? { keepsCatalogPlacement: true } : {},
    stores,
  );
  await clearDownstreamResponses(baseDir, candidate.id);
}

export interface OrderedRerunsOptions {
  dryRun?: boolean;
  orders?: RerunOrdersPort;
  now?: () => Date;
}

/**
 * Når hver gjenstand sist ble bestilt, blant bestillingene som fortsatt gjelder. En streng forklarer hvorfor
 * de ikke kunne leses.
 */
export async function loadLatestOrders({
  orders = supabaseRerunOrdersPort(),
  now = () => new Date(),
}: Pick<OrderedRerunsOptions, "orders" | "now">): Promise<Map<string, number> | string> {
  try {
    const since = new Date(now().getTime() - ORDER_VALID_HOURS * 3_600_000).toISOString();
    const latest = new Map<string, number>();
    for (const { candidateId, requestedAt } of await orders.listSince(since)) {
      latest.set(candidateId, Math.max(latest.get(candidateId) ?? 0, Date.parse(requestedAt)));
    }
    return latest;
  } catch (error) {
    return `Kunne ikke lese bestillingene fra Supabase: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Når ny henting av kilden sist ble bestilt for oppskriften, og om den skal leses også når siden er uendret. */
export function latestRefetchOrder(
  orderedAt: ReadonlyMap<string, number>,
  candidateId: string,
): { requestedAt: number; rereadUnchanged: boolean } | undefined {
  const ifChanged = orderedAt.get(refetchOrderId(candidateId)) ?? 0;
  const always = orderedAt.get(refetchOrderId(candidateId, true)) ?? 0;
  const requestedAt = Math.max(ifChanged, always);
  return requestedAt > 0 ? { requestedAt, rereadUnchanged: always >= ifChanged } : undefined;
}

export async function handleOrderedReruns(
  baseDir: string,
  options: OrderedRerunsOptions = {},
): Promise<CliResult> {
  await ensurePipelineDirs(baseDir);
  const orderedAt = await loadLatestOrders(options);
  if (typeof orderedAt === "string") return { ok: false, message: orderedAt };
  // Er oppskriften vurdert etter bestillingen, er den alt kjørt: kommandoen kan gjentas uten løkke. En
  // bestilling av ny henting eller av bare nye steg låser også oppskriften, men skal ikke skåre den på nytt.
  const rerunOrderedAt = (id: string) => {
    const at = orderedAt.get(id) ?? 0;
    const other = Math.max(
      latestRefetchOrder(orderedAt, id)?.requestedAt ?? 0,
      orderedAt.get(stepsOrderId(id)) ?? 0,
    );
    return at > other ? at : 0;
  };
  const candidates = await listCandidates(baseDir);
  const stores = createFilePipelineStores(baseDir, { now: options.now });
  const waiting = candidates.filter(
    (candidate) =>
      canRescoreCandidate(candidate.status) &&
      Date.parse(candidate.statusChangedAt) < rerunOrderedAt(candidate.id),
  );
  const rewritten = await rewriteOrderedSteps(
    baseDir,
    candidates,
    orderedAt,
    stores,
    options.dryRun ?? false,
  );
  if (waiting.length + rewritten.length === 0) {
    return { ok: true, message: "Ingen bestilte oppskrifter venter på å bli kjørt på nytt." };
  }
  // En ny eller endret tilpasning legges inn først. Passer den ikke, står oppskriften urørt.
  const adaptations = await loadAdaptations(baseDir);
  const moved: string[] = [];
  const stuck: string[] = [];
  for (const candidate of waiting) {
    const { id, recipeId, fingerprint } = candidate;
    const label = `  - ${recipeId ?? id} (${id})`;
    const adapted = await applyAdaptation(
      baseDir,
      candidate,
      adaptations.get(fingerprint),
      stores,
      {
        dryRun: options.dryRun,
      },
    );
    if ("problems" in adapted) {
      stuck.push(`${label}: ${adapted.problems.join(" ")}`);
      continue;
    }
    moved.push(`${label}${adapted.outcome === "applied" ? ", tilpasset norske varer" : ""}`);
    if (!options.dryRun) {
      await returnToScoring(baseDir, candidate, stores, { recalculationOnly: true });
    }
  }
  return {
    ok: true,
    message: [
      ...(moved.length > 0
        ? [
            `${options.dryRun ? "Ville kjørt" : "Kjøres"} på nytt (→ evidence_gathered): ${moved.length}`,
            ...moved,
            ...(options.dryRun ? [] : ["  Neste: skåring → forklaring → utstyr → review."]),
          ]
        : []),
      ...(stuck.length > 0 ? [`Tilpasningen må rettes først: ${stuck.length}`, ...stuck] : []),
      ...rewritten,
    ].join("\n"),
  };
}
