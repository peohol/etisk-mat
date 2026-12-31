import { isFishForCoating } from "./coating";
import type { Ingredient } from "./ingredient";
import { contentTokens, matchesNameRule, type NameRule } from "./ingredientNameRules";
import type { WelfareSourceAnimal } from "./welfareSource";

/** Det vi vet om ingrediensen. Mangler kategorien eller navnet, brukes bare reglene som ikke trenger dem. */
export type WelfareAnimalSubject = Partial<Pick<Ingredient, "category" | "canonicalName">>;

const WILD_CAUGHT: NameRule = {
  keywords: ["villaks", "villfang", "villfisk", "villørret", "villrøye"],
  words: ["vill", "ville"],
};
const SALMON_AND_TROUT: NameRule = { keywords: ["laks", "ørret"] };
/** Fisk som vanligvis er oppdrettet. Er den villfanget, må navnet si det. */
const USUALLY_FARMED: NameRule = {
  keywords: [
    ...SALMON_AND_TROUT.keywords,
    "oppdrett",
    "barramundi",
    "dorade",
    "havabbor",
    "pangasius",
    "røye",
    "tilapia",
  ],
};

/** Kan være både fisk og skalldyr, så ingen av fiskene passer. */
const MIXED_SEAFOOD: NameRule = { keywords: ["sjømat"] };

function farmedSalmonRejection({ category, canonicalName }: WelfareAnimalSubject): string | null {
  if (category !== undefined && category !== "fisk_skalldyr") {
    return "Oppdrettslaks gjelder bare fisk.";
  }
  if (canonicalName === undefined) return null;
  const tokens = contentTokens(canonicalName);
  return matchesNameRule(SALMON_AND_TROUT, tokens) && !matchesNameRule(WILD_CAUGHT, tokens)
    ? null
    : "Oppdrettslaks gjelder bare oppdrettet laks og ørret. Er fisken villfanget, bruk villfisk.";
}

function wildFishRejection({ category, canonicalName }: WelfareAnimalSubject): string | null {
  if (
    category !== undefined &&
    !isFishForCoating({ category, canonicalName: canonicalName ?? "" })
  ) {
    return "Villfisk gjelder bare fisk, ikke skalldyr, blekksprut eller andre matvarer.";
  }
  if (canonicalName === undefined) return null;
  const tokens = contentTokens(canonicalName);
  if (matchesNameRule(MIXED_SEAFOOD, tokens)) {
    return "Blandet sjømat kan ha skalldyr i seg, så villfisk kan ikke brukes.";
  }
  return matchesNameRule(USUALLY_FARMED, tokens) && !matchesNameRule(WILD_CAUGHT, tokens)
    ? "Denne fisken er vanligvis oppdrettet, så villfisk kan ikke brukes. Er den villfanget, må navnet si det."
    : null;
}

/**
 * Hvorfor kildedyret er feil for ingrediensen, eller null når det kan brukes. Kjøtt og melk fra storfe har hver
 * sin velferdsrubrikk: over halve kjøttvekten kommer fra okser, som lever annerledes enn melkekyr (#760).
 * Oppdrettet og villfanget fisk har også hver sin, fordi livet og avlivingen er helt ulike (#1013).
 */
export function welfareAnimalRejection(
  subject: WelfareAnimalSubject,
  sourceAnimal: WelfareSourceAnimal,
): string | null {
  const { category } = subject;
  if (sourceAnimal === "oppdrettslaks") return farmedSalmonRejection(subject);
  if (sourceAnimal === "villfisk") return wildFishRejection(subject);
  if (category === undefined) return null;
  if (sourceAnimal === "melkeku" && category === "kjøtt") {
    return "Melkeku gjelder bare melk og meierivarer, ikke kjøtt. Er dette storfekjøtt, bruk storfe.";
  }
  if (sourceAnimal === "storfe" && category !== "kjøtt") {
    return "Storfe gjelder bare kjøtt. Er varen laget av kumelk, bruk melkeku.";
  }
  return null;
}
