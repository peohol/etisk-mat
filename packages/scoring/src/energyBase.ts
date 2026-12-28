import { dataMassCoverage, meetsMassDataCoverage } from "./massCoverage";
import type { RecipeNutrientsPerServing } from "./recipeNutrients";

/**
 * Energigrunnlag for kcal-skalering av en oppskrift (Fase 8).
 *
 * kcal-skalering (`energyScaleFactor` i web) ganger ingrediensmengdene med `mål / base` for å treffe
 * et ønsket kcal-mål per porsjon. Det krever et PÅLITELIG `base`-tall. Tidligere ble basen bare brukt
 * når energien var 100 % kildebelagt (all masse løst OG kcal-bevis for alle linjer). Mange oppskrifter
 * med nesten-full dekning fikk derfor ikke noe kcal-mål.
 *
 * Denne funksjonen åpner for skalering ved TILSTREKKELIG (men ikke nødvendigvis 100 %) dekning, uten å
 * villede:
 *
 *  1. **Dekningsgate (repo-eier-beslutt: ≥ 0,9):** både masse-dekning OG energidekning etter masse
 *     (`coveredMassGrams / totalResolvedMassGrams`) må være ≥ `minCoverage`. Masse-dekningen måles
 *     etter VEKT, ikke linjeantall: uløste linjer begrenses ovenfra (`upperBoundGrams`, volum × maks
 *     tetthet), slik at bittesmå krydder-/volumlinjer ikke blokkerer skalering (Fase 8). Kan en uløst
 *     linje ikke begrenses (telt vare uten kjent vekt), faller vi tilbake til en linjebasert dekning.
 *     «Etter smak»-linjer (bevisst mengdeløse, ADR 0054) er neglisjerbare og holdes HELT utenfor
 *     dekningssjekken. Da er det målbare gapet lite uansett.
 *  2. **Anti-overdriv:** en delsum (energi fra udekkede linjer mangler) gir for lav base → for høy
 *     skaleringsfaktor. Vi justerer derfor basen OPP proporsjonalt med energidekningen
 *     (`amountPerServing / energyMassCoverage`), under antakelsen om jevn energitetthet over den løste
 *     massen. Restgapet fra linjer UTEN løst masse (ukjent masse) korrigeres ikke, men gaten holder det
 *     lite – og resultatet merkes som anslag.
 *  3. **Anslagsmerking:** `isEstimate = true` når grunnlaget ikke er 100 % kildebelagt, så UI kan vise
 *     «~» + fotnote.
 *
 * Returnerer `null` når det ikke finnes kcal-bevis i det hele tatt, når basen ikke er et gyldig positivt
 * tall, eller når dekningen er under terskelen (da skal kcal-skalering ikke tilbys).
 *
 * Deterministisk og ren (prinsipp 9): tallene kommer fra de kildebelagte næringsbevisene via
 * `estimateRecipeNutrientsPerServing`, ikke fra en LLM.
 */

export interface EnergyBaseForScaling {
  /** kcal per porsjon å bruke som grunnlag for kcal-skalering (oppjustert for energidekningsgapet). */
  baseKcalPerServing: number;
  /** True når grunnlaget IKKE er 100 % kildebelagt (delvis dekning, oppjustert til et anslag). */
  isEstimate: boolean;
}

export interface EnergyBaseForScalingOptions {
  /**
   * Laveste tillatte dekning (andel i [0, 1]) for både masse-dekning og energidekning etter masse.
   * Standard 0,9 (repo-eier-beslutning, Fase 8). Verdier utenfor (0, 1] tolkes som standarden.
   */
  minCoverage?: number;
}

export function energyBaseForScaling(
  nutrients: RecipeNutrientsPerServing,
  options?: EnergyBaseForScalingOptions,
): EnergyBaseForScaling | null {
  const { coverageBasis } = nutrients;
  const energy = nutrients.energyPerServing.kcal;
  if (energy === undefined) return null;
  if (!Number.isFinite(energy.amountPerServing) || energy.amountPerServing <= 0) return null;

  // Fullt dekket: all masse løst OG alle masse-løste linjer har kcal-bevis, eller næring er avgjort «ikke
  // aktuelt» for dem (bidrag 0, ADR 0178). Bruk basen direkte.
  const fullyComplete = energy.complete && nutrients.massComplete;
  if (fullyComplete) {
    return { baseKcalPerServing: energy.amountPerServing, isEstimate: false };
  }

  // Samme dekningsgate som pris (ADR 20261214-0rc7): løst masse etter vekt OG energi etter masse.
  if (!meetsMassDataCoverage(coverageBasis, energy.coveredMassGrams, options?.minCoverage)) {
    return null;
  }

  // Anti-overdriv: løft delsummen opp til et fullt anslag for den løste massen.
  const baseKcalPerServing =
    energy.amountPerServing / dataMassCoverage(coverageBasis, energy.coveredMassGrams);
  if (!Number.isFinite(baseKcalPerServing) || baseKcalPerServing <= 0) return null;
  return { baseKcalPerServing, isEstimate: true };
}
