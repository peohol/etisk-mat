"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import type { RecipeStep, ScoreDimension } from "@etisk-mat/domain";
import { instructionSteps, MAX_SERVINGS, quantityText, stepSections } from "@etisk-mat/domain";
import {
  DEFAULT_REFERENCE_CATEGORY,
  formatReferencePercent,
  percentOfReferenceIntake,
} from "@etisk-mat/scoring";
import {
  Chip,
  CompactScores,
  DETAIL_DIMENSIONS,
  EmptyInline,
  ExplanationPanel,
  Icon,
  NutritionPanel,
  RatingStars,
  ScoreKey,
  ScoreList,
  scoreState,
  SourceTag,
} from "@etisk-mat/ui";
import type { ExplanationSubject, NutritionRow, SourceLike } from "@etisk-mat/ui";
import { AllergenInfo } from "@/components/AllergenInfo";
import { AnimatedDetails } from "@/components/AnimatedDetails";
import { EquipmentGroups } from "@/components/EquipmentGroups";
import { Stepper } from "@/components/Stepper";
import { PlanDishButton, type PlannedDays } from "@/components/calendar/PlanDishButton";
import { FavoriteButton } from "@/components/FavoriteButton";
import { Notes } from "@/components/Notes";
import type { RecipeCardChip } from "@/components/RecipeCard";
import { RecipeUserRatings, type RecipeUserRatingsProps } from "@/components/RecipeUserRatings";
import { cookHref } from "@/lib/cook-link";
import { defaultTargetKcal, recipeScale, targetExplanation } from "@/lib/personal-portion";
import { usePreferences } from "@/lib/preferences/usePreferences";
import type { ServerPreferences } from "@/lib/preferences/types";
import {
  estimatedPriceText,
  formatNok,
  missingPriceNote,
  roundPriceDisplay,
  unadjustedPriceText,
  uncorrectedPriceText,
} from "@/lib/format-price";
import { fmtDate } from "@/lib/format-date";
import {
  countedWeightText,
  displayQuantityFormat,
  estimateText,
  fmtQty,
  formatEnvironmentValue,
  packSizeText,
} from "@/lib/format-quantity";
import { planningFacts, timeLabel } from "@/lib/format-time";
import { portionWord, servingsContext, servingsLabel, servingsNote } from "@/lib/format-servings";
import { groupIngredientsBySection } from "@/lib/ingredient-sections";
import { lineNameFor, shownQuantities } from "@/lib/practical-quantities";
import { per100gFactor, shownPerServing } from "@/lib/rounded-portion";
import type { NutritionAmountRow, RecipeView } from "@/lib/recipe-data";
import type { EntityImageView } from "@/lib/image-format";
import { HeroPhoto } from "@/components/entity-image/HeroPhoto";
import {
  RecipeAdminBar,
  RecipeAdminEditorHost,
  RecipeAdminFooter,
} from "@/components/recipe-admin/RecipeAdminTools";
import type { RecipeAdminData } from "@/components/recipe-admin/types";
import { lineComplementaryAside, nextLineUnit, selectedLineOption } from "@/lib/recipe-line-units";
import { recipeEquipmentGroups } from "@/lib/step-containers";
import { commaList, ingredientNameList, lowerFirst, upperFirst } from "@/lib/text";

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
          <span className="em-step__n">{index + 1}</span>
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
 * Fremgangsmåten fra de strukturerte stegene. Hva som vises, avgjøres av `stepSections` i domenet, felles med
 * matlagingsmodusen: utstyr og ferdighetstegn bare når de sier noe mer enn teksten, og egen del for
 * forberedelser bare når det er flere av dem. Stegene nummereres fortløpende, som i matlagingsmodusen.
 */
function StructuredStepList({ steps }: { steps: readonly RecipeStep[] }) {
  let number = 0;
  return stepSections(steps).map((section) => (
    <Section key={section.title} title={section.title}>
      <div>
        {section.steps.map(({ step, equipment, cue }) => (
          <div className="em-step" key={step.id}>
            <span className="em-step__n">{(number += 1)}</span>
            <span className="em-step__t">
              {step.text}
              {equipment.length > 0 ? (
                <span className="em-faint em-step__note">
                  Utstyr: {equipment.map(lowerFirst).join(", ")}
                </span>
              ) : null}
              {step.timer ? (
                <span className="em-faint em-step__note">
                  Tid: ca. {formatStepDuration(step.timer.durationSeconds)}
                </span>
              ) : null}
              {cue ? (
                <span className="em-muted em-step__note" style={{ fontStyle: "italic" }}>
                  Tegn på at det er klart: {cue}
                </span>
              ) : null}
            </span>
          </div>
        ))}
      </div>
    </Section>
  ));
}

function Section({
  title,
  id,
  right,
  children,
}: {
  title: string;
  id?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="em-card em-card--pad emd-section" id={id}>
      <div className="em-sechead">
        <h2 className="emd-sectiontitle">{title}</h2>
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

/** Navnet på linjen med det som hører til: notat, «valgfritt», andre mål og bytter. */
function IngredientLineText({
  line,
  note,
  name = line.lineName,
  asides,
}: {
  line: RecipeView["ingredients"][number];
  /** Notatet med mengdene for valgt antall porsjoner. */
  note: string | undefined;
  name?: string;
  /** Små opplysninger etter navnet. Tomme hoppes over. */
  asides: readonly (string | null)[];
}) {
  return (
    <span className="em-ingline__n">
      {line.slug ? <Link href={`/ingredienser/${line.slug}`}>{name}</Link> : name}
      {line.optional ? (
        <span className="em-faint" style={{ fontSize: 12 }}>
          {" "}
          (valgfritt)
        </span>
      ) : null}
      {note ? (
        <span className="em-faint" style={{ fontSize: 12 }}>
          {" "}
          · {note}
        </span>
      ) : null}
      {asides.filter(Boolean).map((aside) => (
        <span className="em-faint" style={{ fontSize: 11 }} key={aside}>
          {" "}
          · {aside}
        </span>
      ))}
      {line.subRecipe ? <SubRecipeNote subRecipe={line.subRecipe} /> : null}
      {line.substitutions ? <SubstitutionNote substitutions={line.substitutions} /> : null}
      {line.globalSubstitution ? (
        <GlobalSubstitutionNote globalSubstitution={line.globalSubstitution} />
      ) : null}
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
   * Strukturerte steg (ADR 0026/0104): autoritativ steg-visning (`stepSections`). Utelatt → fall tilbake til de tekstbaserte stegene.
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
  const equipmentGroups = recipeEquipmentGroups(recipe.equipment, guidedSteps ?? []);
  // Næringsvisning: per porsjon (standard) eller per 100 g av retten. Faneknapp-veksling (ADR 0102).
  const [nutritionMode, setNutritionMode] = useState<"perServing" | "per100g">("perServing");
  // Ønsket energi (kcal) i hele måltidet. `null` = ikke oppgitt (standard) → oppskriftens egen porsjon.
  const [targetKcal, setTargetKcal] = useState<number | null>(null);
  // Oppskriftens naturlige kcal/porsjon (satt når energien er tilstrekkelig kildebelagt, Fase 8). Når
  // den finnes kan brukeren oppgi et kcal-mål, og ingredienslisten skaleres for å treffe det.
  const baseKcal = recipe.energyPerServingKcal;
  // Standard kcal-mål fra preferansene («Bruk som standard» i søket). Når brukeren har slått det på,
  // overstyrer det oppskriftens naturlige kcal automatisk når siden åpnes. Leses fra kontoen (innlogget)
  // eller localStorage. Brukeren kan fortsatt endre/nullstille målet på selve oppskriftssiden.
  const { prefs, ready: prefsReady } = usePreferences(serverInitial);
  const standardTargetKcal = defaultTargetKcal(prefs.recipeFilters);
  const [defaultApplied, setDefaultApplied] = useState(false);
  useEffect(() => {
    if (!prefsReady || defaultApplied) return;
    setDefaultApplied(true);
    if (standardTargetKcal != null && baseKcal != null) setTargetKcal(standardTargetKcal);
  }, [prefsReady, defaultApplied, standardTargetKcal, baseKcal]);
  // Ved delvis (men tilstrekkelig) energidekning er basen et ANSLAG: vis «~» og en fotnote, så et
  // kcal-mål ikke fremstår som mer presist enn grunnlaget tillater.
  const baseKcalIsEstimate = recipe.energyPerServingKcalIsEstimate;
  const baseKcalText = baseKcal != null ? `${baseKcalIsEstimate ? "~" : "ca. "}${baseKcal}` : "";
  // Hvor mye større hver porsjon blir av kcal-målet, og hvor mye mat det blir i alt.
  const energyScale = recipeScale(recipe, recipe.servings, targetKcal);
  const scale = recipeScale(recipe, servings, targetKcal);

  // Tallene per porsjon er omtrentlige når kilden ikke oppgir ett bestemt antall porsjoner (#674).
  const servingsNoteText = servingsNote(recipe);
  const servingsContextText = servingsContext(recipe);
  const servingsCaveat = servingsNoteText ? <p className="em-faint">{servingsNoteText}</p> : null;

  // Mengdene leseren måler opp (#998). Ingredienser, steg, næring, miljø og pris bygger alle på dem, så tallene per
  // porsjon gjelder det man faktisk lager, uansett hvilken enhet hver linje vises i.
  const { quantityMode } = prefs.recipeFilters;
  const shown = useMemo(
    () => shownQuantities(recipe, scale, quantityMode),
    [recipe, scale, quantityMode],
  );
  const lineFactors = shown.lines.map(({ factor }) => factor);
  const structuredSteps = shown.steps(instructionSteps(guidedSteps ?? []));
  const plainSteps = (texts: readonly string[]) => texts.map((text) => shown.stepText(text));

  // Per-porsjon-verdi for et nærings-/miljøtall, summert fra per-linje-bidragene.
  const perServingFromContributions = (pick: Parameters<typeof shownPerServing>[2]): number =>
    shownPerServing(recipe, shown, pick, energyScale);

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

  // Per porsjon: fra mengdene leseren måler opp.
  const perServingNutritionRows: NutritionRow[] | null = recipe.nutritionRows
    ? recipe.nutritionRows.map((row) =>
        toNutritionRow(
          row,
          perServingFromContributions((c) => c.nutrients[row.sourceUnit]),
          true,
        ),
      )
    : null;
  // Per 100 g av retten. Endrer seg bare når blandingen gjør det, fordi mengdene er praktiske.
  const per100gNutritionRows: NutritionRow[] | null = recipe.nutritionRows
    ? recipe.nutritionRows.map((row) =>
        toNutritionRow(
          row,
          row.amountPer100g *
            per100gFactor(
              recipe.ingredientContributions.map(({ nutrients }) => nutrients[row.sourceUnit]),
              recipe.ingredientContributions.map(({ eatenGrams }) => eatenGrams),
              shown.lines.map((line) => line.eatenFactor),
            ),
          false,
        ),
      )
    : null;
  const activeNutritionRows =
    nutritionMode === "perServing" ? perServingNutritionRows : per100gNutritionRows;
  // Vises «% av anbefalt daglig inntak» i det hele tatt? (Styrer undertittelen + Helsedir-kilden.)
  const showsNutritionPercent = (perServingNutritionRows ?? []).some((row) => row.percent != null);
  const missingPrice = missingPriceNote(recipe);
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
  const pricePerServing = (pick: Parameters<typeof shownPerServing>[2]): number =>
    shownPerServing(recipe, shown, pick, energyScale, "factor");
  const priceCentralPerServing = pricePerServing((c) => c.priceCentralNok);
  const priceLowPerServing = pricePerServing((c) => c.priceLowNok);
  const priceHighPerServing = pricePerServing((c) => c.priceHighNok);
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
    .map((contribution, index) => ({ contribution, factor: lineFactors[index] ?? 1 }))
    .filter(({ contribution }) => contribution.priceCentralNok != null)
    .map(({ contribution, factor }) => ({
      name: contribution.name,
      measuredGrams: Math.round((contribution.grams ?? 0) * scale * factor),
      lowPerServing: portionFactor * (contribution.priceLowNok ?? 0) * factor,
      highPerServing: portionFactor * (contribution.priceHighNok ?? 0) * factor,
      centralPerServing: portionFactor * (contribution.priceCentralNok ?? 0) * factor,
      estimatedFrom: contribution.priceEstimatedFrom,
    }))
    .sort((a, b) => b.centralPerServing - a.centralPerServing);

  const calculationNotes = recipe.ingredients.flatMap(({ lineName, calculationNote }, index) =>
    calculationNote === undefined
      ? []
      : [`${upperFirst(lineName)}: ${shown.lineText(index, calculationNote)}`],
  );

  const coatingLines = recipe.ingredients.filter((line) => line.coating !== undefined);
  const coatingNote =
    coatingLines.length === 0
      ? undefined
      : coatingLines.some((line) => line.coating?.counted === "all_unsourced")
        ? "Panering: Vi har ingen kilde for hvor mye som fester seg på denne maten. Næring og miljø er derfor regnet av alt i oppskriften, også det som blir igjen, og kan være for høyt."
        : "Panering: Næring, miljø, dyrevelferd og etikk er regnet av det som fester seg på maten. Det er et anslag, regnet ut fra panert fisk i Matvaretabellen. Prisen gjelder alt du trenger å kjøpe.";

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

  const time = timeLabel(recipe);
  const planning = planningFacts(recipe);
  // Etikettene på bildet, eller under tittelen når retten ikke har bilde.
  const labels = (
    <>
      {time !== null ? (
        <span className="emd-label">
          <Icon name="clock" size={15} />
          {time}
        </span>
      ) : null}
      <span className="emd-label">
        <Icon name="portions" size={15} />
        {servingsLabel(recipe)}
        {recipe.servingsEstimated ? null : " (oppskrift)"}
      </span>
      <span className="emd-label">
        <Icon name="price" size={15} />
        {priceLabel != null ? `${priceLabel} per porsjon` : "pris mangler"}
      </span>
      {[...recipe.dietChips, ...chips].map((chip) => (
        <Chip key={chip.label} kind={chip.kind} icon={chip.icon}>
          {chip.label}
        </Chip>
      ))}
      {recipe.rating && recipe.rating.count > 0 ? (
        <span className="emd-label">
          <RatingStars average={recipe.rating.average} count={recipe.rating.count} size={16} />
        </span>
      ) : null}
    </>
  );
  // Forbeholdet er en hel setning og får derfor en egen linje, ikke en merkelapp (#714).
  const dietConditionNote = recipe.dietCondition ? (
    <p className="em-muted" style={{ fontSize: 13 }}>
      {recipe.dietCondition}.
    </p>
  ) : null;
  // I forhåndsvisningen på vurderingssiden finnes ikke veiledningssiden ennå (krever publisert
  // oppskrift), så handlingsraden utelates der.
  const actionsRow = adminPreview ? null : (
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 6, alignItems: "center" }}>
      <Link
        href={cookHref(recipe.slug, {
          servings,
          ...(targetKcal === null ? {} : { targetKcal }),
          ...(quantityMode === "practical" ? {} : { quantityMode }),
        })}
        className="em-btn em-btn--primary"
      >
        <Icon name="play" size={15} mono /> Start veiledning
      </Link>
      {favorite ? (
        <FavoriteButton kind="recipe" slug={recipe.slug} active={favorite.active} />
      ) : null}
      {calendar ? (
        <PlanDishButton
          slug={recipe.slug}
          title={recipe.title}
          servings={servings === recipe.servings ? undefined : servings}
          {...calendar}
        />
      ) : null}
    </div>
  );

  const backLink = adminPreview ? null : (
    <Link href="/oppskrifter" className="emd-back">
      <Icon name="back" size={15} /> Oppskrifter
    </Link>
  );

  const pageClassName = adminPreview ? "emd-page emd-page--embed" : "emd-page";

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

      <header className="emd-detailhead emd-maincol">
        <h1 className="emd-h1">{recipe.title}</h1>
        {image ? (
          <HeroPhoto image={image} altFallback={`Bilde av ${recipe.title}`}>
            {labels}
          </HeroPhoto>
        ) : null}
        {recipe.description ? (
          <p className="em-muted emd-detailhead__desc">{recipe.description}</p>
        ) : null}
        {image ? null : <div className="emd-labels">{labels}</div>}
        {dietConditionNote}
        {imageEditor}
        {allUnscored ? null : (
          <a href="#vurderinger" className="emd-detailhead__scores">
            <CompactScores scores={recipe.scores} />
            Se vurderingene
          </a>
        )}
        {actionsRow}
      </header>

      <div className="emd-detail">
        <div className="emd-detail__main">
          <Section
            title="Ingredienser"
            right={
              <Stepper
                text={`${servings} porsj.`}
                value={servings}
                min={1}
                max={Math.max(MAX_SERVINGS, recipe.servings)}
                size={30}
                labels={{ fewer: "Færre porsjoner", more: "Flere porsjoner" }}
                onChange={setServings}
              />
            }
          >
            {servingsContextText ? (
              <p className="em-faint" style={{ fontSize: 14 }}>
                {servingsContextText}
              </p>
            ) : null}
            {baseKcal != null ? (
              <Notes
                label={
                  targetKcal != null
                    ? `Tilpasset et måltid på ${targetKcal} kcal`
                    : "Tilpass til et kaloriantall"
                }
              >
                <div className="emd-kcal">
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
                    Energi i måltidet
                  </label>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <input
                      id="em-kcal-target"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={10}
                      value={targetKcal ?? ""}
                      placeholder={String(Math.round(recipe.personalPortion?.mealKcal ?? baseKcal))}
                      onChange={(event) => {
                        const raw = event.target.value;
                        if (raw === "") {
                          setTargetKcal(null);
                          return;
                        }
                        const parsed = Number(raw);
                        setTargetKcal(Number.isFinite(parsed) && parsed > 0 ? parsed : null);
                      }}
                      className="em-mono emd-kcal__input"
                      aria-describedby="em-kcal-help"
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
                    {targetKcal != null && recipe.personalPortion
                      ? `${targetExplanation(targetKcal, recipe.personalPortion, baseKcal)} Oppskriften gir ellers ${baseKcalText} kcal per porsjon.`
                      : `Oppskriften gir ${baseKcalText} kcal per porsjon. Skriv hvor mange kcal du vil ha i hele måltidet, så tilpasses mengdene.`}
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
              </Notes>
            ) : null}
            <div>
              {groupIngredientsBySection(recipe.ingredients).map((group, groupIndex) => (
                <Fragment key={group.name ?? `uten-seksjon-${groupIndex}`}>
                  {group.name ? <h3 className="em-ingsection">{group.name}</h3> : null}
                  {group.items.map(({ line, index }) => {
                    // Uten mengde å måle opp (ADR 0054), også når mengden bare er et beregningsanslag.
                    const { options, scale: lineScale } = shown.lines[index]!;
                    const note = shown.noteOf(index);
                    const estimate = estimateText(line, lineScale);
                    const current = selectedLineOption(options, units[index]);
                    if (current === null || estimate !== null) {
                      return (
                        <div className="em-ingline" key={index}>
                          <span className="em-ingline__q em-mono" aria-hidden="true" />
                          <IngredientLineText
                            line={line}
                            note={note}
                            name={upperFirst(line.lineName)}
                            asides={[estimate]}
                          />
                        </div>
                      );
                    }
                    const canCycle = options.length > 1;
                    // Avrundede, tetthets-/standardvekt-utledede mål får «~».
                    const approximate = current.derived ? "~" : "";
                    const qtyText = `${approximate}${quantityText(current.quantity, current.quantityMin, displayQuantityFormat(current))}`;
                    // Komplementært mål (Fase 6): vis linjen som BÅDE masse og volum, relativt til enheten
                    // som vises nå – «~X g» for et volum/telt-stykke, «~X ml» for en masse-linje (krever
                    // tetthet). Flipper når brukeren veksler enhet. Se lineComplementaryAside.
                    // En hel pakning sier vekten selv: «3 bokser … à 400 g».
                    const asideMeasure = current.pack
                      ? null
                      : lineComplementaryAside(options, current.key);
                    const aside =
                      asideMeasure != null
                        ? `~${quantityText(asideMeasure.value, asideMeasure.minimum, displayQuantityFormat(asideMeasure))} ${asideMeasure.unit}`
                        : null;
                    const countedWeight = countedWeightText(line, lineScale);
                    return (
                      <div className="em-ingline" key={index}>
                        <span
                          className={`em-ingline__q em-mono${/\p{No}/u.test(qtyText) ? " em-ingline__q--fraction" : ""}`}
                        >
                          {qtyText}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            canCycle &&
                            setUnits({ ...units, [index]: nextLineUnit(options, current.key) })
                          }
                          className="em-ingline__unit em-mono"
                          style={{ cursor: canCycle ? "pointer" : "default" }}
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
                        <IngredientLineText
                          line={line}
                          name={lineNameFor(line, current)}
                          note={note}
                          asides={[
                            current.pack ? packSizeText(current.pack) : aside,
                            countedWeight,
                            line.coating?.counted === "part"
                              ? `ca. ${fmtQty(line.coating.grams * lineScale)} g fester seg (anslag)`
                              : line.coating?.counted === "all"
                                ? "alt fester seg (anslag)"
                                : line.coating
                                  ? "alt er regnet med"
                                  : null,
                          ]}
                        />
                      </div>
                    );
                  })}
                </Fragment>
              ))}
            </div>
            <Notes label="Om mengdene">
              {recipe.weightStandIns.length > 0 ? (
                <p className="em-faint">
                  Omtrentlig vekt, lånt fra en lignende matvare:{" "}
                  {ingredientNameList(
                    recipe.weightStandIns.map(
                      ({ name, from }) => `${lowerFirst(name)} fra «${from}»`,
                    ),
                  )}
                  .
                </p>
              ) : null}
              {calculationNotes.length > 0 ? (
                <p className="em-faint">Slik er mengdene regnet: {calculationNotes.join(". ")}.</p>
              ) : null}
              <p className="em-faint">
                Trykk på enheten for å bytte mål. Mengden er den samme. «~» betyr omtrent, regnet
                fra en vanlig vekt for varen. Vil du ha mengdene regnet helt nøyaktig, kan du velge
                det under <Link href="/konto#mengder">Konto</Link>.
                {recipe.ingredients.some((line) => line.displayQuantityMin !== undefined)
                  ? " Der kilden oppgir et intervall («2–3»), er næring, miljø og pris regnet med høyeste verdi."
                  : null}
              </p>
              {coatingNote ? <p className="em-faint">{coatingNote}</p> : null}
            </Notes>
            <h3 className="em-ingsection">Allergener</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <AllergenInfo allergens={recipe.allergens} />
              <p className="em-faint" style={{ fontSize: 11.5 }}>
                {Object.values(recipe.allergens).every((list) => list.length === 0)
                  ? "Vi fant ingen av de 14 merkepliktige allergenene i ingredienslisten. "
                  : null}
                Allergenene er utledet av ingrediensnavnene og kan være ufullstendige. Sjekk alltid
                pakken hvis du er allergisk.
              </p>
            </div>
          </Section>

          {equipmentGroups.length > 0 ? (
            <Section title="Utstyr">
              <EquipmentGroups groups={equipmentGroups}>
                {(items) => commaList(items.map((item) => item.name))}
              </EquipmentGroups>
            </Section>
          ) : null}

          {structuredSteps.length > 0 ? (
            <StructuredStepList steps={structuredSteps} />
          ) : recipe.preparationSteps.length > 0 || recipe.cookingSteps.length > 0 ? (
            <>
              {recipe.preparationSteps.length > 0 ? (
                <Section title="Forberedelser">
                  <StepList steps={plainSteps(recipe.preparationSteps)} />
                </Section>
              ) : null}
              {recipe.cookingSteps.length > 0 ? (
                <Section title="Tilbereding">
                  <StepList steps={plainSteps(recipe.cookingSteps)} />
                </Section>
              ) : null}
            </>
          ) : (
            <Section title="Fremgangsmåte">
              <StepList steps={plainSteps(recipe.steps)} />
            </Section>
          )}

          {planning.length > 0 ? (
            <Section title="Tid og planlegging">
              <dl className="emd-planning">
                {planning.map(({ label, text }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
              <p className="em-faint" style={{ fontSize: 12.5, marginTop: 10 }}>
                Anslagene er laget av en KI-agent og kontrollert av en annen. Ingen har målt dem på
                kjøkkenet.
              </p>
            </Section>
          ) : null}

          <Section
            title="Vurderinger"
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
              <ScoreList scores={recipe.scores} onWhy={openWhy} />
            )}
            {!allUnscored && recipe.weightMissingIngredients.length > 0 ? (
              <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                Vurderingene er uten {ingredientNameList(recipe.weightMissingIngredients)}, fordi
                vekten mangler.
              </p>
            ) : null}
            {allUnscored
              ? null
              : recipe.uncountedIngredients.map(({ names, reason }) => (
                  <p key={reason} className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                    Vurderingene er uten {ingredientNameList(names)}, {reason}.
                  </p>
                ))}
            <ScoreKey />
          </Section>

          {userRatings ? (
            <Section
              title="Brukervurderinger"
              right={
                <RatingStars average={userRatings.average} count={userRatings.count} size={15} />
              }
            >
              <RecipeUserRatings {...userRatings} />
            </Section>
          ) : null}
        </div>

        <aside className="emd-detail__rail">
          {/* Næringsinnhold med faneknapp-veksling («em-flaps»)
              mellom «Per porsjon» og «Per 100 g». Begge viser absolutt verdi + % av anbefalt inntak. */}
          <div>
            <div style={{ marginBottom: 12 }}>
              <h2 className="emd-sectiontitle">Næringsinnhold</h2>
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
              <div>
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
                    sources={recipe.nutritionSources}
                    referenceSource={HELSEDIR_REFERANSEVERDIER_TAG}
                    coverage={
                      activeNutritionRows
                        ? recipe.nutritionComplete
                          ? "god"
                          : "delvis"
                        : "mangler"
                    }
                  />
                  <Notes label={hasPartialNutritionRow ? "Delsummer: om tallene" : "Om tallene"}>
                    {nutritionMode === "perServing" ? servingsCaveat : null}
                    {baseKcalIsEstimate ? (
                      <p className="em-faint">
                        ~ Energien er ikke fullt kildebelagt for denne oppskriften, så kcal-tallet
                        er et anslag (justert opp for den manglende dekningen). Bruk det som en
                        pekepinn, ikke et eksakt tall.
                      </p>
                    ) : null}
                    {nutritionMode === "perServing" && showKcalRoundingNote ? (
                      <p className="em-faint">
                        * Kcal-målet gjelder hele måltidet, mens tallet her er for denne retten.
                        Mengdene rundes også av, så det kan bli små avvik.
                      </p>
                    ) : null}
                    {hasPartialNutritionRow ? (
                      <p className="em-faint">
                        † Delsum: bare noen av ingrediensene har data for dette næringsstoffet, så
                        det reelle tallet er trolig høyere.
                      </p>
                    ) : null}
                  </Notes>
                </div>
              </div>
            ) : (
              <div className="em-card em-card--pad">
                <NutritionPanel rows={null} coverage="mangler" />
              </div>
            )}
          </div>

          <Section title="Miljø per porsjon">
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
                <Notes label={recipe.environmentComplete ? "Om tallene" : "Minstemål: om tallene"}>
                  {servingsCaveat}
                  {!recipe.environmentComplete ? (
                    <p className="em-faint">
                      {recipe.climateMissingIngredients.length > 0
                        ? `Klimatallet er uten ${ingredientNameList(recipe.climateMissingIngredients)}, så det er et minstemål.`
                        : "Noen ingredienser mangler klimatall ennå, så klimatallet er et minstemål."}
                    </p>
                  ) : null}
                  {hasPartialEnvironmentRow ? (
                    <p className="em-faint">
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

          <Section title="Pris per porsjon">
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
                          borderTop: "1px solid var(--em-line)",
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
                <Notes label={missingPrice?.minimum ? "Minstemål: om prisen" : "Om prisen"}>
                  {servingsCaveat}
                  {missingPrice ? <p className="em-faint">{missingPrice.text}</p> : null}
                  {recipe.priceUncorrectedIngredients.length > 0 ? (
                    <p className="em-faint">
                      {uncorrectedPriceText(recipe.priceUncorrectedIngredients)}
                    </p>
                  ) : null}
                  {recipe.priceEstimatedIngredients.length > 0 ? (
                    <p className="em-faint">
                      {estimatedPriceText(recipe.priceEstimatedIngredients)}
                    </p>
                  ) : null}
                  {recipe.priceUnadjustedIngredients.length > 0 ? (
                    <p className="em-faint">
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
      {recipe.adaptationNotes.length > 0 ? (
        <div className="em-adapted">
          <Notes label="Endret fra kilden">
            {recipe.adaptationNotes.map(({ text, sourceUrl }) => (
              <p key={text} className="em-faint">
                {text}
                {sourceUrl ? (
                  <>
                    {" "}
                    <a href={sourceUrl} className="em-link" target="_blank" rel="noreferrer">
                      Kilden til endringen
                    </a>
                  </>
                ) : null}
              </p>
            ))}
          </Notes>
        </div>
      ) : null}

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
