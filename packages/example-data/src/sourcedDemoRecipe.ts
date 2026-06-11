import { Recipe } from "@etisk-mat/domain";

// VIKTIG: Dette er en demo-oppskrift (eksempeldata), MEN næringstallene som vises i appen er
// FAKTABASERTE: de hentes fra Matvaretabellen (en menneskelig godkjent kilde, kun for ernæring)
// via den kontrollerte testimporten i `@etisk-mat/matvaretabellen`. Selve nærings-/skårberegningen
// bor i app-laget (`apps/web/src/data/factual-nutrition.ts`); her ligger kun oppskriftsobjektet,
// slik at web-appen og dev-seeden deler samme kilde til sannhet. Se ADR 0021/0023.

const TIMESTAMP = "2026-06-09T00:00:00.000Z";

/** Oppskriftsingrediens oppgitt i gram (kanonisk = visning, ingen tetthet/omregning nødvendig). */
function gramLine(ingredientId: string, grams: number, note?: string) {
  return {
    ingredientId,
    displayQuantity: grams,
    displayUnit: "g" as const,
    canonicalQuantity: grams,
    canonicalUnit: "g" as const,
    optional: false,
    ...(note ? { note } : {}),
  };
}

/**
 * Demo-oppskrift som bruker de fire importerte Matvaretabellen-ingrediensene som inngår i en
 * gryte. Mengdene er i gram slik at masse løses direkte (ingen tetthet kreves), og hver linje har
 * kildebelagte næringsbevis. Selve oppskriften er `isExampleData: true` (konstruert demo).
 */
export const sourcedDemoRecipe: Recipe = Recipe.parse({
  id: "recipe-mvt-linsegryte",
  title: "Rød linsegryte med tofu og gulrot",
  slug: "rod-linsegryte-tofu-gulrot-faktagrunnlag",
  description:
    "Demo-oppskrift der per-porsjon-næringsinnholdet er beregnet fra Matvaretabellen (godkjent " +
    "kilde for ernæring). Selve oppskriften er eksempeldata; næringstallene er faktabaserte.",
  servings: 4,
  totalTimeMinutes: 35,
  pricePerServingNok: 18,
  ingredients: [
    gramLine("ing-mvt-rode-linser", 200, "tørre, skylles"),
    gramLine("ing-mvt-gulrot", 150, "i terninger"),
    gramLine("ing-mvt-tofu", 150, "i terninger"),
    gramLine("ing-mvt-rapsolje", 15, "til steking"),
  ],
  equipment: ["Kjele", "Skjærebrett", "Kniv"],
  preparationSteps: [
    "Skyll de røde linsene godt.",
    "Skjær gulrot og tofu i terninger.",
  ],
  cookingSteps: [
    "Varm rapsoljen i en kjele på middels varme.",
    "Tilsett gulrot i terninger og surr et par minutter.",
    "Tilsett tofu i terninger og surr videre.",
    "Tilsett linser og vann, og la det småkoke til alt er mørt.",
  ],
  steps: [
    "Skyll de røde linsene godt.",
    "Skjær gulrot og tofu i terninger.",
    "Varm rapsoljen i en kjele på middels varme.",
    "Tilsett gulrot i terninger og surr et par minutter.",
    "Tilsett tofu i terninger og surr videre.",
    "Tilsett linser og vann, og la det småkoke til alt er mørt.",
  ],
  source: {
    id: "src-demo-mvt-linsegryte",
    sourceType: "manual_entry",
    title: "Eksempeloppskrift (intern demodata)",
    retrievedAt: TIMESTAMP,
    notes: "Eksempeldata – ikke en publisert oppskrift. Næringstall fra Matvaretabellen.",
  },
  tags: ["eksempel", "faktagrunnlag", "middag"],
  isExampleData: true,
  createdAt: TIMESTAMP,
  updatedAt: TIMESTAMP,
});
