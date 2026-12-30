import { SCORE_DIMENSION_LABELS_NB } from "@etisk-mat/domain";
import type { Score, ScoreDimension } from "@etisk-mat/domain";

/* Etisk Mat — ærlig skår-logikk (band/confidence). Tro port av design/app/components.jsx,
   men konsumerer domenets `Score` direkte. Tall skal ikke virke mer presise enn de er. */

export type ScoreBand = "high" | "mid" | "low" | "prelim" | "missing";
export type ScoreKind = "scored" | "preliminary" | "unscored";

export interface ScoreState {
  kind: ScoreKind;
  band: ScoreBand;
  bandLabel: string;
  value?: number;
}

/**
 * Dimensjonene som vises på oppskriftssiden og oppskriftskortene (pris vises som faktatall, ikke skår).
 * Etikk står sist fordi den er en samlet vurdering bygd på de øvrige (helse, miljø, dyrevelferd) –
 * da leses delskårene først og helheten til slutt.
 */
export const DETAIL_DIMENSIONS: ScoreDimension[] = ["health", "environment", "welfare", "ethics"];

export function dimLabel(dimension: ScoreDimension): string {
  return SCORE_DIMENSION_LABELS_NB[dimension] ?? dimension;
}

/**
 * Naturlig-språk-forklaring per dimensjon, beregnet på vanlige brukere (ikke fagfolk).
 * `what` = hva vurderingen handler om; `how` = hvordan vi kommer fram til den, konseptuelt og uten
 * formler. Brukes i «Hvorfor denne vurderingen?» slik at både den enkle og den tekniske teksten er
 * forståelig.
 */
export interface DimensionExplainer {
  what: string;
  how: string;
}
export const DIMENSION_EXPLAINERS: Record<ScoreDimension, DimensionExplainer> = {
  health: {
    what: "hvor sunn maten er ut fra næringssammensetningen.",
    how: "Vi ser på næringsstoffer som teller positivt (fiber, protein og vitaminer/mineraler per energi) og noen som bør holdes nede (salt, mettet fett, tilsatt sukker og høy energitetthet), og ser også på balansen i maten (som hvor mye av karbohydratene som er fiber kontra sukker). Dette er en heuristisk vurdering av næringsinnholdet – ikke en medisinsk fasit – og jo mer vi vet om maten, jo sikrere blir den.",
  },
  environment: {
    what: "hvor stor belastning maten er for miljøet.",
    how: "Vi summerer miljøbelastningen for hver ingrediens – blant annet klimagassutslipp og hvor mye areal som trengs – og vekter dem etter hvor mye av hver ingrediens som er i retten. Mangler vi tall for noe, sier vi tydelig fra.",
  },
  welfare: {
    what: "hvor godt dyrene bak maten har hatt det.",
    how: "En helt plantebasert rett får full skår. Animalske ingredienser trekker ned etter hvor stor del av måltidets kalorier de utgjør og hvor god velferden i produksjonen har vært (helse, levemiljø, fôr, håndtering og slakt). Ved dårlig dokumentasjon er vi bevisst forsiktige og lar tvilen komme dyret til gode; mangler vi velferdsdata helt for en animalsk ingrediens, viser vi «ikke vurdert».",
  },
  ethics: {
    what: "en samlet etisk vurdering av helse, miljø og dyrevelferd.",
    how: "Vi setter sammen de tre vurderingene slik at én svært dårlig side trekker helheten tydelig ned – du kan ikke veie opp for alvorlig dårlig dyrevelferd med god helse. Alvorlige funn gir et eget varsel.",
  },
  price: {
    what: "omtrent hva retten koster.",
    how: "Vi summerer anslått pris for ingrediensene og deler på antall porsjoner.",
  },
};

// ── Muntlig beskrivelse av en delskår ────────────────────────────────────────
// 0–20 → 0, 20–40 → 1, 40–60 → 2, 60–80 → 3, 80–100 → 4.
function scoreBucket(value: number): number {
  return Math.min(4, Math.max(0, Math.floor(value / 20)));
}

// Mengde-/nivå-ord etter delskårens verdi. «GOOD»: høy verdi = mye av noe bra. «BAD»: høy verdi =
// lite av noe uheldig (snudd). «BURDEN»: høy verdi = liten belastning (snudd). «WELFARE»/«LEVEL»: nivå.
const AMOUNT_GOOD = ["et lavt", "et ganske lavt", "et middels høyt", "et ganske høyt", "et høyt"];
const AMOUNT_BAD = ["et høyt", "et ganske høyt", "et middels høyt", "et ganske lavt", "et lavt"];
const BURDEN = ["stor", "ganske stor", "middels", "ganske liten", "liten"];
const WELFARE_LEVEL = ["dårlig", "ganske dårlig", "middels", "ganske bra", "bra"];
const LEVEL = ["lav", "ganske lav", "middels", "ganske god", "god"];
// Matgruppe-samsvar med kostrådene etter delskårens verdi (health@1.3.0): lav = matvaregruppe som
// begrenses; midt = nøytral; høy = matvaregruppe som anbefales.
const KOSTRAD_GROUP = [
  "en matvaregruppe kostrådene tydelig anbefaler å begrense (som bearbeidet eller rødt kjøtt)",
  "en matvaregruppe kostrådene anbefaler å begrense",
  "verken særlig fremhevet eller frarådet i kostrådene",
  "en matvaregruppe kostrådene anbefaler mer av",
  "en matvaregruppe kostrådene tydelig anbefaler mer av (som grønnsaker, belgvekster, fullkorn eller fisk)",
];

/** Enklere, forståelige navn på miljø-delskårene (de interne er lange/tekniske). */
const ENV_FRIENDLY: Record<string, string> = {
  Klimagassutslipp: "Klimagassutslipp",
  Arealbeslag: "Arealbruk",
  Vannbruk: "Vannbruk",
  "Biodiversitet og avskoging": "Naturmangfold og avskoging",
  "Eutrofiering og forsuring": "Forurensning av vann og jord",
  "Pesticid- og økotoksisk belastning": "Sprøytemidler og giftstoffer",
};

/**
 * Muntlig, lettfattelig beskrivelse av én delskår ut fra verdien (0–100). Brukes i
 * «Hvorfor denne vurderingen?» og på ingrediens-detaljsiden, så forklaringene er like.
 */
export function describeScoreFactor(
  dimension: ScoreDimension,
  factor: Score["explanation"]["factors"][number],
  subjectKind: "recipe" | "ingredient" = "recipe",
): string {
  const subjectWord = subjectKind === "ingredient" ? "Ingrediensen" : "Retten";
  const b = scoreBucket(factor.value ?? 0);
  if (dimension === "health") {
    // Uheldig belastning: health@1.1.0 «Uheldig belastning», health@1.2.0 «Uheldig næringsbelastning».
    if (factor.label === "Uheldig belastning" || factor.label === "Uheldig næringsbelastning") {
      return `${subjectWord} har ${AMOUNT_BAD[b]} innhold av stoffer vi bør få i oss mindre av (som salt, mettet fett, tilsatt sukker og mye energi på lite mat).`;
    }
    // Gunstig næringstetthet: health@1.1.0 «Næringstetthet», health@1.2.0 «Gunstig næringstetthet».
    if (factor.label === "Næringstetthet" || factor.label === "Gunstig næringstetthet") {
      return `${subjectWord} har ${AMOUNT_GOOD[b]} innhold av næringsstoffer som er bra for oss (som fiber, protein og vitaminer/mineraler i forhold til energien).`;
    }
    // Makroprofil/forholdstall (health@1.2.0): balansen mellom fiber, sukker og fett.
    if (factor.label === "Makroprofil/forholdstall") {
      return `Balansen i maten (som hvor mye av karbohydratene som er fiber kontra sukker, og hvor mye av fettet som er mettet) er ${LEVEL[b]}.`;
    }
    // Kostråd-samsvar (matgruppe) (health@1.3.0): hvilken matvaregruppe maten tilhører, etter
    // Helsedirektoratets kostråd (mer grønt/belgvekster/fullkorn/fisk; mindre rødt/bearbeidet kjøtt).
    if (factor.label === "Kostråd-samsvar (matgruppe)") {
      return `Etter Helsedirektoratets kostråd er dette ${KOSTRAD_GROUP[b]}.`;
    }
    return `${factor.label}: ${LEVEL[b]}.`;
  }
  if (dimension === "environment") {
    return `${ENV_FRIENDLY[factor.label] ?? factor.label}: ${BURDEN[b]} belastning.`;
  }
  if (dimension === "welfare") {
    // På rett-nivå er faktorene «Plantebaserte ingredienser» + de enkelte animalske ingrediensene
    // (kalorivektet, ADR 0175); på ingrediensnivå er de Welfare Quality-delskårene.
    if (factor.label === "Plantebaserte ingredienser") {
      return "Plantebaserte ingredienser gir ingen direkte dyrevelferdsbelastning.";
    }
    return `${factor.label}: dyra ser ut til å ha hatt det ${WELFARE_LEVEL[b]}.`;
  }
  if (dimension === "ethics") {
    return `${factor.label.replace(" (rett)", "")}: ${LEVEL[b]}.`;
  }
  return `${factor.label}: ${LEVEL[b]}.`;
}

/** Nivåene fra lavest til høyest: hvor de begynner og hva de heter. Kilden for både regelen og forklaringen av den. */
export const SCORE_BANDS = [
  { from: 0, band: "low", label: "Lav" },
  { from: 40, band: "mid", label: "Middels" },
  { from: 65, band: "high", label: "God" },
] as const satisfies readonly { from: number; band: ScoreBand; label: string }[];

export function scoreState(score: Pick<Score, "value" | "confidence"> | undefined): ScoreState {
  if (!score || score.value == null) {
    return { kind: "unscored", band: "missing", bandLabel: "Ikke vurdert" };
  }
  const { value, confidence } = score;
  if (confidence < 0.2) {
    return { kind: "preliminary", band: "prelim", bandLabel: "Foreløpig", value };
  }
  const { band, label } = SCORE_BANDS.filter(({ from }) => value >= from).at(-1) ?? SCORE_BANDS[0];
  return { kind: "scored", band, bandLabel: label, value };
}

/**
 * Skårtallet slik det vises («~72»): avrundet til helt tall. Felles for visning og sortering, så to
 * skårer som vises likt også rangeres likt. `null` når skåren mangler.
 */
export function displayedScoreValue(state: ScoreState): number | null {
  return state.value != null ? Math.round(state.value) : null;
}

export interface ConfInfo {
  level: 0 | 1 | 2 | 3;
  label: string;
}

/** Hvor godt grunnlaget er. «Svakt grunnlag» og ikke «lav sikkerhet», som kan leses som en egenskap ved maten. */
export function confInfo(confidence: number | null | undefined): ConfInfo {
  if (confidence == null || confidence <= 0) return { level: 0, label: "Mangler datagrunnlag" };
  if (confidence < 0.2) return { level: 0, label: "Svært svakt grunnlag" };
  if (confidence < 0.5) return { level: 1, label: "Svakt grunnlag" };
  if (confidence < 0.8) return { level: 2, label: "Moderat grunnlag" };
  return { level: 3, label: "Sterkt grunnlag" };
}

/* ── Trinnløs fargeskala ──────────────────────────────────────────────────────
   Fra leire ved 0, via sand ved 50, til sjøblå ved 100. Rødt og blått kan skilles også ved
   rødgrønn fargeblindhet. Fargen brukes bare i grafikk; tall og ord har vanlig tekstfarge. */

const SCALE_STOPS = ["#b9583b", "#c0a566", "#2f6c8c"] as const;
/** Foreløpige skårer får ingen skårfarge. Da ville fargen lovet mer enn vi vet. */
export const PRELIMINARY_COLOR = "#8f8773";

const toRgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Lineær blanding av to hex-farger; `share` i [0, 1]. */
function mixHex(from: string, to: string, share: number): string {
  const end = toRgb(to);
  return `#${toRgb(from)
    .map((channel, index) => Math.round(channel + (end[index]! - channel) * share))
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

/** Trinnløs farge for en skårverdi i [0, 100]. */
export function scaleColor(value: number): string {
  const v = Math.max(0, Math.min(100, value));
  const [low, middle, high] = SCALE_STOPS;
  return v < 50 ? mixHex(low, middle, v / 50) : mixHex(middle, high, (v - 50) / 50);
}

/* ── Det som leses ut av en skår før den tegnes ─────────────────────────────── */

export interface ScoreReading {
  label: string;
  state: ScoreState;
  /** Tallet slik det vises. Grafikken bruker det samme, så tall og grafikk aldri er uenige. */
  value: number | null;
  /** Grafikkfargen, eller `null` når skåren mangler. */
  color: string | null;
  basis: ConfInfo;
  /** Svakt grunnlag. Vises med «~» foran tallet. */
  weak: boolean;
  /** Hele skåren med ord, til skjermlesere. */
  spoken: string;
}

export function readScore(
  score: Pick<Score, "value" | "confidence"> | undefined,
  label: string,
): ScoreReading {
  const state = scoreState(score);
  const value = displayedScoreValue(state);
  const basis = confInfo(score?.confidence);
  return {
    label,
    state,
    value,
    color: value === null ? null : state.kind === "scored" ? scaleColor(value) : PRELIMINARY_COLOR,
    basis,
    weak: value !== null && basis.level < 2,
    spoken:
      value === null
        ? `${label}: ikke vurdert`
        : `${label}: ${state.bandLabel.toLowerCase()}, omtrent ${value} av 100. ${basis.label}.`,
  };
}

/* ── Delene en skår er bygget av ────────────────────────────────────────────── */

export type ScoreFactor = Score["explanation"]["factors"][number];

/**
 * Verdien delen teller med i skåren. For dyrevelferd i en rett leses den ut av bidraget (kaloriandel × √(verdi/100)),
 * for `value` kan være utelatt (lånt) eller bare gjelde den animalske delen av varen.
 */
function countedValue(
  dimension: ScoreDimension,
  { value, weight, contribution }: ScoreFactor,
): number {
  if (dimension === "welfare" && weight) return 100 * (contribution / weight) ** 2;
  return value ?? 100;
}

/** Hvor mye en del trekker ned, etter formelen til skåren. Brukes bare til rekkefølgen, aldri som tall. */
function pull(dimension: ScoreDimension, factor: ScoreFactor): number {
  const { weight = 1 } = factor;
  const value = countedValue(dimension, factor);
  if (dimension === "ethics") return weight * -Math.log(Math.max(value, 0.1) / 100);
  if (dimension === "welfare") return weight * (1 - Math.sqrt(value / 100));
  return weight * (100 - value);
}

/** Mangler delen data, så den ikke er med i skåren? En lånt verdi er med. */
export const isFactorMissing = ({ value, borrowed }: ScoreFactor) => value == null && !borrowed;

/** Delene som er med, med det som trekker mest ned først. `heaviest` er den første når den skiller seg tydelig ut. */
export function rankFactors(dimension: ScoreDimension, factors: readonly ScoreFactor[]) {
  const ranked = factors
    .filter((factor) => !isFactorMissing(factor))
    .map((factor) => ({ factor, pull: pull(dimension, factor) }))
    .sort((a, b) => b.pull - a.pull);
  const [first, second] = ranked;
  return {
    ranked: ranked.map(({ factor }) => factor),
    heaviest:
      first &&
      second &&
      countedValue(dimension, first.factor) < 80 &&
      first.pull > second.pull * 1.15
        ? first.factor
        : null,
  };
}

/**
 * Hvor stor andel av skåren en del faktisk står for. Mangler en del av helsen eller miljøet, fordeles
 * vekten på delene som er igjen. For dyrevelferd er vekten andelen av kaloriene, og den endres ikke.
 */
export function shareOf(
  dimension: ScoreDimension,
  factor: ScoreFactor,
  factors: readonly ScoreFactor[],
): number | null {
  if (factor.weight == null) return null;
  if (dimension !== "health" && dimension !== "environment") return factor.weight;
  const available = factors.reduce(
    (sum, { value, weight }) => (value == null ? sum : sum + (weight ?? 0)),
    0,
  );
  return available > 0 ? factor.weight / available : null;
}
