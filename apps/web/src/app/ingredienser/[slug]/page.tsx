import Link from "next/link";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { INGREDIENT_CATEGORY_LABELS_NB } from "@etisk-mat/domain";
import type { Ingredient, Score } from "@etisk-mat/domain";
import { CaveatBox, Chip, ConfidenceMeter, EmptyInline, Icon, ScoreRow } from "@etisk-mat/ui";
import { aliasesFor } from "@/data/ingredients";
import { ingredientPriceView } from "@/data/ingredient-price";
import { formatNok, priceEstimateLabel } from "@/lib/format-price";
import { publishedIngredientBySlug } from "@/data/published-ingredients";
import { publishedIngredientNutrition } from "@/data/published-ingredient-detail";
import { massFactProvenanceFor } from "@/data/ingredient-mass-provenance";
import { getLiveIngredientDetail } from "@/data/live-ingredients";
import type { NutritionEvidenceDetail } from "@/data/live-ingredients";
import { FavoriteButton } from "@/components/FavoriteButton";
import { getFavoriteButtonState } from "@/lib/favorites/favorites";
import { publishedRecipeViews } from "@/lib/recipe-data";
import { isRecipeSlugVisible, loadRecipeVisibility } from "@/lib/recipe-visibility";

export const metadata: Metadata = {
  title: "Ingrediensdetalj – Etisk mat",
};

export const dynamic = "force-dynamic";

const UNIT_LABELS_NB: Record<string, string> = {
  kcal: "Energi (kcal)",
  kJ: "Energi (kJ)",
  g_protein: "Protein",
  g_fat: "Fett",
  g_saturated_fat: "Mettet fett",
  g_carbohydrate: "Karbohydrat",
  g_sugar: "Sukkerarter",
  g_fiber: "Kostfiber",
  g_salt: "Salt",
};

function formatValue(unit: string, value: number): string {
  if (unit === "kcal" || unit === "kJ") return `${Math.round(value)} ${unit}`;
  return `${Number(value.toFixed(1)).toLocaleString("nb-NO")} g`;
}

function fmtQty(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return (Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)).replace(".", ",");
}

/** dd.mm.åååå fra et ISO-tidsstempel (for «Sist sjekket»). */
function fmtDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${date.getUTCFullYear()}`;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="em-card em-card--pad emd-section">
      <h2 className="em-display" style={{ fontSize: 19 }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function conversionsFor(ingredient: Ingredient): [string, string][] {
  const rows: [string, string][] = [];
  if (ingredient.densityGramPerMl) {
    rows.push(["1 ts (5 ml)", `${fmtQty(5 * ingredient.densityGramPerMl)} g`]);
    rows.push(["1 ss (15 ml)", `${fmtQty(15 * ingredient.densityGramPerMl)} g`]);
    rows.push(["1 dl (100 ml)", `${fmtQty(100 * ingredient.densityGramPerMl)} g`]);
  }
  if (ingredient.gramPerPiece) rows.push(["1 stk", `${ingredient.gramPerPiece} g (anslått)`]);
  return rows;
}

async function usedInRecipes(ingredientId: string) {
  return (await publishedRecipeViews()).filter((recipe) =>
    recipe.ingredients.some((line) => line.ingredientId === ingredientId),
  );
}

function NutritionEvidence({ evidence }: { evidence: NutritionEvidenceDetail[] }) {
  if (evidence.length === 0) {
    return (
      <EmptyInline
        icon="missing"
        title="Ingen kildebelagt næringsdata ennå"
        text="Næringsdata for denne ingrediensen mangler kilde i dette miljøet og vises derfor ikke."
      />
    );
  }
  return (
    <div className="em-nutri">
      {evidence.map((item) => (
        <div className="em-nutri__row" key={item.valueUnit}>
          <span>{UNIT_LABELS_NB[item.valueUnit] ?? item.valueUnit}</span>
          <b className="em-mono">{formatValue(item.valueUnit, item.value)}</b>
        </div>
      ))}
    </div>
  );
}

/** Forklarbar helseskår (health@1.0.0) beregnet fra bevisene over. Viser delskårer og forbehold. */
function HealthScoreSection({ score }: { score: Score }) {
  return (
    <Section title="Helseskår (beregnet)">
      <ScoreRow dimension="health" score={score} />
      <div style={{ marginTop: 10 }}>
        <ConfidenceMeter confidence={score.confidence} />
      </div>
      <div className="em-nutri" style={{ marginTop: 12 }}>
        {score.explanation.factors.map((factor) => (
          <div className="em-nutri__row" key={factor.label}>
            <span>
              {factor.label}
              <span className="em-faint" style={{ marginLeft: 6, fontSize: 11 }}>
                vekt {Math.round((factor.weight ?? 0) * 100)}
              </span>
            </span>
            <b className="em-mono">
              {factor.evidenceIds.length > 0 ? `+${factor.contribution.toFixed(1)}` : "mangler data"}
            </b>
          </div>
        ))}
      </div>
      <CaveatBox icon="info">
        Beregnet med {score.formulaVersion} fra de kildebelagte næringstallene over. Delskårer uten
        datagrunnlag teller ikke; lav dekning gir lav sikkerhet. Dette er en tolkning, ikke en måling.
      </CaveatBox>
    </Section>
  );
}

export default async function IngredientDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Katalog-ingrediensen (fra de publiserte oppskriftene) først, ellers en live-rad fra databasen.
  const published = publishedIngredientBySlug(slug);
  const live = await getLiveIngredientDetail(slug);

  const liveIngredient = live.status === "ok" ? live.detail.ingredient : null;
  const ingredient = published ?? liveIngredient;
  if (!ingredient) {
    if (live.status === "not_found") notFound();
    if (live.status === "error") {
      return (
        <div className="emd-page">
          <Link href="/ingredienser" className="emd-back">
            <Icon name="back" size={15} /> Ingredienser
          </Link>
          <CaveatBox warn>Kunne ikke hente ingrediensen akkurat nå. Prøv igjen senere.</CaveatBox>
        </div>
      );
    }
    notFound();
  }

  const aliases = aliasesFor(ingredient.id).map((alias) => alias.alias);
  // Næring + helseskår: fra Matvaretabellen-korpuset for katalog-ingredienser, ellers fra databasen.
  const corpus = published ? publishedIngredientNutrition(published) : null;
  const evidence = corpus ? corpus.evidence : live.status === "ok" ? live.detail.evidence : [];
  const healthScore = corpus ? corpus.healthScore : live.status === "ok" ? live.detail.healthScore : null;
  const conversions = conversionsFor(ingredient);
  // Kildestatus for masse-faktatall (tetthet/standardvekt) til «Volum og vekt»-kortet.
  const massFactProvenance = massFactProvenanceFor(ingredient);
  const densityProvenance = massFactProvenance.find((p) => p.attribute === "densityGramPerMl");
  const pieceProvenance = massFactProvenance.find((p) => p.attribute === "gramPerPiece");
  // Hvilket faktatall kortet faktisk viser (tetthet har forrang når begge finnes).
  const shownMassProvenance = ingredient.densityGramPerMl ? densityProvenance : pieceProvenance;
  // «Brukes i» skal ikke lenke til skjulte/slettede oppskrifter (admin-overlegg, ADR 0085).
  const recipeVisibility = await loadRecipeVisibility();
  const usedIn = (await usedInRecipes(ingredient.id)).filter((recipe) =>
    isRecipeSlugVisible(recipe.slug, recipeVisibility),
  );
  const price = ingredientPriceView(ingredient.id);
  // Pris vises som spenn (kr/kg) som standard, med «Typisk»-hovedtallet under – samme mønster som
  // oppskriftene (lang tankestrek, avrunding, «per», ingen konkrete varenavn).
  const priceKgLabel = price
    ? priceEstimateLabel({
        pricePerServingNok: price.nokPerKg,
        priceRangeLowNok: price.nokPerKgLow,
        priceRangeHighNok: price.nokPerKgHigh,
      })
    : null;
  const hasPriceBand = price != null && price.nokPerKgLow != null && price.nokPerKgHigh != null;
  // Favorittknapp kun for innlogget bruker (null ellers).
  const favorite = await getFavoriteButtonState("ingredient", slug);

  return (
    <div className="emd-page">
      <Link href="/ingredienser" className="emd-back">
        <Icon name="back" size={15} /> Ingredienser
      </Link>

      <header style={{ marginBottom: 26, maxWidth: 760 }}>
        <span className="em-eyebrow">{INGREDIENT_CATEGORY_LABELS_NB[ingredient.category]}</span>
        <h1 className="emd-h1" style={{ fontSize: 36, marginTop: 6 }}>
          {ingredient.canonicalName}
        </h1>
        {aliases.length > 0 ? (
          <p className="em-faint" style={{ fontSize: 13, marginTop: 6 }}>
            Også kjent som: {aliases.join(", ")}
          </p>
        ) : null}
        {ingredient.description ? (
          <p className="em-muted" style={{ fontSize: 15.5, lineHeight: 1.5, marginTop: 10 }}>
            {ingredient.description}
          </p>
        ) : null}
        <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 14, alignItems: "center" }}>
          <Chip kind={evidence.length > 0 ? "good" : "missing"} icon={evidence.length > 0 ? "check" : "missing"}>
            {evidence.length > 0 ? "God dekning" : "Mangler næringsdata"}
          </Chip>
          {ingredient.densityGramPerMl ? (
            <Chip kind="neutral" icon="info">
              {String(ingredient.densityGramPerMl).replace(".", ",")} g/ml
            </Chip>
          ) : null}
          {favorite ? (
            <FavoriteButton kind="ingredient" slug={slug} active={favorite.active} />
          ) : null}
        </div>
      </header>

      <div className="emd-detail">
        <div className="emd-detail__main">
          <Section title="Næringsinnhold per 100 g">
            <NutritionEvidence evidence={evidence} />
            {evidence.length > 0 ? (
              <p className="em-faint" style={{ fontSize: 11.5 }}>
                Hver verdi er et eget, kildebelagt datapunkt med et sikkerhetstall mellom 0
                og 1. Dataene kommer fra Matvaretabellen.
              </p>
            ) : null}
          </Section>

          {healthScore ? <HealthScoreSection score={healthScore} /> : null}

          {usedIn.length > 0 ? (
            <Section title="Brukes i">
              <div className="emd-cards">
                {usedIn.map((recipe) => (
                  <Link
                    key={recipe.id}
                    href={`/oppskrifter/${recipe.slug}`}
                    className="em-card em-card--pad"
                    style={{ textDecoration: "none", color: "inherit", display: "flex", alignItems: "center", gap: 11 }}
                  >
                    <span className="em-srcrow__icon">
                      <Icon name="book" size={16} />
                    </span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{recipe.title}</div>
                      <div className="em-faint" style={{ fontSize: 12 }}>
                        {recipe.servings} porsjoner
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
          {price ? (
            <Section title="Kilopris">
              <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                <span className="em-display" style={{ fontSize: 24 }}>
                  {priceKgLabel}
                </span>
              </div>
              {hasPriceBand ? (
                <p className="em-faint" style={{ fontSize: 12.5, marginTop: 4 }}>
                  Typisk {formatNok(price.nokPerKg)} kr
                </p>
              ) : null}
              <p className="em-faint" style={{ fontSize: 11.5, marginTop: 8 }}>
                Sist sjekket {fmtDate(price.retrievedAt)} · Kilde: Kassalapp
                {price.bandSampleSize ? ` (${price.bandSampleSize} varer)` : ""}
              </p>
              <CaveatBox icon="info">
                Faktatall (ikke en prisskår). Hovedtallet er en representativ hverdagsvare; «typisk»
                viser hvor mye kiloprisen varierer mellom merker/varer. Økologiske og premium-varer er
                holdt utenfor. Varierer med butikk og sesong.
              </CaveatBox>
            </Section>
          ) : null}

          {conversions.length > 0 ? (
            <Section title="Volum og vekt">
              <div className="em-nutri">
                {conversions.map(([label, value]) => (
                  <div className="em-nutri__row" key={label}>
                    <span>{label}</span>
                    <b className="em-mono">{value}</b>
                  </div>
                ))}
              </div>
              {shownMassProvenance?.publishable ? (
                <CaveatBox icon="sourced">
                  {ingredient.densityGramPerMl
                    ? `Tetthet ${String(ingredient.densityGramPerMl).replace(".", ",")} g/ml`
                    : "Standardvekt per stk"}{" "}
                  brukes til omregning. Kildebelagt fra {shownMassProvenance.sourceTitle}.
                </CaveatBox>
              ) : (
                <CaveatBox icon="info">
                  {ingredient.densityGramPerMl
                    ? `Tetthet ${String(ingredient.densityGramPerMl).replace(".", ",")} g/ml`
                    : "Standardvekt per stk"}{" "}
                  brukes til omregning, men trenger egen kilde (attributt-provenance) før den inngår i
                  publiserte tall.
                </CaveatBox>
              )}
            </Section>
          ) : null}

          <Section title="Kilder og dekning">
            {evidence.length > 0 ? (
              <CaveatBox icon="sourced">
                Næringsdata fra Matvaretabellen (godkjent kilde, kun for ernæring).
              </CaveatBox>
            ) : (
              <EmptyInline
                icon="missing"
                title="Ingen godkjent næringskilde"
                text="Næringsdata for denne ingrediensen mangler kilde og vises derfor ikke."
              />
            )}
          </Section>
        </aside>
      </div>

      <p className="em-faint" style={{ fontSize: 11, textAlign: "center", marginTop: 28 }}>
        Næringsdata fra Matvaretabellen (godkjent kilde, kun ernæring).
      </p>
    </div>
  );
}
