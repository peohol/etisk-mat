import { RecipePortions, type Recipe, withPortions } from "@etisk-mat/domain";
import { setRecipeField, type SetRecipeFieldResult } from "./setRecipeField";

/** Antallet er en del av versjonen leserne ser, så den må bli nyere. `portions` gjelder fra neste utrulling uansett. */
const asNewVersion = (next: Recipe, before: Recipe): Recipe =>
  next.servings === before.servings ? next : { ...next, updatedAt: new Date().toISOString() };

const servingsOf = (next: Recipe, before: Recipe): string =>
  next.servings === before.servings
    ? `${next.servings} porsjoner, som før`
    : `${before.servings} → ${next.servings} porsjoner`;

/**
 * `pnpm pipeline set-portions <fil>` (ADR 20270101-h4x4): setter kildens ord, vurderingen og tilbehøret på oppskrifter som
 * alt er importert. Antallet i vurderingen blir standardporsjonene. Et nytt antall på en synlig oppskrift vises først når
 * redaktøren har tatt den nye versjonen i bruk (ADR 0172).
 */
export const handleSetPortions = (
  baseDir: string,
  input: unknown,
  options: { dryRun?: boolean } = {},
): Promise<SetRecipeFieldResult> =>
  setRecipeField(
    baseDir,
    input,
    {
      what: "porsjoner",
      schema: RecipePortions,
      apply: (recipe, portions) => asNewVersion(withPortions(recipe, portions), recipe),
      describe: servingsOf,
      summary: (recipes) => {
        const missing = recipes.filter(({ portions }) => !portions?.review).map(({ id }) => id);
        return [
          missing.length > 0
            ? `Fortsatt uten vurdering: ${missing.join(", ")}`
            : "Alle oppskriftene er vurdert.",
        ];
      },
    },
    options,
  );
