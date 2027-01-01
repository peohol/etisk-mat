import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  historyStart,
  IsoDate,
  MealId,
  recentHistory,
  type CookedMeal,
  type MealHistory,
  type RecentHistory,
  type UsedLeftovers,
} from "@etisk-mat/domain";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { calendarSession } from "./server";
import { FIGURE_COLUMNS, snapshotFigures, type SnapshotFigures } from "./snapshot";

/* Det brukeren har laget og spist, til oppsummeringen i kalenderen. */

const atMostOne = <T extends z.ZodType>(row: T) =>
  z
    .union([row, z.array(row)])
    .nullable()
    .transform((rows) => (Array.isArray(rows) ? (rows[0] ?? null) : rows));

const Dish = z.object({ meal: MealId });
const CookedRow = z.object({
  cooked_on: IsoDate,
  made_servings: z.number().nullable(),
  eaten_servings: z.number().nullable(),
  recipe_fingerprint: z.string(),
  planned_dishes: Dish,
  dish_feedback: atMostOne(z.object({ minutes: z.number().nullable() })),
});
const LeftoversRow = z.object({
  used_on: IsoDate,
  kind: z.enum(["eaten", "discarded"]),
  servings: z.number(),
  /** Måltidet restene var lagt på, ellers måltidet retten ble laget til. */
  planned_dishes: Dish.nullable(),
  preparations: z.object({ planned_dishes: Dish }),
});

/** Så mange fingeravtrykk får plass i én forespørsel. */
const FINGERPRINTS_PER_REQUEST = 50;

/** `admin` leser bare oppskriftsversjonene brukerens egne rader peker på. De er uten persondata. */
async function loadFigures(
  admin: SupabaseClient,
  fingerprints: readonly string[],
): Promise<Map<string, SnapshotFigures>> {
  const unique = [...new Set(fingerprints)];
  const pages = await Promise.all(
    Array.from({ length: Math.ceil(unique.length / FINGERPRINTS_PER_REQUEST) }, (_, page) =>
      admin
        .from("recipe_snapshots")
        .select(FIGURE_COLUMNS)
        .in(
          "fingerprint",
          unique.slice(page * FINGERPRINTS_PER_REQUEST, (page + 1) * FINGERPRINTS_PER_REQUEST),
        ),
    ),
  );
  return new Map(
    pages.flatMap(({ data, error }) => {
      if (error) throw new Error(error.message);
      return data.map(snapshotFigures).map((figures) => [figures.fingerprint, figures] as const);
    }),
  );
}

/** Alt som er laget, spist og kastet fra og med `from`. `client` er brukerens egen økt. */
export async function loadMealHistory(
  client: SupabaseClient,
  userId: string,
  admin: SupabaseClient,
  from: IsoDate,
): Promise<MealHistory> {
  const [cooked, leftovers] = await Promise.all([
    client
      .from("preparations")
      .select(
        "cooked_on, made_servings, eaten_servings, recipe_fingerprint, planned_dishes (meal), dish_feedback (minutes)",
      )
      .eq("user_id", userId)
      .gte("cooked_on", from),
    client
      .from("leftover_uses")
      .select(
        "used_on, kind, servings, planned_dishes (meal), preparations (planned_dishes (meal))",
      )
      .eq("user_id", userId)
      .gte("used_on", from),
  ]);
  const error = cooked.error ?? leftovers.error;
  if (error) throw new Error(error.message);
  const rows = CookedRow.array().parse(cooked.data);
  const figures = await loadFigures(
    admin,
    rows.map((row) => row.recipe_fingerprint),
  );
  return {
    cooked: rows.map((row): CookedMeal => {
      const dish = figures.get(row.recipe_fingerprint);
      if (!dish) throw new Error("En laget rett mangler oppskriftsversjonen sin.");
      return {
        on: row.cooked_on,
        meal: row.planned_dishes.meal,
        recipeId: dish.recipeId,
        made: row.made_servings ?? dish.servings,
        eaten: row.eaten_servings,
        minutes: row.dish_feedback?.minutes ?? null,
        priceNokPerServing: dish.priceNokPerServing,
        climateKgPerServing: dish.climateKgPerServing,
      };
    }),
    leftovers: LeftoversRow.array()
      .parse(leftovers.data)
      .map((row): UsedLeftovers => ({
        on: row.used_on,
        meal: (row.planned_dishes ?? row.preparations.planned_dishes).meal,
        kind: row.kind,
        servings: row.servings,
      })),
  };
}

/** Oppsummeringen av de siste ukene. Null når det er for lite å vise, eller når den ikke kan hentes. */
export async function loadRecentHistory(today: IsoDate): Promise<RecentHistory | null> {
  try {
    const session = await calendarSession();
    const admin = createSupabaseAdminClient();
    if (!session || !admin) return null;
    return recentHistory(
      await loadMealHistory(session.client, session.userId, admin, historyStart(today)),
      today,
    );
  } catch (error) {
    console.error("Oppsummeringen av måltidene kunne ikke hentes:", error);
    return null;
  }
}
