// Id-bro for live DB-lesing av publiserte oppskrifter (ADR 0141, varig løsning ADR 0144).
//
// Dev-seeden (ADR 0133) remapper hver fixture-id («recipe-eggerore», «ing-mvt-hvetemel») til en
// deterministisk UUIDv5 (ADR 0025/0049) før skriving, og databasen lagrer UUID-en som PK + `slug`.
// Web nøkler derimot ALLE overlegg (admin-overlegg ADR 0132, substitusjoner, live-vurderinger) på
// fixture-id-en. Når oppskriftene leses live fra DB kommer de inn med UUID-er, så vi må gjenopprette
// fixture-id-ene her – ellers slutter overleggene STILLE å matche.
//
// OPPSKRIFTER (ADR 0144): seeden skriver nå den opprinnelige fixture-id-en til `recipes.external_id`,
// så DB er SELVBESKRIVENDE. Broen leser `recipe.externalId` direkte. Den faller tilbake til den eldre
// gjettingen (`recipe-${slug}` + unntakskart) KUN for rader uten external_id (degradering). Uansett
// kilde VERIFISERES kandidaten mot den faktisk lagrede UUID-en, så broen aldri stille bommer.
//
// INGREDIENSER: UUIDv5 er en enveis SHA-1-hash og kan ikke reverseres direkte. For ingrediens-id-ene
// INVERTERER vi i stedet den samme deterministiske mappingen web allerede bruker
// (`createFixtureIdToUuidMapper`): for hver KJENT fixture-id beregner vi UUID-en og bygger et omvendt
// oppslag. Den inversjonen er robust og uendret (ADR 0144 vurderte `ingredients.external_id` som
// unødvendig).

import { Recipe } from "@etisk-mat/domain";
import { createFixtureIdToUuidMapper } from "@etisk-mat/repository";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";

// Samme deterministiske mapping som dev-seeden (ADR 0025/0049): fixture-id → lagrings-UUID.
const mapFixtureToUuid = createFixtureIdToUuidMapper();

/**
 * FALLBACK-unntakskart for de få eldre oppskriftene der fixture-id-en IKKE er `recipe-${slug}`
 * (slug-en ble forfinet etter at fixture-id-en var satt). Etter ADR 0144 leser broen primært
 * `recipe.externalId`; dette kartet brukes KUN når en rad mangler external_id (degradering). Beholdt
 * så den fallback-stien fortsatt er korrekt for disse tre. Verifiseres i test (`recipe-id-bridge.test.ts`).
 */
export const RECIPE_FIXTURE_ID_OVERRIDES: Readonly<Record<string, string>> = {
  lasagne: "recipe-lasagne-etisk-mat",
  "ovnsbakte-poteter-med-hvitlok": "recipe-ovnsbakte-poteter",
  "rod-linsegryte-med-gulrot": "recipe-rod-linsegryte",
  "gresk-salat-med-vannmelon-og-feta": "recipe-gresk-salat",
};

/** Fallback-kandidat for en oppskrifts-slug uten external_id: unntakskartet, ellers `recipe-${slug}`. */
export function recipeFixtureIdForSlug(slug: string): string {
  return RECIPE_FIXTURE_ID_OVERRIDES[slug] ?? `recipe-${slug}`;
}

/**
 * Kandidat-fixture-id for en DB-oppskrift: den selvbeskrivende `external_id` (ADR 0144) når den finnes,
 * ellers fallback-gjettingen fra slug. Kandidaten verifiseres alltid mot den lagrede UUID-en.
 */
export function recipeFixtureIdCandidate(recipe: Pick<Recipe, "externalId" | "slug">): string {
  return recipe.externalId ?? recipeFixtureIdForSlug(recipe.slug);
}

export interface BridgeRecipesResult {
  /** Oppskriftene med id-ene brokeret tilbake til fixture-id og re-validert mot Zod-skjemaet. */
  recipes: Recipe[];
  /**
   * Oppskrifter hvis fixture-id IKKE kunne verifiseres (kandidaten hashet ikke til den lagrede UUID-en,
   * eller re-valideringen feilet). De tas fortsatt med (best-effort `recipe-${slug}`-id) så innholdet
   * vises, men overleggene deres vil ikke matche. Kalleren logger dette server-side.
   */
  unverified: { slug: string; id: string; reason: "id-mismatch" | "parse-failed" }[];
  /**
   * Ingrediens-id-er (rå UUID-er) som ikke fantes i det omvendte oppslaget – dvs. en DB-ingrediens som
   * verken er i Matvaretabellen-korpuset eller blant utkastene. Linjen beholder da UUID-en, og
   * nærings-/miljø-/pris-/velferdsbevis (nøklet på fixture-id) løses ikke. Kalleren logger dette så
   * datahullet ikke degraderer STILLE (samme garanti som for oppskrifts-id-en).
   */
  unmappedIngredientIds: string[];
}

/**
 * Broker en liste rå DB-oppskrifter (id-er = UUID) tilbake til fixture-id-er. Bygger ett omvendt
 * UUID→fixture-oppslag for ingredienser (fra Matvaretabellen-korpuset + de gitte utkast-id-ene) og ett
 * for oppskrifter (fra `external_id`, med slug+unntakskart som fallback, verifisert), og skriver om
 * `recipe.id`, hver linjes `ingredientId` og `subRecipeId`. Hver oppskrift re-valideres mot `Recipe`
 * (CLAUDE.md-prinsipp 3).
 */
export function bridgeDbRecipes(
  raw: readonly Recipe[],
  ingredientDraftIds: readonly string[],
): BridgeRecipesResult {
  // Omvendt ingrediens-oppslag: UUID → fixture-id, for hver kjent ingrediens-id.
  const ingredientUuidToFixture = new Map<string, string>();
  for (const ingredient of matvaretabellenImport.ingredients) {
    ingredientUuidToFixture.set(mapFixtureToUuid(ingredient.id), ingredient.id);
  }
  for (const draftId of ingredientDraftIds) {
    ingredientUuidToFixture.set(mapFixtureToUuid(draftId), draftId);
  }

  // Omvendt oppskrift-oppslag: UUID → fixture-id, verifisert mot den lagrede UUID-en. Bygges for HELE
  // settet først, så `subRecipeId`-referanser (en annen oppskrifts UUID) kan løses.
  const recipeUuidToFixture = new Map<string, string>();
  const unverified: BridgeRecipesResult["unverified"] = [];
  for (const recipe of raw) {
    const candidate = recipeFixtureIdCandidate(recipe);
    if (mapFixtureToUuid(candidate) !== recipe.id) {
      unverified.push({ slug: recipe.slug, id: recipe.id, reason: "id-mismatch" });
    }
    // Best-effort også når uverifisert: oppskriften skal vises selv om overleggene ikke matcher.
    recipeUuidToFixture.set(recipe.id, candidate);
  }

  const recipes: Recipe[] = [];
  const unmappedIngredientIds = new Set<string>();
  for (const recipe of raw) {
    const fixtureId = recipeUuidToFixture.get(recipe.id) ?? recipe.id;
    const rewritten = {
      ...recipe,
      id: fixtureId,
      ingredients: recipe.ingredients.map((line) => {
        const ingredientId = ingredientUuidToFixture.get(line.ingredientId);
        if (ingredientId === undefined) unmappedIngredientIds.add(line.ingredientId);
        return {
          ...line,
          ingredientId: ingredientId ?? line.ingredientId,
          ...(line.subRecipeId !== undefined
            ? { subRecipeId: recipeUuidToFixture.get(line.subRecipeId) ?? line.subRecipeId }
            : {}),
        };
      }),
    };
    // Re-valider mot domeneskjemaet (prinsipp 3): ombrokeringen kan i prinsippet bryte en invariant.
    const parsed = Recipe.safeParse(rewritten);
    if (parsed.success) {
      recipes.push(parsed.data);
    } else {
      unverified.push({ slug: recipe.slug, id: recipe.id, reason: "parse-failed" });
    }
  }

  return { recipes, unverified, unmappedIngredientIds: [...unmappedIngredientIds] };
}
