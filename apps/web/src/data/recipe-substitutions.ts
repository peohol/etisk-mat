import { IngredientSubstitution } from "@etisk-mat/domain";

/**
 * Eksempel-substitusjoner (ADR 0124) for de innbakte demo-oppskriftene, så visnings-/UI-laget kan
 * vise konkrete linjenivå-alternativer FØR vi har en agent som genererer dem og en DB fylt med data.
 *
 * VIKTIG: dette er EKSEMPELDATA (`isExampleData: true`, status `draft`) – nøyaktig som
 * eksempelingrediensene/-oppskriftene. De er kildebelagte i form (placeholder `manual_entry`-kilde),
 * men er ikke publisert innhold. Når DB-laget (PR #342) fylles av en agent/admin, leses ekte
 * substitusjoner derfra i stedet; denne modulen er kun for demo-visning.
 *
 * `recipeIngredientPosition` peker på linjen i oppskriftens `ingredients` (0-basert), og alternativenes
 * `ingredientId` er ekte korpus-ider (`ing-mvt-*`) så navnene løses opp i visningen.
 */

const TIMESTAMP = "2026-06-28T00:00:00.000Z";

function exampleSource(id: string) {
  return {
    id,
    sourceType: "manual_entry" as const,
    title: "Eksempel-substitusjon (intern demodata)",
    retrievedAt: TIMESTAMP,
    notes: "Eksempeldata – ikke en publisert substitusjon.",
  };
}

const rawSubstitutions = [
  {
    id: "sub-eggerore-smor",
    recipeId: "recipe-eggerore",
    // Linje 2 i recipe-eggerore er smør (ing-mvt-smor).
    recipeIngredientPosition: 2,
    alternatives: [
      { ingredientId: "ing-mvt-olivenolje", note: "gir en mildere, melkefri variant" },
      { ingredientId: "ing-mvt-rapsolje" },
    ],
    // Eggerøre inneholder egg, så et smør→olje-bytte gir en MELKEFRI (ikke plantebasert) variant.
    rationale: "For en melkefri variant.",
    confidence: 0.6,
    source: exampleSource("src-sub-eggerore-smor"),
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "sub-linsegryte-rapsolje",
    recipeId: "recipe-rod-linsegryte",
    // Linje 3 i recipe-rod-linsegryte er rapsolje (ing-mvt-rapsolje).
    recipeIngredientPosition: 3,
    alternatives: [{ ingredientId: "ing-mvt-olivenolje" }],
    rationale: "Hvis du foretrekker olivenolje.",
    confidence: 0.6,
    source: exampleSource("src-sub-linsegryte-rapsolje"),
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
];

/** Validerte eksempel-substitusjoner (parses ved last, som eksempelingrediensene). */
export const exampleSubstitutions: IngredientSubstitution[] = rawSubstitutions.map((raw) =>
  IngredientSubstitution.parse({ ...raw, isExampleData: true }),
);

/** Substitusjoner gruppert per oppskrift-id (kun oppskrifter med minst én substitusjon er nøkler). */
export const substitutionsByRecipeId: ReadonlyMap<string, IngredientSubstitution[]> = (() => {
  const map = new Map<string, IngredientSubstitution[]>();
  for (const substitution of exampleSubstitutions) {
    const list = map.get(substitution.recipeId) ?? [];
    list.push(substitution);
    map.set(substitution.recipeId, list);
  }
  return map;
})();

/** Et oppløst erstatnings-alternativ for visning. */
export interface SubstitutionAlternativeView {
  ingredientId: string;
  name: string;
  ratio?: number;
  note?: string;
}

/** Linjenivå-substitusjon klar for visning (alternativer med navn + kontekst). */
export interface LineSubstitutionView {
  alternatives: SubstitutionAlternativeView[];
  rationale?: string;
  isExampleData: boolean;
}

/**
 * Erstatter substitusjonene på en linjeliste med live-substitusjoner per linjeposisjon (ADR 0124).
 * DB-en «vinner» for HELE oppskriften: linjer som ikke er i `liveByLine` får INGEN substitusjon (et
 * eventuelt eksempel fjernes), akkurat som ekte brukervurderinger erstatter eksempelstemmene. Ren –
 * brukes per forespørsel når databasen har ekte substitusjoner for oppskriften.
 */
export function withLineSubstitutions<T extends { substitutions?: LineSubstitutionView }>(
  lines: readonly T[],
  liveByLine: ReadonlyMap<number, LineSubstitutionView>,
): T[] {
  return lines.map((line, index) => {
    const live = liveByLine.get(index);
    const { substitutions: _drop, ...rest } = line;
    return (live !== undefined ? { ...rest, substitutions: live } : rest) as T;
  });
}

/**
 * Ren resolver: bygger en `recipeIngredientPosition` → visningssubstitusjon-map for én oppskrift.
 * `resolveName` slår opp et lesbart ingrediensnavn for et alternativs id (fallback til id-en selv).
 * Flere substitusjoner på samme linje slås sammen (alternativene konkateneres), så visningen er robust.
 */
export function resolveLineSubstitutions(
  substitutions: readonly IngredientSubstitution[],
  resolveName: (ingredientId: string) => string,
): Map<number, LineSubstitutionView> {
  const byLine = new Map<number, LineSubstitutionView>();
  for (const substitution of substitutions) {
    const alternatives: SubstitutionAlternativeView[] = substitution.alternatives.map((alt) => ({
      ingredientId: alt.ingredientId,
      name: resolveName(alt.ingredientId),
      ...(alt.ratio !== undefined ? { ratio: alt.ratio } : {}),
      ...(alt.note !== undefined ? { note: alt.note } : {}),
    }));
    const existing = byLine.get(substitution.recipeIngredientPosition);
    if (existing) {
      existing.alternatives.push(...alternatives);
      existing.isExampleData = existing.isExampleData || substitution.isExampleData;
      // Behold første rationale; en ekstra setning ville blitt støy i lista.
    } else {
      byLine.set(substitution.recipeIngredientPosition, {
        alternatives,
        ...(substitution.rationale !== undefined ? { rationale: substitution.rationale } : {}),
        isExampleData: substitution.isExampleData,
      });
    }
  }
  return byLine;
}
