/**
 * «Mest for pengene»: rangerer retter etter høy etikkskår og lav pris (`value-for-money@1.0.0`).
 *
 *   prisskår = 100 / (1 + (P / P50)^k)
 *   samlet   = etikkskår^w × prisskår^(1 − w)
 *
 * Prisskåren flater ut når maten alt er billig, så en rett ikke rykker opp bare av å koste enda mindre. Helse inngår i
 * etikkskåren og vektes ikke for seg. Dette er et sorteringstall, ikke en skår leseren ser. Modell, valg av
 * parametere og simulering: docs/scoring/value-for-money-1.0.0.md.
 *
 * Tallene avrundes aldri her. Mangler et av dem, eller er det ugyldig, er svaret `undefined`: ukjent pris er ikke gratis.
 */
export interface ValueForMoneyParameters {
  /** Etikkskårens vekt w i (0, 1). Prisskåren har resten. */
  ethicsWeight: number;
  /** Kroner per porsjon som gir prisskåren 50. */
  midpointNok: number;
  /** Hvor bratt prisskåren faller rundt midtpunktet (k). */
  steepness: number;
}

/** De valgte parameterne. Endres de, bumpes `FORMULA_VERSIONS.valueForMoney`. */
export const VALUE_FOR_MONEY_PARAMETERS: Readonly<ValueForMoneyParameters> = {
  ethicsWeight: 0.8,
  midpointNok: 40,
  steepness: 2,
};

/** Prisen på samme skala som skårene, i (0, 100). `undefined` uten en gyldig pris over null. */
export function priceScore(
  nokPerServing: number | null | undefined,
  { midpointNok, steepness }: ValueForMoneyParameters = VALUE_FOR_MONEY_PARAMETERS,
): number | undefined {
  if (nokPerServing == null || !Number.isFinite(nokPerServing) || nokPerServing <= 0)
    return undefined;
  return 100 / (1 + (nokPerServing / midpointNok) ** steepness);
}

/** Den samlede verdien i [0, 100]. `undefined` når etikkskåren eller prisen mangler eller er ugyldig. */
export function valueForMoney(
  {
    ethics,
    nokPerServing,
  }: { ethics: number | null | undefined; nokPerServing: number | null | undefined },
  parameters: ValueForMoneyParameters = VALUE_FOR_MONEY_PARAMETERS,
): number | undefined {
  const price = priceScore(nokPerServing, parameters);
  if (price === undefined || ethics == null || !(ethics >= 0 && ethics <= 100)) return undefined;
  const { ethicsWeight } = parameters;
  return ethics ** ethicsWeight * price ** (1 - ethicsWeight);
}
