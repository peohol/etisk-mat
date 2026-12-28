import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  FasitClimateBasis,
  FasitPriceBasis,
  FasitRecipeBasis,
  RecipeFasit,
  canonicalizeDataBorrows,
  type Recipe,
} from "@etisk-mat/domain";
import { FasitIngredientBasis } from "@etisk-mat/matvaretabellen";
import { activePrices } from "@/data/active-prices";
import { appAdminEvidenceExpansion } from "@/data/admin-evidence-expansion";
import { expandStoredBorrows } from "@/data/ingredient-data-borrow";
import {
  canonicalIngredientId,
  ingredientIdentity,
  onCanonicalIngredientId,
} from "@/data/ingredient-id-bridge";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { pipelineRecipeView } from "@/lib/recipe-data";
import { closedGapKeys } from "@/lib/supabase/gap-not-applicable";
import { toNutritionSnapshotEntries } from "@/lib/supabase/ingredient-nutrition-snapshots";
import {
  compareWithFasit,
  compareWithSiteRecipe,
  fasitRecipe,
  formatDeviations,
} from "@/lib/recipe-fasit";

/**
 * Uavhengig fasit for hele oppskrifter (issue #603). Hver fil i docs/scoring/fasit/ er regnet ut for
 * hånd fra kildetallene. Testen kjører appens vanlige beregning (`pipelineRecipeView`) på fasitens låste
 * linjer og krever at hvert tall er innenfor toleransen, og at «mangler» er «mangler» (aldri 0).
 * apps/web leser docs/scoring/fasit/ (`kontrollomfang.leser`), så CI kjører testen når fasiten,
 * beregningen (scoring/domain), mengdedata eller priser endres.
 *
 * Grunnlaget i databasen: live-appen legger prisrader, klimabevis, datalån og Matvaretabellen-rader i
 * databasen foran de committede filene (ADR 0177/0185) og leser hvilke datahull som er «ikke aktuelt»
 * (ADR 0178). Testen gjør det samme med committede eksporter (`grunnlag/`), så den regner som live-appen
 * (#628, #635, #884).
 *
 * Fasitens linjer er låst. For oppskrifter som er publisert på nettstedet, krever testen at de er de samme
 * linjene leseren får, med redaktørendringer (`grunnlag/oppskrifter.json`, #649).
 */

const FASIT_DIR = fileURLToPath(new URL("../../../../docs/scoring/fasit/", import.meta.url));

const fasitFiles = readdirSync(FASIT_DIR)
  .filter((name) => name.endsWith(".json"))
  .sort()
  .map((name) => ({
    name,
    fasit: RecipeFasit.parse(JSON.parse(readFileSync(`${FASIT_DIR}${name}`, "utf8"))),
  }));

function readBasis(name: string): unknown {
  return JSON.parse(readFileSync(`${FASIT_DIR}grunnlag/${name}`, "utf8"));
}
const priceBasis = FasitPriceBasis.parse(readBasis("prisrader.json"));
// Prisene gjelder dagen de ble eksportert, så nye måneder i SSB-indeksen ikke endrer fasiten.
const prices = activePrices(priceBasis.snapshots, { now: new Date(priceBasis.exportedAt) });
const adminEvidence = appAdminEvidenceExpansion(
  FasitClimateBasis.parse(readBasis("klimabevis.json")).evidence,
);
const ingredientBasis = FasitIngredientBasis.parse(readBasis("ingredienser.json"));
const borrowExpansion = expandStoredBorrows({
  borrows: canonicalizeDataBorrows(ingredientBasis.dataBorrows, ingredientIdentity),
  deletedIngredientIds: new Set(ingredientBasis.deletedIngredientIds.map(canonicalIngredientId)),
  nutritionSnapshots: toNutritionSnapshotEntries(
    onCanonicalIngredientId(ingredientBasis.nutritionSnapshots, (row) => row.usedFor),
  ),
});
const closedGaps = closedGapKeys(ingredientBasis.notApplicableGaps);
const siteRecipes = FasitRecipeBasis.parse(readBasis("oppskrifter.json")).recipes;

const corpus = loadFallbackRecipes();
const recipesById = new Map<string, Recipe>(corpus.map((recipe) => [recipe.id, recipe]));

function viewFor(fasit: RecipeFasit) {
  const base = corpus.find((recipe) => recipe.slug === fasit.recipeSlug);
  if (base === undefined) {
    throw new Error(
      `Fant ikke den publiserte oppskriften «${fasit.recipeSlug}» i data/pipeline/. Er den avpublisert eller har den fått ny slug? Oppdater eller fjern fasitfila.`,
    );
  }
  return pipelineRecipeView(
    fasitRecipe(base, fasit),
    borrowExpansion,
    recipesById,
    undefined,
    undefined,
    prices,
    adminEvidence,
    undefined,
    closedGaps,
  );
}

describe("uavhengig fasit for hele oppskrifter", () => {
  it("har fasit for minst to oppskrifter, og filnavnet er oppskriftens slug", () => {
    expect(fasitFiles.length).toBeGreaterThanOrEqual(2);
    for (const { name, fasit } of fasitFiles) expect(name).toBe(`${fasit.recipeSlug}.json`);
  });

  it.each(fasitFiles.map(({ fasit }) => [fasit.recipeSlug, fasit] as const))(
    "appen regner %s som fasiten",
    (slug, fasit) => {
      const { deviations, known } = compareWithFasit(viewFor(fasit), fasit);
      if (deviations.length > 0) throw new Error(formatDeviations(slug, deviations));
      // Kjente avvik med åpen sak vises i testloggen, så de ikke glemmes.
      if (known.length > 0) console.info(formatDeviations(slug, known));
    },
  );
});

describe("fasiten kontrollerer oppskriften leseren får (#649)", () => {
  const fasitFor = (slug: string) =>
    fasitFiles.find(({ fasit }) => fasit.recipeSlug === slug)?.fasit;

  it.each(siteRecipes.map((site) => [site.slug, site] as const))(
    "%s har samme linjer som på nettstedet",
    (slug, site) => {
      const fasit = fasitFor(slug);
      if (fasit === undefined)
        throw new Error(`Oppskriftsgrunnlaget har «${slug}», som mangler fasit.`);
      const deviations = compareWithSiteRecipe(fasit, site, canonicalIngredientId);
      if (deviations.length > 0) {
        throw new Error(
          formatDeviations(slug, deviations, "Fasiten har andre linjer enn nettstedet"),
        );
      }
    },
  );

  it("melder fra om en linje redaktøren har lagt til, fjernet eller byttet, og om porsjonene", () => {
    const site = siteRecipes.find((recipe) => recipe.slug === "speilegg")!;
    const fasit = fasitFor("speilegg")!;
    const where = (changed: RecipeFasit) =>
      compareWithSiteRecipe(changed, site, canonicalIngredientId).map((d) => d.where);
    expect(where(fasit)).toEqual([]);
    // Fasiten slik den var før #652: bare egget, mens nettstedet har pepper og havsalt.
    expect(where({ ...fasit, lines: fasit.lines.slice(0, 1) })).toEqual([
      "Linje 2 (ing-mvt-pepper, 0,25 ts)",
      "Linje 3 (ing-mvt-havsalt, 0,25 ts)",
    ]);
    expect(where({ ...fasit, lines: [...fasit.lines, fasit.lines[0]!] })).toEqual([
      "Linje 4 (ing-mvt-egg, 1 stk)",
    ]);
    const swapped = structuredClone(fasit);
    swapped.lines[2]!.line.ingredientId = "ing-mvt-salt";
    expect(where(swapped)).toEqual(["Linje 3 (ing-mvt-salt, 0,25 ts)"]);
    expect(where({ ...fasit, servings: 2 })).toEqual(["Porsjoner"]);
  });

  it("bryr seg ikke om notater og pynt, som ikke inngår i beregningen", () => {
    const site = siteRecipes.find((recipe) => recipe.slug === "speilegg")!;
    const changed = structuredClone(fasitFor("speilegg")!);
    changed.lines[1]!.line.note = "et annet notat";
    changed.lines[1]!.line.isGarnish = true;
    expect(compareWithSiteRecipe(changed, site, canonicalIngredientId)).toEqual([]);
  });
});

describe("sammenligningen mot fasit", () => {
  const tzatziki = fasitFiles.find(({ fasit }) => fasit.recipeSlug === "tzatziki")!.fasit;
  const linsesuppe = fasitFiles.find(({ fasit }) => fasit.recipeSlug === "rod-linsesuppe")!.fasit;
  const greskSalat = fasitFiles.find(
    ({ fasit }) => fasit.recipeSlug === "gresk-salat-med-vannmelon-og-feta",
  )!.fasit;

  it("sier hvilken linje som avviker, med fasitens utregning", () => {
    const wrong = structuredClone(tzatziki);
    wrong.lines[2]!.grams = { value: 2.5, source: "test", calculation: "feil tetthet" };
    const { deviations } = compareWithFasit(viewFor(tzatziki), wrong);
    expect(deviations).toHaveLength(1);
    expect(deviations[0]!.where).toBe("Linje 3 (ing-mvt-dill, 1 ss): gram");
    expect(deviations[0]!.message).toContain("fasit 2,5, appen 1,8");
    expect(deviations[0]!.message).toContain("feil tetthet");
  });

  it("skiller «mangler» fra et tall i begge retninger", () => {
    const view = viewFor(linsesuppe);
    const missingLine = linsesuppe.lines.length - 1; // laurbærblad uten vekt
    const numberWhereMissing = structuredClone(linsesuppe);
    numberWhereMissing.lines[missingLine]!.grams = { value: 0, source: "test", calculation: "0" };
    expect(compareWithFasit(view, numberWhereMissing).deviations[0]!.message).toContain(
      "appen viser «mangler»",
    );

    const missingWhereNumber = structuredClone(linsesuppe);
    missingWhereNumber.lines[0]!.grams = { missing: true, reason: "test" };
    expect(compareWithFasit(view, missingWhereNumber).deviations[0]!.message).toContain(
      "fasiten sier «mangler»",
    );
  });

  it("kontrollerer per porsjon og om tallet er merket som delsum", () => {
    // Gresk salat har pris for hele retten (tzatziki mangler pris, #621).
    const view = viewFor(greskSalat);
    const withServing = structuredClone(greskSalat);
    withServing.perServing = {
      // Kr per porsjon vises avrundet til 0,1 kr; et halvt avrundingstrinn godtas alltid.
      nok: { value: view.pricePerServingNok! + 0.04, source: "test", calculation: "test" },
      kg_co2e: { value: 99, source: "test", calculation: "test" },
    };
    withServing.completeness = { price: false };
    const { deviations } = compareWithFasit(view, withServing);
    expect(deviations.map((d) => d.where)).toEqual([
      "Per porsjon: kg_co2e",
      "Fullstendighet: pris",
    ]);
  });

  it("et kjent avvik med åpen sak stopper ikke testen, men et rettet avvik gjør det", () => {
    const view = viewFor(tzatziki);
    const knownDeviation = { issue: "#999", description: "test" };
    const stillWrong = structuredClone(tzatziki);
    stillWrong.lines[2]!.grams = {
      value: 2.5,
      source: "test",
      calculation: "test",
      knownDeviation,
    };
    const stillWrongResult = compareWithFasit(view, stillWrong);
    expect(stillWrongResult.deviations).toEqual([]);
    expect(stillWrongResult.known[0]!.message).toContain("kjent avvik (#999)");

    const fixed = structuredClone(tzatziki);
    fixed.lines[2]!.grams = { value: 1.8, source: "test", calculation: "test", knownDeviation };
    expect(compareWithFasit(view, fixed).deviations[0]!.message).toContain(
      "appen regner nå som fasiten",
    );
  });
});
