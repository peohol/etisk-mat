import Link from "next/link";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB, massValueOf } from "@etisk-mat/domain";
import type { EvidenceValueUnit, Ingredient, Score } from "@etisk-mat/domain";
import {
  DEFAULT_REFERENCE_CATEGORY,
  formatReferencePercent,
  percentOfReferenceIntake,
} from "@etisk-mat/scoring";
import {
  CaveatBox,
  Chip,
  describeScoreFactor,
  EmptyInline,
  Icon,
  ScoreRow,
  SourceTag,
} from "@etisk-mat/ui";
import type { IconName, SourceLike } from "@etisk-mat/ui";
import { aliasesFor } from "@/data/ingredients";
import { edibleFractionOf, nutritionTableNote } from "@/data/ingredient-data-borrow";
import {
  ingredientEdiblePrice,
  ingredientPriceView,
  SSB_PRICE_INDEX_SOURCE,
} from "@/data/ingredient-price";
import { fmtDate, fmtSsbMonth } from "@/lib/format-date";
import { formatNok, priceEstimateLabel, unadjustedPriceText } from "@/lib/format-price";
import { roundToSignificantDigits } from "@/lib/format-quantity";
import { servingsLabel } from "@/lib/format-servings";
import {
  isKnownIngredient,
  loadCatalogueIngredientBySlug,
  loadMergedIngredientTarget,
} from "@/data/ingredient-catalogue";
import { publishedIngredientNutrition } from "@/data/published-ingredient-detail";
import { loadActiveBorrowExpansion } from "@/lib/supabase/ingredient-data-borrow";
import { loadActiveWelfareExpansion } from "@/lib/supabase/ingredient-welfare-source";
import { loadActiveDisplayOverrides } from "@/lib/supabase/ingredient-display-override";
import { loadActiveAdminEvidenceByIngredientId } from "@/lib/supabase/ingredient-admin-evidence";
import { loadActivePriceExpansion } from "@/lib/supabase/ingredient-price-snapshot";
import { ingredientImpactScores } from "@/data/ingredient-impact";
import { massFactNotes, type MassFactNote } from "@/data/ingredient-mass-provenance";
import { getLiveIngredientDetail, getLiveIngredients } from "@/data/live-ingredients";
import type { NutritionEvidenceDetail } from "@/data/live-ingredients";
import { EntityThumbnail } from "@/components/EntityThumbnail";
import { FavoriteButton } from "@/components/FavoriteButton";
import { getFavoriteButtonState } from "@/lib/favorites/favorites";
import { publishedRecipeViews, recipesUsingIngredient } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";
import { isCurrentUserAdmin } from "@/lib/supabase/admin-auth";
import {
  loadAllEntityImages,
  loadEntityImageView,
  resolveEntityImageUrl,
} from "@/lib/supabase/entity-image";
import { EntityImageAdmin } from "@/components/entity-image/EntityImageAdmin";
import { buildIngredientAdminExtras } from "@/lib/ingredient-admin-data";
import {
  DataBorrowAdminModule,
  IngredientDisplayAdminModule,
  UnusedIngredientAdminModule,
  WelfareSourceAdminModule,
} from "./IngredientAdminModules";
import { HeroImageOverlay } from "@/components/entity-image/HeroImageOverlay";
import { AgentFillRemovalModule } from "./AgentFillRemovalModule";
import { currentPriceSnapshots } from "@etisk-mat/domain";
import { loadIngredientPriceSnapshots } from "@/lib/supabase/ingredient-price-snapshot";
import { isAgentEnvironmentFill } from "@/lib/agent-api/agent-fill";

export const metadata: Metadata = {
  title: "Ingrediensdetalj – Etisk mat",
};

export const dynamic = "force-dynamic";

// Kildemerker (ikon + navn) som lenker til kildekortet på /kilder.
const MATVARETABELLEN_TAG: SourceLike = {
  id: "src-matvaretabellen",
  title: "Matvaretabellen",
  approvalStatus: "approved",
};
const KASSALAPP_TAG: SourceLike = {
  id: "src-kassalapp",
  title: "Kassalapp",
  approvalStatus: "approved",
};
// Kilde for «% av anbefalt daglig inntak» (referanseverdiene). Lenker til kildekortet på /kilder.
const HELSEDIR_REFERANSEVERDIER_TAG: SourceLike = {
  id: "src-helsedir-referanseverdier",
  title: "Helsedirektoratet",
  approvalStatus: "approved",
};

const UNIT_LABELS_NB: Record<string, string> = {
  kcal: "Energi (kcal)",
  kJ: "Energi (kJ)",
  g_protein: "Protein",
  g_fat: "Fett",
  g_saturated_fat: "Mettet fett",
  g_carbohydrate: "Karbohydrat",
  g_total_sugar: "Sukkerarter (totalt)",
  g_sugar: "Sukkerarter",
  g_added_sugar: "Tilsatt sukker",
  g_fiber: "Kostfiber",
  g_salt: "Salt",
  // Mikronæringsstoffer (ADR 0100).
  mg_iron: "Jern",
  mg_zinc: "Sink",
  mg_calcium: "Kalsium",
  mg_magnesium: "Magnesium",
  mg_potassium: "Kalium",
  µg_folate: "Folat",
  µg_b12: "Vitamin B12",
  µg_vitamin_d: "Vitamin D",
  mg_vitamin_c: "Vitamin C",
  mg_vitamin_e: "Vitamin E",
  µg_vitamin_a_rae: "Vitamin A (RAE)",
  µg_iodine: "Jod",
  µg_selenium: "Selen",
};

function formatValue(unit: string, value: number): string {
  // 2 gjeldende siffer + norsk desimalkomma (samme avrunding som ingredienslisten). F.eks. 4,2 / 35 / 1100.
  const number = String(roundToSignificantDigits(value)).replace(".", ",");
  if (unit === "kcal" || unit === "kJ") return `${number} ${unit}`;
  // Mikronæring oppgis i mg/µg; makroer i gram. Avrundingen er den samme for alle.
  if (unit.startsWith("mg_")) return `${number} mg`;
  if (unit.startsWith("µg_")) return `${number} µg`;
  return `${number} g`;
}

function fmtQty(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)).replace(".", ",");
}

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  /** Vises bare i layouter med ikon i seksjonsoverskriftene. */
  icon: IconName;
  children: ReactNode;
}) {
  return (
    <section className="em-card em-card--pad emd-section lx-section">
      <div className="lx-sechead lx-contents">
        <Icon name={icon} size={24} className="lx-only lx-sechead__icon" />
        <h2 className="em-display" style={{ fontSize: 19 }}>
          {title}
        </h2>
      </div>
      {children}
    </section>
  );
}

function conversionsFor(ingredient: Ingredient): [string, string][] {
  const rows: [string, string][] = [];
  if (ingredient.densityGramPerMl) {
    rows.push(["Tetthet", `${String(ingredient.densityGramPerMl).replace(".", ",")} g/ml`]);
    rows.push(["1 ts (5 ml)", `${fmtQty(5 * ingredient.densityGramPerMl)} g`]);
    rows.push(["1 ss (15 ml)", `${fmtQty(15 * ingredient.densityGramPerMl)} g`]);
    rows.push(["1 dl (100 ml)", `${fmtQty(100 * ingredient.densityGramPerMl)} g`]);
  }
  if (ingredient.gramPerPiece) rows.push(["1 stk", `${ingredient.gramPerPiece} g (anslått)`]);
  const gramPerSlice = massValueOf(ingredient, "gramPerCountedUnit.skive");
  if (gramPerSlice) rows.push(["1 skive", `${fmtQty(gramPerSlice)} g (anslått)`]);
  return rows;
}

const MASS_FACT_LABEL: Record<MassFactNote["attribute"], string> = {
  densityGramPerMl: "Vekten per volum",
  gramPerPiece: "Vekten per stykk",
  "gramPerCountedUnit.skive": "Vekten per skive",
};

/** Kilden til hvert tall på «Volum og vekt»-kortet. En lånt vekt merkes for seg, med hvor den er lånt fra. */
function MassFactSources({
  notes,
  densityFrom,
}: {
  notes: MassFactNote[];
  /** Datalån av tetthet (ADR 0130): den er kildebelagt via en lignende ingrediens. */
  densityFrom?: { slug: string; name: string } | null;
}) {
  const sources = new Map(
    notes.flatMap(({ provenance }) =>
      provenance?.sourceId ? [[provenance.sourceId, provenance.sourceTitle] as const] : [],
    ),
  );
  return (
    <>
      {notes.map(({ attribute, status, provenance }) => {
        if (status === "sourced") return null;
        const label = MASS_FACT_LABEL[attribute];
        return (
          <p className="em-faint" key={attribute} style={{ fontSize: 11.5, marginTop: 4 }}>
            {status === "stand_in" ? (
              <>
                {label} er lest av{" "}
                {provenance?.standInFoodName
                  ? `«${provenance.standInFoodName}»`
                  : "en lignende matvare"}{" "}
                og er omtrentlig.
              </>
            ) : attribute === "densityGramPerMl" && densityFrom ? (
              <>
                {label} er lånt fra{" "}
                <Link
                  href={`/ingredienser/${densityFrom.slug}`}
                  style={{ color: "var(--em-clay)", textDecoration: "underline" }}
                >
                  {densityFrom.name} →
                </Link>
              </>
            ) : (
              `${label} brukes til omregning, men mangler en egen kilde ennå.`
            )}
          </p>
        );
      })}
      {sources.size > 0 ? (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 4, marginTop: 4 }}>
          {[...sources].map(([id, title]) => (
            <SourceTag key={id} source={{ id, title, approvalStatus: "approved" }} />
          ))}
        </div>
      ) : null}
    </>
  );
}

async function usedInRecipes(ingredientId: string) {
  return recipesUsingIngredient(ingredientId, await publishedRecipeViews());
}

function NutritionEvidence({ evidence }: { evidence: NutritionEvidenceDetail[] }) {
  if (evidence.length === 0) {
    return (
      <EmptyInline
        icon="missing"
        title="Ingen næringsdata ennå"
        text="Vi mangler næringsdata for denne ingrediensen, så vi viser ingen tall her."
      />
    );
  }
  // «% av anbefalt daglig inntak» ved siden av den absolutte per-100-g-verdien. I v1 brukes kategorien
  // «Generell (18–70 år)»; systemet er klart for flere kategorier (ADR 0102).
  const percentFor = (item: NutritionEvidenceDetail) =>
    percentOfReferenceIntake(
      item.valueUnit as EvidenceValueUnit,
      item.value,
      DEFAULT_REFERENCE_CATEGORY,
    );
  return (
    <div className="em-nutri">
      {evidence.map((item) => {
        const pct = percentFor(item);
        return (
          <div className="em-nutri__row" key={item.valueUnit}>
            <span>{UNIT_LABELS_NB[item.valueUnit] ?? item.valueUnit}</span>
            <span className="em-nutri__v">
              <b className="em-mono">{formatValue(item.valueUnit, item.value)}</b>
              {pct ? (
                <span className="em-faint em-nutri__pct em-mono">
                  {formatReferencePercent(pct.percent)}
                </span>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Vises «% av anbefalt daglig inntak» for minst ett av næringsbevisene? (Styrer undertittel + kilde.) */
function hasReferencePercent(evidence: NutritionEvidenceDetail[]): boolean {
  return evidence.some(
    (item) =>
      percentOfReferenceIntake(
        item.valueUnit as EvidenceValueUnit,
        item.value,
        DEFAULT_REFERENCE_CATEGORY,
      ) !== null,
  );
}

/** Forklarbar helseskår (health@1.1.0) beregnet fra bevisene over. Viser delskårer og forbehold. */
function HealthScoreSection({ score, sources }: { score: Score; sources: SourceLike[] }) {
  const described = score.explanation.factors.filter((factor) => factor.value != null);
  const hasMissing = described.length < score.explanation.factors.length;
  return (
    <Section title="Helseskår (beregnet)" icon="health">
      <ScoreRow dimension="health" score={score} />
      {described.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {described.map((factor) => (
            <div key={factor.label} className="em-factor em-factor--pos">
              <span className="em-factor__sign">
                <Icon name="check" size={11} />
              </span>
              <div style={{ fontSize: 13.5, fontWeight: 500 }}>
                {describeScoreFactor("health", factor, "ingredient")}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span className="em-faint" style={{ fontSize: 12 }}>
          Regnet ut fra næringsinnholdet over
        </span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {sources.map((source) => (
            <SourceTag key={source.id} source={source} />
          ))}
        </div>
      </div>
      {hasMissing ? (
        <CaveatBox icon="info">
          Det er også andre ting som påvirker hvor sunn ingrediensen er, men det har vi ikke gode
          nok data på ennå. Vi jobber med saken.
        </CaveatBox>
      ) : null}
    </Section>
  );
}

/**
 * Forklarbar dimensjonsskår (miljø/dyrevelferd) fra kildebelagte bevis – speiler helse-seksjonen.
 * Viser delskårer og kildemerkene skåren faktisk brukte (provenance, CLAUDE.md).
 */
function DimensionScoreSection({
  title,
  dimension,
  score,
  sources,
  footerText,
  missingText,
  footer,
}: {
  title: string;
  dimension: "environment" | "welfare";
  score: Score | null;
  sources: SourceLike[];
  footerText: string;
  /** Vises når skår mangler (ærlig «Ikke vurdert»-tilstand, ADR 0093/0094). */
  missingText: string;
  /** Valgfri embedd (f.eks. admin «fyll hull»-modul) nederst i kortet. */
  footer?: ReactNode;
}) {
  const described = score ? score.explanation.factors.filter((factor) => factor.value != null) : [];
  return (
    <Section title={title} icon={dimension}>
      <ScoreRow dimension={dimension} score={score ?? undefined} />
      {described.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {described.map((factor) => (
            <div key={factor.label} className="em-factor em-factor--pos">
              <span className="em-factor__sign">
                <Icon name="check" size={11} />
              </span>
              <div style={{ fontSize: 13.5, fontWeight: 500 }}>
                {describeScoreFactor(dimension, factor, "ingredient")}
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span className="em-faint" style={{ fontSize: 12 }}>
          {score ? footerText : missingText}
        </span>
        {score && sources.length > 0 ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {sources.map((source) => (
              <SourceTag key={source.id} source={source} />
            ))}
          </div>
        ) : null}
      </div>
      {footer}
    </Section>
  );
}

export default async function IngredientDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Aktive datalån (DB∪seed, ADR 0131): brukes både til lånt næring/«lånt fra X»-banner og til å sette
  // lånt tetthet på katalog-ingrediensen, så admin-innlagte lån slår ut her uten ny deploy.
  // Ingrediensen fra den ene katalogen (#608), med lånt tetthet og redaktørens navn og kategori.
  const [
    borrowExpansion,
    welfareExpansion,
    adminEvidence,
    ingredient,
    displayOverrides,
    priceExpansion,
  ] = await Promise.all([
    loadActiveBorrowExpansion(),
    loadActiveWelfareExpansion(),
    loadActiveAdminEvidenceByIngredientId(),
    loadCatalogueIngredientBySlug(slug),
    loadActiveDisplayOverrides(),
    loadActivePriceExpansion(),
  ]);

  if (!ingredient) {
    // Et utkast som er slått sammen med en annen ingrediens: vis målet.
    const target = await loadMergedIngredientTarget(slug);
    if (target) redirect(`/ingredienser/${encodeURIComponent(target.slug)}`);
    if ((await getLiveIngredients()).status !== "error") notFound();
    return (
      <div className="emd-page">
        <Link href="/ingredienser" className="emd-back">
          <Icon name="back" size={15} /> Ingredienser
        </Link>
        <CaveatBox warn>Kunne ikke hente ingrediensen akkurat nå. Prøv igjen senere.</CaveatBox>
      </div>
    );
  }
  // Kjente ingredienser (korpus og utkast) har tall og fyllinger på fil-id-en, også før de er i en
  // publisert oppskrift. Bare en ingrediens som KUN finnes i databasen, vises fra egne databasebevis.
  const known = isKnownIngredient(ingredient.id);
  const live = known ? null : await getLiveIngredientDetail(slug);
  const liveDetail = live?.status === "ok" ? live.detail : null;

  const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
  // Næring + helseskår: fra Matvaretabellen-korpuset for katalog-ingredienser, ellers fra databasen.
  const corpus = known
    ? publishedIngredientNutrition(
        ingredient,
        borrowExpansion,
        welfareExpansion.welfareEvidenceByIngredientId,
        adminEvidence,
      )
    : null;
  const evidence = corpus ? corpus.evidence : (liveDetail?.evidence ?? []);
  // Kildemerker for næringsradene: korpus-stien utleder dem (Matvaretabellen og/eller admin-innlagt,
  // så manuelt fylte rader ikke feilattribueres); live-stien er Matvaretabellen-basert.
  const nutritionSources = corpus ? corpus.nutritionSources : [MATVARETABELLEN_TAG];
  // Deklarativt datalån (ADR 0130): «lånt fra X»-forklaring når næring/tetthet er lånt fra en lignende
  // ingrediens (f.eks. limesaft ← sitronsaft). Bygges til menneskelesbare setninger med kildelenke.
  const borrow = corpus?.borrow ?? null;
  const tableNote = nutritionTableNote(ingredient.canonicalName, borrow);
  const borrowSentences: {
    text: string;
    lender: { name: string; slug: string };
    likeness: string;
  }[] = [];
  const similar = "som er svært lik";
  // Samme matvare under et annet navn (#683) skal ikke omtales som en lignende vare.
  const nutritionLikeness =
    borrow?.nutritionMatch === "same_food" ? "som er samme matvare" : similar;
  if (
    borrow?.nutritionFrom &&
    borrow.densityFrom &&
    borrow.nutritionFrom.id === borrow.densityFrom.id
  ) {
    borrowSentences.push({
      text: `Vi mangler egne nærings- og tetthetsdata for ${ingredient.canonicalName}, så vi har lånt dem fra`,
      lender: borrow.nutritionFrom,
      likeness: nutritionLikeness,
    });
  } else {
    if (borrow?.nutritionFrom) {
      borrowSentences.push({
        text: `Vi mangler næringsinnhold for ${ingredient.canonicalName}, så vi har lånt det fra`,
        lender: borrow.nutritionFrom,
        likeness: nutritionLikeness,
      });
    }
    if (borrow?.densityFrom) {
      borrowSentences.push({
        text: `Vi mangler tetthetsdata for ${ingredient.canonicalName}, så vi har lånt dem fra`,
        lender: borrow.densityFrom,
        likeness: "som veier omtrent like mye",
      });
    }
  }
  // Vises «% av anbefalt daglig inntak» i det hele tatt? (Styrer undertittel + Helsedir-kilden.)
  const showsNutritionPercent = hasReferencePercent(evidence);
  const healthScore = corpus ? corpus.healthScore : (liveDetail?.healthScore ?? null);
  // Kildemerker for helseskåren: korpus-stien utleder dem fra bevisene skåren faktisk brukte (så en
  // admin-fylt skår ikke feilattribueres); live-stien er Matvaretabellen-basert.
  const healthScoreSources = corpus ? corpus.healthScoreSources : [MATVARETABELLEN_TAG];
  // Miljø/velferd: for en kjent ingrediens fra `@etisk-mat/impact` og fyllingene (nøklet på fil-id-en).
  // En ingrediens som bare finnes i databasen, har bevisene der.
  const impact = liveDetail
    ? liveDetail.impact
    : ingredientImpactScores(
        ingredient,
        welfareExpansion.welfareEvidenceByIngredientId,
        adminEvidence,
      );
  const environmentScore = impact.environmentScore;
  const environmentSources = impact.environmentSources;
  const welfareScore = impact.welfareScore;
  const welfareSources = impact.welfareSources;
  // Velferd vises bare når den er RELEVANT (animalsk); plante-ingredienser får ingen velferds-boks.
  const welfareApplicable = impact.welfareApplicable;
  const conversions = conversionsFor(ingredient);
  const massNotes = massFactNotes(
    ingredient,
    borrowExpansion.snapshotMassSourcesByIngredientId.get(ingredient.id),
  );
  // «Brukes i» skal ikke lenke til skjulte/slettede oppskrifter (admin-overlegg, ADR 0085), og får
  // et miniatyrbilde (ADR 0150) fra samme bildekart som resten av siden.
  const recipeVisibility = await loadRecipeVisibility();
  const usedInImages = await loadAllEntityImages();
  const usedIn = (await usedInRecipes(ingredient.id))
    .filter((recipe) => isRecipeSlugVisible(recipe.slug, recipeVisibility))
    .map((recipe) => ({
      ...recipe,
      imageUrl: resolveEntityImageUrl(usedInImages, "recipe", recipe.id) ?? undefined,
    }));
  // Pris: katalog-ingrediens fra Kassalapp-snapshot/admin-bundle (korpus-nøklet); live-ingrediens fra
  // sine `price`-bevis i Supabase (samme korpus-uavhengige mønster som miljø/velferd over, Fase 5).
  const price = liveDetail
    ? // Versjonert prisrad (ADR 0177) foran live-ingrediensens egne prisbevis.
      priceExpansion.observationByIngredientId.has(ingredient.id)
      ? ingredientPriceView(ingredient.id, [], priceExpansion)
      : liveDetail.priceView
    : ingredientPriceView(ingredient.id, adminEvidence.get(ingredient.id) ?? [], priceExpansion);
  // Pris vises som spenn (kr/kg) som standard, med «Typisk»-hovedtallet under – samme mønster som
  // oppskriftene (lang tankestrek, avrunding, «per», ingen konkrete varenavn).
  const priceKgLabel = price
    ? priceEstimateLabel({
        pricePerServingNok: price.nokPerKg,
        priceRangeLowNok: price.nokPerKgLow,
        priceRangeHighNok: price.nokPerKgHigh,
      })
    : null;
  const ediblePrice = price
    ? ingredientEdiblePrice(price, edibleFractionOf(ingredient.id, borrowExpansion))
    : null;
  const estimatedPrice = price?.adjustment?.kind === "adjusted" ? price.adjustment : null;
  // Butikkprisen er for gammel til å brukes, så varen mangler pris.
  const expiredPriceDate =
    price === null && priceExpansion.adjustmentByIngredientId.get(ingredient.id)?.kind === "expired"
      ? priceExpansion.storedByIngredientId.get(ingredient.id)?.sourcePriceDate
      : null;
  const hasPriceBand = price != null && price.nokPerKgLow != null && price.nokPerKgHigh != null;
  // Favorittknapp kun for innlogget bruker (null ellers).
  const favorite = await getFavoriteButtonState("ingredient", slug);

  // Datahull fylles av systemet selv (ADR 0177/0190); admin får ingen «fyll hull»-skjemaer her, bare
  // muligheten til å fjerne eller endre en verdi som allerede står.
  const isAdmin = await isCurrentUserAdmin();
  // Ingrediensens bilde (ADR 0150) – admin legger inn/bytter/fjerner det direkte i headeren.
  const image = await loadEntityImageView("ingredient", ingredient.id);
  // Admin-tilleggene (ADR 0152): datalån, kildedyr og «ikke i bruk» redigeres direkte på siden.
  const adminExtras = isAdmin
    ? await buildIngredientAdminExtras({ ingredientId: ingredient.id })
    : null;
  // Klimatall systemet la inn selv (ADR 0177): redaktøren kan fjerne dem fra klimakortet.
  const environmentFilledByAgent =
    isAdmin &&
    isAgentEnvironmentFill(
      (adminEvidence.get(ingredient.id) ?? []).filter((item) => item.dimension === "environment"),
    );

  // Pris systemet la inn selv (ADR 0177/0179): redaktøren kan trekke den tilbake fra priskortet.
  // Id-en sendes med, så fjerningen bare treffer den versjonen redaktøren ser.
  const currentPrice = isAdmin
    ? currentPriceSnapshots(await loadIngredientPriceSnapshots()).get(ingredient.id)
    : undefined;
  const agentPriceSnapshotId = currentPrice?.origin === "agent" ? currentPrice.id : null;

  // Meta-raden (dekning + tetthet + favoritt) gjenbrukes i begge oppsettene (med/uten bilde).
  const metaChips = (
    <div
      className="lx-hero__chips"
      style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" }}
    >
      <Chip
        kind={evidence.length > 0 ? "good" : "missing"}
        icon={evidence.length > 0 ? "check" : "missing"}
      >
        {evidence.length > 0 ? "God dekning" : "Mangler næringsdata"}
      </Chip>
      {ingredient.densityGramPerMl ? (
        <Chip kind="neutral" icon="info">
          {String(ingredient.densityGramPerMl).replace(".", ",")} g/ml
        </Chip>
      ) : null}
      {favorite ? <FavoriteButton kind="ingredient" slug={slug} active={favorite.active} /> : null}
    </div>
  );

  return (
    <div className="emd-page lx-page lx-page--ingredient">
      <Link href="/ingredienser" className="emd-back">
        <Icon name="back" size={15} /> Ingredienser
      </Link>

      {/* Den statiske beskrivelsen til en låntaker-ingrediens (limesaft/kajennepepper) er bakt ved
          generering og hardkoder seed-utlåneren. Når et aktivt lån finnes (seed ELLER en DB-overstyring),
          er den dynamiske «lånt fra X»-forklaringen under fasiten – så vi skjuler den statiske teksten
          for å unngå motstridende utlåner-info etter en admin-endring (ADR 0131, Codex P2). */}
      <header
        className={`lx-hero${image ? "" : " lx-hero--plain"}`}
        style={{ marginBottom: 26, maxWidth: 760 }}
      >
        {image ? (
          <>
            {/* Med bilde: kategori + navn oppå bildet (øverst venstre), meta nederst venstre
                i glass-overlegg (ADR 0150-layout). */}
            <HeroImageOverlay
              image={image}
              altFallback={`Bilde av ${ingredient.canonicalName}`}
              top={
                <div>
                  <span className="em-eyebrow">
                    {INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}
                  </span>
                  <h1 className="emd-h1" style={{ marginTop: 4 }}>
                    {ingredient.canonicalName}
                  </h1>
                </div>
              }
              bottom={metaChips}
            />
            {aliases.length > 0 ? (
              <p className="em-faint lx-hero__aliases" style={{ fontSize: 13, marginTop: 12 }}>
                Også kjent som: {aliases.join(", ")}
              </p>
            ) : null}
            {ingredient.description && !borrow ? (
              <p className="em-muted lx-hero__desc" style={{ fontSize: 15.5, marginTop: 10 }}>
                {ingredient.description}
              </p>
            ) : null}
            {isAdmin ? (
              <EntityImageAdmin
                entityType="ingredient"
                entityId={ingredient.id}
                slug={slug}
                entityName={ingredient.canonicalName}
                hasImage={image !== null}
              />
            ) : null}
          </>
        ) : (
          <>
            {/* Uten bilde: klassisk stablet layout. */}
            <span className="em-eyebrow">{INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}</span>
            <h1 className="emd-h1" style={{ fontSize: 36, marginTop: 6 }}>
              {ingredient.canonicalName}
            </h1>
            {aliases.length > 0 ? (
              <p className="em-faint" style={{ fontSize: 13, marginTop: 6 }}>
                Også kjent som: {aliases.join(", ")}
              </p>
            ) : null}
            {ingredient.description && !borrow ? (
              <p className="em-muted lx-hero__desc" style={{ fontSize: 15.5, marginTop: 10 }}>
                {ingredient.description}
              </p>
            ) : null}
            {isAdmin ? (
              <EntityImageAdmin
                entityType="ingredient"
                entityId={ingredient.id}
                slug={slug}
                entityName={ingredient.canonicalName}
                hasImage={image !== null}
              />
            ) : null}
            <div style={{ marginTop: 14 }}>{metaChips}</div>
          </>
        )}
      </header>

      {/* Admin (ADR 0152): endre visningsnavn og kategori direkte på siden. */}
      {isAdmin ? (
        <IngredientDisplayAdminModule
          ingredientId={ingredient.id}
          slug={slug}
          currentName={ingredient.canonicalName}
          currentCategory={ingredient.category}
          hasOverride={displayOverrides.has(ingredient.id)}
        />
      ) : null}

      {borrowSentences.length > 0 || tableNote ? (
        <div
          className="em-card em-card--pad"
          style={{ marginBottom: 22, maxWidth: 760, borderLeft: "3px solid var(--em-clay)" }}
        >
          {tableNote ? <p style={{ margin: 0, fontSize: 14 }}>{tableNote}</p> : null}
          {borrowSentences.map((sentence) => (
            <p key={sentence.lender.slug} style={{ margin: 0, fontSize: 14 }}>
              {sentence.text}{" "}
              <Link
                href={`/ingredienser/${sentence.lender.slug}`}
                style={{ color: "var(--em-clay)", textDecoration: "underline" }}
              >
                {sentence.lender.name} →
              </Link>
              , {sentence.likeness}.
            </p>
          ))}
        </div>
      ) : null}

      <div className="emd-detail">
        <div className="emd-detail__main">
          <Section title="Næringsinnhold per 100 g" icon="energy">
            {showsNutritionPercent ? (
              <p
                className="em-faint"
                style={{
                  fontSize: 12.5,
                  margin: "2px 0 12px",
                  lineHeight: "var(--em-leading-tight)",
                }}
              >
                (absolutt mengde og % av anbefalt daglig inntak)
              </p>
            ) : null}
            <NutritionEvidence evidence={evidence} />
            {evidence.length > 0 ? (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
                {nutritionSources.map((source) => (
                  <SourceTag key={source.id} source={source} />
                ))}
                {showsNutritionPercent ? (
                  <SourceTag source={HELSEDIR_REFERANSEVERDIER_TAG} />
                ) : null}
              </div>
            ) : null}
            {/* Admin (ADR 0152/0190): et aktivt datalån kan endres eller fjernes her. Manglende data
                fyller systemet selv, så modulen vises ikke for et åpent hull. */}
            {adminExtras?.borrow ? (
              <DataBorrowAdminModule
                ingredientId={ingredient.id}
                slug={slug}
                lenders={adminExtras.lenders}
                current={adminExtras.borrow}
                missingNutrition={evidence.length === 0}
                missingDensity={ingredient.densityGramPerMl === undefined}
              />
            ) : null}
          </Section>

          {healthScore ? (
            <HealthScoreSection score={healthScore} sources={healthScoreSources} />
          ) : null}

          {/* Miljø er alltid relevant (korpus-uavhengig, Fase 5): vis skår der vi har bevis – også for
              en live-ingrediens utenfor korpuset – ellers ærlig «Ikke vurdert». */}
          <DimensionScoreSection
            title="Miljøskår (beregnet)"
            dimension="environment"
            score={environmentScore}
            sources={environmentSources}
            footerText="Klimagass, arealbruk og biodiversitet fra livsløpsdata"
            missingText="Vi mangler gode nok miljødata for denne ingrediensen ennå. Vi jobber med saken."
            footer={
              environmentFilledByAgent ? (
                <AgentFillRemovalModule
                  ingredientId={ingredient.id}
                  slug={slug}
                  dimension="environment"
                />
              ) : null
            }
          />

          {/* Velferd kun for animalske ingredienser (relevant); plante → ingen boks. Et kildedyr
              som allerede står, kan admin endre i kortet (ADR 0152); manglende velferd fyller
              systemet selv (ADR 0190). */}
          {welfareApplicable ? (
            <DimensionScoreSection
              title="Dyrevelferdsskår (beregnet)"
              dimension="welfare"
              score={welfareScore}
              sources={welfareSources}
              footerText="Vurdert etter Welfare Quality-prinsippene"
              missingText="Vi mangler gode nok dyrevelferdsdata for denne ingrediensen ennå. Vi jobber med saken."
              footer={
                adminExtras?.welfare ? (
                  <WelfareSourceAdminModule
                    ingredientId={ingredient.id}
                    slug={slug}
                    current={adminExtras.welfare}
                    eligible={adminExtras.welfareEligible}
                    {...(adminExtras.welfareIneligibleReason
                      ? { ineligibleReason: adminExtras.welfareIneligibleReason }
                      : {})}
                  />
                ) : null
              }
            />
          ) : null}

          {usedIn.length > 0 ? (
            <Section title="Brukes i" icon="book">
              <div className="emd-cards lx-ingcards">
                {usedIn.map((recipe) => (
                  <Link
                    key={recipe.id}
                    href={`/oppskrifter/${recipe.slug}`}
                    className="em-card em-card--pad lx-ingcard"
                    style={{
                      textDecoration: "none",
                      color: "inherit",
                      display: "flex",
                      alignItems: "center",
                      gap: 11,
                    }}
                  >
                    <EntityThumbnail
                      imageUrl={recipe.imageUrl}
                      icon="book"
                      size={30}
                      className="em-srcrow__icon"
                    />
                    <div style={{ flex: 1 }}>
                      <div className="lx-ingcard__name" style={{ fontWeight: 600, fontSize: 14 }}>
                        {recipe.title}
                      </div>
                      <div className="em-faint lx-ingcard__alias" style={{ fontSize: 12 }}>
                        {servingsLabel(recipe)}
                      </div>
                    </div>
                    <Icon name="chevron" size={14} style={{ color: "var(--em-ink-3)" }} />
                  </Link>
                ))}
              </div>
            </Section>
          ) : null}
        </div>

        <aside className="emd-detail__rail">
          {/* Pris-kortet vises ALLTID (Fase 5): finnes pris → tallet; ellers en ærlig «mangler pris»-
              melding for ALLE brukere (som miljø/velferd). Manglende pris fyller systemet selv (ADR 0190). */}
          <Section title="Kilopris" icon="price">
            {price ? (
              <>
                <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span className="em-display" style={{ fontSize: 24 }}>
                    {priceKgLabel}
                  </span>
                  {estimatedPrice ? (
                    <Chip kind="neutral" icon="info">
                      Anslått
                    </Chip>
                  ) : null}
                </div>
                {hasPriceBand ? (
                  <p className="em-faint" style={{ fontSize: 12.5, marginTop: 4 }}>
                    Typisk {formatNok(price.nokPerKg)} kr
                  </p>
                ) : null}
                {ediblePrice ? (
                  <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                    {ediblePrice.kind === "corrected"
                      ? `Prisen gjelder hel vare. Omtrent ${ediblePrice.ediblePercent} % er spiselig (regnet fra Matvaretabellen), så oppskriftene regner med ca. ${formatNok(ediblePrice.nokPerKg)} kr per kilo spiselig vare.`
                      : "Vi vet ikke hvor mye av varen som er skall, stein eller lignende. Oppskriftene bruker derfor kiloprisen som den er."}
                  </p>
                ) : null}
                <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                  {estimatedPrice
                    ? `Butikkprisen var ca. ${formatNok(estimatedPrice.storeNokPerKg)} kr ${fmtDate(estimatedPrice.priceDate)}. Den er justert til ${fmtSsbMonth(estimatedPrice.toMonth)} med prisutviklingen for «${estimatedPrice.groupLabel}» (SSB)`
                    : price.priceDate
                      ? `Butikkpris fra ${fmtDate(price.priceDate)}`
                      : `Sist sjekket ${fmtDate(price.retrievedAt)}`}
                  {price.storeCount
                    ? ` · ${price.storeCount} ${price.storeCount === 1 ? "butikk" : "butikker"}`
                    : ""}{" "}
                  · varierer med butikk og sesong
                </p>
                {price.adjustment?.kind === "unadjusted" ? (
                  <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                    {unadjustedPriceText([ingredient.canonicalName])}
                  </p>
                ) : null}
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                  {/* Admin-innlagt pris bærer egen kilde; Kassalapp-snapshotet bruker standardmerket. */}
                  <SourceTag source={price.source ?? KASSALAPP_TAG} />
                  {estimatedPrice ? <SourceTag source={SSB_PRICE_INDEX_SOURCE} /> : null}
                </div>
              </>
            ) : (
              <p className="em-faint" style={{ fontSize: 12.5 }}>
                {expiredPriceDate
                  ? `Vi mangler en fersk pris. Den siste butikkprisen vi har, er fra ${fmtDate(expiredPriceDate)} og er for gammel til å brukes.`
                  : "Vi mangler prisdata for denne ingrediensen ennå. Vi jobber med saken."}
              </p>
            )}
            {agentPriceSnapshotId ? (
              <AgentFillRemovalModule
                ingredientId={ingredient.id}
                slug={slug}
                dimension="price"
                expected={agentPriceSnapshotId}
              />
            ) : null}
          </Section>

          {/* Admin (ADR 0152): når vekt-/tetthetsdata mangler helt, finnes ikke «Volum og vekt»-
              kortet – da ligger lånemuligheten i næringskortet (samme modul dekker begge). */}

          {conversions.length > 0 ? (
            <Section title="Volum og vekt" icon="measuringJug">
              <div className="em-nutri">
                {conversions.map(([label, value]) => (
                  <div className="em-nutri__row" key={label}>
                    <span>{label}</span>
                    <b className="em-mono">{value}</b>
                  </div>
                ))}
              </div>
              <MassFactSources notes={massNotes} densityFrom={borrow?.densityFrom} />
            </Section>
          ) : null}
        </aside>
      </div>

      {/* Admin (ADR 0152): «ikke i bruk»-melding nederst, med sletting for databasens egne rader. */}
      {adminExtras?.unused ? (
        <UnusedIngredientAdminModule
          ingredientId={ingredient.id}
          name={ingredient.canonicalName}
          deletable={adminExtras.deletable}
          dependentBorrowerCount={adminExtras.dependentBorrowerCount}
        />
      ) : null}
    </div>
  );
}
