import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Recipe, RejectedCandidate } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { advanceCandidate } from "./steps";
import {
  createFilePipelineStores,
  listCandidates,
  listImportedRecipes,
  removeFromLiveCatalogAllowlist,
  saveRecipeAndWorkCopy,
} from "./fileStores";

/** Hvorfor hver oppskrift tas ut, per oppskrift-id. Grunnen er historikken, så den skal kunne leses for seg. */
const WithdrawInput = z.record(z.string(), z.object({ reason: z.string().trim().min(20) }));

export interface WithdrawResult {
  ok: boolean;
  message: string;
}

/**
 * `pnpm pipeline withdraw <fil>` (ADR 20270102-vftf): tar ferdige oppskrifter ut av bruk. Kandidaten forkastes, og
 * oppskriften går av katalogen, men filene, skårene og historikken blir liggende. Nettstedet skjuler den fra neste
 * utrulling (`pnpm sync:reference`), og kildelinjene hindrer at den hentes inn igjen. Er én id feil, skrives ingenting.
 */
export async function handleWithdraw(
  baseDir: string,
  input: unknown,
  {
    dryRun = false,
    now = () => new Date(),
    createId = randomUUID,
  }: { dryRun?: boolean; now?: () => Date; createId?: () => string } = {},
): Promise<WithdrawResult> {
  const parsed = WithdrawInput.safeParse(input);
  if (!parsed.success) {
    return failed(parsed.error.issues.map(({ path, message }) => `${path.join(".")}: ${message}`));
  }
  const candidates = new Map((await listCandidates(baseDir)).map((entry) => [entry.id, entry]));
  const imported = new Map(
    (await listImportedRecipes(baseDir)).map((entry) => [entry.recipe.id, entry]),
  );
  const planned = Object.entries(parsed.data).map(([recipeId, { reason }]) => {
    const entry = imported.get(recipeId);
    return { recipeId, reason, entry, candidate: candidates.get(entry?.candidateId ?? "") };
  });
  const problems = planned.flatMap(({ recipeId, candidate }) =>
    candidate === undefined
      ? [`${recipeId}: finnes ikke i data/pipeline/recipes/`]
      : candidate.status !== "published"
        ? [`${recipeId}: er ikke ferdig (status «${candidate.status}»)`]
        : [],
  );
  if (problems.length > 0) return failed(problems);

  const stores = createFilePipelineStores(baseDir, { now, createId });
  for (const { recipeId, reason, entry, candidate } of planned) {
    if (dryRun || !entry || !candidate) continue;
    const { id, fingerprint, sourceUrl } = candidate;
    const rejected = validateOrThrow(
      RejectedCandidate,
      {
        id: createId(),
        candidateId: id,
        fingerprint,
        sourceUrl,
        sourceIngredientLines: entry.sourceIngredientLines,
        reason: "withdrawn",
        notes: reason,
        rejectedAt: now().toISOString(),
      },
      "RejectedCandidate",
    );
    const recipe = validateOrThrow(Recipe, { ...entry.recipe, status: "draft" }, "Recipe");
    await saveRecipeAndWorkCopy(baseDir, id, recipe);
    await removeFromLiveCatalogAllowlist(baseDir, recipeId);
    await stores.rejected.save(rejected);
    await advanceCandidate(candidate, "rejected", {}, stores);
  }
  return {
    ok: true,
    message: [
      `${dryRun ? "TØRRKJØRING – ville tatt" : "Tok"} ut ${planned.length} oppskrift(er):`,
      ...planned.map(({ entry, reason }) => `  - ${entry?.recipe.title}: ${reason}`),
      "Neste: pnpm sync:reference, og commit begge deler. Nettstedet skjuler dem når endringen er rullet ut.",
    ].join("\n"),
  };
}

const failed = (problems: string[]): WithdrawResult => ({
  ok: false,
  message: ["Ingenting ble skrevet:", ...problems.map((problem) => `  - ${problem}`)].join("\n"),
});
