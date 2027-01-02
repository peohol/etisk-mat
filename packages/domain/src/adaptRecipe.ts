import type { ExtractedRecipe } from "./extractedRecipe";
import type { Recipe, RecipeIngredient } from "./recipe";
import {
  adaptedLineText,
  numberNb,
  type AdaptationChange,
  type AdaptedLine,
  type AppliedAdaptation,
  type RecipeAdaptation,
} from "./recipeAdaptation";
import { recipeInstructionTexts } from "./recipeStepEditing";
import { stableJson } from "./stableJson";
import { lostSafetyAdvice, withoutWikiMarkup } from "./stepDraft";
import { displayToCanonical, hasDeterministicConversion } from "./units";

/** Legger en dokumentert tilpasning (`RecipeAdaptation`) inn i uthentingen og i oppskriften. Rene funksjoner. */

type Adapted<T> = T | { problems: string[] };

/** Samme linje, uansett mellomrom, store bokstaver, tegnsetting og wiki-lenker. */
const lineKey = (line: string): string =>
  withoutWikiMarkup(line)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .join(" ");

const textsOf = ({ lines }: Pick<AdaptationChange, "lines">): string[] =>
  lines.map(adaptedLineText);

const isAddition = ({ sourceLines, ownLines }: AdaptationChange): boolean =>
  sourceLines.length + ownLines.length === 0;

const isOwnLine = (
  { ingredientId, note, sourceLines }: RecipeIngredient,
  { ownLines }: AdaptationChange,
): boolean =>
  sourceLines === undefined &&
  ownLines.some((own) => own.ingredientId === ingredientId && own.note === note);

/**
 * Uthentingen slik den tilpassede retten ville stått i kilden. `extract` er alltid den ekte uthentingen, så fila kan
 * rettes og legges inn på nytt.
 */
export function adaptExtract(
  extract: ExtractedRecipe,
  { title, changes, steps }: RecipeAdaptation,
): Adapted<{ extract: ExtractedRecipe }> {
  const known = new Set(extract.ingredientLines.map(lineKey));
  const named = changes.flatMap(({ sourceLines }) => sourceLines);
  const problems = [
    ...named
      .filter((line) => !known.has(lineKey(line)))
      .map(
        (line) =>
          `«${line}» står ikke i kildens ingrediensliste. Linjene er: ${extract.ingredientLines.map((text) => `«${text}»`).join(", ")}.`,
      ),
    ...named
      .filter((line, index) => named.findIndex((other) => lineKey(other) === lineKey(line)) < index)
      .map((line) => `«${line}» står i to endringer.`),
  ];
  if (problems.length > 0) return { problems };

  /** Den nye teksten for linjen. Endringen står der den første av linjene sto. */
  const placed = new Set<AdaptationChange>();
  const replaced = (line: string): string[] => {
    const change = changes.find(({ sourceLines }) =>
      sourceLines.some((source) => lineKey(source) === lineKey(line)),
    );
    if (!change) return [line];
    if (placed.has(change)) return [];
    placed.add(change);
    return textsOf(change);
  };
  const added = changes.filter(({ sourceLines }) => sourceLines.length === 0).flatMap(textsOf);
  const sections = (extract.ingredientSections ?? [{ lines: extract.ingredientLines }])
    .map((section, index, all) => ({
      ...section,
      lines: [...section.lines.flatMap(replaced), ...(index === all.length - 1 ? added : [])],
    }))
    .filter(({ lines }) => lines.length > 0);
  if (sections.length === 0) return { problems: ["Alle ingredienslinjene er tatt ut."] };
  return {
    extract: {
      ...extract,
      ...(title ? { title: title.text } : {}),
      ingredientLines: sections.flatMap(({ lines }) => lines),
      ...(extract.ingredientSections ? { ingredientSections: sections } : {}),
      ...(steps ? { steps } : {}),
    },
  };
}

const appliedAdaptation = (
  { title, changes, replaces }: RecipeAdaptation,
  sourceTitle: string,
): AppliedAdaptation => ({
  // Sidetittelen har navnerommet foran: «Cookbook:Pea Soup».
  sourceTitle: sourceTitle.replace(/^Cookbook:/u, ""),
  ...(title ? { title } : {}),
  changes,
  ...(replaces !== undefined ? { replaces } : {}),
});

/** Er tilpasningen alt lagt inn, slik fila er nå? En endring av bare stegene gjøres med et stegutkast. */
export const isAdaptationApplied = (
  recipe: Pick<Recipe, "adaptation">,
  adaptation: RecipeAdaptation,
): boolean =>
  recipe.adaptation !== undefined &&
  stableJson(recipe.adaptation) ===
    stableJson(appliedAdaptation(adaptation, recipe.adaptation.sourceTitle));

/** Linjen i oppskriften. `old` er linjen den erstatter: avgjørelser om den samme varen i samme tilstand gjelder fortsatt. */
function ingredientLine(line: AdaptedLine, old: RecipeIngredient | undefined): RecipeIngredient {
  const { name: _name, quantity, unit, optional = false, section, ...rest } = line;
  const decided =
    old?.ingredientId === line.ingredientId && old.condition === line.condition ? old : undefined;
  const canonical =
    quantity !== undefined && unit !== undefined && hasDeterministicConversion(unit)
      ? displayToCanonical(quantity, unit)
      : undefined;
  const inSection = section ?? old?.section;
  return {
    ...rest,
    ...(quantity !== undefined && unit !== undefined
      ? { displayQuantity: quantity, displayUnit: unit }
      : { unspecifiedQuantity: true, unspecifiedAccepted: true }),
    ...(canonical ? { canonicalQuantity: canonical.quantity, canonicalUnit: canonical.unit } : {}),
    ...(inSection !== undefined ? { section: inSection } : {}),
    optional,
    sourceLines: [adaptedLineText(line)],
    // Fila er gjennomgått av en annen enn den som skrev den, så koblingen er avgjort.
    confirmedIngredientId: line.ingredientId,
    ...(decided?.coating ? { coating: decided.coating } : {}),
    ...(decided?.cookingWater ? { cookingWater: decided.cookingWater } : {}),
    ...(decided?.edibleWeight && canonical?.unit === "g"
      ? { edibleWeight: decided.edibleWeight }
      : {}),
  };
}

/**
 * Oppskriften med tilpasningen lagt inn. Brukes både på en ferdig oppskrift og rett etter standardiseringen av en
 * tilpasset uthenting, der linjene alt har den nye teksten. `structuredSteps` er tatt bort: de lages på nytt.
 */
export function adaptRecipe(
  recipe: Recipe,
  adaptation: RecipeAdaptation,
  {
    sourceTitle,
    sourceLines,
    isFinished,
  }: {
    sourceTitle: string;
    /** Kildens ingredienslinjer slik oppskriften er laget av dem. */
    sourceLines: readonly string[];
    /** Oppskriften er ferdig fra før, så beskrivelsen og stegene handler om varene den hadde. */
    isFinished: boolean;
  },
): Adapted<{ recipe: Recipe }> {
  const { title, description, changes, steps } = adaptation;
  const previous = recipe.adaptation?.changes ?? [];
  const keysOf = (change: AdaptationChange): Set<string> => {
    const sources = new Set(change.sourceLines.map(lineKey));
    const earlier = previous.filter((old) =>
      isAddition(old)
        ? isAddition(change)
        : old.sourceLines.some((line) => sources.has(lineKey(line))) ||
          old.ownLines.some((own) =>
            change.ownLines.some((other) => stableJson(own) === stableJson(other)),
          ),
    );
    return new Set([...sources, ...[change, ...earlier].flatMap(textsOf).map(lineKey)]);
  };
  const keys = changes.map(keysOf);
  const covered = new Set(keys.flatMap((set) => [...set]));
  const originals = new Set(sourceLines.map(lineKey));
  const ownLines = new Set(changes.flatMap((change) => change.ownLines.map(stableJson)));
  const isStillAdapted = (old: AdaptationChange) =>
    old.sourceLines.every((line) => covered.has(lineKey(line))) &&
    old.ownLines.every((line) => ownLines.has(stableJson(line)));
  const earlierOwnLines = new Set(previous.flatMap((old) => old.ownLines.map(stableJson)));

  const problems = [
    ...previous
      .filter((old) => !isStillAdapted(old))
      .map(
        (old) =>
          `Endringen av «${[...old.sourceLines, ...old.ownLines.map(({ name }) => name)].join("», «")}» er tatt ut av fila. Oppskriften må da leses på nytt fra kilden.`,
      ),
    ...changes.flatMap((change) =>
      change.ownLines
        .filter(
          (own) =>
            !earlierOwnLines.has(stableJson(own)) &&
            !recipe.ingredients.some((line) => isOwnLine(line, { ...change, ownLines: [own] })),
        )
        .map(
          ({ name }) => `Oppskriften har ingen linje uten kildelinje for «${name}» med den noten.`,
        ),
    ),
    ...recipe.ingredients.flatMap(({ sourceLines: own = [] }) => {
      const isTouched = own.some((line) => covered.has(lineKey(line)));
      const missed = own.filter(
        (line) => originals.has(lineKey(line)) && !covered.has(lineKey(line)),
      );
      return isTouched && missed.length > 0
        ? [`Linjen bygger også på «${missed.join("», «")}». Ta den med i den samme endringen.`]
        : [];
    }),
  ];

  /** Tillegg som er tatt ut av fila igjen. */
  const dropped = new Set(
    previous
      .filter(isAddition)
      .flatMap(textsOf)
      .map(lineKey)
      .filter((key) => !covered.has(key)),
  );
  const placed = new Set<number>();
  const ingredients = recipe.ingredients.flatMap((line) => {
    const own = (line.sourceLines ?? []).map(lineKey);
    if (own.some((key) => dropped.has(key))) return [];
    const index = keys.findIndex(
      (set, change) => own.some((key) => set.has(key)) || isOwnLine(line, changes[change]!),
    );
    if (index === -1) return [line];
    if (placed.has(index)) return [];
    placed.add(index);
    return changes[index]!.lines.map((next) =>
      ingredientLine(
        next,
        // Uthentingen kan ha delt linjen («salt and pepper»), så den gamle varen søkes i hele endringen.
        recipe.ingredients.find(
          (old) =>
            old.ingredientId === next.ingredientId &&
            old.sourceLines?.some((source) => keys[index]!.has(lineKey(source))),
        ) ?? line,
      ),
    );
  });
  changes.forEach(({ lines }, index) => {
    if (!placed.has(index))
      ingredients.push(...lines.map((next) => ingredientLine(next, undefined)));
  });
  if (ingredients.length === 0) problems.push("Alle ingredienslinjene er tatt ut.");

  // «hermetisert» og «kokt» avgjør vekten, så en linje om den samme varen kan ikke miste tilstanden stille.
  for (const [index, { lines }] of changes.entries())
    for (const next of lines) {
      const old = recipe.ingredients.find(
        (line) =>
          line.ingredientId === next.ingredientId &&
          line.sourceLines?.some((source) => keys[index]!.has(lineKey(source))),
      );
      if (old?.condition !== undefined && next.condition === undefined)
        problems.push(
          `«${adaptedLineText(next)}» mangler condition. Linjen hadde «${old.condition}».`,
        );
    }

  const before = new Set(recipe.ingredients.map(({ ingredientId }) => ingredientId));
  const after = new Set(ingredients.map(({ ingredientId }) => ingredientId));
  const removed = [...before].filter((id) => !after.has(id));
  const hasOtherItems =
    isFinished && (removed.length > 0 || [...after].some((id) => !before.has(id)));
  if (hasOtherItems && !steps)
    problems.push("Oppskriften får andre varer. Skriv hele fremgangsmåten i steps.");
  if (hasOtherItems && recipe.description !== undefined && description === undefined)
    problems.push(
      `Oppskriften får andre varer. Skriv beskrivelsen i description, også når den er uendret: «${recipe.description}»`,
    );
  if (isFinished && !steps) {
    const texts = recipeInstructionTexts(recipe);
    for (const { displayQuantity, displayUnit } of recipe.ingredients.filter(
      (line) => !ingredients.includes(line),
    )) {
      if (displayQuantity === undefined || displayUnit === undefined) continue;
      const amount = `${numberNb.format(displayQuantity)} ${displayUnit}`;
      const stated = new RegExp(`(?<![\\p{N},])${amount}(?!\\p{L})`, "u");
      if (texts.some((text) => stated.test(text)))
        problems.push(`Stegene sier «${amount}», og den mengden endres. Skriv dem i steps.`);
    }
  }
  if (isFinished && steps && !adaptation.safetyReason)
    problems.push(...lostSafetyAdvice(recipeInstructionTexts(recipe), steps));
  if (problems.length > 0) return { problems };

  const { structuredSteps: _steps, removedIngredientIds, ...rest } = recipe;
  const stillRemoved = (removedIngredientIds ?? []).filter((id) => !after.has(id));
  return {
    recipe: {
      ...rest,
      ...(title ? { title: title.text } : {}),
      ...(description !== undefined ? { description } : {}),
      ingredients,
      steps: steps ?? recipeInstructionTexts(recipe),
      preparationSteps: [],
      cookingSteps: [],
      ...(stillRemoved.length > 0 ? { removedIngredientIds: stillRemoved } : {}),
      adaptation: appliedAdaptation(adaptation, sourceTitle),
    },
  };
}

/**
 * Er oppskriften den tilpassede versjonen? En synlig oppskrift er den gamle til redaktøren tar i bruk den nye, og skal
 * da ikke vises som tilpasset.
 */
export function isAdaptedVersion(
  recipe: Pick<Recipe, "title" | "ingredients">,
  { title, changes }: AppliedAdaptation,
): boolean {
  const shown = new Set(
    recipe.ingredients.flatMap(({ sourceLines = [] }) => sourceLines.map(lineKey)),
  );
  return (
    (title === undefined || recipe.title === title.text) &&
    changes.every(
      (change) =>
        textsOf(change).every((text) => shown.has(lineKey(text))) &&
        change.sourceLines.every(
          (line) =>
            !shown.has(lineKey(line)) ||
            textsOf(change).some((text) => lineKey(text) === lineKey(line)),
        ) &&
        !recipe.ingredients.some((line) => isOwnLine(line, change)),
    )
  );
}
