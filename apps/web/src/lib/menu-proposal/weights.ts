import {
  VALUE_FOR_MONEY_PARAMETERS,
  valueForMoney,
  type ValueForMoneyParameters,
} from "@etisk-mat/scoring";
import type { MenuScoreDimension, Score } from "@etisk-mat/domain";
import type { PlanRequest } from "@etisk-mat/menu-engine";
import { scoreState } from "@etisk-mat/ui";
import type { RecipeView } from "@/lib/recipe-data";
import type { Priority } from "./wishes";

/**
 * Hva som gjør en middag til et godt forslag. Tallene er vedtatt av Peder 1.1.2027 (ADR 20270101-grm3), og endres bare av
 * ham. Formelen er den samme som i «Mest for pengene» (docs/scoring/value-for-money-1.0.0.md).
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

/** Det verdien av en middag bygger på. */
export interface DinnerBasis extends Pick<RecipeView, "comparablePriceNok"> {
  scores: readonly Pick<Score, "dimension" | "value" | "confidence">[];
}

/** Skåren når den er sikker nok til å brukes. En foreløpig skår regnes som ukjent. */
function knownScore(view: DinnerBasis, dimension: MenuScoreDimension): number | undefined {
  const state = scoreState(view.scores.find((score) => score.dimension === dimension));
  return state.kind === "preliminary" ? undefined : state.value;
}

/**
 * Etikkskåren inneholder helse, miljø og dyrevelferd med vedtatte vekter. Prioriterer brukeren ett av dem, settes de tre
 * sammen på nytt, og etikkskåren holdes utenfor (ADR 20261227-6v9h). Som i etikkskåren er det et geometrisk middel.
 */
function goodness(view: DinnerBasis, priority: Priority): number | undefined {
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

const parametersFor = (priority: Priority): ValueForMoneyParameters =>
  priority === "pris"
    ? { ...VALUE_FOR_MONEY_PARAMETERS, ethicsWeight: ETHICS_WHEN_PRICE_FIRST }
    : VALUE_FOR_MONEY_PARAMETERS;

/** Hvor god middagen er alene, fra 0 til 1. `scale` er hvor mye mat en porsjon er, mot oppskriftens egen. */
export function dinnerValue(
  view: DinnerBasis,
  priority: Priority,
  scale: number,
): number | undefined {
  const value = valueForMoney(
    {
      ethics: goodness(view, priority),
      nokPerServing: view.comparablePriceNok && view.comparablePriceNok * scale,
    },
    parametersFor(priority),
  );
  return value === undefined ? undefined : (Math.round(value / VALUE_STEP) * VALUE_STEP) / 100;
}

/** Skåren og prisen prisformelen prøves på når vi spør hva en krone betyr. En vanlig middag. */
const TYPICAL_DINNER = { ethics: 65, nokPerServing: VALUE_FOR_MONEY_PARAMETERS.midpointNok };

/**
 * Det som blir kastet av en åpnet pakke, er penger brukt på middagen. Det teller derfor like mye som at middagen koster
 * så mye mer, og er ingen ny vekt.
 */
function valuePerNok(priority: Priority): number {
  const { ethics, nokPerServing } = TYPICAL_DINNER;
  const parameters = parametersFor(priority);
  const at = (nok: number) => valueForMoney({ ethics, nokPerServing: nok }, parameters)!;
  return (at(nokPerServing) - at(nokPerServing + 1)) / 100;
}

/** Hvor mye det betyr at middagene er ulike, mot at hver av dem er god. `servings` er hvor mange som deler en rett. */
export const menuWeights = (priority: Priority, servings: number): PlanRequest["weights"] => ({
  value: 1,
  traits: { mainIngredient: 0.8, dishType: 0.4, cuisine: 0.3 },
  repeat: 1,
  wastePerNok: valuePerNok(priority) / servings,
  wish: 1,
});
