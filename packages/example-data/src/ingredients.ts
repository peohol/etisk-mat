import { Ingredient, IngredientAlias } from "@etisk-mat/domain";
import { densityForIngredient } from "./sourcedDensities";

// VIKTIG: Dette er eksempeldata for demonstrasjon. Data valideres mot
// domeneskjemaet ved innlasting, akkurat som ekte data skal gjøre.

const TIMESTAMP = "2026-06-06T00:00:00.000Z";

// Kildebelagt tetthet for rapsolje fra Matvaretabellen (primær tetthetskilde, ADR 0082/0083): 1 dl =
// 90 g ⇒ 0,90 g/ml. Rapsolje måles i ss/ts (volum) i eksempeloppskriftene, så `densityGramPerMl`
// trengs for ml→g – nå med kilde, ikke et løst tall.
const rapsoljeDensity = densityForIngredient("ing-rapsolje");

const rawIngredients = [
  {
    id: "ing-havregryn",
    canonicalName: "Havregryn",
    slug: "havregryn",
    category: "korn",
    description: "Valsede havregryn. Eksempeldata.",
    diet: { vegansk: true, vegetarisk: true, glutenfri: false },
    evidenceIds: [],
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "ing-gulrot",
    canonicalName: "Gulrot",
    slug: "gulrot",
    category: "grønnsak",
    description: "Frisk gulrot. Eksempeldata.",
    diet: { vegansk: true, vegetarisk: true, glutenfri: true },
    evidenceIds: [],
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "ing-rode-linser",
    canonicalName: "Røde linser",
    slug: "rode-linser",
    category: "belgfrukt",
    description: "Tørkede røde linser. Eksempeldata.",
    diet: { vegansk: true, vegetarisk: true, glutenfri: true },
    evidenceIds: [],
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "ing-rapsolje",
    canonicalName: "Rapsolje",
    slug: "rapsolje",
    category: "fett_olje",
    densityGramPerMl: rapsoljeDensity?.densityGramPerMl ?? 0.9,
    description: "Raffinert rapsolje. Eksempeldata; tetthet fra Matvaretabellen (kildebelagt).",
    diet: { vegansk: true, vegetarisk: true, glutenfri: true },
    evidenceIds: rapsoljeDensity ? [rapsoljeDensity.evidence.id] : [],
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
  {
    id: "ing-egg",
    canonicalName: "Egg",
    slug: "egg",
    category: "egg",
    gramPerPiece: 60,
    description: "Hønseegg. Eksempeldata. Standardvekt ~60 g/stk (uten kilde i v1).",
    diet: { vegansk: false, vegetarisk: true, glutenfri: true },
    evidenceIds: [],
    createdAt: TIMESTAMP,
    updatedAt: TIMESTAMP,
  },
];

export const exampleIngredients: Ingredient[] = rawIngredients.map((raw) =>
  Ingredient.parse({ ...raw, isExampleData: true }),
);

/**
 * Eksempelingredienser som ER samme råvare som en importert Matvaretabellen-ingrediens
 * (`@etisk-mat/matvaretabellen`). Sluggene er bevisst like (f.eks. `gulrot`), slik at
 * ingredienslenker fra eksempeloppskriftene lander på de live ingredienssidene – og databasen
 * håndhever unik slug. Ved seeding brukes derfor den importerte ingrediensen som lagringsidentitet
 * for disse linjene. Etter at egg ble hentet inn i Matvaretabellen-korpuset (`ing-mvt-egg`,
 * Wikibooks-import 2026-06-17) har alle eksempelingrediensene en motpart, så ingen seedes lenger
 * som egne rader.
 */
export const exampleIngredientIdToMatvaretabellenId: Readonly<Record<string, string>> = {
  "ing-havregryn": "ing-mvt-havregryn",
  "ing-gulrot": "ing-mvt-gulrot",
  "ing-rode-linser": "ing-mvt-rode-linser",
  "ing-rapsolje": "ing-mvt-rapsolje",
  "ing-egg": "ing-mvt-egg",
};

const rawAliases = [
  { id: "alias-havreflak", ingredientId: "ing-havregryn", alias: "Havreflak", locale: "nb-NO" },
  { id: "alias-gulrotter", ingredientId: "ing-gulrot", alias: "Gulrøtter", locale: "nb-NO" },
  {
    id: "alias-splittlinser",
    ingredientId: "ing-rode-linser",
    alias: "Røde splittlinser",
    locale: "nb-NO",
  },
];

export const exampleIngredientAliases: IngredientAlias[] = rawAliases.map((raw) =>
  IngredientAlias.parse(raw),
);

export function aliasesFor(ingredientId: string): IngredientAlias[] {
  return exampleIngredientAliases.filter((alias) => alias.ingredientId === ingredientId);
}
