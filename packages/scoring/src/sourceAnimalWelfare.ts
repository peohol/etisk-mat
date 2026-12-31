import { proxyNutritionConfidence, type WelfareSourceAnimal } from "@etisk-mat/domain";
import { welfareValueOfSubscores } from "./welfareV1";
import {
  mapBeefWelfareRubric,
  mapBroilerWelfareRubric,
  mapDairyCattleWelfareRubric,
  mapDuckWelfareRubric,
  mapFishWelfareRubric,
  mapGoatWelfareRubric,
  mapHenWelfareRubric,
  mapPigWelfareRubric,
  mapSheepWelfareRubric,
  mapTurkeyWelfareRubric,
  mapWildFishWelfareRubric,
  type FishWelfareRubricResult,
} from "./welfareRubric";

/**
 * Rubrikken og sikkerheten for hvert kildedyr i norsk produksjon (ADR 0136). `@etisk-mat/impact` bygger de
 * kildebelagte bevisene herfra, og medianen en rett kan låne (#756) regnes av de samme tallene, så begge
 * følger med når en rubrikk endres. Begrunnelsen for hvert valg står ved bevisene i `impact`.
 */
export interface SourceAnimalWelfare extends FishWelfareRubricResult {
  confidence: number;
}

/** Beregnet dødelighetsrisiko for laks i sjøfasen (%), Fiskehelserapporten 2025 s. 7–8. */
export const SEA_PHASE_MORTALITY_PCT_2025 = 14.2;

const sheep: SourceAnimalWelfare = {
  ...mapSheepWelfareRubric({ outfieldGrazing: true, dvpEnrolled: true }),
  confidence: 0.3,
};

export const SOURCE_ANIMAL_WELFARE: Readonly<Record<WelfareSourceAnimal, SourceAnimalWelfare>> = {
  verpehøne: {
    ...mapHenWelfareRubric({ cageFree: true, dvpEnrolled: true }),
    confidence: 0.35,
  },
  melkeku: {
    // «mixed»: båsfjøs fases ut innen 2034, så full løsdrift antas ikke.
    ...mapDairyCattleWelfareRubric({ housing: "mixed", grazing: true, dvpEnrolled: true }),
    confidence: 0.3,
  },
  oppdrettslaks: {
    ...mapFishWelfareRubric({
      seaPhaseMortalityPct: SEA_PHASE_MORTALITY_PCT_2025,
      stressfulDelousing: true,
    }),
    confidence: 0.4,
  },
  // Lam er ungdyr i samme driftssystem og deler rubrikken med sau (ADR 0137).
  sau: sheep,
  lam: sheep,
  geit: { ...mapGoatWelfareRubric({ grazing: true, dvpEnrolled: true }), confidence: 0.3 },
  gris: { ...mapPigWelfareRubric({ outdoorAccess: false, dvpEnrolled: true }), confidence: 0.3 },
  slaktekylling: {
    ...mapBroilerWelfareRubric({ slowerGrowingBreed: false, dvpEnrolled: true }),
    confidence: 0.3,
  },
  kalkun: { ...mapTurkeyWelfareRubric({ dvpEnrolled: true }), confidence: 0.3 },
  and: { ...mapDuckWelfareRubric({ waterAccess: false }), confidence: 0.3 },
  storfe: { ...mapBeefWelfareRubric({ dvpEnrolled: true }), confidence: 0.3 },
  villfisk: { ...mapWildFishWelfareRubric(), confidence: 0.2 },
};

/**
 * Gruppene en ingrediens uten velferdsdata kan låne skår fra. Fisk er ikke med: den får alltid skår av den
 * strenge fiskemodellen.
 */
const LENDER_GROUPS = {
  egg_dairy: { animals: ["verpehøne", "melkeku", "sau", "geit"], label: "egg og melk" },
  meat: {
    animals: ["sau", "lam", "geit", "gris", "slaktekylling", "kalkun", "and", "storfe"],
    label: "andre kjøttslag",
  },
} as const satisfies Record<string, { animals: readonly WelfareSourceAnimal[]; label: string }>;
export type WelfareLenderGroup = keyof typeof LENDER_GROUPS;

export interface BorrowedWelfare {
  group: WelfareLenderGroup;
  /** Hva skåren er lånt fra, slik leseren ser det («egg og melk»). */
  label: string;
  /** Kildedyrene i medianen. Dyr med samme rubrikk (sau og lam) teller én gang. */
  animals: WelfareSourceAnimal[];
  value: number;
  confidence: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function buildLender(group: WelfareLenderGroup): BorrowedWelfare {
  const { animals, label } = LENDER_GROUPS[group];
  const byRubric = new Map<string, WelfareSourceAnimal>();
  for (const animal of animals) {
    const { formulaVersion } = SOURCE_ANIMAL_WELFARE[animal];
    if (!byRubric.has(formulaVersion)) byRubric.set(formulaVersion, animal);
  }
  const distinct = [...byRubric.values()];
  return {
    group,
    label,
    animals: distinct,
    value: median(distinct.map((a) => welfareValueOfSubscores(SOURCE_ANIMAL_WELFARE[a].subscores))),
    // Samme regel som et lånt næringstall: en stedfortreder er aldri like sikker som originalen.
    confidence: proxyNutritionConfidence(
      Math.min(...distinct.map((animal) => SOURCE_ANIMAL_WELFARE[animal].confidence)),
    ),
  };
}

export const BORROWED_WELFARE: Readonly<Record<WelfareLenderGroup, BorrowedWelfare>> = {
  egg_dairy: buildLender("egg_dairy"),
  meat: buildLender("meat"),
};
