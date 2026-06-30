import { FORMULA_VERSIONS } from "./versions";

/**
 * Velferdsrubrikk `welfare-rubric@0.1.0` (oppdrettsfisk) – GODKJENT (forslag 07, ADR 0038).
 *
 * Avbilder kildebelagte RÅDATA (særlig sjøfasedødelighet) til Welfare Quality-delskårene `wq_*` i
 * `[0, 100]`, som `welfare@1.0.0` konsumerer. Rubrikken er KONSERVATIV (godkjent streng fiskemodell):
 * ved usikkerhet trekkes delskåren ned, ikke opp. Vektene/kurven er repo-eiers vedtatte valg.
 *
 * Avgrensning: gjelder oppdrettsfisk. Landdyr/villfanget fisk får egne rubrikker senere.
 */

export type WqUnit =
  "wq_feeding" | "wq_environment" | "wq_health" | "wq_behaviour" | "wq_slaughter";

export interface FishWelfareRubricInput {
  /** Beregnet dødelighetsrisiko i sjøfasen, i prosent `[0, 100]` (kildebelagt rådata). */
  seaPhaseMortalityPct: number;
  /**
   * Er stressende avlusing (mekanisk/termisk) dokumentert? Default `true` (føre-var: norsk
   * oppdrett har omfattende avlusing). Trekker `wq_slaughter` ned.
   */
  stressfulDelousing?: boolean;
}

export interface FishWelfareRubricSubscore {
  unit: WqUnit;
  /** Verdi i `[0, 100]`. */
  value: number;
  rationale: string;
}

export interface FishWelfareRubricResult {
  formulaVersion: string;
  subscores: FishWelfareRubricSubscore[];
}

/** Knekkpunkter for dødelighet → `wq_health` (vedtatt): ≤5 %→70, 10 %→45, 15 %→25, ≥20 %→10. */
const HEALTH_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [5, 70],
  [10, 45],
  [15, 25],
  [20, 10],
];

/** Sjablongverdier for sjømerd-hold (vedtatt 0.1.0; raffineres når egne bevistyper finnes). */
const ENVIRONMENT_DEFAULT = 35; // lus/vannkvalitet/tetthet i sjømerd
const BEHAVIOUR_DEFAULT = 40; // begrenset naturlig atferd i merd
const FEEDING_DEFAULT = 55; // fôring i hovedsak ivaretatt
const SLAUGHTER_BASE = 55;
const DELOUSING_PENALTY = 10; // stressende avlusing trekker håndtering/slakt ned

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Stykkevis-lineær avbildning sjøfasedødelighet (%) → `wq_health` `[0, 100]`. */
export function mortalityToHealthSubscore(seaPhaseMortalityPct: number): number {
  const pct = Math.max(0, seaPhaseMortalityPct);
  const first = HEALTH_ANCHORS[0]!;
  const last = HEALTH_ANCHORS[HEALTH_ANCHORS.length - 1]!;
  if (pct <= first[0]) return first[1];
  if (pct >= last[0]) return last[1];
  for (let i = 0; i < HEALTH_ANCHORS.length - 1; i += 1) {
    const [x0, y0] = HEALTH_ANCHORS[i]!;
    const [x1, y1] = HEALTH_ANCHORS[i + 1]!;
    if (pct >= x0 && pct <= x1) {
      const t = (pct - x0) / (x1 - x0);
      return round1(clamp(y0 + t * (y1 - y0), 0, 100));
    }
  }
  return last[1];
}

/**
 * Beregner de fem `wq_*`-delskårene for oppdrettsfisk fra rådata. Ren funksjon, kaster ikke.
 */
export function mapFishWelfareRubric(input: FishWelfareRubricInput): FishWelfareRubricResult {
  const stressfulDelousing = input.stressfulDelousing ?? true;
  const health = mortalityToHealthSubscore(input.seaPhaseMortalityPct);
  const slaughter = clamp(SLAUGHTER_BASE - (stressfulDelousing ? DELOUSING_PENALTY : 0), 0, 100);

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_health",
      value: health,
      rationale: `Sjøfasedødelighet ${input.seaPhaseMortalityPct} % → ${health}/100 (vedtatt kurve)`,
    },
    {
      unit: "wq_environment",
      value: ENVIRONMENT_DEFAULT,
      rationale: "Sjømerd: lus/vannkvalitet/tetthet (sjablong; raffineres med egne bevis)",
    },
    {
      unit: "wq_behaviour",
      value: BEHAVIOUR_DEFAULT,
      rationale: "Begrenset naturlig atferd i merd (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: slaughter,
      rationale: stressfulDelousing
        ? `Håndtering/avlusing som velferdsrisiko (${SLAUGHTER_BASE} − ${DELOUSING_PENALTY})`
        : `Håndtering/slakt (${SLAUGHTER_BASE}, ingen dokumentert stressende avlusing)`,
    },
    {
      unit: "wq_feeding",
      value: FEEDING_DEFAULT,
      rationale: "Fôring i hovedsak ivaretatt (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubric, subscores };
}

/**
 * Velferdsrubrikk `welfare-rubric-hen@0.1.0` (verpehøns/egg) – forslag, ADR 0041.
 *
 * I motsetning til fisk har vi ikke en ren dødelighetsprosent å forankre `wq_health` på (Animalia
 * «Kjøttets tilstand 2025» beregner ikke verpehøne-dødelighet 16–71 uker). Rubrikken forankres derfor
 * på verifiserbare KVALITATIVE norske velferdsfakta:
 *   - Forbud mot tradisjonelle bur (fra 2012) → frittgående/miljøinnredning (reelt velferdsløft).
 *   - Dyrevelferdsprogram for verpehøns (fra 2020): veterinæravtale + besøk per innsett.
 *   - Svært god fjørfehelse med lavt legemiddelforbruk og lav sykdomsforekomst.
 * Verdiene er konservative sjablonger (som fiskerubrikkens ikke-dødelighetsdelskårer) og kan
 * kalibreres uten å endre `welfare@1.0.0`. Hannkyllingdestruksjon fanges IKKE av delskårene og må
 * adresseres i etikk-/forbeholdslaget senere.
 */
export interface HenWelfareRubricInput {
  /** Bur-forbud i kraft → frittgående/miljøinnredning. Default `true` (Norge fra 2012). */
  cageFree?: boolean;
  /** Med i dyrevelferdsprogram for verpehøns. Default `true` (Norge fra 2020). */
  dvpEnrolled?: boolean;
}

/** Sjablonger for norsk eggproduksjon (vedtas/kalibreres i review; ADR 0041). */
const HEN_CAGEFREE_ENVIRONMENT = 65; // frittgående/miljøinnredning etter bur-forbud
const HEN_CAGED_ENVIRONMENT = 30; // bur (ikke tillatt i Norge; fallback for sammenligning)
const HEN_HEALTH = 60; // svært god fjørfehelse, lavt legemiddelforbruk (ingen mortalitetstall)
const HEN_BEHAVIOUR_CAGEFREE = 55; // vagle/reir/sandbad innendørs
const HEN_BEHAVIOUR_CAGED = 30;
const HEN_SLAUGHTER = 50; // avliving ved endt verpeperiode; hannkyllingdestruksjon trekker ned
const HEN_FEEDING = 60; // fôring i hovedsak ivaretatt
const HEN_DVP_BONUS = 5; // systematisk velferdsarbeid via DVP

/** Beregner de fem `wq_*`-delskårene for verpehøns fra norske velferdsfakta. Ren funksjon. */
export function mapHenWelfareRubric(input: HenWelfareRubricInput = {}): FishWelfareRubricResult {
  const cageFree = input.cageFree ?? true;
  const dvpEnrolled = input.dvpEnrolled ?? true;
  const dvp = dvpEnrolled ? HEN_DVP_BONUS : 0;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp((cageFree ? HEN_CAGEFREE_ENVIRONMENT : HEN_CAGED_ENVIRONMENT) + dvp, 0, 100),
      rationale: cageFree
        ? "Bur-forbud (2012) → frittgående/miljøinnredning (kildebelagt velferdsløft)"
        : "Bur (ikke tillatt i Norge)",
    },
    {
      unit: "wq_health",
      value: clamp(HEN_HEALTH + dvp, 0, 100),
      rationale:
        "Svært god norsk fjørfehelse, lavt legemiddelforbruk (kvalitativt; ingen mortalitetstall)",
    },
    {
      unit: "wq_behaviour",
      value: clamp((cageFree ? HEN_BEHAVIOUR_CAGEFREE : HEN_BEHAVIOUR_CAGED) + dvp, 0, 100),
      rationale: cageFree
        ? "Vagle/reir/sandbad innendørs (sjablong)"
        : "Begrenset atferd i bur (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: clamp(HEN_SLAUGHTER, 0, 100),
      rationale: "Avliving ved endt verpeperiode; hannkyllingdestruksjon ikke fanget (sjablong)",
    },
    {
      unit: "wq_feeding",
      value: clamp(HEN_FEEDING, 0, 100),
      rationale: "Fôring i hovedsak ivaretatt (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubricHen, subscores };
}

/**
 * Velferdsrubrikk `welfare-rubric-cattle@0.1.0` (melkeku/meieri) – forslag, ADR 0075.
 *
 * Som verpehøns har vi ikke en ren dødelighetsprosent å forankre `wq_health` på, så rubrikken
 * forankres på verifiserbare KVALITATIVE norske velferdsfakta (Animalia «Kjøttets tilstand», norsk
 * dyrevelferdsregelverk):
 *   - Løsdriftskrav: båsfjøs fases ut (full løsdrift innen 2034); nybygg er løsdrift.
 *   - Beite-/mosjonskrav: melkekyr skal ut på beite/mosjon deler av året.
 *   - Dyrevelferdsprogram for storfe (DVP): systematisk veterinæroppfølging.
 *   - Svært god norsk dyrehelse og lavt legemiddelforbruk.
 * Verdiene er konservative sjablonger (som de andre 0.1.0-rubrikkene) og kalibreres i review uten å
 * endre `welfare@1.0.0`. VIKTIG forbehold: tidlig ku-/kalv-separasjon er en kjent melkebruksvelferd-
 * bekymring som `wq_*` bare delvis fanger (trekker `wq_behaviour` ned); resten hører til etikklaget.
 */
export interface CattleWelfareRubricInput {
  /**
   * Driftsform. Default `"mixed"`: norsk melkeproduksjon er i overgang – båsfjøs fases ut innen 2034,
   * så generisk melk/meieri er en blanding av løsdrift og båsfjøs. Konservativt unngår vi å anta full
   * løsdrift for generiske varer (Codex P2).
   */
  housing?: "loose" | "mixed" | "tied";
  /** Beite-/mosjonskrav oppfylt. Default `true` (norsk regelverk). */
  grazing?: boolean;
  /** Med i dyrevelferdsprogram for storfe. Default `true`. */
  dvpEnrolled?: boolean;
}

/** Sjablonger for norsk melkeproduksjon (vedtas/kalibreres i review; ADR 0075). */
const CATTLE_LOOSE_ENVIRONMENT = 55; // ren løsdrift
const CATTLE_MIXED_ENVIRONMENT = 45; // overgangsfase: blanding av løsdrift og båsfjøs (utfasing innen 2034)
const CATTLE_TIED_ENVIRONMENT = 35; // båsfjøs (lavere bevegelsesfrihet)
const CATTLE_HEALTH = 65; // svært god norsk dyrehelse, lavt legemiddelforbruk (kvalitativt)
const CATTLE_BEHAVIOUR_GRAZING = 50; // beite deler av året; tidlig kalv-separasjon trekker ned
const CATTLE_BEHAVIOUR_NOGRAZING = 35;
const CATTLE_SLAUGHTER = 50; // transport + bedøving regulert; uttak av melkeku/kalv
const CATTLE_FEEDING = 60; // fôring i hovedsak ivaretatt
const CATTLE_DVP_BONUS = 5; // systematisk velferdsarbeid via DVP

/** Beregner de fem `wq_*`-delskårene for melkeku fra norske velferdsfakta. Ren funksjon. */
export function mapDairyCattleWelfareRubric(
  input: CattleWelfareRubricInput = {},
): FishWelfareRubricResult {
  const housing = input.housing ?? "mixed";
  const grazing = input.grazing ?? true;
  const dvpEnrolled = input.dvpEnrolled ?? true;
  const dvp = dvpEnrolled ? CATTLE_DVP_BONUS : 0;
  const environmentBase =
    housing === "loose"
      ? CATTLE_LOOSE_ENVIRONMENT
      : housing === "tied"
        ? CATTLE_TIED_ENVIRONMENT
        : CATTLE_MIXED_ENVIRONMENT;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp(environmentBase + dvp, 0, 100),
      rationale:
        housing === "loose"
          ? "Løsdrift (norsk løsdriftskrav) (sjablong)"
          : housing === "tied"
            ? "Båsfjøs: begrenset bevegelsesfrihet (sjablong)"
            : "Norsk melkeproduksjon i overgang: løsdrift + båsfjøs under utfasing innen 2034 (konservativ sjablong)",
    },
    {
      unit: "wq_health",
      value: clamp(CATTLE_HEALTH + dvp, 0, 100),
      rationale:
        "Svært god norsk dyrehelse, lavt legemiddelforbruk (kvalitativt; ingen mortalitetsanker)",
    },
    {
      unit: "wq_behaviour",
      value: clamp((grazing ? CATTLE_BEHAVIOUR_GRAZING : CATTLE_BEHAVIOUR_NOGRAZING) + dvp, 0, 100),
      rationale: grazing
        ? "Beite-/mosjonskrav deler av året; tidlig kalv-separasjon trekker ned (sjablong)"
        : "Lite mosjon; tidlig kalv-separasjon trekker ned (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: clamp(CATTLE_SLAUGHTER, 0, 100),
      rationale: "Transport/bedøving regulert; uttak av melkeku og kalv (sjablong)",
    },
    {
      unit: "wq_feeding",
      value: clamp(CATTLE_FEEDING, 0, 100),
      rationale: "Fôring i hovedsak ivaretatt (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubricCattle, subscores };
}

/**
 * Velferdsrubrikk `welfare-rubric-sheep@0.1.0` (sau/lam) – forslag, ADR 0137.
 *
 * Som verpehøns/melkeku har vi ikke en ren dødelighetsprosent å forankre `wq_health` på, så rubrikken
 * forankres på verifiserbare KVALITATIVE norske velferdsfakta (Animalia «Kjøttets tilstand», norsk
 * dyrevelferdsregelverk):
 *   - Omfattende utmarksbeite store deler av beitesesongen: sterk bevegelsesfrihet og naturlig atferd
 *     (et reelt velferdsløft som skiller småfe fra mer oppstallede arter).
 *   - Forskrift om hold av småfe: regulert vinteroppstalling.
 *   - Dyrevelferdsprogram for sau: systematisk veterinæroppfølging.
 *   - Svært god norsk småfehelse og lavt legemiddelforbruk.
 * VIKTIGE forbehold som trekker ned: rovvilttap og lammedødelighet på utmark, samt mindre individtilsyn
 * når dyra går fritt – derfor settes `wq_health` lavere enn for melkeku tross god grunnhelse.
 * Verdiene er konservative sjablonger (som de andre 0.1.0-rubrikkene) og kalibreres i review uten å
 * endre `welfare@1.0.0`. Lam deler rubrikken med voksen sau (samme driftssystem; lam er ungdyr).
 */
export interface SheepWelfareRubricInput {
  /**
   * Utmarksbeite/utstrakt beite oppfylt. Default `true` (norsk sauehold er i hovedsak utmarksbasert i
   * beitesesongen). `false` gir en mer oppstallet profil (lavere miljø/atferd).
   */
  outfieldGrazing?: boolean;
  /** Med i dyrevelferdsprogram for sau. Default `true`. */
  dvpEnrolled?: boolean;
}

/** Sjablonger for norsk sauehold (vedtas/kalibreres i review; ADR 0137). */
const SHEEP_OUTFIELD_ENVIRONMENT = 58; // omfattende utmarksbeite (mer naturlig enn løsdrift innendørs)
const SHEEP_INDOOR_ENVIRONMENT = 40; // i hovedsak oppstallet (uten utmarksbeite)
const SHEEP_HEALTH = 50; // god grunnhelse, men rovvilttap/lammedødelighet/mindre tilsyn trekker ned
const SHEEP_BEHAVIOUR_OUTFIELD = 58; // utstrakt naturlig atferd på utmark
const SHEEP_BEHAVIOUR_INDOOR = 38;
const SHEEP_SLAUGHTER = 50; // transport + bedøving regulert
const SHEEP_FEEDING = 58; // beite + tilleggsfôr om vinteren
const SHEEP_DVP_BONUS = 5; // systematisk velferdsarbeid via DVP

/** Beregner de fem `wq_*`-delskårene for sau/lam fra norske velferdsfakta. Ren funksjon. */
export function mapSheepWelfareRubric(input: SheepWelfareRubricInput = {}): FishWelfareRubricResult {
  const outfieldGrazing = input.outfieldGrazing ?? true;
  const dvpEnrolled = input.dvpEnrolled ?? true;
  const dvp = dvpEnrolled ? SHEEP_DVP_BONUS : 0;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp((outfieldGrazing ? SHEEP_OUTFIELD_ENVIRONMENT : SHEEP_INDOOR_ENVIRONMENT) + dvp, 0, 100),
      rationale: outfieldGrazing
        ? "Omfattende utmarksbeite i beitesesongen: sterk bevegelsesfrihet/naturlig miljø (sjablong)"
        : "I hovedsak oppstallet (forskrift om hold av småfe) (sjablong)",
    },
    {
      unit: "wq_health",
      value: clamp(SHEEP_HEALTH + dvp, 0, 100),
      rationale:
        "God norsk småfehelse/lavt legemiddelforbruk, men rovvilttap/lammedødelighet/mindre tilsyn på utmark trekker ned (sjablong)",
    },
    {
      unit: "wq_behaviour",
      value: clamp((outfieldGrazing ? SHEEP_BEHAVIOUR_OUTFIELD : SHEEP_BEHAVIOUR_INDOOR) + dvp, 0, 100),
      rationale: outfieldGrazing
        ? "Utstrakt naturlig atferd på utmark (beiting/flokk/bevegelse) (sjablong)"
        : "Begrenset atferd ved oppstalling (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: clamp(SHEEP_SLAUGHTER, 0, 100),
      rationale: "Transport/bedøving regulert; uttak (i hovedsak lam om høsten) (sjablong)",
    },
    {
      unit: "wq_feeding",
      value: clamp(SHEEP_FEEDING, 0, 100),
      rationale: "Beite + tilleggsfôr om vinteren (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubricSheep, subscores };
}

/**
 * Velferdsrubrikk `welfare-rubric-goat@0.1.0` (geit) – forslag, ADR 0137.
 *
 * Som de andre landdyr-rubrikkene er den kvalitativt forankret på verifiserbare norske velferdsfakta
 * (Animalia «Kjøttets tilstand», norsk dyrevelferdsregelverk):
 *   - «Friskere geiter»-prosjektet (nasjonalt saneringsprogram): sanerte CAE, paratuberkulose og
 *     byllesjuke fra de aller fleste norske melkegeitbesetninger → svært god geitehelse (et
 *     dokumentert, særnorsk velferdsløft som forankrer `wq_health` høyt).
 *   - Beite/utmarksbeite deler av året; geit er en utpreget beite-/browsing-art.
 *   - Dyrevelferdsprogram + regulert oppstalling (overgang mot løsdrift).
 * VIKTIGE forbehold som trekker ned: tidlig kje-separasjon i melkegeithold (som tidlig kalv-separasjon
 * for melkeku) og avliving av bukkekje – kjente velferds-/etikkbekymringer som `wq_*` bare delvis
 * fanger (resten hører til etikk-/forbeholdslaget, jf. hannkyllingdestruksjon). Verdiene er
 * konservative sjablonger og kalibreres i review uten å endre `welfare@1.0.0`.
 */
export interface GoatWelfareRubricInput {
  /** Beite-/utmarksbeite deler av året. Default `true` (norsk geitehold). */
  grazing?: boolean;
  /** Med i dyrevelferdsprogram for geit/småfe. Default `true`. */
  dvpEnrolled?: boolean;
}

/** Sjablonger for norsk geitehold (vedtas/kalibreres i review; ADR 0137). */
const GOAT_GRAZING_ENVIRONMENT = 48; // beite deler av året, ellers oppstallet (overgang mot løsdrift)
const GOAT_INDOOR_ENVIRONMENT = 38;
const GOAT_HEALTH = 62; // «Friskere geiter» → svært god geitehelse (kvalitativt, særnorsk)
const GOAT_BEHAVIOUR_GRAZING = 48; // beiting/browsing deler av året; tidlig kje-separasjon trekker ned
const GOAT_BEHAVIOUR_INDOOR = 35;
const GOAT_SLAUGHTER = 45; // transport/bedøving regulert; avliving av bukkekje trekker ned
const GOAT_FEEDING = 58; // beite + tilleggsfôr
const GOAT_DVP_BONUS = 5; // systematisk velferdsarbeid via DVP

/** Beregner de fem `wq_*`-delskårene for geit fra norske velferdsfakta. Ren funksjon. */
export function mapGoatWelfareRubric(input: GoatWelfareRubricInput = {}): FishWelfareRubricResult {
  const grazing = input.grazing ?? true;
  const dvpEnrolled = input.dvpEnrolled ?? true;
  const dvp = dvpEnrolled ? GOAT_DVP_BONUS : 0;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp((grazing ? GOAT_GRAZING_ENVIRONMENT : GOAT_INDOOR_ENVIRONMENT) + dvp, 0, 100),
      rationale: grazing
        ? "Beite/utmarksbeite deler av året; ellers oppstallet (overgang mot løsdrift) (sjablong)"
        : "I hovedsak oppstallet (sjablong)",
    },
    {
      unit: "wq_health",
      value: clamp(GOAT_HEALTH + dvp, 0, 100),
      rationale:
        "Svært god norsk geitehelse etter «Friskere geiter»-saneringen (CAE/paratuberkulose/byllesjuke) (kvalitativt)",
    },
    {
      unit: "wq_behaviour",
      value: clamp((grazing ? GOAT_BEHAVIOUR_GRAZING : GOAT_BEHAVIOUR_INDOOR) + dvp, 0, 100),
      rationale: grazing
        ? "Beiting/browsing deler av året; tidlig kje-separasjon i melkegeithold trekker ned (sjablong)"
        : "Begrenset atferd ved oppstalling; tidlig kje-separasjon trekker ned (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: clamp(GOAT_SLAUGHTER, 0, 100),
      rationale: "Transport/bedøving regulert; avliving av bukkekje trekker ned (sjablong)",
    },
    {
      unit: "wq_feeding",
      value: clamp(GOAT_FEEDING, 0, 100),
      rationale: "Beite + tilleggsfôr (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubricGoat, subscores };
}
