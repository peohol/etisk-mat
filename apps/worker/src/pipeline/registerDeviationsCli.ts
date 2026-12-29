import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  acceptsReviewDecision,
  deriveReviewIssueId,
  ExtractedRecipe,
  registeredIssuePosition,
  ReviewIssue,
  type RecipeCandidate,
} from "@etisk-mat/domain";
import {
  createFilePipelineStores,
  listCandidates,
  loadReviewIssues,
  loadWorkRecipe,
  saveReviewIssues,
} from "./fileStores";

/**
 * `pnpm pipeline register-deviations <fil>` (#881): Dev registrerer at en oppskrift avviker fra kilden, med
 * kildens ord. Avviket blir en oppgave i agentkøen når PR-en er slått sammen: én agent foreslår rettelsen, en
 * annen kontrollerer. Kommandoen retter ikke oppskriften selv. Kunnskapsagentene melder avvik til Dev i et
 * Issue; de kan ikke registrere dem (Peder 26.12.2026). Alt valideres først; er ett avvik ugyldig, skrives
 * ingenting.
 */
const DeviationFile = z
  .array(
    z
      .object({
        candidateId: z.string().trim().min(1),
        /** 0-basert linje i oppskriften. Utelatt når avviket bare gjelder fremgangsmåten. */
        linePosition: z.number().int().nonnegative().optional(),
        /** Kildens ord, ordrett og på kildens språk. */
        sourceText: z.string().trim().min(1).max(1000),
        /** Hva som avviker, til agenten som skal rette det. */
        explanation: z.string().trim().min(20).max(2000),
      })
      .strict(),
  )
  .min(1);
type Deviation = z.infer<typeof DeviationFile>[number];

export interface RegisterDeviationsResult {
  ok: boolean;
  message: string;
}

const singleSpaced = (text: string): string => text.trim().replace(/\s+/gu, " ");

/** Kilden slik den ble hentet, og slik den ble lest: teksten i ett stykke per linje, ett mellomrom mellom ord. */
async function sourcePassages(baseDir: string, candidateId: string): Promise<string[]> {
  const read = async (name: string) => {
    const file = path.join(baseDir, "work", candidateId, name);
    return existsSync(file) ? readFile(file, "utf8") : undefined;
  };
  const [source, extract] = await Promise.all([read("source.txt"), read("extract.json")]);
  const extracted =
    extract === undefined ? undefined : ExtractedRecipe.safeParse(JSON.parse(extract));
  return [
    ...(source?.split("\n") ?? []),
    ...(extracted?.success ? [...extracted.data.ingredientLines, ...extracted.data.steps] : []),
  ].map(singleSpaced);
}

/** Avviket som et problem på oppskriften, eller hvorfor det ikke kan registreres. */
async function toIssue(
  baseDir: string,
  candidate: RecipeCandidate | undefined,
  { candidateId, linePosition, sourceText, explanation }: Deviation,
  existing: readonly ReviewIssue[],
  nameOf: (ingredientId: string) => Promise<string>,
  now: string,
): Promise<{ issue: ReviewIssue; title: string } | { problem: string }> {
  if (!candidate) return { problem: "kandidaten finnes ikke i data/pipeline/candidates/" };
  if (!acceptsReviewDecision(candidate.status, { kind: "source_deviation" })) {
    return { problem: `kandidaten har status ${candidate.status} og kan ikke rettes nå` };
  }
  const recipe = await loadWorkRecipe(baseDir, candidateId);
  if (!recipe) return { problem: "oppskriften finnes ikke i data/pipeline/work/" };
  const line = linePosition === undefined ? undefined : recipe.ingredients[linePosition];
  if (linePosition !== undefined && !line) {
    return { problem: `oppskriften har ingen linje ${linePosition} (første linje er 0)` };
  }
  const subject = line && {
    ingredientId: line.ingredientId,
    context: line.sourceLines ? { sourceLines: line.sourceLines } : {},
  };
  if (subject && registeredIssuePosition(subject, recipe.ingredients) !== linePosition) {
    return { problem: `linje ${linePosition} kan ikke skilles fra en annen linje i oppskriften` };
  }
  const quote = singleSpaced(sourceText);
  if (!(await sourcePassages(baseDir, candidateId)).some((text) => text.includes(quote))) {
    return { problem: `«${quote}» står ikke ordrett i kilden` };
  }
  const id = deriveReviewIssueId({ kind: "source_deviation", candidateId, linePosition });
  const previous = existing.find((issue) => issue.id === id);
  if (previous?.status === "open") {
    return { problem: "avviket er alt registrert og venter på løsning" };
  }
  const about = line ? `${await nameOf(line.ingredientId)} (linje ${linePosition})` : "stegene";
  return {
    title: `${recipe.title}: ${about}`,
    issue: ReviewIssue.parse({
      id,
      kind: "source_deviation",
      severity: "blocker",
      subjectType: line ? "recipe_line" : "recipe_candidate",
      candidateId,
      ...(subject ? { linePosition, ingredientId: subject.ingredientId } : {}),
      explanation,
      status: "open",
      detectedAt: now,
      context: {
        sourceText: quote,
        ...subject?.context,
        // Et eldre, løst avvik på samme linje har samme id: den gamle beslutningen gjelder ikke dette.
        ...(previous ? { reopenedAt: now } : {}),
      },
    }),
  };
}

export async function handleRegisterDeviations(
  baseDir: string,
  input: unknown,
  options: { dryRun?: boolean; now?: () => Date } = {},
): Promise<RegisterDeviationsResult> {
  const parsed = DeviationFile.safeParse(input);
  if (!parsed.success) {
    return failed(
      parsed.error.issues.map(({ path, message }) => `${path.join(".") || "fila"}: ${message}`),
    );
  }
  const now = (options.now?.() ?? new Date()).toISOString();
  const candidates = new Map((await listCandidates(baseDir)).map((item) => [item.id, item]));
  const { ingredients } = createFilePipelineStores(baseDir);
  const nameOf = async (id: string) => (await ingredients.getById(id))?.canonicalName ?? id;
  const issuesByCandidate = new Map<string, ReviewIssue[]>();
  const titles: string[] = [];
  const problems: string[] = [];
  for (const deviation of parsed.data) {
    const { candidateId } = deviation;
    const candidate = candidates.get(candidateId);
    const current =
      issuesByCandidate.get(candidateId) ??
      (candidate ? await loadReviewIssues(baseDir, candidateId) : []);
    const built = await toIssue(baseDir, candidate, deviation, current, nameOf, now);
    if ("problem" in built) {
      problems.push(`${candidateId}: ${built.problem}`);
      continue;
    }
    issuesByCandidate.set(candidateId, [
      ...current.filter((issue) => issue.id !== built.issue.id),
      built.issue,
    ]);
    titles.push(`  - ${built.title}`);
  }
  if (problems.length > 0) return failed(problems);
  if (!options.dryRun) {
    for (const [candidateId, issues] of issuesByCandidate) {
      await saveReviewIssues(baseDir, candidateId, issues);
    }
  }
  return {
    ok: true,
    message: [
      `${options.dryRun ? "TØRRKJØRING – ville registrert" : "Registrerte"} ${titles.length} avvik fra kilden:`,
      ...titles,
      "Neste: commit problemlistene, og kall advance_recipe_flow når PR-en er ute.",
    ].join("\n"),
  };
}

const failed = (problems: string[]): RegisterDeviationsResult => ({
  ok: false,
  message: ["Ingenting ble skrevet:", ...problems.map((problem) => `  - ${problem}`)].join("\n"),
});
