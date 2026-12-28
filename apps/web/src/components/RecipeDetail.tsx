"use client";

import { Fragment, useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import type { RecipeStep, ScoreDimension } from "@etisk-mat/domain";
import {
  hasEstimatedQuantityNote,
  quantityText,
  recipeCategoryGroups,
  STEP_PHASES,
  stepKindPhaseTitle,
} from "@etisk-mat/domain";
import {
  DEFAULT_REFERENCE_CATEGORY,
  formatReferencePercent,
  percentOfReferenceIntake,
} from "@etisk-mat/scoring";
import {
  BandLegend,
  Chip,
  CompactScores,
  DETAIL_DIMENSIONS,
  EmptyInline,
  ExplanationPanel,
  Icon,
  NutritionPanel,
  RatingStars,
  ScoreRow,
  scoreState,
  SourceTag,
} from "@etisk-mat/ui";
import type { ExplanationSubject, IconName, NutritionRow, SourceLike } from "@etisk-mat/ui";
import { AllergenInfo } from "@/components/AllergenInfo";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import { EquipmentGroups } from "@/components/EquipmentGroups";
import { PlanDishButton, type PlannedDays } from "@/components/calendar/PlanDishButton";
import { FavoriteButton } from "@/components/FavoriteButton";
import { measureHeight, Notes } from "@/components/layout-hooks";
import type { RecipeCardChip } from "@/components/RecipeCard";
import { RecipeUserRatings, type RecipeUserRatingsProps } from "@/components/RecipeUserRatings";
import { energyScaleFactor } from "@/lib/energy-scaling";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { ServerPreferences } from "@/lib/preferences/types";
import {
  estimatedPriceText,
  formatNok,
  roundPriceDisplay,
  unadjustedPriceText,
  uncorrectedPriceText,
} from "@/lib/format-price";
import { fmtDate } from "@/lib/format-date";
import { fmtQty, formatEnvironmentValue } from "@/lib/format-quantity";
import { portionWord, servingsLabel, servingsNote } from "@/lib/format-servings";
import { groupIngredientsBySection } from "@/lib/ingredient-sections";
import { correctedPerServing, roundingRatio } from "@/lib/rounded-portion";
import type { NutritionAmountRow, RecipeView } from "@/lib/recipe-data";
import type { EntityImageView } from "@/lib/image-format";
import { HeroImageOverlay } from "@/components/entity-image/HeroImageOverlay";
import {
  RecipeAdminBar,
  RecipeAdminEditorHost,
  RecipeAdminFooter,
} from "@/components/recipe-admin/RecipeAdminTools";
import type { RecipeAdminData } from "@/components/recipe-admin/types";
import {
  buildLineUnitCycle,
  lineComplementaryAside,
  lineUnitKey,
  nextLineUnit,
  selectedLineOption,
} from "@/lib/recipe-line-units";
import { recipeEquipmentGroups } from "@/lib/step-containers";
import { commaList, ingredientNameList, lowerFirst } from "@/lib/text";

/* Oppskriftsdetalj med porsjonsskalering, enhetsbytte og «Hvorfor?»-forklaring.
   Tro port av design/app/desktop2.jsx (DRecipeDetail) + screens2.jsx, koblet til ekte data. */

/** Kildemerke for Helsedirektoratets referanseverdier – grunnlaget for «% av anbefalt daglig inntak».
 *  Lenker til kildekortet på /kilder via id-en. */
const HELSEDIR_REFERANSEVERDIER_TAG: SourceLike = {
  id: "src-helsedir-referanseverdier",
  title: "Helsedirektoratet",
  approvalStatus: "approved",
};

/** Formaterer en (skalert) næringsmengde til visningstekst: 2 gjeldende siffer + norsk desimalkomma
 *  (samme avrunding som ingredienslisten bruker, `fmtQty`). F.eks. 4,2 / 35 / 1100. */
function fmtNutritionValue(unit: NutritionAmountRow["unit"], amount: number): string {
  const number = fmtQty(amount);
  if (unit === "kcal") return `${number} kcal`;
  // Mikronæring oppgis i mg/µg; makroer i gram. Avrundingen er den samme for alle.
  if (unit === "mg") return `${number} mg`;
  if (unit === "µg") return `${number} µg`;
  return `${number} g`;
}

function StepList({ steps }: { steps: string[] }) {
  return (
    <div>
      {steps.map((step, index) => (
        <div className="em-step" key={index}>
          <span className="em-step__n em-mono">{index + 1}</span>
          <span className="em-step__t">{step}</span>
        </div>
      ))}
    </div>
  );
}

/** Formaterer et stegs timer-varighet til kort, omtrentlig norsk tekst («35 min», «1 t 30 min»). */
function formatStepDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} sek`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder === 0 ? `${hours} t` : `${hours} t ${remainder} min`;
}

/**
 * Strukturert steg-visning (ADR 0026/0104): grupperer stegene i Forberedelser/Tilbereding/Servering
 * etter `kind`, og viser hvilket UTSTYR hvert steg bruker (problem 2 & 3). «Finn fram»-stegene
 * (gather_ingredients/gather_equipment) utelates – de dekkes av Ingredienser-/Utstyr-seksjonene.
 */
const PHASE_ICONS: Partial<Record<string, IconName>> = {
  Forberedelser: "knife",
  Tilbereding: "pot",
  Servering: "bowl",
};

function StructuredStepList({ steps }: { steps: RecipeStep[] }) {
  const ordered = [...steps].sort((a, b) => a.order - b.order);
  return (
    <>
      {STEP_PHASES.map((phase) => {
        const phaseSteps = ordered.filter((step) => stepKindPhaseTitle(step.kind) === phase.title);
        if (phaseSteps.length === 0) return null;
        return (
          <Section key={phase.title} title={phase.title} icon={PHASE_ICONS[phase.title] ?? "pot"}>
            <div>
              {phaseSteps.map((step, index) => (
                <div className="em-step" key={step.id}>
                  <span className="em-step__n em-mono">{index + 1}</span>
                  <span className="em-step__t">
                    {step.text}
                    {step.equipment.length > 0 ? (
                      <span
                        className="em-faint lx-step__aside"
                        style={{ display: "block", marginTop: 4, fontSize: 12 }}
                      >
                        Utstyr: {step.equipment.map(lowerFirst).join(", ")}
                      </span>
                    ) : null}
                    {step.timer ? (
                      <span
                        className="em-faint lx-step__aside"
                        style={{ display: "block", marginTop: 4, fontSize: 12 }}
                      >
                        Tid: ca. {formatStepDuration(step.timer.durationSeconds)}
                      </span>
                    ) : null}
                    {step.sensoryCue ? (
                      <span
                        style={{
                          display: "block",
                          marginTop: 4,
                          fontSize: 12.5,
                          fontStyle: "italic",
                          color: "var(--em-ink-2)",
                        }}
                      >
                        Tegn på at det er klart: {step.sensoryCue}
                      </span>
                    ) : null}
                  </span>
                </div>
              ))}
            </div>
          </Section>
        );
      })}
    </>
  );
}

function Section({
  title,
  icon,
  id,
  right,
  children,
}: {
  title: string;
  /** Vises bare i layouter med ikon i seksjonsoverskriftene. */
  icon: IconName;
  id?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="em-card em-card--pad emd-section lx-section" id={id}>
      <div className="em-sechead lx-sechead">
        <Icon name={icon} size={24} className="lx-only lx-sechead__icon" />
        <h2 className="em-display" style={{ fontSize: 19 }}>
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/** Formaterer et ISO-tidsstempel som dd.mm.åååå (norsk). UTC for deterministisk SSR/bygg. */
function formatUpdatedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${date.getUTCFullYear()}`;
}

/**
 * Liten forklaring for en ingredienslinje som egentlig er en UNDEROPPSKRIFT (ADR 0120): viser at
 * retten inneholder underoppskriften og hvilke råvarer den flater ut til (skåringen bygger på dem,
 * massevektet – prinsipp 8). Rendres bare når `subRecipe` finnes (no-op for vanlige linjer).
 */
function SubRecipeNote({
  subRecipe,
}: {
  subRecipe: NonNullable<RecipeView["ingredients"][number]["subRecipe"]>;
}) {
  const components =
    subRecipe.components.length > 0
      ? `: ${subRecipe.components.map((component) => lowerFirst(component.name)).join(", ")}`
      : "";
  return (
    <span className="em-faint" style={{ fontSize: 11 }}>
      {" "}
      · underoppskrift «{lowerFirst(subRecipe.title)}»{components}
    </span>
  );
}

/**
 * Liten visning av linjenivå-substitusjoner (ADR 0124): konkrete erstatnings-alternativer for nettopp
 * denne ingredienslinjen, med oppslåtte navn + valgfri kontekst. Rendres som en egen linje under
 * ingrediensen (no-op når linjen ikke har substitusjoner). Eksempeldata merkes tydelig.
 */
function SubstitutionNote({
  substitutions,
}: {
  substitutions: NonNullable<RecipeView["ingredients"][number]["substitutions"]>;
}) {
  const alternatives = substitutions.alternatives.map((alt, index) => {
    const ratio = alt.ratio !== undefined ? ` (${Math.round(alt.ratio * 100)} %)` : "";
    const note = alt.note ? ` – ${alt.note}` : "";
    return (
      <span key={`${alt.ingredientId}-${index}`}>
        {index > 0 ? ", " : ""}
        {lowerFirst(alt.name)}
        {ratio}
        {note}
      </span>
    );
  });
  return (
    <span className="em-faint" style={{ display: "block", fontSize: 11.5, marginTop: 2 }}>
      <Icon name="swap" size={10} style={{ marginRight: 3, verticalAlign: "-1px" }} />
      kan byttes med: {alternatives}
      {substitutions.rationale ? ` · ${lowerFirst(substitutions.rationale)}` : ""}
      {substitutions.isExampleData ? " (eksempel)" : ""}
    </span>
  );
}

/**
 * Anvendt GLOBAL bytte-preferanse (ADR 0045/0146): brukerens eget «bytt alltid X → Y»-valg. Vises som
 * en egen linje under ingrediensen, tydelig merket som DIN preferanse – bevisst ADSKILT fra de
 * kildebelagte linjesubstitusjonene over (ingen kilde-/eksempelmerke, egen tone). No-op uten et bytte.
 */
function GlobalSubstitutionNote({
  globalSubstitution,
}: {
  globalSubstitution: NonNullable<RecipeView["ingredients"][number]["globalSubstitution"]>;
}) {
  return (
    <span
      className="em-faint"
      style={{ display: "block", fontSize: 11.5, marginTop: 2, color: "var(--em-data-ink)" }}
    >
      <Icon name="swap" size={10} style={{ marginRight: 3, verticalAlign: "-1px" }} />
      du bytter alltid til {lowerFirst(globalSubstitution.toName)} (din preferanse)
    </span>
  );
}

export function RecipeDetail({
  recipe,
  chips,
  userRatings,
  favorite,
  calendar = null,
  guidedSteps,
  serverInitial = null,
  image = null,
  imageEditor = null,
  admin = null,
  adminPreview = false,
}: {
  recipe: RecipeView;
  chips: RecipeCardChip[];
  /** Ekte brukervurderinger (med stemme-UI). Null/utelatt → eksempelvisningen beholdes. */
  userRatings?: RecipeUserRatingsProps | null;
  /** Favorittknapp for innlogget bruker. Null/utelatt → knappen vises ikke. */
  favorite?: { active: boolean } | null;
  /** Hva som alt er planlagt de neste dagene. Null/utelatt → «Legg i kalenderen» vises ikke. */
  calendar?: PlannedDays | null;
  /**
   * Strukturerte steg (ADR 0026/0104): autoritativ steg-visning gruppert i Forberedelser/Tilbereding
   * med utstyr per steg. Utelatt → fall tilbake til de tekstbaserte stegene.
   */
  guidedSteps?: RecipeStep[];
  /** Innlogget brukers serverlagrede preferanser (kun for å lese standard kcal-mål). */
  serverInitial?: ServerPreferences | null;
  /** Oppskriftens bilde (ADR 0150). Null/utelatt → ingen bildeplass vises. */
  image?: EntityImageView | null;
  /** Admin-modul for å legge inn/bytte bildet – rendres rett under bildet. Kalleren gater på admin. */
  imageEditor?: ReactNode;
  /** Admin-verktøy (ADR 0152): redigering, skjul/vis/slett, angre. Kalleren gater på admin. */
  admin?: RecipeAdminData | null;
  /**
   * Innbygd forhåndsvisning på admin-vurderingssiden (ADR 0160): siden rendres NØYAKTIG som den
   * ferdige oppskriftssiden, men uten navigasjonen ut av vurderingen (tilbakelenke og
   * «Start veiledning» – veiledningssiden finnes først når oppskriften er publisert).
   */
  adminPreview?: boolean;
}) {
  const [servings, setServings] = useState(recipe.servings);
  // Admin-redigering (ADR 0152): når den er PÅ, erstattes hele innholdet av redigeringsflaten.
  const [adminEditing, setAdminEditing] = useState(false);
  // Per linje (indeks): brukerens valgte visning i vekslesekvensen, som NØKKEL (enhet + ev. delenhet,
  // f.eks. «stk:fedd») – ikke bare `DisplayUnit` – så en linje med både hel-vare- og delenhet-vekt kan
  // skille de to strukturelt-`stk`-alternativene (ADR 0123). Utelatt ⇒ linjens egen, oppgitte visning.
  const [units, setUnits] = useState<Record<number, string>>({});
  const [why, setWhy] = useState<ExplanationSubject | null>(null);
  // Strukturerte, handlingsrettede steg (uten «finn fram»-stegene som dekkes av egne seksjoner).
  const structuredSteps = (guidedSteps ?? []).filter(
    (step) => step.kind !== "gather_ingredients" && step.kind !== "gather_equipment",
  );
  const equipmentGroups = recipeEquipmentGroups(recipe.equipment, guidedSteps ?? []);
  // Næringsvisning: per porsjon (standard) eller per 100 g av retten. Faneknapp-veksling (ADR 0102).
  const [nutritionMode, setNutritionMode] = useState<"perServing" | "per100g">("perServing");
  // Ønsket energi (kcal) per porsjon. `null` = ikke oppgitt (standard) → oppskriftens egen energi.
  const [targetKcal, setTargetKcal] = useState<number | null>(null);
  // Oppskriftens naturlige kcal/porsjon (satt når energien er tilstrekkelig kildebelagt, Fase 8). Når
  // den finnes kan brukeren oppgi et kcal-mål, og ingredienslisten skaleres for å treffe det.
  const baseKcal = recipe.energyPerServingKcal;
  // Standard kcal-mål fra preferansene («Bruk som standard» i søket). Når brukeren har slått det på,
  // overstyrer det oppskriftens naturlige kcal automatisk når siden åpnes. Leses fra kontoen (innlogget)
  // eller localStorage. Brukeren kan fortsatt endre/nullstille målet på selve oppskriftssiden.
  const { prefs, ready: prefsReady } = usePreferences(serverInitial);
  const defaultTargetKcal = prefs.recipeFilters.applyTargetKcalAsDefault
    ? prefs.recipeFilters.targetKcal
    : null;
  const [defaultApplied, setDefaultApplied] = useState(false);
  useEffect(() => {
    if (!prefsReady || defaultApplied) return;
    setDefaultApplied(true);
    if (defaultTargetKcal != null && baseKcal != null) setTargetKcal(defaultTargetKcal);
  }, [prefsReady, defaultApplied, defaultTargetKcal, baseKcal]);
  // Ved delvis (men tilstrekkelig) energidekning er basen et ANSLAG: vis «~» og en fotnote, så et
  // kcal-mål ikke fremstår som mer presist enn grunnlaget tillater.
  const baseKcalIsEstimate = recipe.energyPerServingKcalIsEstimate;
  const baseKcalText = baseKcal != null ? `${baseKcalIsEstimate ? "~" : ""}${baseKcal}` : "";
  const energyScale = energyScaleFactor(targetKcal, baseKcal);
  // Samlet skala: porsjonsvalg × energiskala. Energiskalaen påvirker ikke kcal/porsjon-relasjonen
  // til porsjonsvalget – den justerer mengdene slik at hver porsjon treffer kcal-målet.
  const scale = (servings / recipe.servings) * energyScale;

  // Tallene per porsjon er omtrentlige når kilden ikke oppgir ett bestemt antall porsjoner (#674).
  const servingsNoteText = servingsNote(recipe);
  const servingsCaveat = servingsNoteText ? (
    <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
      {servingsNoteText}
    </p>
  ) : null;

  // Brukeren måler opp de AVRUNDEDE ingrediensmengdene som vises i ingredienslisten – ikke de
  // underliggende eksakte tallene. Per-porsjon-kortene beregnes derfor fra de avrundede mengdene, så
  // de reflekterer det man faktisk lager. Per linje: avrundingsforhold = avrundet(vist mengde)/vist
  // mengde (enhets-uavhengig). Følger både kcal-mål (energiskala) og valgt antall porsjoner.
  const lineRatios = recipe.ingredients.map((line, index) => {
    // Avrund den SAMME mengden (i den SAMME effektive enheten) som ingredienslista viser, så de
    // avrundede bidragene matcher det man faktisk måler opp (Codex P2, nå generalisert til alle enheter).
    const option = selectedLineOption(buildLineUnitCycle(line, scale), units[index]);
    return roundingRatio(option?.quantity);
  });

  // Per-porsjon-verdi for et nærings-/miljøtall, summert fra per-linje-bidragene med avrunding.
  const perServingFromContributions = (
    pick: (contribution: RecipeView["ingredientContributions"][number]) => number | undefined,
  ): number =>
    correctedPerServing(
      recipe.ingredientContributions.map(pick),
      lineRatios,
      energyScale,
      recipe.servings,
    );

  // Når brukeren har oppgitt et kcal-mål, kan avrundingen av mengdene gi et lite avvik mellom ønsket
  // og faktisk kcal per porsjon. Da markerer vi energiraden med en asterisk og forklarer i en fotnote.
  const showKcalRoundingNote = targetKcal != null && baseKcal != null;
  // Mikronæring som bare er dekket av noen av ingrediensene er en delsum; vi merker raden med † og
  // forklarer i en fotnote (dekningsmerket gjelder bare makroene, så undertallet vises ikke der).
  const hasPartialNutritionRow = recipe.nutritionRows?.some((row) => row.partial) ?? false;

  // Referansekategori for «% av anbefalt daglig inntak». I v1 brukes «Generell (18–70 år)»; systemet
  // er klart for at brukeren etter hvert kan velge andre kategorier (ADR 0102). Samme referanse i
  // begge visningsmodusene.
  const referenceCategory = DEFAULT_REFERENCE_CATEGORY;

  // Bygger en visningsrad (absolutt verdi + «% av anbefalt inntak») fra én rå næringsmengde.
  // `applyKcalNote` gjelder bare per porsjon: kcal-målet skalerer porsjonsmengdene, ikke per-100-g.
  const toNutritionRow = (
    row: NutritionAmountRow,
    amount: number,
    applyKcalNote: boolean,
  ): NutritionRow => {
    const formatted = fmtNutritionValue(row.unit, amount);
    // Energien er et anslag når den ikke er 100 % kildebelagt (Fase 8): «~» foran kcal-tallet, i begge
    // visningsmodusene. Tallet er allerede oppjustert for dekningsgapet (samme faktor som basen).
    const withEstimate =
      row.sourceUnit === "kcal" && baseKcalIsEstimate ? `~${formatted}` : formatted;
    const withKcalNote =
      applyKcalNote && showKcalRoundingNote && row.sourceUnit === "kcal"
        ? `${withEstimate} *`
        : withEstimate;
    const value = row.partial ? `${withKcalNote} †` : withKcalNote;
    const pct = percentOfReferenceIntake(row.sourceUnit, amount, referenceCategory);
    return {
      label: row.label,
      value,
      percent: pct ? formatReferencePercent(pct.percent) : undefined,
      indent: row.indent,
    };
  };

  // Per porsjon: fra de AVRUNDEDE, kcal-/porsjons-skalerte per-linje-bidragene (som før).
  const perServingNutritionRows: NutritionRow[] | null = recipe.nutritionRows
    ? recipe.nutritionRows.map((row) =>
        toNutritionRow(
          row,
          perServingFromContributions((c) => c.nutrients[row.sourceUnit]),
          true,
        ),
      )
    : null;
  // Per 100 g av retten: rettens iboende sammensetning (uavhengig av porsjonsvalg/kcal-mål).
  const per100gNutritionRows: NutritionRow[] | null = recipe.nutritionRows
    ? recipe.nutritionRows.map((row) => toNutritionRow(row, row.amountPer100g, false))
    : null;
  const activeNutritionRows =
    nutritionMode === "perServing" ? perServingNutritionRows : per100gNutritionRows;
  // Vises «% av anbefalt daglig inntak» i det hele tatt? (Styrer undertittelen + Helsedir-kilden.)
  const showsNutritionPercent = (perServingNutritionRows ?? []).some((row) => row.percent != null);
  // Klimatallet har egen minstemål-merknad; andre indikatorer som er delsum får †.
  const isFootnotedEnvironmentRow = (row: { unit: string; partial: boolean }) =>
    row.partial && row.unit !== "kg_co2e";
  const hasPartialEnvironmentRow = recipe.environmentRows?.some(isFootnotedEnvironmentRow) ?? false;
  const scaledEnvironmentRows: NutritionRow[] | null = recipe.environmentRows
    ? recipe.environmentRows.map((row) => {
        const value = formatEnvironmentValue(
          row.unit,
          perServingFromContributions((c) => c.environment[row.unit]),
        );
        return { label: row.label, value: isFootnotedEnvironmentRow(row) ? `${value} †` : value };
      })
    : null;

  // Pris (kr/porsjon): summer per-ingrediens-bidragene (indeks-justert, så gjentatte ingredienser
  // håndteres) med avrunding per linje. Samme korreksjon som nærings-/miljøtallene.
  const priceCentralPerServing = perServingFromContributions((c) => c.priceCentralNok);
  const priceLowPerServing = perServingFromContributions((c) => c.priceLowNok);
  const priceHighPerServing = perServingFromContributions((c) => c.priceHighNok);
  // Kr-etikett (avrundet, lang tankestrek) – spenn når avrundede ender skiller seg, ellers ett tall.
  const moneyRange = (lowNok: number, highNok: number, withPrefix: boolean): string => {
    const low = roundPriceDisplay(lowNok);
    const high = Math.max(low, roundPriceDisplay(highNok));
    const body = low !== high ? `${formatNok(low)}—${formatNok(high)} kr` : `${formatNok(low)} kr`;
    return withPrefix ? `ca. ${body}` : body;
  };
  const priceLabel =
    recipe.pricePerServingNok != null
      ? moneyRange(priceLowPerServing, priceHighPerServing, true)
      : null;
  const hasPriceBand =
    roundPriceDisplay(priceLowPerServing) !== roundPriceDisplay(priceHighPerServing);
  const typicalPriceNok =
    recipe.pricePerServingNok != null ? formatNok(priceCentralPerServing) : undefined;
  // Per-linje prisoppdeling fra de indeks-justerte bidragene (én rad per oppskriftslinje med pris).
  const portionFactor = recipe.servings > 0 ? energyScale / recipe.servings : 0;
  const priceBreakdownLines = recipe.ingredientContributions
    .map((contribution, index) => ({ contribution, ratio: lineRatios[index] ?? 1 }))
    .filter(({ contribution }) => contribution.priceCentralNok != null)
    .map(({ contribution, ratio }) => ({
      name: contribution.name,
      measuredGrams: Math.round((contribution.grams ?? 0) * scale * ratio),
      lowPerServing: portionFactor * (contribution.priceLowNok ?? 0) * ratio,
      highPerServing: portionFactor * (contribution.priceHighNok ?? 0) * ratio,
      centralPerServing: portionFactor * (contribution.priceCentralNok ?? 0) * ratio,
      estimatedFrom: contribution.priceEstimatedFrom,
    }))
    .sort((a, b) => b.centralPerServing - a.centralPerServing);

  const allUnscored = DETAIL_DIMENSIONS.every(
    (dimension) =>
      scoreState(recipe.scores.find((s) => s.dimension === dimension)).kind === "unscored",
  );

  const openWhy = (dimension: ScoreDimension) =>
    setWhy({
      dimension,
      score: recipe.scores.find((s) => s.dimension === dimension),
      subjectTitle: recipe.title,
    });

  // Header-delene defineres én gang og gjenbrukes i begge oppsettene (med/uten bilde). Uten marger her:
  // glass-overlegget (med bilde) bruker gap, det stablede oppsettet (uten bilde) legger på marger.
  const metaRow = (
    <div className="lx-hero__meta" style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
      {recipe.totalTimeMinutes != null ? (
        <span
          className="em-faint"
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}
        >
          <Icon name="clock" size={15} />
          {recipe.totalTimeMinutes} min
        </span>
      ) : null}
      <span
        className="em-faint"
        style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}
      >
        <Icon name="portions" size={15} />
        {servingsLabel(recipe)}
        {recipe.servingsEstimated ? null : " (oppskrift)"}
      </span>
      <span
        className="em-faint"
        style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}
      >
        <Icon name="price" size={15} />
        {priceLabel != null ? `${priceLabel} per porsjon` : "pris mangler"}
      </span>
    </div>
  );
  const chipsRow =
    chips.length > 0 || recipe.dietChips.length > 0 ? (
      <div className="lx-hero__chips" style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
        {recipe.dietChips.map((chip, index) => (
          <Chip key={`diet-${index}`} kind={chip.kind} icon={chip.icon}>
            {chip.label}
          </Chip>
        ))}
        {chips.map((chip, index) => (
          <Chip key={index} kind={chip.kind} icon={chip.icon}>
            {chip.label}
          </Chip>
        ))}
      </div>
    ) : null;
  // Forbeholdet er en hel setning og får derfor en egen linje, ikke en merkelapp (#714).
  const dietConditionNote = recipe.dietCondition ? (
    <p className="em-muted" style={{ fontSize: 13, marginTop: 12 }}>
      {recipe.dietCondition}.
    </p>
  ) : null;
  // Rettstype først: den sier mest om retten. Dempet tekst, så merkelappene om kosthold står alene (#825).
  const categoryGroups = recipeCategoryGroups(recipe.categories).reverse();
  const categoryLine =
    categoryGroups.length > 0 ? (
      <ul className="em-categoryline" aria-label="Kategorier">
        {categoryGroups.map(({ key, categories }) => (
          <li key={key}>{commaList(categories.map(({ label }) => label))}</li>
        ))}
      </ul>
    ) : null;
  const ratingRow =
    recipe.rating && recipe.rating.count > 0 ? (
      <RatingStars average={recipe.rating.average} count={recipe.rating.count} size={16} />
    ) : null;
  // I forhåndsvisningen på vurderingssiden finnes ikke veiledningssiden ennå (krever publisert
  // oppskrift), så handlingsraden utelates der.
  const actionsRow = adminPreview ? null : (
    <div
      className="lx-actions"
      style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20, alignItems: "center" }}
    >
      <Link href={`/oppskrifter/${recipe.slug}/cook`} className="em-btn em-btn--primary">
        <Icon name="play" size={15} mono /> Start veiledning
      </Link>
      {favorite ? (
        <FavoriteButton kind="recipe" slug={recipe.slug} active={favorite.active} />
      ) : null}
      {calendar ? <PlanDishButton slug={recipe.slug} title={recipe.title} {...calendar} /> : null}
      <span
        className="em-faint lx-actions__hint"
        style={{ fontSize: 12.5, maxWidth: 320, lineHeight: "var(--em-leading-tight)" }}
      >
        Steg for steg, håndfri — med avkryssing, timere og opplesing.
      </span>
    </div>
  );

  // Snarveier til det som ellers ligger langt nede. Bare i layouter som viser dem.
  const quickScores = allUnscored ? null : (
    <a href="#vurderinger" className="lx-only lx-hero__scores">
      <CompactScores scores={recipe.scores} dims={[...DETAIL_DIMENSIONS]} />
      <span>Se vurderingene</span>
    </a>
  );
  const jumpMenu = adminPreview ? null : (
    <nav className="lx-only lx-jump" aria-label="Hopp til">
      <a href="#ingredienser">Ingredienser</a>
      <a href="#fremgangsmate">Slik gjør du</a>
      <a href="#vurderinger">Vurderinger</a>
      <a href="#naering">Næring og pris</a>
    </nav>
  );

  const backLink = adminPreview ? null : (
    <Link href="/oppskrifter" className="emd-back">
      <Icon name="back" size={15} /> Oppskrifter
    </Link>
  );

  const pageClassName = adminPreview
    ? "emd-page emd-page--embed"
    : "emd-page lx-page lx-page--recipe";

  if (admin && adminEditing) {
    return (
      <div className={pageClassName}>
        {backLink}
        <RecipeAdminBar data={admin} editing onToggleEditing={setAdminEditing} />
        <RecipeAdminEditorHost data={admin} onClose={() => setAdminEditing(false)} />
      </div>
    );
  }

  return (
    <div className={pageClassName}>
      {backLink}

      {admin ? (
        <RecipeAdminBar data={admin} editing={false} onToggleEditing={setAdminEditing} />
      ) : null}

      <header
        className={`lx-hero${image ? "" : " lx-hero--plain"}`}
        style={{ marginBottom: 26, maxWidth: 760 }}
      >
        {image ? (
          <>
            {/* Med bilde: tittel + meta/merkelapper/vurdering legges OPPÅ bildet i glass-overlegg
                (ADR 0150-layout), så bildet dominerer og siden sparer høyde. */}
            <HeroImageOverlay
              image={image}
              altFallback={`Bilde av ${recipe.title}`}
              top={<h1 className="emd-h1">{recipe.title}</h1>}
              bottom={
                <>
                  {metaRow}
                  {chipsRow}
                  {ratingRow}
                </>
              }
            />
            {recipe.description ? (
              <p className="em-muted lx-hero__desc" style={{ fontSize: 16, marginTop: 16 }}>
                {recipe.description}
              </p>
            ) : null}
            {categoryLine}
            {dietConditionNote}
            {imageEditor}
            {quickScores}
            {actionsRow}
          </>
        ) : (
          <>
            {/* Uten bilde: klassisk stablet layout. */}
            <h1 className="emd-h1 lx-hero__title" style={{ fontSize: 36 }}>
              {recipe.title}
            </h1>
            {recipe.description ? (
              <p className="em-muted lx-hero__desc" style={{ fontSize: 16, marginTop: 10 }}>
                {recipe.description}
              </p>
            ) : null}
            {imageEditor}
            <div
              className="lx-hero__facts"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                marginTop: 14,
                alignItems: "flex-start",
              }}
            >
              {metaRow}
              {chipsRow}
              {ratingRow}
            </div>
            {categoryLine}
            {dietConditionNote}
            {quickScores}
            {actionsRow}
          </>
        )}
      </header>

      {jumpMenu}

      <div className="emd-detail">
        <div className="emd-detail__main">
          <div className="lx-group" data-part="ingredients" ref={measureHeight}>
            <Section
              title="Ingredienser"
              icon="ingredient"
              id="ingredienser"
              right={
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    type="button"
                    className="em-sheet__close"
                    style={{
                      width: 30,
                      height: 30,
                      background: "var(--em-surface)",
                      border: "1px solid var(--em-line-strong)",
                    }}
                    onClick={() => setServings((value) => Math.max(1, value - 1))}
                    aria-label="Færre porsjoner"
                  >
                    <Icon name="minus" size={14} />
                  </button>
                  <span
                    style={{ fontWeight: 700, fontSize: 14, minWidth: 70, textAlign: "center" }}
                  >
                    {servings} porsj.
                  </span>
                  <button
                    type="button"
                    className="em-sheet__close"
                    style={{
                      width: 30,
                      height: 30,
                      background: "var(--em-surface)",
                      border: "1px solid var(--em-line-strong)",
                    }}
                    onClick={() => setServings((value) => value + 1)}
                    aria-label="Flere porsjoner"
                  >
                    <Icon name="plus" size={14} />
                  </button>
                </div>
              }
            >
              <Notes label="Tilpass til et kaloriantall">
                {baseKcal != null ? (
                  <div
                    className="lx-kcal"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                      padding: "10px 12px",
                      marginBottom: 14,
                      borderRadius: 12,
                      border: "1px solid var(--em-line)",
                      background: "var(--em-surface)",
                    }}
                  >
                    <label
                      htmlFor="em-kcal-target"
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Icon name="energy" size={14} />
                      Energi per porsjon
                    </label>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <input
                        id="em-kcal-target"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        step={10}
                        value={targetKcal ?? ""}
                        placeholder={String(baseKcal)}
                        onChange={(event) => {
                          const raw = event.target.value;
                          if (raw === "") {
                            setTargetKcal(null);
                            return;
                          }
                          const parsed = Number(raw);
                          setTargetKcal(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
                        }}
                        className="em-mono"
                        aria-describedby="em-kcal-help"
                        style={{
                          width: 84,
                          padding: "5px 8px",
                          fontSize: 14,
                          textAlign: "right",
                          borderRadius: 8,
                          border: "1px solid var(--em-line-strong)",
                          background: "var(--em-bg, #fff)",
                          color: "inherit",
                        }}
                      />
                      <span className="em-mono" style={{ fontSize: 13 }}>
                        kcal
                      </span>
                    </span>
                    {targetKcal != null ? (
                      <button
                        type="button"
                        onClick={() => setTargetKcal(null)}
                        className="em-faint"
                        style={{
                          fontSize: 12.5,
                          background: "none",
                          border: "none",
                          cursor: "pointer",
                          textDecoration: "underline",
                          padding: 0,
                        }}
                      >
                        Nullstill
                      </button>
                    ) : null}
                    <span
                      id="em-kcal-help"
                      className="em-faint"
                      style={{ fontSize: 11.5, flexBasis: "100%" }}
                    >
                      {targetKcal != null
                        ? `Mengdene er skalert for å gi ca. ${targetKcal} kcal per porsjon. Oppskriften gir ellers ca. ${baseKcalText} kcal.`
                        : `Oppskriften gir ca. ${baseKcalText} kcal per porsjon. Oppgi et eget mål for å skalere ingredienslisten.`}
                      {baseKcalIsEstimate ? (
                        <>
                          {" "}
                          <span aria-hidden="true">~</span> Energien er ikke fullt kildebelagt for
                          denne oppskriften, så kcal-tallet er et anslag (justert opp for den
                          manglende dekningen). Bruk det som en pekepinn, ikke et eksakt mål.
                        </>
                      ) : null}
                    </span>
                  </div>
                ) : null}
              </Notes>
              <div className="lx-ingredients">
                {groupIngredientsBySection(recipe.ingredients).map((group, groupIndex) => (
                  <Fragment key={group.name ?? `uten-seksjon-${groupIndex}`}>
                    {group.name ? <h3 className="em-ingsection">{group.name}</h3> : null}
                    {group.items.map(({ line, index }) => {
                      // Uspesifisert mengde (ADR 0054): vis kun navn + notat, uten porsjonsskalering.
                      if (line.displayQuantity === undefined || line.displayUnit === undefined) {
                        return (
                          <div className="em-ingline" key={index}>
                            <span className="em-ingline__q em-mono" aria-hidden="true" />
                            <span className="em-ingline__n">
                              {line.slug ? (
                                <Link href={`/ingredienser/${line.slug}`}>
                                  {lowerFirst(line.name)}
                                </Link>
                              ) : (
                                lowerFirst(line.name)
                              )}
                              {line.note ? (
                                <span className="em-faint" style={{ fontSize: 12 }}>
                                  {" "}
                                  · {line.note}
                                </span>
                              ) : null}
                              {line.optional ? (
                                <span className="em-faint" style={{ fontSize: 11 }}>
                                  {" "}
                                  (valgfritt)
                                </span>
                              ) : null}
                              {line.subRecipe ? <SubRecipeNote subRecipe={line.subRecipe} /> : null}
                              {line.substitutions ? (
                                <SubstitutionNote substitutions={line.substitutions} />
                              ) : null}
                              {line.globalSubstitution ? (
                                <GlobalSubstitutionNote
                                  globalSubstitution={line.globalSubstitution}
                                />
                              ) : null}
                            </span>
                          </div>
                        );
                      }
                      // Vekslesekvens (Fase 6 / ADR 0119): alle gyldige visningsenheter for linjen ved
                      // gjeldende skala (g↔ml↔ts↔ss↔stk ut fra tetthet/standardvekt), med 60 ml-regelen
                      // og delenhet-semantikken (ADR 0099) innebygd i domenet.
                      const options = buildLineUnitCycle(line, scale);
                      const current =
                        selectedLineOption(options, units[index]) ??
                        ({
                          unit: line.displayUnit,
                          key: lineUnitKey(line.displayUnit, line.countedUnit),
                          label: line.countedUnit ?? line.displayUnit,
                          quantity: line.displayQuantity * scale,
                          quantityMin:
                            line.displayQuantityMin !== undefined
                              ? line.displayQuantityMin * scale
                              : undefined,
                          derived: false,
                        } as const);
                      const canCycle = options.length > 1;
                      // Mengden er anslått (stekefett, ADR 0184): «ca.», som for anslått antall porsjoner.
                      // Avrundede, tetthets-/standardvekt-utledede mål får «~».
                      const approximate = hasEstimatedQuantityNote(line)
                        ? "ca. "
                        : current.derived
                          ? "~"
                          : "";
                      const qtyText = `${approximate}${quantityText(current.quantity, current.quantityMin, fmtQty)}`;
                      // Komplementært mål (Fase 6): vis linjen som BÅDE masse og volum, relativt til enheten
                      // som vises nå – «~X g» for et volum/telt-stykke, «~X ml» for en masse-linje (krever
                      // tetthet). Flipper når brukeren veksler enhet. Se lineComplementaryAside.
                      const asideMeasure = lineComplementaryAside(options, current.key);
                      const aside =
                        asideMeasure != null
                          ? `~${quantityText(asideMeasure.value, asideMeasure.minimum, fmtQty)} ${asideMeasure.unit}`
                          : null;
                      return (
                        <div className="em-ingline" key={index}>
                          <span className="em-ingline__q em-mono">{qtyText}</span>
                          <button
                            type="button"
                            onClick={() =>
                              canCycle &&
                              setUnits({ ...units, [index]: nextLineUnit(options, current.key) })
                            }
                            className="em-ingline__unit em-mono"
                            style={{
                              cursor: canCycle ? "pointer" : "default",
                              color: canCycle ? "var(--em-data-ink)" : "var(--em-ink-3)",
                              borderColor: canCycle ? "var(--em-data)" : "var(--em-line-strong)",
                              background: "none",
                            }}
                            title={canCycle ? "Bytt enhet" : ""}
                            aria-label={canCycle ? `Bytt enhet (nå ${current.label})` : undefined}
                          >
                            {current.label}
                            {canCycle ? (
                              <Icon
                                name="swap"
                                size={10}
                                style={{ marginLeft: 3, verticalAlign: "-1px" }}
                              />
                            ) : null}
                          </button>
                          <span className="em-ingline__n">
                            {line.slug ? (
                              <Link href={`/ingredienser/${line.slug}`}>
                                {lowerFirst(line.name)}
                              </Link>
                            ) : (
                              lowerFirst(line.name)
                            )}
                            {line.note ? (
                              <span className="em-faint" style={{ fontSize: 12 }}>
                                {" "}
                                · {line.note}
                              </span>
                            ) : null}
                            {line.optional ? (
                              <span className="em-faint" style={{ fontSize: 11 }}>
                                {" "}
                                (valgfritt)
                              </span>
                            ) : null}
                            {aside ? (
                              <span className="em-faint" style={{ fontSize: 11 }}>
                                {" "}
                                · {aside}
                              </span>
                            ) : null}
                            {line.subRecipe ? <SubRecipeNote subRecipe={line.subRecipe} /> : null}
                            {line.substitutions ? (
                              <SubstitutionNote substitutions={line.substitutions} />
                            ) : null}
                            {line.globalSubstitution ? (
                              <GlobalSubstitutionNote
                                globalSubstitution={line.globalSubstitution}
                              />
                            ) : null}
                          </span>
                        </div>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
              <Notes label="Om mengdene">
                {recipe.weightStandIns.length > 0 ? (
                  <p className="em-faint" style={{ fontSize: 11.5 }}>
                    Omtrentlig vekt, lånt fra en lignende matvare:{" "}
                    {ingredientNameList(
                      recipe.weightStandIns.map(
                        ({ name, from }) => `${lowerFirst(name)} fra «${from}»`,
                      ),
                    )}
                    .
                  </p>
                ) : null}
                <p className="em-faint" style={{ fontSize: 11.5 }}>
                  Trykk på enheten for å veksle mellom alle gyldige mål (g/ml/ts/ss/stk) for linjen.
                  «~»-tall er anslag utledet fra tetthet eller standardvekt; volum↔volum regnes om
                  uten ingrediensdata.
                  {recipe.ingredients.some((line) => line.displayQuantityMin !== undefined)
                    ? " Der kilden oppgir et intervall («2–3»), er næring, miljø og pris regnet med høyeste verdi."
                    : null}
                </p>
              </Notes>
              <h3 className="em-ingsection">Allergener</h3>
              <div
                className="lx-allergens"
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
              >
                <AllergenInfo allergens={recipe.allergens} />
                <p className="em-faint" style={{ fontSize: 11.5 }}>
                  {Object.values(recipe.allergens).every((list) => list.length === 0)
                    ? "Vi fant ingen av de 14 merkepliktige allergenene i ingredienslisten. "
                    : null}
                  Allergenene er utledet av ingrediensnavnene og kan være ufullstendige. Sjekk
                  alltid pakken hvis du er allergisk.
                </p>
              </div>
            </Section>

            {equipmentGroups.length > 0 ? (
              <Section title="Utstyr" icon="utensils">
                <EquipmentGroups groups={equipmentGroups}>
                  {(items) => commaList(items.map((item) => item.name))}
                </EquipmentGroups>
              </Section>
            ) : null}
          </div>

          <div className="lx-group" data-part="method" id="fremgangsmate">
            {structuredSteps.length > 0 ? (
              <StructuredStepList steps={structuredSteps} />
            ) : recipe.preparationSteps.length > 0 || recipe.cookingSteps.length > 0 ? (
              <>
                {recipe.preparationSteps.length > 0 ? (
                  <Section title="Forberedelser" icon="knife">
                    <StepList steps={recipe.preparationSteps} />
                  </Section>
                ) : null}
                {recipe.cookingSteps.length > 0 ? (
                  <Section title="Tilbereding" icon="pot">
                    <StepList steps={recipe.cookingSteps} />
                  </Section>
                ) : null}
              </>
            ) : (
              <Section title="Fremgangsmåte" icon="pot">
                <StepList steps={recipe.steps} />
              </Section>
            )}
          </div>

          <div className="lx-group" data-part="ratings">
            <Section
              title="Vurderinger"
              icon="scoring"
              id="vurderinger"
              right={
                <span className="em-faint" style={{ fontSize: 12 }}>
                  Trykk «Hvorfor?»
                </span>
              }
            >
              {allUnscored ? (
                <EmptyInline
                  icon="missing"
                  title="Ikke vurdert ennå"
                  text="Vi har ikke nok sikre data til å vurdere denne oppskriften ennå, så vi viser den uten karakterer."
                />
              ) : (
                <div
                  className="lx-scores"
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "18px 30px",
                  }}
                >
                  {DETAIL_DIMENSIONS.map((dimension) => (
                    <ScoreRow
                      key={dimension}
                      dimension={dimension}
                      score={recipe.scores.find((s) => s.dimension === dimension)}
                      onWhy={openWhy}
                    />
                  ))}
                </div>
              )}
              {!allUnscored && recipe.weightMissingIngredients.length > 0 ? (
                <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                  Vurderingene er uten {ingredientNameList(recipe.weightMissingIngredients)}, fordi
                  vekten mangler.
                </p>
              ) : null}
              <div style={{ borderTop: "1px solid var(--em-line)", paddingTop: 12 }}>
                <BandLegend />
              </div>
            </Section>

            {userRatings ? (
              <Section
                title="Brukervurderinger"
                icon="ratings"
                right={
                  <RatingStars average={userRatings.average} count={userRatings.count} size={15} />
                }
              >
                <RecipeUserRatings {...userRatings} />
              </Section>
            ) : null}
          </div>
        </div>

        <aside className="emd-detail__rail">
          {/* Næringsinnhold med faneknapp-veksling («em-flaps»)
              mellom «Per porsjon» og «Per 100 g». Begge viser absolutt verdi + % av anbefalt inntak. */}
          <div className="lx-nutrition" id="naering">
            <div className="lx-sechead" style={{ marginBottom: 12 }}>
              <Icon name="energy" size={24} className="lx-only lx-sechead__icon" />
              <h2 className="em-display" style={{ fontSize: 19 }}>
                Næringsinnhold
              </h2>
              {recipe.nutritionRows && showsNutritionPercent ? (
                <p
                  className="em-faint"
                  style={{ fontSize: 12.5, marginTop: 2, lineHeight: "var(--em-leading-tight)" }}
                >
                  (absolutt mengde og % av anbefalt daglig inntak)
                </p>
              ) : null}
            </div>
            {recipe.nutritionRows ? (
              <div className="em-authmodule">
                <div
                  className="em-flaps"
                  role="tablist"
                  aria-label="Vis næringsinnhold per porsjon eller per 100 g"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={nutritionMode === "perServing"}
                    className="em-flap"
                    onClick={() => setNutritionMode("perServing")}
                  >
                    Per porsjon
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={nutritionMode === "per100g"}
                    className="em-flap"
                    onClick={() => setNutritionMode("per100g")}
                  >
                    Per 100 g
                  </button>
                </div>
                <div className="em-card em-card--pad">
                  <NutritionPanel
                    rows={activeNutritionRows}
                    source={recipe.nutritionSource}
                    referenceSource={HELSEDIR_REFERANSEVERDIER_TAG}
                    coverage={
                      activeNutritionRows
                        ? recipe.nutritionComplete
                          ? "god"
                          : "delvis"
                        : "mangler"
                    }
                  />
                  <Notes label="Om tallene">
                    {nutritionMode === "perServing" ? servingsCaveat : null}
                    {baseKcalIsEstimate ? (
                      <p className="em-faint" style={{ fontSize: 11, marginTop: 8 }}>
                        ~ Energien er ikke fullt kildebelagt for denne oppskriften, så kcal-tallet
                        er et anslag (justert opp for den manglende dekningen). Bruk det som en
                        pekepinn, ikke et eksakt tall.
                      </p>
                    ) : null}
                    {nutritionMode === "perServing" && showKcalRoundingNote ? (
                      <p className="em-faint" style={{ fontSize: 11, marginTop: 8 }}>
                        * Ingrediensmengdene rundes av til pene tall, og det kan derfor oppstå små
                        avvik mellom hvor mange kcal du ba om og hvor mange kcal du faktisk får av
                        en porsjon.
                      </p>
                    ) : null}
                    {hasPartialNutritionRow ? (
                      <p className="em-faint" style={{ fontSize: 11, marginTop: 8 }}>
                        † Delsum: bare noen av ingrediensene har data for dette næringsstoffet, så
                        det reelle tallet er trolig høyere.
                      </p>
                    ) : null}
                  </Notes>
                </div>
              </div>
            ) : (
              <div className="em-card em-card--pad">
                <NutritionPanel rows={null} source={recipe.nutritionSource} coverage="mangler" />
              </div>
            )}
          </div>

          <Section title="Miljø per porsjon" icon="environment">
            {scaledEnvironmentRows ? (
              <>
                <div className="em-nutri">
                  {scaledEnvironmentRows.map((row) => (
                    <div className="em-nutri__row" key={row.label}>
                      <span>{row.label}</span>
                      <b className="em-mono">{row.value}</b>
                    </div>
                  ))}
                </div>
                {recipe.environmentSources.length > 0 ? (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                    {recipe.environmentSources.map((environmentSource) => (
                      <SourceTag
                        key={environmentSource.id ?? environmentSource.title}
                        source={environmentSource}
                      />
                    ))}
                  </div>
                ) : null}
                <Notes label="Om tallene">
                  {servingsCaveat}
                  {!recipe.environmentComplete ? (
                    <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                      {recipe.climateMissingIngredients.length > 0
                        ? `Klimatallet er uten ${ingredientNameList(recipe.climateMissingIngredients)}, så det er et minstemål.`
                        : "Noen ingredienser mangler klimatall ennå, så klimatallet er et minstemål."}
                    </p>
                  ) : null}
                  {hasPartialEnvironmentRow ? (
                    <p className="em-faint" style={{ fontSize: 11, marginTop: 8 }}>
                      † Delsum: bare noen av ingrediensene har tall for dette, så det reelle tallet
                      er trolig høyere.
                    </p>
                  ) : null}
                </Notes>
              </>
            ) : (
              <EmptyInline
                icon="leaf"
                title="Mangler miljødata"
                text="Vi har ikke en godkjent miljøkilde for denne oppskriften ennå, så vi viser ingen miljøtall."
              />
            )}
          </Section>

          <Section title="Pris per porsjon" icon="price">
            {recipe.pricePerServingNok != null ? (
              <>
                <div
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <span className="em-display" style={{ fontSize: 24 }}>
                    {priceLabel}
                  </span>
                  <Chip kind="neutral" icon="info">
                    Estimat
                  </Chip>
                </div>
                {hasPriceBand && typicalPriceNok != null ? (
                  <p className="em-faint" style={{ fontSize: 12.5, marginTop: 4 }}>
                    Typisk {typicalPriceNok} kr
                  </p>
                ) : null}
                {servingsCaveat}
                {priceBreakdownLines.length > 0 ? (
                  <AnimatedDetails
                    style={{ marginTop: 10 }}
                    summaryClassName="em-faint"
                    summaryStyle={{ fontSize: 12.5, cursor: "pointer", userSelect: "none" }}
                    summary={`Slik er anslaget regnet ut (${priceBreakdownLines.length} ingredienser)`}
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {priceBreakdownLines.map((line, lineIndex) => (
                        <div
                          key={lineIndex}
                          style={{ fontSize: 12.5, lineHeight: "var(--em-leading-tight)" }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                            <span>{line.name}</span>
                            <span className="em-display" style={{ whiteSpace: "nowrap" }}>
                              {moneyRange(line.lowPerServing, line.highPerServing, false)}
                            </span>
                          </div>
                          <div className="em-faint" style={{ fontSize: 11 }}>
                            {line.measuredGrams} g ÷ {servings} {portionWord(servings)}
                            {line.estimatedFrom
                              ? ` · anslått fra butikkpris ${fmtDate(line.estimatedFrom)}`
                              : ""}
                          </div>
                        </div>
                      ))}
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          gap: 8,
                          borderTop: "1px solid var(--em-hairline, #e5e5e5)",
                          paddingTop: 6,
                          fontSize: 12.5,
                        }}
                      >
                        <span>Sum</span>
                        <span className="em-display">
                          {moneyRange(priceLowPerServing, priceHighPerServing, false)}
                        </span>
                      </div>
                      {hasPriceBand && typicalPriceNok != null ? (
                        <div
                          className="em-faint"
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 8,
                            fontSize: 11.5,
                          }}
                        >
                          <span>Typisk</span>
                          <span>ca. {typicalPriceNok} kr</span>
                        </div>
                      ) : null}
                    </div>
                  </AnimatedDetails>
                ) : null}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                    marginTop: 10,
                  }}
                >
                  <span className="em-faint" style={{ fontSize: 11.5 }}>
                    Varierer med butikk og sesong
                  </span>
                  <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                    {recipe.priceSources.map((source) => (
                      <SourceTag key={source.id} source={source} />
                    ))}
                  </span>
                </div>
                <Notes label="Om prisen">
                  {recipe.priceComplete === false ? (
                    <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                      {recipe.priceMissingIngredients.length > 0
                        ? `Mangler pris for ${ingredientNameList(recipe.priceMissingIngredients)}, så tallet er et minstemål.`
                        : "Bare noen av ingrediensene har pris ennå, så tallet er et minstemål."}
                    </p>
                  ) : null}
                  {recipe.priceUncorrectedIngredients.length > 0 ? (
                    <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                      {uncorrectedPriceText(recipe.priceUncorrectedIngredients)}
                    </p>
                  ) : null}
                  {recipe.priceEstimatedIngredients.length > 0 ? (
                    <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                      {estimatedPriceText(recipe.priceEstimatedIngredients)}
                    </p>
                  ) : null}
                  {recipe.priceUnadjustedIngredients.length > 0 ? (
                    <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                      {unadjustedPriceText(recipe.priceUnadjustedIngredients)}
                    </p>
                  ) : null}
                </Notes>
              </>
            ) : (
              <EmptyInline
                icon="price"
                title="Mangler prisdata"
                text={
                  recipe.priceMissingIngredients.length > 0 && priceBreakdownLines.length > 0
                    ? `Mangler pris for ${ingredientNameList(recipe.priceMissingIngredients)}. Vi viser ingen pris før det meste av retten har pris.`
                    : "Vi har ikke prisanslag for ingrediensene i denne oppskriften ennå."
                }
              />
            )}
          </Section>
        </aside>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          flexWrap: "wrap",
          marginTop: 28,
        }}
      >
        <span className="em-faint" style={{ fontSize: 11.5 }}>
          Oppskrift fra
        </span>
        <SourceTag source={recipe.source} />
      </div>

      {recipe.updatedAt ? (
        <p className="em-faint" style={{ fontSize: 11.5, textAlign: "center", marginTop: 10 }}>
          Sist oppdatert {formatUpdatedAt(recipe.updatedAt)}
        </p>
      ) : null}

      {admin ? (
        <div style={{ marginTop: 28 }}>
          <RecipeAdminFooter data={admin} />
        </div>
      ) : null}

      {why ? <ExplanationPanel subject={why} centered onClose={() => setWhy(null)} /> : null}
    </div>
  );
}
