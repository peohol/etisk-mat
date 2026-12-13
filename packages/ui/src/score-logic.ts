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
 * Dimensjonene som vises i full skårliste på detaljsiden (pris vises som faktatall, ikke skår).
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

export function scoreState(score: Score | undefined): ScoreState {
  if (!score || score.value == null) {
    return { kind: "unscored", band: "missing", bandLabel: "Ikke vurdert" };
  }
  if (score.confidence < 0.2) {
    return { kind: "preliminary", band: "prelim", bandLabel: "Foreløpig", value: score.value };
  }
  if (score.value >= 65)
    return { kind: "scored", band: "high", bandLabel: "God", value: score.value };
  if (score.value >= 40)
    return { kind: "scored", band: "mid", bandLabel: "Middels", value: score.value };
  return { kind: "scored", band: "low", bandLabel: "Lav", value: score.value };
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

export function confInfo(confidence: number | null | undefined): ConfInfo {
  if (confidence == null || confidence <= 0) return { level: 0, label: "Ingen vurdering" };
  if (confidence < 0.2) return { level: 0, label: "Svært usikker" };
  if (confidence < 0.5) return { level: 1, label: "Lav sikkerhet" };
  if (confidence < 0.8) return { level: 2, label: "Moderat sikkerhet" };
  return { level: 3, label: "Sterk sikkerhet" };
}

export interface BandColor {
  soft: string;
  ink: string;
  solid: string;
}

/** Dempede bånd-farger (leire-rød → oker → salvie). Bevisst avdempet, ikke skarpe signalfarger. */
export const BAND_COLORS: Record<ScoreBand, BandColor> = {
  high: { soft: "#DEE8DA", ink: "#4C6F54", solid: "#7BA07F" },
  mid: { soft: "#F1E7CC", ink: "#8A6A26", solid: "#D2AC5A" },
  low: { soft: "#EFD9CD", ink: "#9B5236", solid: "#C26B4D" },
  prelim: { soft: "#EAE4D8", ink: "#857B68", solid: "#B6AC97" },
  missing: { soft: "transparent", ink: "var(--em-ink-3)", solid: "var(--em-line-strong)" },
};

export function bandColor(state: ScoreState): BandColor {
  return BAND_COLORS[state.band] ?? BAND_COLORS.missing;
}

/** WCAG relativ luminans for en hex-farge, i [0, 1]. */
function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Velg symbol-/tekstfarge (svart eller hvit) med best kontrast mot en fylt bakgrunnsfarge.
 * Sammenligner WCAG-kontrasten mot svart og hvit og returnerer vinneren. For de dempede,
 * middels lyse skala-fargene (leire-rød → oker → salvie) vinner svart gjennomgående.
 */
export function readableInk(bgHex: string): "#000000" | "#ffffff" {
  const l = relativeLuminance(bgHex);
  const contrastWithBlack = (l + 0.05) / 0.05;
  const contrastWithWhite = 1.05 / (l + 0.05);
  return contrastWithBlack >= contrastWithWhite ? "#000000" : "#ffffff";
}

/* ── Trinnløs fargeskala ──────────────────────────────────────────────────────
   Fargekodingen skal ikke vise tre diskrete trinn, men gli trinnløst: rød ved skår 0,
   gradvis over til gul ved 50 og videre til grønn ved 100. Ankerfargene gjenbruker de
   dempede båndfargene over, slik at paletten beholdes – men verdiene mellom dem
   interpoleres jevnt. */

/** Ankerstopp på skalaen: skårverdi → farge. */
const SCALE_STOPS: readonly { at: number; color: BandColor }[] = [
  { at: 0, color: BAND_COLORS.low },
  { at: 50, color: BAND_COLORS.mid },
  { at: 100, color: BAND_COLORS.high },
];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function rgbToHex(rgb: readonly [number, number, number]): string {
  return (
    "#" +
    rgb
      .map((channel) =>
        Math.round(Math.max(0, Math.min(255, channel)))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** Lineær blanding av to hex-farger; `t` i [0, 1]. */
function mixHex(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex([
    ca[0] + (cb[0] - ca[0]) * t,
    ca[1] + (cb[1] - ca[1]) * t,
    ca[2] + (cb[2] - ca[2]) * t,
  ]);
}

/** Trinnløs farge (soft/ink/solid) for en skårverdi i [0, 100]: rød → gul → grønn. */
export function scaleColor(value: number): BandColor {
  const v = Math.max(0, Math.min(100, value));
  let lower = SCALE_STOPS[0]!;
  let upper = SCALE_STOPS[SCALE_STOPS.length - 1]!;
  for (let i = 0; i < SCALE_STOPS.length - 1; i++) {
    const a = SCALE_STOPS[i]!;
    const b = SCALE_STOPS[i + 1]!;
    // Strikt øvre grense: en eksakt grenseverdi (f.eks. 50) hører til det øvre segmentet.
    // v = 100 faller gjennom til standardverdiene (første→siste, t = 1) og treffer siste anker.
    if (v >= a.at && v < b.at) {
      lower = a;
      upper = b;
      break;
    }
  }
  const span = upper.at - lower.at;
  const t = span === 0 ? 0 : (v - lower.at) / span;
  return {
    soft: mixHex(lower.color.soft, upper.color.soft, t),
    ink: mixHex(lower.color.ink, upper.color.ink, t),
    solid: mixHex(lower.color.solid, upper.color.solid, t),
  };
}

/**
 * Farge for en skår-tilstand. Skårede verdier får en trinnløs gradientfarge etter verdien;
 * foreløpige og uvurderte tilstander beholder sine dempede båndfarger (de signaliserer
 * usikkerhet/manglende data, ikke et nivå på skalaen).
 */
export function scoreColor(state: ScoreState): BandColor {
  if (state.kind === "scored" && state.value != null) {
    return scaleColor(state.value);
  }
  return bandColor(state);
}

/** CSS-gradient for hele skalaen (rød → gul → grønn), brukt på analoge stolper og fargenøkkelen. */
export const SCALE_GRADIENT_CSS = `linear-gradient(to right, ${BAND_COLORS.low.solid} 0%, ${BAND_COLORS.mid.solid} 50%, ${BAND_COLORS.high.solid} 100%)`;

export interface BarFillStyle {
  background?: string;
  backgroundImage?: string;
  backgroundSize?: string;
  backgroundPosition?: string;
}

/**
 * Bakgrunns-stil for den fylte delen av en analog skår-stolpe. Skårede verdier får hele
 * skalagradienten lagt langs HELE sporet, men klippet til verdiens bredde – slik at stolpens
 * høyre kant treffer akkurat fargen som hører til verdien (rødt nederst, grønt øverst).
 * Foreløpige verdier beholder den dempede gråtonen.
 */
export function barFillStyle(state: ScoreState): BarFillStyle {
  if (state.kind === "scored" && state.value != null) {
    const pct = Math.max(6, Math.min(100, state.value));
    // Gradienten skaleres slik at den dekker hele sporet; bare den fylte delen vises.
    return {
      backgroundImage: SCALE_GRADIENT_CSS,
      backgroundSize: `${(10000 / pct).toFixed(2)}% 100%`,
      backgroundPosition: "left center",
    };
  }
  return { background: bandColor(state).solid };
}
