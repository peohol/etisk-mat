import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FasitClimateBasis, FasitPriceBasis, RecipeFasit, type Recipe } from "@etisk-mat/domain";
import { expandPriceSnapshots } from "@etisk-mat/public-data";
import { appAdminEvidenceExpansion } from "@/data/admin-evidence-expansion";
import { loadFallbackRecipes } from "@/data/pipeline-corpus";
import { pipelineRecipeView } from "@/lib/recipe-data";
import { compareWithFasit, fasitRecipe, formatDeviations } from "@/lib/recipe-fasit";

/**
 * Uavhengig fasit for hele oppskrifter (issue #603). Hver fil i docs/scoring/fasit/ er regnet ut for
 * hånd fra kildetallene. Testen kjører appens vanlige beregning (`pipelineRecipeView`) på fasitens låste
 * linjer og krever at hvert tall er innenfor toleransen, og at «mangler» er «mangler» (aldri 0).
 * apps/web leser docs/scoring/fasit/ (`kontrollomfang.leser`), så CI kjører testen når fasiten,
 * beregningen (scoring/domain), mengdedata eller priser endres.
 *
 * Grunnlaget i databasen: live-appen legger de versjonerte prisradene og klimabevisene i databasen foran
 * de committede filene (ADR 0177). Testen gjør det samme med committede eksporter av dem
 * (`grunnlag/prisrader.json` og `grunnlag/klimabevis.json`), så den ser samme pris og klima som
 * live-appen (#628, #635).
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
const prices = expandPriceSnapshots(FasitPriceBasis.parse(readBasis("prisrader.json")).snapshots);
const adminEvidence = appAdminEvidenceExpansion(
  FasitClimateBasis.parse(readBasis("klimabevis.json")).evidence,
);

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
    undefined,
    recipesById,
    undefined,
    undefined,
    prices,
    adminEvidence,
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
