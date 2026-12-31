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
export function mapSheepWelfareRubric(
  input: SheepWelfareRubricInput = {},
): FishWelfareRubricResult {
  const outfieldGrazing = input.outfieldGrazing ?? true;
  const dvpEnrolled = input.dvpEnrolled ?? true;
  const dvp = dvpEnrolled ? SHEEP_DVP_BONUS : 0;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp(
        (outfieldGrazing ? SHEEP_OUTFIELD_ENVIRONMENT : SHEEP_INDOOR_ENVIRONMENT) + dvp,
        0,
        100,
      ),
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
      value: clamp(
        (outfieldGrazing ? SHEEP_BEHAVIOUR_OUTFIELD : SHEEP_BEHAVIOUR_INDOOR) + dvp,
        0,
        100,
      ),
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

/**
 * Velferdsrubrikk `welfare-rubric-pig@0.1.0` (gris/svin) – forslag, ADR 0141.
 *
 * Som de andre landdyr-rubrikkene er den kvalitativt forankret på verifiserbare norske velferdsfakta
 * (Animalia «Kjøttets tilstand», norsk dyrevelferdsregelverk):
 *   - Dyrevelferdsprogram for svin (forskriftsfestet 2020): systematisk veterinæroppfølging + velferds-
 *     registrering.
 *   - Forbud mot rutinemessig halekupering (et dokumentert velferdsløft mot mange EU-land).
 *   - Krav om løsdrift for purker (fiksering i hovedsak forbudt) og krav om rotemateriale/strø →
 *     mulighet for noe naturlig rote-/utforskingsatferd.
 *   - Svært god norsk svinehelse og svært lavt antibiotikaforbruk (ingen salmonella).
 * VIKTIGE forbehold som trekker ned: intensiv innendørs oppstalling uten beite/utegang (til forskjell fra
 * sau/geit), spedgristap (smågrisdødelighet før avvenning) og CO2-bedøving ved slakt. Verdiene er
 * konservative sjablonger (som de andre 0.1.0-rubrikkene) og kalibreres i review uten å endre
 * `welfare@1.0.0`.
 */
export interface PigWelfareRubricInput {
  /**
   * Utegang/friland (frilandsgris). Default `false`: norsk svinehold er i hovedsak intensivt innendørs,
   * så generisk svin antas oppstallet. `true` løfter miljø/atferd.
   */
  outdoorAccess?: boolean;
  /** Med i dyrevelferdsprogram for svin. Default `true`. */
  dvpEnrolled?: boolean;
}

/** Sjablonger for norsk svinehold (vedtas/kalibreres i review; ADR 0141). */
const PIG_INDOOR_ENVIRONMENT = 35; // intensiv innendørs, men løsdrift purke + rotemateriale-krav
const PIG_OUTDOOR_ENVIRONMENT = 50; // frilandsgris med utegang
const PIG_HEALTH = 55; // svært god svinehelse/lavt antibiotika; spedgristap trekker ned
const PIG_BEHAVIOUR_INDOOR = 35; // rotemateriale gir noe naturlig atferd; ingen utegang
const PIG_BEHAVIOUR_OUTDOOR = 50;
const PIG_SLAUGHTER = 48; // transport + bedøving regulert; CO2-bedøving en kjent bekymring
const PIG_FEEDING = 55; // fôring i hovedsak ivaretatt
const PIG_DVP_BONUS = 5; // systematisk velferdsarbeid via DVP

/** Beregner de fem `wq_*`-delskårene for gris fra norske velferdsfakta. Ren funksjon. */
export function mapPigWelfareRubric(input: PigWelfareRubricInput = {}): FishWelfareRubricResult {
  const outdoorAccess = input.outdoorAccess ?? false;
  const dvpEnrolled = input.dvpEnrolled ?? true;
  const dvp = dvpEnrolled ? PIG_DVP_BONUS : 0;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp(
        (outdoorAccess ? PIG_OUTDOOR_ENVIRONMENT : PIG_INDOOR_ENVIRONMENT) + dvp,
        0,
        100,
      ),
      rationale: outdoorAccess
        ? "Frilandsgris med utegang (sjablong)"
        : "Intensiv innendørs oppstalling; løsdrift for purker + rotemateriale-krav trekker opp (sjablong)",
    },
    {
      unit: "wq_health",
      value: clamp(PIG_HEALTH + dvp, 0, 100),
      rationale:
        "Svært god norsk svinehelse/svært lavt antibiotikaforbruk (ingen salmonella); spedgristap trekker ned (kvalitativt)",
    },
    {
      unit: "wq_behaviour",
      value: clamp((outdoorAccess ? PIG_BEHAVIOUR_OUTDOOR : PIG_BEHAVIOUR_INDOOR) + dvp, 0, 100),
      rationale: outdoorAccess
        ? "Utegang gir utstrakt naturlig atferd (rote/utforske) (sjablong)"
        : "Rotemateriale-krav gir noe naturlig atferd, men ingen utegang (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: clamp(PIG_SLAUGHTER, 0, 100),
      rationale:
        "Transport/bedøving regulert; CO2-bedøving er en kjent velferdsbekymring (sjablong)",
    },
    {
      unit: "wq_feeding",
      value: clamp(PIG_FEEDING, 0, 100),
      rationale: "Fôring i hovedsak ivaretatt (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubricPig, subscores };
}

/**
 * Velferdsrubrikk `welfare-rubric-broiler@0.1.0` (slaktekylling/broiler) – forslag, ADR 0141.
 *
 * Som de andre landdyr-rubrikkene er den kvalitativt forankret på verifiserbare norske velferdsfakta
 * (Animalia «Kjøttets tilstand», norsk dyrevelferdsregelverk):
 *   - Dyrevelferdsprogram for slaktekylling (2013, obligatorisk over 25 kg/m²): daglig dødelighets-
 *     registrering, tråputehelse-scoring (fotråte), veterinærbesøk.
 *   - Lav dødelighet (~2,6 % i 2019) – svært god på sentrale velferdsindikatorer vs. Europa/Nord-Amerika.
 *   - Lavt antibiotikaforbruk (narasin utfaset 2016).
 * VIKTIGE forbehold som trekker ned: raskt voksende hybrider (beinhelse/hjerte-kar-belastning), svært
 * korte liv (~30 dager), høy dyretetthet innendørs, store flokker, ingen utgang og gassbedøving ved slakt.
 * Verdiene er konservative sjablonger (som de andre 0.1.0-rubrikkene) og kalibreres i review uten å endre
 * `welfare@1.0.0`. Ligger lavest på atferd av landdyr-rubrikkene.
 */
export interface BroilerWelfareRubricInput {
  /**
   * Saktevoksende rase (f.eks. Hubbard). Default `false`: hoveddelen av norsk produksjon bruker fortsatt
   * raskt voksende hybrider. `true` løfter helse/atferd (dokumentert velferdsløft).
   */
  slowerGrowingBreed?: boolean;
  /** Med i dyrevelferdsprogram for slaktekylling. Default `true`. */
  dvpEnrolled?: boolean;
}

/** Sjablonger for norsk slaktekyllingproduksjon (vedtas/kalibreres i review; ADR 0141). */
const BROILER_ENVIRONMENT = 35; // høy dyretetthet innendørs; tetthetskrav knyttet til tråputehelse
const BROILER_HEALTH_STANDARD = 50; // lav dødelighet (velferdsløft), men hurtigvoksende hybrid trekker ned
const BROILER_HEALTH_SLOWER = 58; // saktevoksende rase bedrer beinhelse/dødelighet
const BROILER_BEHAVIOUR_STANDARD = 30; // store flokker + hurtigvoksende hybrider begrenser naturlig atferd
const BROILER_BEHAVIOUR_SLOWER = 42;
const BROILER_SLAUGHTER = 45; // transport + gassbedøving ved slakt
const BROILER_FEEDING = 55; // fôring i hovedsak ivaretatt
const BROILER_DVP_BONUS = 5; // systematisk velferdsarbeid via DVP

/** Beregner de fem `wq_*`-delskårene for slaktekylling fra norske velferdsfakta. Ren funksjon. */
export function mapBroilerWelfareRubric(
  input: BroilerWelfareRubricInput = {},
): FishWelfareRubricResult {
  const slowerGrowingBreed = input.slowerGrowingBreed ?? false;
  const dvpEnrolled = input.dvpEnrolled ?? true;
  const dvp = dvpEnrolled ? BROILER_DVP_BONUS : 0;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp(BROILER_ENVIRONMENT + dvp, 0, 100),
      rationale:
        "Høy dyretetthet innendørs; tetthetskrav knyttet til tråputehelse trekker opp (sjablong)",
    },
    {
      unit: "wq_health",
      value: clamp(
        (slowerGrowingBreed ? BROILER_HEALTH_SLOWER : BROILER_HEALTH_STANDARD) + dvp,
        0,
        100,
      ),
      rationale: slowerGrowingBreed
        ? "Saktevoksende rase bedrer beinhelse/dødelighet; lav norsk dødelighet (sjablong)"
        : "Lav norsk dødelighet (velferdsløft), men hurtigvoksende hybrid gir beinhelse/hjerte-kar-belastning (sjablong)",
    },
    {
      unit: "wq_behaviour",
      value: clamp(
        (slowerGrowingBreed ? BROILER_BEHAVIOUR_SLOWER : BROILER_BEHAVIOUR_STANDARD) + dvp,
        0,
        100,
      ),
      rationale: slowerGrowingBreed
        ? "Saktevoksende rase gir mer naturlig atferd; store flokker begrenser (sjablong)"
        : "Store flokker + hurtigvoksende hybrider begrenser naturlig atferd; ingen utgang (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: clamp(BROILER_SLAUGHTER, 0, 100),
      rationale: "Transport + gassbedøving ved slakt (sjablong)",
    },
    {
      unit: "wq_feeding",
      value: clamp(BROILER_FEEDING, 0, 100),
      rationale: "Fôring i hovedsak ivaretatt (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubricBroiler, subscores };
}

/**
 * Velferdsrubrikk `welfare-rubric-turkey@0.1.0` (kalkun/slaktekalkun) – forslag, ADR 0151.
 *
 * Som de andre fjørfe-/landdyr-rubrikkene er den kvalitativt forankret på verifiserbare norske
 * velferdsfakta (Animalia «Kjøttets tilstand», norsk dyrevelferdsregelverk):
 *   - Eget dyrevelferdsprogram for slaktekalkun (obligatorisk for >200 dyr siden 2017, forskrift om hold
 *     av høns og kalkun): daglig dødelighets-/tråputehelse-registrering, min. to veterinærbesøk/år.
 *   - Tråputehelse-scoring med tetthetskonsekvens (som slaktekylling) og lavt antibiotikaforbruk.
 * VIKTIGE forbehold som trekker ned: høyere dødelighet (~5 %) enn slaktekylling (~2,6–3,5 %),
 * hurtigvoksende og svært store fugler (beinhelse-belastning), høy dyretetthet innendørs, store flokker,
 * ingen utegang og gassbedøving ved slakt. Verdiene er konservative sjablonger (som de andre 0.1.0-
 * rubrikkene) og kalibreres i review uten å endre `welfare@1.0.0`. Ligger som slaktekylling, men lavere
 * på helse pga. høyere dødelighet.
 */
export interface TurkeyWelfareRubricInput {
  /** Med i dyrevelferdsprogram for slaktekalkun. Default `true` (obligatorisk >200 dyr siden 2017). */
  dvpEnrolled?: boolean;
}

/** Sjablonger for norsk slaktekalkunproduksjon (vedtas/kalibreres i review; ADR 0151). */
const TURKEY_ENVIRONMENT = 35; // høy dyretetthet innendørs; tetthetskrav knyttet til tråputehelse
const TURKEY_HEALTH = 45; // dyrevelferdsprogram + lavt antibiotika, men ~5 % dødelighet + stor hurtigvoksende fugl trekker ned
const TURKEY_BEHAVIOUR = 30; // store flokker + hurtigvoksende hybrid; miljøberikelse gir noe støvbad/utforsking; ingen utegang
const TURKEY_SLAUGHTER = 45; // transport + gassbedøving ved slakt
const TURKEY_FEEDING = 55; // fôring i hovedsak ivaretatt
const TURKEY_DVP_BONUS = 5; // systematisk velferdsarbeid via DVP

/** Beregner de fem `wq_*`-delskårene for kalkun fra norske velferdsfakta. Ren funksjon. */
export function mapTurkeyWelfareRubric(
  input: TurkeyWelfareRubricInput = {},
): FishWelfareRubricResult {
  const dvpEnrolled = input.dvpEnrolled ?? true;
  const dvp = dvpEnrolled ? TURKEY_DVP_BONUS : 0;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp(TURKEY_ENVIRONMENT + dvp, 0, 100),
      rationale:
        "Høy dyretetthet innendørs; tetthetskrav knyttet til tråputehelse trekker opp (sjablong)",
    },
    {
      unit: "wq_health",
      value: clamp(TURKEY_HEALTH + dvp, 0, 100),
      rationale:
        "Dyrevelferdsprogram + lavt antibiotikaforbruk, men høyere dødelighet (~5 %) + hurtigvoksende stor fugl (beinhelse) trekker ned (sjablong)",
    },
    {
      unit: "wq_behaviour",
      value: clamp(TURKEY_BEHAVIOUR + dvp, 0, 100),
      rationale:
        "Store flokker + hurtigvoksende hybrider begrenser naturlig atferd; miljøberikelse gir noe støvbad/utforsking; ingen utegang (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: clamp(TURKEY_SLAUGHTER, 0, 100),
      rationale: "Transport + gassbedøving ved slakt (sjablong)",
    },
    {
      unit: "wq_feeding",
      value: clamp(TURKEY_FEEDING, 0, 100),
      rationale: "Fôring i hovedsak ivaretatt (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubricTurkey, subscores };
}

/**
 * Velferdsrubrikk `welfare-rubric-duck@0.1.0` (and/andekjøtt) – forslag, ADR 0151.
 *
 * Som de andre fjørfe-/landdyr-rubrikkene er den kvalitativt forankret på verifiserbare norske
 * velferdsfakta (norsk dyrevelferdsregelverk, Animalia/fjørfe):
 *   - Generelt god norsk fjørfehelse og lavt antibiotikaforbruk.
 * VIKTIGE forbehold som trekker den bevisst LAVEST av fjørferubrikkene:
 *   - INGEN artsspesifikk forskrift og INGET dyrevelferdsprogram for and – kun den generelle
 *     dyrevelferdsloven + produksjonsdyrforskriften (ingen systematisk velferdsovervåking).
 *   - Ingen krav om vann å svømme/bade i: en vannfugl nektes en fundamental naturlig atferd.
 *   - Ingen tetthetskrav, kort liv (slakt ~7 uker) og ingen utegang.
 * Ingen DVP-bonus (det finnes ikke noe program). En valgfri badevann/utegang-bryter løfter miljø/atferd
 * der det er dokumentert. Verdiene er konservative sjablonger og kalibreres i review uten å endre
 * `welfare@1.0.0`.
 */
export interface DuckWelfareRubricInput {
  /**
   * Dokumentert tilgang til badevann/utegang. Default `false`: norsk andehold gir i hovedsak ikke
   * svømme-/badevann eller utegang. `true` løfter miljø/atferd (dokumentert velferdsløft for en vannfugl).
   */
  waterAccess?: boolean;
}

/** Sjablonger for norsk andeproduksjon (vedtas/kalibreres i review; ADR 0151). */
const DUCK_ENVIRONMENT_NOWATER = 28; // ingen tetthets-/artskrav; intensiv innendørs uten badevann
const DUCK_ENVIRONMENT_WATER = 42; // dokumentert badevann/utegang
const DUCK_HEALTH = 40; // generelt god norsk fjørfehelse/lavt antibiotika, men ingen velferdsprogram-overvåking
const DUCK_BEHAVIOUR_NOWATER = 22; // LAVEST: vannfugl uten vann å svømme/bade i; ingen utegang
const DUCK_BEHAVIOUR_WATER = 40; // badevann/utegang gir vesentlig mer naturlig atferd
const DUCK_SLAUGHTER = 45; // transport + bedøving under generelt regelverk
const DUCK_FEEDING = 52; // fôring i hovedsak ivaretatt

/** Beregner de fem `wq_*`-delskårene for and fra norske velferdsfakta. Ren funksjon. */
export function mapDuckWelfareRubric(input: DuckWelfareRubricInput = {}): FishWelfareRubricResult {
  const waterAccess = input.waterAccess ?? false;

  const subscores: FishWelfareRubricSubscore[] = [
    {
      unit: "wq_environment",
      value: clamp(waterAccess ? DUCK_ENVIRONMENT_WATER : DUCK_ENVIRONMENT_NOWATER, 0, 100),
      rationale: waterAccess
        ? "Dokumentert badevann/utegang (sjablong)"
        : "Ingen tetthets-/artsspesifikke krav; intensiv innendørs uten badevann (sjablong)",
    },
    {
      unit: "wq_health",
      value: clamp(DUCK_HEALTH, 0, 100),
      rationale:
        "Generelt god norsk fjørfehelse/lavt antibiotikaforbruk, men intet dyrevelferdsprogram/overvåking for and (sjablong)",
    },
    {
      unit: "wq_behaviour",
      value: clamp(waterAccess ? DUCK_BEHAVIOUR_WATER : DUCK_BEHAVIOUR_NOWATER, 0, 100),
      rationale: waterAccess
        ? "Badevann/utegang gir vesentlig mer naturlig atferd (svømming/bading) (sjablong)"
        : "Vannfugl uten vann å svømme/bade i (fundamental naturlig atferd nektet); ingen utegang (sjablong)",
    },
    {
      unit: "wq_slaughter",
      value: clamp(DUCK_SLAUGHTER, 0, 100),
      rationale: "Transport + bedøving under generelt regelverk (sjablong)",
    },
    {
      unit: "wq_feeding",
      value: clamp(DUCK_FEEDING, 0, 100),
      rationale: "Fôring i hovedsak ivaretatt (sjablong)",
    },
  ];

  return { formulaVersion: FORMULA_VERSIONS.welfareRubricDuck, subscores };
}

/**
 * Velferdsrubrikk `welfare-rubric-beef@0.1.0` (storfe til kjøtt), ADR 20261226-rch8.
 *
 * Melkeku-rubrikken passer ikke for kjøtt: 51,4 % av kjøttvekten kommer fra ung okse og okse (Animalia,
 * «Kjøttets tilstand 2026», s. 133), som er unntatt beitekravet. Forankret på samme rapport og Mattilsynets
 * veileder om hold av storfe. Miljø og atferd er skjønn: kildene sier hva som er tillatt for okser, ikke hvor
 * mange som lever slik. Repo-eier godkjente delskårene 26.12.2026.
 */
export interface BeefWelfareRubricInput {
  /** Med i dyrevelferdsprogram for storfe. Default `true` (98,4 % av besetningene per 31.12.2025). */
  dvpEnrolled?: boolean;
}

const BEEF_ENVIRONMENT = 40;
const BEEF_HEALTH = 55;
const BEEF_BEHAVIOUR = 40;
const BEEF_SLAUGHTER = 50;
const BEEF_FEEDING = 55;
const BEEF_DVP_BONUS = 5;

/** Beregner de fem `wq_*`-delskårene for storfe til kjøtt fra norske velferdsfakta. Ren funksjon. */
export function mapBeefWelfareRubric(input: BeefWelfareRubricInput = {}): FishWelfareRubricResult {
  const dvp = (input.dvpEnrolled ?? true) ? BEEF_DVP_BONUS : 0;
  return {
    formulaVersion: FORMULA_VERSIONS.welfareRubricBeef,
    subscores: [
      {
        unit: "wq_environment",
        value: clamp(BEEF_ENVIRONMENT + dvp, 0, 100),
        rationale:
          "Okser over seks måneder kan stå på drenerende gulv, og liggeplass er det vanligste avviket (sjablong)",
      },
      {
        unit: "wq_health",
        value: clamp(BEEF_HEALTH + dvp, 0, 100),
        rationale: "Lite smittsom sykdom, men kalvetap og kalvingsvansker trekker ned (sjablong)",
      },
      {
        unit: "wq_behaviour",
        value: clamp(BEEF_BEHAVIOUR + dvp, 0, 100),
        rationale:
          "Ukastrerte okser over seks måneder er unntatt beitekravet; kyr, kviger og kastrater er ikke (sjablong)",
      },
      {
        unit: "wq_slaughter",
        value: clamp(BEEF_SLAUGHTER, 0, 100),
        rationale: "Svært få dør under transport, og dyrene bedøves med boltpistol (sjablong)",
      },
      {
        unit: "wq_feeding",
        value: clamp(BEEF_FEEDING, 0, 100),
        rationale:
          "Trenger mye grovfôr; vi har ingen kilde om fôringen av okser, derfor lavere enn melkeku (sjablong)",
      },
    ],
  };
}

/**
 * Velferdsrubrikk `welfare-rubric-wild-fish@0.1.0` (villfanget fisk), #1013.
 *
 * Fisken lever fritt til den fanges, men fangsten gir trengsel, utmattelse og skader, og fisken blir sjelden
 * bedøvet. Kildene har ingen tall for sykdom, sult eller dødelighet i havet, så fôring og helse er skjønn og
 * et bevisst unntak fra at manglende fisketall settes til 20. Gjelder ikke skalldyr, bløtdyr eller oppdrett.
 * Rubrikken har ingen valg: oppskriftene sier ikke hvordan fisken er fanget.
 */
export function mapWildFishWelfareRubric(): FishWelfareRubricResult {
  return {
    formulaVersion: FORMULA_VERSIONS.welfareRubricWildFish,
    subscores: [
      {
        unit: "wq_environment",
        value: 60,
        rationale: "Lever fritt i sitt naturlige miljø til den fanges (sjablong)",
      },
      {
        unit: "wq_health",
        value: 45,
        rationale:
          "Fangsten gir skader og utmattelse; ingen tall for sykdom og dødelighet i havet (sjablong)",
      },
      {
        unit: "wq_behaviour",
        value: 65,
        rationale: "Kan følge naturlig atferd til den fanges (sjablong)",
      },
      {
        unit: "wq_slaughter",
        value: 15,
        rationale: "Sjelden bedøvet; kan dø av kvelning, kulde eller bløgging (sjablong)",
      },
      {
        unit: "wq_feeding",
        value: 50,
        rationale: "Finner maten selv; ingen kilde om sult i havet (sjablong)",
      },
    ],
  };
}
