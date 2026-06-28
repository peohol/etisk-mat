import type { Score } from "@etisk-mat/domain";
import { planReassessment, type ReassessPlanItem } from "./reassess";
import { advanceCandidate, type PipelineStores } from "./steps";
import {
  clearDownstreamResponses,
  createFilePipelineStores,
  ensurePipelineDirs,
  listCandidates,
  loadCandidate,
  loadScores,
  scoresArtifactExists,
} from "./fileStores";

/**
 * CLI-laget for oppdateringsagenten (ADR 0068): `pnpm pipeline reassess [--dry-run]`.
 *
 * Skanner publiserte kandidater, finner dem med utdaterte skårer (eldre formelversjon enn gjeldende),
 * og RE-INNTAR dem `published → evidence_gathered` slik at bevis → skåring → forklaring → utstyr →
 * review kjøres på nytt med den nye metodikken. `--dry-run` viser planen uten å endre status.
 */

export interface ReassessResult {
  ok: boolean;
  message: string;
}

export interface ReassessOptions {
  dryRun?: boolean;
  now?: () => Date;
  createId?: () => string;
}

function formatPlan(plan: ReassessPlanItem[], dryRun: boolean): string {
  const header = dryRun
    ? `TØRRKJØRING – ${plan.length} publisert(e) oppskrift(er) ville blitt re-vurdert:`
    : `Re-inntatt ${plan.length} publisert(e) oppskrift(er) for re-vurdering (published → evidence_gathered):`;
  const lines = plan.map(
    (item) =>
      `  - ${item.recipeId ?? item.candidateId}: utdaterte dimensjoner [${item.staleDimensions.join(", ")}]`,
  );
  const footer = dryRun
    ? []
    : [
        "  Neste: kjør bevis → skåring → forklaring → utstyr → review på nytt for disse kandidatene.",
      ];
  return [header, ...lines, ...footer].join("\n");
}

export async function handleReassess(
  baseDir: string,
  options: ReassessOptions = {},
): Promise<ReassessResult> {
  await ensurePipelineDirs(baseDir);
  const candidates = await listCandidates(baseDir);

  const scoresByCandidate = new Map<string, Score[]>();
  for (const candidate of candidates) {
    if (candidate.status === "published" && scoresArtifactExists(baseDir, candidate.id)) {
      scoresByCandidate.set(candidate.id, await loadScores(baseDir, candidate.id));
    }
  }

  const plan = planReassessment({ candidates, scoresByCandidate });
  if (plan.length === 0) {
    return {
      ok: true,
      message:
        "Ingen publiserte oppskrifter trenger re-vurdering – alle skårer er på gjeldende formelversjoner.",
    };
  }

  if (options.dryRun) {
    return { ok: true, message: formatPlan(plan, true) };
  }

  const stores: PipelineStores = createFilePipelineStores(baseDir, {
    now: options.now,
    createId: options.createId,
  });
  for (const item of plan) {
    const candidate = await loadCandidate(baseDir, item.candidateId);
    // published → evidence_gathered er en tillatt overgang (statusmaskinen håndhever den).
    await advanceCandidate(candidate, "evidence_gathered", {}, stores);
    // Slett gamle KI-svar (explain/equip/review) – de ble laget mot DE FORRIGE skårene. Ellers ville
    // re-kjøringen gjenbrukt dem mot det nye grunnlaget i stedet for å kreve friske svar (Codex P1).
    await clearDownstreamResponses(baseDir, item.candidateId);
  }

  return { ok: true, message: formatPlan(plan, false) };
}
