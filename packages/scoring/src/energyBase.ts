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

const DEFAULT_MIN_ENERGY_COVERAGE = 0.9;

export function energyBaseForScaling(
  nutrients: RecipeNutrientsPerServing,
  options?: EnergyBaseForScalingOptions,
): EnergyBaseForScaling | null {
  const minCoverageRaw = options?.minCoverage ?? DEFAULT_MIN_ENERGY_COVERAGE;
  const minCoverage =
    Number.isFinite(minCoverageRaw) && minCoverageRaw > 0 && minCoverageRaw <= 1
      ? minCoverageRaw
      : DEFAULT_MIN_ENERGY_COVERAGE;

  const energy = nutrients.energyPerServing.kcal;
  if (energy === undefined) return null;
  if (!Number.isFinite(energy.amountPerServing) || energy.amountPerServing <= 0) return null;

  // Fullt kildebelagt: all masse løst OG alle masse-løste linjer hadde kcal-bevis. Bruk basen direkte.
  const fullyComplete = energy.complete && nutrients.unresolvedMassLines.length === 0;
  if (fullyComplete) {
    return { baseKcalPerServing: energy.amountPerServing, isEstimate: false };
  }

  // Energidekning etter masse: andel av den LØSTE massen som faktisk hadde kcal-bevis.
  const resolvedMass = nutrients.totalResolvedMassGrams;
  const coveredMass = energy.coveredMassGrams;
  if (
    !Number.isFinite(resolvedMass) ||
    resolvedMass <= 0 ||
    !Number.isFinite(coveredMass) ||
    coveredMass <= 0
  ) {
    return null;
  }
  const energyMassCoverage = Math.min(1, coveredMass / resolvedMass);

  // «Etter smak»-linjer (bevisst mengdeløse, ADR 0054) er neglisjerbare: de har ingen oppgitt mengde
  // og ~0 kcal, så de holdes HELT utenfor masse-dekningssjekken (repo-eier-beslutning) – de skal ikke
  // blokkere skalering. En TELT vare uten kjent standardvekt (`missing_canonical_mass`) kan derimot
  // være en reell mengde og teller fortsatt med.
  const unspecifiedCount = nutrients.unresolvedMassLines.filter(
    (l) => l.reason === "unspecified_quantity",
  ).length;
  const unresolved = nutrients.unresolvedMassLines.filter(
    (l) => l.reason !== "unspecified_quantity",
  );

  // Begge gap må være over terskelen før vi tilbyr skalering.
  // Masse-dekning etter VEKT: behandle uløste linjer ved deres øvre masse-grense (volum × maks tetthet),
  // så en bittesmå krydderlinje uten tetthet ikke straffes som om den var en hel «manglende» rett. Kan
  // én uløst linje ikke begrenses (telt vare uten kjent vekt → `upperBoundGrams` undefined), faller vi
  // konservativt tilbake til en linjebasert dekning (også der holdes «etter smak»-linjer utenfor).
  if (unresolved.length > 0) {
    const allBoundable = unresolved.every((l) => l.upperBoundGrams !== undefined);
    if (allBoundable) {
      const unresolvedUpperBound = unresolved.reduce((sum, l) => sum + (l.upperBoundGrams ?? 0), 0);
      const denom = resolvedMass + unresolvedUpperBound;
      const massWeightCoverage = denom > 0 ? resolvedMass / denom : 0;
      if (massWeightCoverage < minCoverage) return null;
    } else {
      const effectiveTotalLines = nutrients.totalLines - unspecifiedCount;
      const lineCoverage =
        effectiveTotalLines > 0 ? nutrients.resolvedLines / effectiveTotalLines : 0;
      if (lineCoverage < minCoverage) return null;
    }
  }
  if (energyMassCoverage < minCoverage) return null;

  // Anti-overdriv: løft delsummen opp til et fullt anslag for den løste massen.
  const baseKcalPerServing = energy.amountPerServing / energyMassCoverage;
  if (!Number.isFinite(baseKcalPerServing) || baseKcalPerServing <= 0) return null;
  return { baseKcalPerServing, isEstimate: true };
}
