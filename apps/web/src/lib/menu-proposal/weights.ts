import { VALUE_FOR_MONEY_PARAMETERS, valueForMoney } from "@etisk-mat/scoring";
import { type MenuScoreDimension } from "@etisk-mat/domain";
import type { PlanRequest } from "@etisk-mat/menu-engine";
import { scoreState } from "@etisk-mat/ui";
import type { RecipeView } from "@/lib/recipe-data";
import type { Priority } from "./wishes";

/**
 * Hva som gjør en middag til et godt forslag. FORSLAG, ikke vedtatt: Peder avgjør tallene her (#1043), og menyforslagene er
 * slått av til da. Formelen er den samme som «Mest for pengene», som er vedtatt (docs/scoring/value-for-money-1.0.0.md).
 */

/** Forskjeller som er mindre enn usikkerheten i skår og pris, skal ikke avgjøre noe. */
const VALUE_STEP = 5;
/** Når brukeren prioriterer ett hensyn, teller det så mye, og de to andre deler resten. */
const FIRST = 0.5;
/** Etikkskårens vekt mot prisen når brukeren prioriterer pris. */
const ETHICS_WHEN_PRICE_FIRST = 0.4;

const PARTS = ["health", "environment", "welfare"] as const satisfies MenuScoreDimension[];
const FIRST_PART: Partial<Record<Priority, (typeof PARTS)[number]>> = {
  helse: "health",
  miljo: "environment",
  dyrevelferd: "welfare",
};

/** Skåren når den er sikker nok til å brukes. En foreløpig skår regnes som ukjent. */
function knownScore(view: RecipeView, dimension: MenuScoreDimension): number | undefined {
  const state = scoreState(view.scores.find((score) => score.dimension === dimension));
  return state.kind === "preliminary" ? undefined : state.value;
}

/**
 * Etikkskåren inneholder helse, miljø og dyrevelferd med vedtatte vekter. Prioriterer brukeren ett av dem, settes de tre
 * sammen på nytt, og etikkskåren holdes utenfor (ADR 20261227-6v9h). Som i etikkskåren er det et geometrisk middel.
 */
function goodness(view: RecipeView, priority: Priority): number | undefined {
  const first = FIRST_PART[priority];
  if (!first) return knownScore(view, "ethics");
  let product = 1;
  for (const part of PARTS) {
    const score = knownScore(view, part);
    if (score === undefined) return undefined;
    product *= score ** (part === first ? FIRST : (1 - FIRST) / 2);
  }
  return product;
}

/** Hvor god middagen er alene, fra 0 til 1. `scale` er hvor mye mat en porsjon er, mot oppskriftens egen. */
export function dinnerValue(
  view: RecipeView,
  priority: Priority,
  scale: number,
): number | undefined {
  const value = valueForMoney(
    {
      ethics: goodness(view, priority),
      nokPerServing: view.comparablePriceNok && view.comparablePriceNok * scale,
    },
    priority === "pris"
      ? { ...VALUE_FOR_MONEY_PARAMETERS, ethicsWeight: ETHICS_WHEN_PRICE_FIRST }
      : VALUE_FOR_MONEY_PARAMETERS,
  );
  return value === undefined ? undefined : (Math.round(value / VALUE_STEP) * VALUE_STEP) / 100;
}

/** Hvor mye det betyr at middagene er ulike, mot at hver av dem er god. */
export const MENU_WEIGHTS: PlanRequest["weights"] = {
  value: 1,
  traits: { mainIngredient: 0.8, dishType: 0.4, cuisine: 0.3 },
  repeat: 1,
  // Hele pakker og svinn kommer i leveranse 10.
  wastePerNok: 0,
  wish: 1,
};
