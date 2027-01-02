import { z } from "zod";
import { Id } from "./common";
import { splitEstimatedNote } from "./cookingFat";
import { foodNamedContainers } from "./generatedSteps";
import { isCalculationNote } from "./ingredientLinePresentation";
import { hasPackageWeightNote } from "./packageWeightNote";
import { type Recipe, type RecipeIngredient } from "./recipe";
import { recipeInstructionTexts } from "./recipeStepEditing";
import { isOptionalInSource } from "./sourceQuantity";
import { isQuotedFromSource, textsWithNumbersNotInSource } from "./sourceText";
import { temperaturesNotInCelsius, timesAndTemperaturesNotIn } from "./timeAndTemperature";

/**
 * Et ferdig utkast til fremgangsmåten for én oppskrift (`data/pipeline/step-drafts/<oppskrift>.json`, ADR 20261229-st09).
 * Kjøringen bruker teksten ordrett og legger bare til koblinger, utstyr og nedtellinger. Utkastet kan også rette hvordan
 * en linje omtales, og sette inn igjen en valgfri ingrediens uten mengde. Mengder, ingredienser og annet skårene regnes
 * av, kan ikke endres her.
 */

/** `null` fjerner feltet, og et utelatt felt er uendret. */
const Replacement = z.string().trim().min(1).max(200).nullable().optional();
const Description = z.string().trim().min(1).max(200).optional();

export const StepDraft = z
  .object({
    recipeId: Id,
    steps: z.array(z.string().trim().min(5).max(1000)).min(1).max(40),
    lines: z
      .array(
        z
          .object({
            ingredientId: Id,
            /** Linjenummeret fra 0. Trengs bare når ingrediensen står på flere linjer. */
            position: z.number().int().min(0).optional(),
            form: Replacement,
            condition: Replacement,
            note: Replacement,
            optional: z.boolean().optional(),
          })
          .strict(),
      )
      .default([]),
    restore: z
      .array(
        z
          .object({
            ingredientId: Id,
            /** Kildelinjen, ordrett. */
            sourceLine: z.string().trim().min(1),
            section: z.string().trim().min(1).optional(),
            form: Description,
            condition: Description,
            note: Description,
          })
          .strict(),
      )
      .default([]),
  })
  .strict();
export type StepDraft = z.infer<typeof StepDraft>;

export interface StepDraftContext {
  /** Råkilden, slik den ble hentet. */
  source: string;
  /** Trinnene og ingredienslinjene uthentingen leste av kilden, ved siden av kilden selv. */
  extractedTexts?: readonly string[];
  /** Navnet på ingrediensen, eller `undefined` når den ikke finnes. */
  ingredientName: (ingredientId: string) => string | undefined;
}

/** «[[Cookbook:Garlic|garlic]]» leses som «garlic», slik uthentingen gjør. */
export const withoutWikiMarkup = (text: string): string =>
  text.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/gu, "$1").replace(/'{2,}/gu, "");

/** Det som beskytter mot matforgiftning, og som ikke skal bli borte når fremgangsmåten skrives om. */
const SAFETY_ADVICE: readonly (readonly [what: string, pattern: RegExp])[] = [
  ["å vaske hendene", /(?<!\p{L})(?:vask\p{L}*[^.]*\shendene|håndvask)(?!\p{L})/iu],
  ["å måle med steketermometer", /termometer/iu],
  ["at maten skal være gjennomstekt", /gjennom(?:stekt|kokt)|kjernetemperatur|termometer/iu],
];

/** Rådene om trygg mat i dagens fremgangsmåte som den nye ikke har. */
export function lostSafetyAdvice(before: readonly string[], after: readonly string[]): string[] {
  const has = (steps: readonly string[], pattern: RegExp) =>
    steps.some((step) => pattern.test(step));
  return SAFETY_ADVICE.flatMap(([what, pattern]) =>
    has(before, pattern) && !has(after, pattern)
      ? [`Dagens fremgangsmåte sier ${what}, men det er borte i den nye.`]
      : [],
  );
}

/** Det som må rettes i en ferdig skrevet fremgangsmåte: tall kilden ikke har, og omtale av beholdere. */
export function stepTextProblems(
  steps: readonly string[],
  {
    source,
    extractedTexts,
    names,
  }: { source: string; extractedTexts: readonly string[]; names: readonly string[] },
): string[] {
  const plainSource = withoutWikiMarkup(source);
  return [
    ...timesAndTemperaturesNotIn(
      steps,
      [plainSource, ...extractedTexts],
      [[plainSource], extractedTexts],
    ).map((stated) => `Stegene oppgir «${stated}», men det står ikke i kilden.`),
    ...temperaturesNotInCelsius(steps).map((text) => `«${text}» er ikke i celsius.`),
    ...foodNamedContainers(steps, names).map(
      (container) => `Stegene omtaler «${container}». Skriv hva som brukes, ikke hva det ligger i.`,
    ),
  ];
}

/** Notatet etter en retting. Det koden har skrevet om regnestykket («anslått mengde»), blir alltid stående. */
function correctedNote(line: RecipeIngredient, note: string | null): string | undefined {
  const segments = line.note?.split("; ") ?? [];
  const isFirstOwnedByCode = splitEstimatedNote(line) !== undefined || hasPackageWeightNote(line);
  const isKept = (segment: string, index: number) =>
    (index === 0 && isFirstOwnedByCode) || isCalculationNote(segment);
  const own = (note?.split("; ") ?? []).filter(
    (segment) => !segments.filter(isKept).includes(segment),
  );
  const [before, after] = isFirstOwnedByCode
    ? [
        segments.slice(0, 1),
        segments.filter((segment, index) => index > 0 && isKept(segment, index)),
      ]
    : [[], segments.filter(isKept)];
  return [...before, ...own, ...after].join("; ") || undefined;
}

const withField = <K extends "form" | "condition" | "note">(
  line: RecipeIngredient,
  field: K,
  value: string | undefined,
): RecipeIngredient => {
  const { [field]: _old, ...rest } = line;
  return (value === undefined ? rest : { ...rest, [field]: value }) as RecipeIngredient;
};

/**
 * Oppskriften med utkastet lagt inn, eller hva som må rettes i utkastet. `structuredSteps` er tatt bort: de lages på nytt
 * av teksten. Ren funksjon.
 */
export function applyStepDraft(
  recipe: Recipe,
  draft: StepDraft,
  { source, extractedTexts = [], ingredientName }: StepDraftContext,
): { recipe: Recipe; problems: [] } | { problems: string[] } {
  const problems: string[] = [];
  if (draft.recipeId !== recipe.id) {
    return { problems: [`Utkastet gjelder ${draft.recipeId}, ikke ${recipe.id}.`] };
  }

  const ingredients = [...recipe.ingredients];
  for (const { ingredientId, position, optional, note, ...fields } of draft.lines) {
    const matches = ingredients.flatMap((line, index) =>
      line.ingredientId === ingredientId && (position === undefined || position === index)
        ? [index]
        : [],
    );
    const [index] = matches;
    if (index === undefined || matches.length > 1) {
      problems.push(
        index === undefined
          ? `${ingredientId} står ikke på ${position === undefined ? "noen linje" : `linje ${position}`}.`
          : `${ingredientId} står på linje ${matches.join(" og ")}. Oppgi position.`,
      );
      continue;
    }
    const old = ingredients[index]!;
    let line = old;
    if (fields.form !== undefined) line = withField(line, "form", fields.form ?? undefined);
    if (fields.condition !== undefined)
      line = withField(line, "condition", fields.condition ?? undefined);
    if (note !== undefined) line = withField(line, "note", correctedNote(old, note));
    if (optional !== undefined) line = { ...line, optional };
    if (optional !== undefined && optional !== old.optional && optional !== isOptionalInSource(old))
      problems.push(`${ingredientId}: kilden sier ${optional ? "ikke at" : "at"} den er valgfri.`);
    const written = [fields.form, fields.condition, note].filter(
      (text) => typeof text === "string",
    );
    problems.push(
      ...textsWithNumbersNotInSource(
        written,
        [old.note, old.form, old.condition, ...(old.sourceLines ?? [])].join(" "),
      ).map((text) => `${ingredientId}: «${text}» har et tall linjen ikke har.`),
    );
    ingredients[index] = line;
  }

  const plainSource = withoutWikiMarkup(source);
  for (const { ingredientId, sourceLine, section, form, condition, note } of draft.restore) {
    const line: RecipeIngredient = {
      ingredientId,
      unspecifiedQuantity: true,
      unspecifiedAccepted: true,
      optional: true,
      sourceLines: [withoutWikiMarkup(sourceLine)],
      ...(section !== undefined ? { section } : {}),
      ...(form !== undefined ? { form } : {}),
      ...(condition !== undefined ? { condition } : {}),
      ...(note !== undefined ? { note } : {}),
    };
    if (ingredientName(ingredientId) === undefined) problems.push(`${ingredientId} finnes ikke.`);
    if (!recipe.ingredients.some((other) => other.section === section))
      problems.push(`${ingredientId}: oppskriften har ikke delen «${section ?? "(ingen)"}».`);
    if (ingredients.some((o) => o.ingredientId === ingredientId && o.section === section))
      problems.push(`${ingredientId} står alt i oppskriften.`);
    if (!isQuotedFromSource(withoutWikiMarkup(sourceLine), plainSource))
      problems.push(`${ingredientId}: «${sourceLine}» står ikke i kilden.`);
    if (!isOptionalInSource(line))
      problems.push(`${ingredientId}: kildelinjen sier ikke at den er valgfri.`);
    if (/[\d½⅓⅔¼¾⅛]/u.test(sourceLine))
      problems.push(
        `${ingredientId}: kilden oppgir en mengde, så linjen må inn som en vanlig ingrediens.`,
      );
    if ([form, condition, note].some((text) => /[\d½⅓⅔¼¾⅛]/u.test(text ?? "")))
      problems.push(`${ingredientId}: beskrivelsen har et tall kilden ikke oppgir.`);
    ingredients.push(line);
  }

  const names = ingredients.map(({ ingredientId }) => ingredientName(ingredientId) ?? ingredientId);
  problems.push(
    ...stepTextProblems(draft.steps, { source, extractedTexts, names }),
    ...lostSafetyAdvice(recipeInstructionTexts(recipe), draft.steps),
  );
  if (problems.length > 0) return { problems };

  const restored = new Set(draft.restore.map(({ ingredientId }) => ingredientId));
  const removed = (recipe.removedIngredientIds ?? []).filter((id) => !restored.has(id));
  const { structuredSteps: _steps, removedIngredientIds: _removed, ...rest } = recipe;
  return {
    problems: [],
    recipe: {
      ...rest,
      ingredients,
      steps: draft.steps,
      preparationSteps: [],
      cookingSteps: [],
      ...(removed.length > 0 ? { removedIngredientIds: removed } : {}),
    },
  };
}
