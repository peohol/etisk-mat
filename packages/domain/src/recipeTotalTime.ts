import type { ExtractedRecipe } from "./extractedRecipe";
import type { Recipe } from "./recipe";
import { isQuotedFromSource } from "./sourceText";
import { statedDurations } from "./timeAndTemperature";

/**
 * Hvor samlet tid kommer fra (#689). Tiden skal være oppgitt i kilden, samlet eller som deltider for hele
 * retten («Prep: 10 min, cook: 20 min»). Ellers står den tom, og nettstedet viser ingen tid. Rene
 * funksjoner uten LLM.
 */

type SourceTime = Pick<ExtractedRecipe, "totalTimeMinutes" | "totalTimeText">;

/**
 * Hvorfor tiden i uthentingen ikke er belagt i kilden, eller `null` når den er det (eller når den ikke er
 * oppgitt). `totalTimeText` må stå ordrett i råkilden, ikke være tatt fra et trinn, og oppgi tiden som ett
 * tall eller som deltider som blir tiden til sammen. Av et intervall gjelder høyeste verdi, som for mengder.
 */
export function unsupportedTotalTimeReason(
  extract: SourceTime & Pick<ExtractedRecipe, "steps">,
  rawSource: string,
): string | null {
  const { totalTimeMinutes, totalTimeText, steps } = extract;
  if (totalTimeMinutes === undefined) return null;
  if (totalTimeText === undefined) {
    return '"totalTimeMinutes" krever "totalTimeText" med kildens egne ord om tiden. Oppgir ikke kilden samlet tid, utelat begge.';
  }
  if (!isQuotedFromSource(totalTimeText, rawSource)) {
    return `"totalTimeText" («${totalTimeText}») står ikke ordrett i kilden. Kopier kildens ord, eller utelat "totalTimeMinutes".`;
  }
  if (steps.some((step) => isQuotedFromSource(totalTimeText, step))) {
    return `«${totalTimeText}» står i et trinn og gjelder bare det. Kopier kildens ord om samlet tid med ledeteksten («Time: 30 minutes»), eller utelat "totalTimeMinutes".`;
  }
  const stated = statedDurations(totalTimeText).map(({ high }) => high);
  const sum = stated.reduce((total, minutes) => total + minutes, 0);
  if (![...stated, sum].some((minutes) => Math.abs(minutes - totalTimeMinutes) < 0.5)) {
    return `"totalTimeMinutes" er ${totalTimeMinutes}, men «${totalTimeText}» oppgir ikke den tiden.`;
  }
  return null;
}

/** Oppskriften med uthentingens tid. Oppgir kilden ingen, står feltet tomt, uansett hva modellen skrev. */
export function withSourceTotalTime(
  recipe: Recipe,
  extract: Pick<ExtractedRecipe, "totalTimeMinutes">,
): Recipe {
  const { totalTimeMinutes: _written, ...rest } = recipe;
  return extract.totalTimeMinutes === undefined
    ? rest
    : { ...rest, totalTimeMinutes: extract.totalTimeMinutes };
}
