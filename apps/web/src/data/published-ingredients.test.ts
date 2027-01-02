import { describe, expect, it } from "vitest";
import type { Ingredient } from "@etisk-mat/domain";
import {
  INGREDIENT_CATEGORY_ORDER,
  canonicalIngredientOptions,
  excludeDeletedIngredients,
  publishedIngredientBySlug,
  publishedIngredients,
  resolveCanonicalIngredientId,
  withReviewableRecipeIngredients,
} from "./published-ingredients";
import { loadPipelineCorpus } from "@etisk-mat/repository";
import { loadPipelineReference } from "./published-recipes";
import { SEED_BORROW_EXPANSION } from "./ingredient-data-borrow";
import { aliasesFor } from "./ingredients";
import { loadFallbackRecipes } from "./pipeline-corpus";
import { INGREDIENT_DATA_BORROWS } from "@etisk-mat/matvaretabellen";

// Invarianten repo-eier ba om: det skal ALLTID være perfekt samsvar mellom ingrediensene i de
// publiserte oppskriftene og ingrediens-katalogen appen viser. Testen feiler hvis en publisert
// oppskrift refererer en ingrediens katalogen ikke kjenner, eller hvis katalogen inneholder en
// ingrediens som ingen publisert oppskrift bruker (f.eks. en gjenglemt testingrediens).

const publishedRecipes = loadFallbackRecipes();
const recipeIngredientIds = new Set(
  publishedRecipes.flatMap((recipe) => recipe.ingredients.map((line) => line.ingredientId)),
);

describe("ingrediens-katalogen speiler de publiserte oppskriftene", () => {
  it("har minst én oppskrift og minst én ingrediens", () => {
    expect(publishedRecipes.length).toBeGreaterThan(0);
    expect(publishedIngredients.length).toBeGreaterThan(0);
  });

  it("inneholder hver ingrediens som brukes i en publisert oppskrift", () => {
    const catalogueIds = new Set(publishedIngredients.map((ingredient) => ingredient.id));
    for (const id of recipeIngredientIds) {
      expect(catalogueIds.has(id)).toBe(true);
    }
  });

  it("inneholder ingen ingrediens som ikke brukes i en publisert oppskrift (utlånere unntatt)", () => {
    // Datalån-utlånere (ADR 0130) tas med i katalogen selv om de ikke brukes direkte i en oppskrift,
    // så «lånt fra X»-lenken alltid har en gyldig ingrediensside (sporbarhet).
    const lenderIds = new Set(
      INGREDIENT_DATA_BORROWS.flatMap((b) => [b.nutritionFromId, b.densityFromId]).filter(
        (id): id is string => id !== undefined,
      ),
    );
    for (const ingredient of publishedIngredients) {
      expect(recipeIngredientIds.has(ingredient.id) || lenderIds.has(ingredient.id)).toBe(true);
    }
  });

  it("har distinkte id-er og slugs", () => {
    const ids = publishedIngredients.map((ingredient) => ingredient.id);
    const slugs = publishedIngredients.map((ingredient) => ingredient.slug);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("er kildebelagte, ikke eksempeldata", () => {
    for (const ingredient of publishedIngredients) {
      expect(ingredient.isExampleData).toBe(false);
    }
  });

  it("er sortert på kategori (domene-rekkefølge), deretter navn", () => {
    const rank = (category: (typeof publishedIngredients)[number]["category"]) =>
      INGREDIENT_CATEGORY_ORDER.indexOf(category);
    for (let i = 1; i < publishedIngredients.length; i++) {
      const prev = publishedIngredients[i - 1]!;
      const curr = publishedIngredients[i]!;
      const order =
        rank(prev.category) - rank(curr.category) ||
        prev.canonicalName.localeCompare(curr.canonicalName, "nb");
      expect(order).toBeLessThanOrEqual(0);
    }
  });

  it("kan slås opp på slug", () => {
    for (const ingredient of publishedIngredients) {
      expect(publishedIngredientBySlug(ingredient.slug)?.id).toBe(ingredient.id);
    }
    expect(publishedIngredientBySlug("finnes-ikke")).toBeUndefined();
  });

  it("beholder synonymer for katalog-ingredienser etter overgang til Matvaretabellen-id-er", () => {
    // Aliasene er keyet på eksempel-id-ene (ing-gulrot), men katalogen bruker ing-mvt-*. aliasesFor
    // skal mappe dem over, ellers forsvinner synonymer som «Gulrøtter» fra kort/detalj/søk.
    const gulrot = publishedIngredients.find((ingredient) => ingredient.slug === "gulrot");
    expect(gulrot).toBeDefined();
    const gulrotAliases = aliasesFor(gulrot!.id).map((alias) => alias.alias);
    expect(gulrotAliases).toContain("Gulrøtter");
    // Re-keyet til katalog-id-en, ikke eksempel-id-en.
    expect(aliasesFor(gulrot!.id).every((alias) => alias.ingredientId === gulrot!.id)).toBe(true);

    const linser = publishedIngredients.find((ingredient) => ingredient.slug === "rode-linser");
    expect(aliasesFor(linser!.id).map((alias) => alias.alias)).toContain("Røde splittlinser");

    // Ingrediens uten registrert synonym gir tom liste (ingen feil).
    const salt = publishedIngredients.find((ingredient) => ingredient.slug === "salt");
    expect(aliasesFor(salt!.id)).toEqual([]);
  });
});

describe("excludeDeletedIngredients (ADR 0167)", () => {
  it("no-op når ingen er slettet (samme liste)", () => {
    const list = publishedIngredients.slice(0, 3);
    expect(excludeDeletedIngredients(list, new Set())).toBe(list);
  });

  it("fjerner ingrediensene i det slettede settet, beholder resten", () => {
    const [first, second, third] = publishedIngredients;
    const result = excludeDeletedIngredients([first!, second!, third!], new Set([first!.id]));
    expect(result.map((i) => i.id)).toEqual([second!.id, third!.id]);
  });

  it("er en no-op når det slettede settet ikke treffer noen i listen", () => {
    const list = publishedIngredients.slice(0, 2);
    const result = excludeDeletedIngredients(list, new Set(["ing-finnes-ikke"]));
    expect(result).toEqual(list);
  });
});

describe("canonicalIngredientOptions (choose_match-autocomplete)", () => {
  it("dekker hele Matvaretabellen-korpuset med id/navn, sortert på navn", () => {
    expect(canonicalIngredientOptions.length).toBeGreaterThan(0);
    // Hver oppføring har en ikke-tom id og navn.
    for (const option of canonicalIngredientOptions) {
      expect(option.id.length).toBeGreaterThan(0);
      expect(option.name.length).toBeGreaterThan(0);
    }
    // Sortert på navn (norsk).
    const names = canonicalIngredientOptions.map((option) => option.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "nb")));
    // Id-ene er unike (ingen duplikat mellom korpus og utkast).
    const ids = canonicalIngredientOptions.map((option) => option.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("inneholder ingrediensene de publiserte oppskriftene faktisk bruker", () => {
    const optionIds = new Set(canonicalIngredientOptions.map((option) => option.id));
    for (const id of recipeIngredientIds) {
      expect(optionIds.has(id)).toBe(true);
    }
  });
});

describe("resolveCanonicalIngredientId (choose_match navn→id-validering)", () => {
  const first = canonicalIngredientOptions[0]!;

  it("returnerer en kjent id uendret", () => {
    expect(resolveCanonicalIngredientId(first.id)).toBe(first.id);
  });

  it("mapper et entydig ingrediensnavn til id-en (case-insensitivt)", () => {
    // Velg et navn som bare finnes på én id (entydig).
    const nameCounts = new Map<string, number>();
    for (const option of canonicalIngredientOptions) {
      nameCounts.set(
        option.name.toLowerCase(),
        (nameCounts.get(option.name.toLowerCase()) ?? 0) + 1,
      );
    }
    const unique = canonicalIngredientOptions.find(
      (o) => nameCounts.get(o.name.toLowerCase()) === 1,
    )!;
    expect(resolveCanonicalIngredientId(unique.name)).toBe(unique.id);
    expect(resolveCanonicalIngredientId(unique.name.toUpperCase())).toBe(unique.id);
  });

  it("tillater en bevisst id-innliming som web-korpuset ikke kjenner (ing-…)", () => {
    expect(resolveCanonicalIngredientId("ing-helt-ukjent-utkast")).toBe("ing-helt-ukjent-utkast");
  });

  it("avviser et tastet navn/typo uten treff (ingen ukjent id lagres)", () => {
    expect(resolveCanonicalIngredientId("Dette er ikke en ingrediens")).toBeUndefined();
    expect(resolveCanonicalIngredientId("")).toBeUndefined();
    expect(resolveCanonicalIngredientId("   ")).toBeUndefined();
  });
});

describe("hull måles også for oppskrifter som venter på vurdering", () => {
  const reference = loadPipelineReference();
  const draftIds = new Set(reference.ingredientDrafts.map((draft) => draft.id));
  const catalogueIds = new Set(publishedIngredients.map((ingredient) => ingredient.id));
  const newCorpusIds = reference.pendingIngredientIds.filter(
    (id) => !catalogueIds.has(id) && !draftIds.has(id),
  );
  const ids = (list: readonly { id: string }[]) => new Set(list.map((item) => item.id));

  it("tar med de samme ingrediensene fra tilpasningene som databasen gjør (#1163)", () => {
    expect(reference.pendingIngredientIds).toEqual(
      expect.arrayContaining([...loadPipelineCorpus().adaptedIngredientIds!]),
    );
  });

  it("beholder hele katalogen og tar med nye korpus-ingredienser uten duplikater", () => {
    const extended = withReviewableRecipeIngredients(
      publishedIngredients,
      SEED_BORROW_EXPANSION,
      new Set(),
    );
    const extendedIds = ids(extended);
    expect(extendedIds.size).toBe(extended.length);
    for (const id of catalogueIds) expect(extendedIds.has(id)).toBe(true);
    for (const id of newCorpusIds) expect(extendedIds.has(id)).toBe(true);
  });

  // Egne testdata: regelen bevises uansett om det finnes en oppskrift til vurdering i fil-køen nå.
  const template = publishedIngredients[0]!;
  const draft = (id: string): Ingredient => ({ ...template, id, slug: id.replace(/^ing-/, "") });
  const source = {
    ingredientIds: ["ing-test-utkast-godkjent", "ing-test-utkast-uavgjort", template.id],
    ingredientDrafts: [draft("ing-test-utkast-godkjent"), draft("ing-test-utkast-uavgjort")],
  };

  it("tar bare med utkast som er godkjent som ny ingrediens", () => {
    const extendedIds = ids(
      withReviewableRecipeIngredients(
        publishedIngredients,
        SEED_BORROW_EXPANSION,
        new Set(["ing-test-utkast-godkjent"]),
        new Set(),
        source,
      ),
    );
    expect(extendedIds.has("ing-test-utkast-godkjent")).toBe(true);
    expect(extendedIds.has("ing-test-utkast-uavgjort")).toBe(false);
    expect(extendedIds.has(template.id)).toBe(true);
  });

  it("utelater slettede ingredienser", () => {
    const extendedIds = ids(
      withReviewableRecipeIngredients(
        publishedIngredients,
        SEED_BORROW_EXPANSION,
        new Set(["ing-test-utkast-godkjent"]),
        new Set(["ing-test-utkast-godkjent"]),
        source,
      ),
    );
    expect(extendedIds.has("ing-test-utkast-godkjent")).toBe(false);
  });
});
