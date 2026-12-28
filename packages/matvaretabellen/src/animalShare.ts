import { z } from "zod";
import {
  EvidenceItem,
  IsoDateTime,
  type Ingredient,
  type SourceMetadata,
  type WelfareSourceAnimal,
} from "@etisk-mat/domain";
import type { ApiFood } from "./api";
import { RawMeasuredValue } from "./rawSchema";
import {
  MATVARETABELLEN_FOODS_ENDPOINT,
  MATVARETABELLEN_LICENSE,
  MATVARETABELLEN_PUBLISHER,
  MATVARETABELLEN_SOURCE_RECORD_ID,
  MATVARETABELLEN_TITLE,
} from "./sourceInfo";
import tableJson from "./fixtures/matvaretabellen-animal-share.json";

/**
 * Animalsk andel av kaloriene i sammensatte varer der én animalsk råvare er kjent (issue #756), regnet fra
 * Matvaretabellen. Et sporstoff som bare eller nesten bare kommer fra den animalske råvaren, gir gram råvare per
 * 100 g: sporstoffet i varen delt på sporstoffet i råvaren.
 *
 * Et menneske eller en agent velger varen og råvaren her; tallene leses av tabellen, som lages av
 * `pnpm --filter @etisk-mat/matvaretabellen acquire-animal-share` og aldri redigeres for hånd.
 */

/**
 * Næringsstoffene som kan være sporstoff, med navn til utregningen:
 * - `Protein`: når nesten alt proteinet kommer fra råvaren (eggeplommen i majones).
 * - `Kolest`: planter har ikke kolesterol, så dette går også når varen har mye planteprotein, som brød (#928).
 */
const TRACERS = {
  Protein: { name: "protein", unit: "g" },
  Kolest: { name: "kolesterol", unit: "mg" },
} as const;
type AnimalTracer = keyof typeof TRACERS;
const TRACER_IDS = Object.keys(TRACERS) as AnimalTracer[];

export interface CompositeFood {
  ingredientId: Ingredient["id"];
  /** Dyret den animalske råvaren kommer fra. */
  sourceAnimal: WelfareSourceAnimal;
  /** Matvaren andelen regnes av: varen selv, eller den nærmeste i tabellen (`standIn`). */
  foodId: string;
  /** Satt når tabellen ikke har varen selv, så andelen er lånt fra en lignende vare. */
  standIn?: true;
  animalPartFoodId: string;
  tracer: AnimalTracer;
  /** Merknaden leseren ser under skåren. */
  notice: string;
  /** Hvorfor sporstoffet kan brukes, og hva andelen er kontrollert mot. */
  rationale: string;
  /** Sikkerheten til andelen (docs/scoring/principles.md). */
  confidence: number;
}

export const COMPOSITE_FOODS: readonly CompositeFood[] = [
  {
    ingredientId: "ing-mvt-majones",
    sourceAnimal: "verpehøne",
    foodId: "08.009",
    animalPartFoodId: "02.003",
    tracer: "Protein",
    notice: "Bare eggeplommen i majonesen teller som animalsk.",
    rationale:
      "Eggeplommen er den eneste animalske råvaren i majones og kilden til nesten alt proteinet. " +
      "Varedeklarasjonene stemmer: Mills oppgir 5 % eggeplomme, Hellmann's 7,9 % egg og eggeplomme.",
    // Proteinet er avrundet til hele gram i kilden, så andelen kan være 1,4–4,3 %.
    confidence: 0.5,
  },
  {
    ingredientId: "ing-challah",
    sourceAnimal: "verpehøne",
    foodId: "05.501",
    standIn: true,
    animalPartFoodId: "02.001",
    tracer: "Kolest",
    notice: "Bare egget i challah teller som animalsk. Andelen er anslått fra brioche.",
    rationale:
      "Matvaretabellen har ikke challah. Brioche er det nærmeste brødet med egg. Alt kolesterolet er regnet som " +
      "egg, også det som kommer fra smøret i brioche, så andelen er heller for høy enn for lav. Til sammenligning " +
      "gir varedeklarasjonene på tre briochebrød 5–11 % av kaloriene.",
    // Lånt fra en annen vare, og smøret er regnet som egg.
    confidence: 0.3,
  },
];

const ShareFood = z.object({
  foodName: z.string().min(1),
  calories: RawMeasuredValue.extend({ unit: z.literal("kcal"), quantity: z.number().positive() }),
  tracers: z.object({
    Protein: RawMeasuredValue.extend({ unit: z.literal(TRACERS.Protein.unit) }),
    Kolest: RawMeasuredValue.extend({ unit: z.literal(TRACERS.Kolest.unit) }),
  }),
});

/** Kalorier og sporstoffer per 100 g for matvarene i `COMPOSITE_FOODS`, slik kilden oppgir dem. */
export const AnimalShareTable = z.object({
  _meta: z.object({
    sourceRecordId: z.literal(MATVARETABELLEN_SOURCE_RECORD_ID),
    endpoint: z.literal(MATVARETABELLEN_FOODS_ENDPOINT),
    attribution: z.string().min(1),
    retrievedAt: IsoDateTime,
  }),
  foods: z.record(z.string().min(1), ShareFood),
});
export type AnimalShareTable = z.infer<typeof AnimalShareTable>;

/** Bygger tabellen fra API-svaret. Kaster når en matvare eller et tall mangler. */
export function buildAnimalShareTable(
  foods: readonly ApiFood[],
  retrievedAt: string,
  composites: readonly CompositeFood[] = COMPOSITE_FOODS,
): AnimalShareTable {
  const ids = [...new Set(composites.flatMap((c) => [c.foodId, c.animalPartFoodId]))].sort();
  return AnimalShareTable.parse({
    _meta: {
      sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
      endpoint: MATVARETABELLEN_FOODS_ENDPOINT,
      attribution: `${MATVARETABELLEN_TITLE} (${MATVARETABELLEN_PUBLISHER})`,
      retrievedAt,
    },
    foods: Object.fromEntries(
      ids.map((id) => {
        const food = foods.find((candidate) => candidate.foodId === id);
        return [
          id,
          {
            foodName: food?.foodName,
            calories: food?.calories,
            tracers: Object.fromEntries(
              TRACER_IDS.map((tracer) => [
                tracer,
                food?.constituents.find(({ nutrientId }) => nutrientId === tracer),
              ]),
            ),
          },
        ];
      }),
    ),
  });
}

export const animalShareTable: AnimalShareTable = AnimalShareTable.parse(tableJson);

/** Andelen med utregningen, eller en feil når tallene ikke gir en andel i ⟨0, 1]. */
export function animalCalorieShare(
  composite: Pick<CompositeFood, "foodId" | "animalPartFoodId" | "tracer">,
  table: AnimalShareTable = animalShareTable,
): { share: number; animalPartGramsPer100g: number; calculation: string } {
  const whole = table.foods[composite.foodId];
  const part = table.foods[composite.animalPartFoodId];
  if (!whole || !part) throw new Error(`Mangler kildetall for ${composite.foodId}.`);
  const { name, unit } = TRACERS[composite.tracer];
  const inWhole = whole.tracers[composite.tracer].quantity;
  const inPart = part.tracers[composite.tracer].quantity;
  const grams = (inWhole / inPart) * 100;
  const calories = (grams / 100) * part.calories.quantity;
  const share = calories / whole.calories.quantity;
  if (!(share > 0 && share <= 1)) {
    throw new Error(`Ugyldig animalsk andel for ${composite.foodId}: ${share}.`);
  }
  const nb = (value: number, digits: number) => value.toFixed(digits).replace(".", ",");
  return {
    share,
    animalPartGramsPer100g: grams,
    calculation:
      `${whole.foodName} (${composite.foodId}) har ${nb(inWhole, 0)} ${unit} ${name} per 100 g, ` +
      `${part.foodName} (${composite.animalPartFoodId}) ${nb(inPart, 0)} ${unit}. Det gir ` +
      `${nb(grams, 1)} g råvare per 100 g, som er ${nb(calories, 0)} av ${nb(whole.calories.quantity, 0)} kcal ` +
      `(${nb(share * 100, 1)} %).`,
  };
}

const COMPOSITE_BY_INGREDIENT_ID = new Map(
  COMPOSITE_FOODS.map((c) => [c.ingredientId, c] as const),
);

/**
 * Beviset for den animalske andelen av kaloriene i en vare, når den er dokumentert for dette dyret. Uten et
 * slikt bevis teller hele varen som animalsk.
 */
export function animalCalorieShareEvidence(
  ingredientId: string,
  sourceAnimal: WelfareSourceAnimal,
): EvidenceItem | undefined {
  const composite = COMPOSITE_BY_INGREDIENT_ID.get(ingredientId);
  if (composite === undefined || composite.sourceAnimal !== sourceAnimal) return undefined;
  const { share, calculation } = animalCalorieShare(composite);
  const { retrievedAt } = animalShareTable._meta;
  const source: SourceMetadata = {
    id: `srcm-mvt-animal-share-${ingredientId}`,
    sourceRecordId: MATVARETABELLEN_SOURCE_RECORD_ID,
    sourceType: "database",
    title: `${MATVARETABELLEN_TITLE} – matvare ${composite.foodId} og ${composite.animalPartFoodId}`,
    url: MATVARETABELLEN_FOODS_ENDPOINT,
    publisher: MATVARETABELLEN_PUBLISHER,
    retrievedAt,
    retrievalMethod: "api",
    reliabilityTier: "high",
    license: MATVARETABELLEN_LICENSE,
  };
  return EvidenceItem.parse({
    id: `ev-animal-share-${ingredientId}`,
    subjectType: "ingredient",
    subjectId: ingredientId,
    claim: composite.notice,
    dimension: "welfare",
    value: share,
    valueUnit: "animal_calorie_share",
    valueBasis: "absolute",
    source,
    confidence: composite.confidence,
    retrievedAt,
    notes: `${calculation} ${composite.rationale}`,
  });
}
