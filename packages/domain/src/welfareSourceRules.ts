import type { Ingredient, IngredientCategory } from "./ingredient";
import { contentTokens, matchesNameRule, type NameRule } from "./ingredientNameRules";
import type { WelfareSourceAnimal } from "./welfareSource";

/**
 * Hvilke kildedyr en ingrediens ikke kan få (#760). Storfe til kjøtt har ennå ingen velferdsrubrikk, og
 * melkeku er feil dyr: mye av kjøttet kommer fra okser, som ikke har krav på beite.
 *
 * To lag: melkeku avvises for alt i kategorien kjøtt, uansett navn. Navnet brukes bare til å si fra
 * på forhånd at hullet ikke kan fylles, så agentene ikke bruker tid på det. Når storfe får egen rubrikk,
 * fjernes `welfareRubricMissingReason`; melkeku-sperren blir stående.
 */

/** Ordene som alltid betyr storfe. */
const CATTLE: NameRule = {
  keywords: ["kalv", "okse", "storfe"],
  excludePrefixes: ["elg", "hjort", "moskus", "rein"],
};

/** Stykker og deiger som er storfe når navnet ikke nevner et annet dyr («biff», men ikke «svinebiff»). */
const CATTLE_UNLESS_NAMED: NameRule = {
  keywords: [
    "biff",
    "bresaola",
    "entrecote",
    "høyrygg",
    "indrefilet",
    "karbonade",
    "kjøttdeig",
    "mørbrad",
    "roastbeef",
    "ytrefilet",
  ],
};

const OTHER_MEAT_ANIMAL: NameRule = {
  keywords: [
    "elg",
    "fåre",
    "geit",
    "gris",
    "hest",
    "hjort",
    "hval",
    "høne",
    "hønse",
    "kalkun",
    "kylling",
    "lamme",
    "rein",
    "saue",
    "svin",
    "vilt",
  ],
  words: ["and", "får", "kje", "lam", "sau"],
};

/** Hvorfor ingrediensens dyr mangler velferdsrubrikk (storfe til kjøtt), eller null. */
export function welfareRubricMissingReason(
  ingredient: Pick<Ingredient, "canonicalName" | "category">,
): string | null {
  if (ingredient.category !== "kjøtt") return null;
  const tokens = contentTokens(ingredient.canonicalName);
  const isCattle =
    matchesNameRule(CATTLE, tokens) ||
    (matchesNameRule(CATTLE_UNLESS_NAMED, tokens) && !matchesNameRule(OTHER_MEAT_ANIMAL, tokens));
  return isCattle
    ? "Storfe til kjøtt har ingen egen vurdering av dyrevelferd ennå. Hullet skal stå til den finnes, og ikke fylles med melkeku eller et annet dyr."
    : null;
}

/** Hvorfor kildedyret er feil for kategorien, eller null når det kan brukes. */
export function welfareAnimalRejection(
  category: IngredientCategory | undefined,
  sourceAnimal: WelfareSourceAnimal,
): string | null {
  return category === "kjøtt" && sourceAnimal === "melkeku"
    ? "Melkeku gjelder bare melk og meierivarer, ikke kjøtt. Er dette storfekjøtt, skal hullet stå til storfe har en egen vurdering."
    : null;
}
