import { randomUUID } from "node:crypto";
import { z } from "zod";
import { canTransitionCandidate, Recipe, RejectedCandidate } from "@etisk-mat/domain";
import { validateOrThrow } from "@etisk-mat/validation";
import { advanceCandidate } from "./steps";
import {
  createFilePipelineStores,
  listCandidates,
  listImportedRecipes,
  loadSubmittedIngredientLines,
  removeFromLiveCatalogAllowlist,
  saveRecipeAndWorkCopy,
} from "./fileStores";

/** Hvorfor hver oppskrift tas ut, per oppskrift-id, eller per kandidat-id når den ikke er ferdig. Grunnen er historikken, så den skal kunne leses for seg. */
const WithdrawInput = z.record(z.string(), z.object({ reason: z.string().trim().min(20) }));

export interface WithdrawResult {
  ok: boolean;
  message: string;
}

/**
 * `pnpm pipeline withdraw <fil>` (ADR 20270102-vftf): tar ferdige oppskrifter ut av bruk. Kandidaten forkastes, og
 * oppskriften går av katalogen, men filene, skårene og historikken blir liggende. Nettstedet skjuler den fra neste
 * utrulling (`pnpm sync:reference`), og kildelinjene hindrer at den hentes inn igjen. En ny oppskrift som ikke er ferdig, for
 * eksempel fordi en vare ikke er å få, stoppes på samme måte med kandidat-id-en. Er én id feil, skrives ingenting.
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
  const planned = Object.entries(parsed.data).map(([id, { reason }]) => {
    const entry = imported.get(id);
    return { id, reason, entry, candidate: candidates.get(entry?.candidateId ?? id) };
  });
  const problems = planned.flatMap(({ id, candidate }) => {
    if (candidate === undefined) return [`${id}: finnes ikke`];
    // Også en ny oppskrift kan stoppes der den står. Den har kanskje bare en kandidat-id ennå.
    const canStop =
      candidate.status === "published" ||
      (candidate.reworkStartedAt === undefined &&
        canTransitionCandidate(candidate.status, "rejected"));
    return canStop ? [] : [`${id}: kan ikke tas ut nå (status «${candidate.status}»)`];
  });
  if (problems.length > 0) return failed(problems);

  const stores = createFilePipelineStores(baseDir, { now, createId });
  for (const { reason, entry, candidate } of planned) {
    if (dryRun || !candidate) continue;
    const { id, fingerprint, sourceUrl } = candidate;
    const sourceIngredientLines =
      entry?.sourceIngredientLines ?? (await loadSubmittedIngredientLines(baseDir, id));
    const rejected = validateOrThrow(
      RejectedCandidate,
      {
        id: createId(),
        candidateId: id,
        fingerprint,
        sourceUrl,
        ...(sourceIngredientLines ? { sourceIngredientLines } : {}),
        reason: "withdrawn",
        notes: reason,
        rejectedAt: now().toISOString(),
      },
      "RejectedCandidate",
    );
    if (entry) {
      const recipe = validateOrThrow(Recipe, { ...entry.recipe, status: "draft" }, "Recipe");
      await saveRecipeAndWorkCopy(baseDir, id, recipe);
      await removeFromLiveCatalogAllowlist(baseDir, recipe.id);
    }
    await stores.rejected.save(rejected);
    await advanceCandidate(candidate, "rejected", {}, stores);
  }
  return {
    ok: true,
    message: [
      `${dryRun ? "TØRRKJØRING – ville tatt" : "Tok"} ut ${planned.length} oppskrift(er):`,
      ...planned.map(
        ({ id, entry, candidate, reason }) =>
          `  - ${entry?.recipe.title ?? candidate?.sourceTitle ?? id}: ${reason}`,
      ),
      "Neste: pnpm sync:reference, og commit begge deler. Nettstedet skjuler dem når endringen er rullet ut.",
    ].join("\n"),
  };
}

const failed = (problems: string[]): WithdrawResult => ({
  ok: false,
  message: ["Ingenting ble skrevet:", ...problems.map((problem) => `  - ${problem}`)].join("\n"),
});
