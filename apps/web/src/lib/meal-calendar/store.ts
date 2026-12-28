import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PlannedDish, type DishMove, type IsoDate, type SeenDish } from "@etisk-mat/domain";
import type { RecipeSnapshot } from "./snapshot";

/**
 * Utfallet av en endring som bygger på det brukeren så. «changed»: kalenderen er endret i mellomtiden. «taken»: samme
 * rett ligger der alt. «fixed»: retten er låst eller laget.
 */
export type ChangeOutcome = "done" | "changed" | "taken" | "fixed";

/**
 * Kalenderen til den som er innlogget. `client` er brukerens egen økt, så databasen slipper bare til egne rader.
 * Spørringene filtrerer i tillegg på bruker-id-en fra økten. Alle endringer kan gjentas uten å virke to ganger.
 */
export interface MealCalendarStore {
  between(from: IsoDate, to: IsoDate): Promise<PlannedDish[]>;
  find(id: string): Promise<PlannedDish | null>;
  add(dish: Pick<PlannedDish, "date" | "meal" | "recipeId">): Promise<void>;
  /** «cooked» når retten alt er laget. Da må registreringen angres først. */
  remove(seen: SeenDish): Promise<ChangeOutcome | "cooked">;
  /** Flytter alle rettene eller ingen. */
  rearrange(moves: readonly DishMove[]): Promise<ChangeOutcome>;
  /** Bytter ut oppskriften. */
  replace(seen: SeenDish, recipeId: string): Promise<ChangeOutcome>;
  setLocked(seen: SeenDish, locked: boolean): Promise<ChangeOutcome>;
  /** False når retten er tatt bort fra kalenderen i mellomtiden. */
  markCooked(id: string, cookedOn: IsoDate, fingerprint: string): Promise<boolean>;
  /** Tar bort akkurat denne registreringen, aldri en nyere en for samme rett. */
  undoCooked(cookedId: string): Promise<void>;
}

const DISHES = "planned_dishes";
const PREPARATIONS = "preparations";
const COLUMNS = "id, planned_on, meal, recipe_id, locked, preparations (id, cooked_on)";
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
/** Feilkodene fra reglene i databasen (`meal_calendar_moves.sql`). */
const OUTCOMES: Readonly<Record<string, ChangeOutcome>> = {
  P0002: "changed",
  [UNIQUE_VIOLATION]: "taken",
  "55000": "fixed",
};

function check(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what} feilet: ${error.message}`);
}

interface DatabaseError {
  code: string;
  message: string;
}

function outcome(what: string, error: DatabaseError | null): ChangeOutcome {
  const known = error && OUTCOMES[error.code];
  if (known) return known;
  check(what, error);
  return "done";
}

interface CookedRow {
  id: string;
  cooked_on: string;
}

interface DishRow {
  id: string;
  planned_on: string;
  meal: string;
  recipe_id: string;
  locked: boolean;
  /** Høyst én, og derfor ikke en liste når databasen kjenner den unike nøkkelen. */
  preparations: CookedRow | CookedRow[] | null;
}

function toDish(row: DishRow): PlannedDish {
  const cooked = [row.preparations].flat()[0];
  return PlannedDish.parse({
    id: row.id,
    date: row.planned_on,
    meal: row.meal,
    recipeId: row.recipe_id,
    locked: row.locked,
    cooked: cooked ? { id: cooked.id, on: cooked.cooked_on } : null,
  });
}

export function createMealCalendarStore(client: SupabaseClient, userId: string): MealCalendarStore {
  const dishes = () => client.from(DISHES).select(COLUMNS).eq("user_id", userId);
  /** Raden, bare hvis den fortsatt er slik brukeren så den. */
  const asSeen = ({ id, recipeId, date }: SeenDish) => ({
    user_id: userId,
    id,
    recipe_id: recipeId,
    planned_on: date,
  });

  async function find(id: string): Promise<PlannedDish | null> {
    const { data, error } = await dishes().eq("id", id).maybeSingle();
    check("Henting av en planlagt rett", error);
    return data ? toDish(data as DishRow) : null;
  }

  /** Endrer én rett. Finnes den ikke slik brukeren så den, er kalenderen endret. */
  async function update(
    what: string,
    seen: SeenDish,
    values: { recipe_id: string } | { locked: boolean },
  ): Promise<ChangeOutcome> {
    const { data, error } = await client
      .from(DISHES)
      .update(values)
      .match(asSeen(seen))
      .select("id");
    const result = outcome(what, error);
    return result === "done" && data?.length === 0 ? "changed" : result;
  }

  return {
    async between(from, to) {
      const { data, error } = await dishes()
        .gte("planned_on", from)
        .lte("planned_on", to)
        .order("planned_on")
        .order("created_at");
      check("Henting av kalenderen", error);
      return ((data ?? []) as DishRow[]).map(toDish);
    },

    find,

    async add({ date, meal, recipeId }) {
      const { error } = await client
        .from(DISHES)
        .insert({ user_id: userId, planned_on: date, meal, recipe_id: recipeId });
      if (error?.code !== UNIQUE_VIOLATION) check("Lagring av en planlagt rett", error);
    },

    async remove(seen) {
      const { data, error } = await client
        .from(DISHES)
        .delete()
        .match({ ...asSeen(seen), locked: false })
        .select("id");
      if (error?.code === FOREIGN_KEY_VIOLATION) return "cooked";
      check("Fjerning av en planlagt rett", error);
      if (data?.length !== 0) return "done";
      // Ingenting ble fjernet: retten er alt borte, låst eller endret.
      const current = await find(seen.id);
      if (!current) return "done";
      return current.locked ? "fixed" : "changed";
    },

    async rearrange(moves) {
      const { error } = await client.rpc("rearrange_planned_dishes", { moves });
      return outcome("Flytting i kalenderen", error);
    },

    replace: (seen, recipeId) => update("Bytte av en planlagt rett", seen, { recipe_id: recipeId }),

    setLocked: (seen, locked) => update("Låsing av en planlagt rett", seen, { locked }),

    async markCooked(id, cookedOn, fingerprint) {
      const { error } = await client.from(PREPARATIONS).insert({
        user_id: userId,
        planned_dish_id: id,
        cooked_on: cookedOn,
        recipe_fingerprint: fingerprint,
      });
      if (error?.code === FOREIGN_KEY_VIOLATION) return false;
      if (error?.code !== UNIQUE_VIOLATION) check("Registrering av en laget rett", error);
      return true;
    },

    async undoCooked(cookedId) {
      const { error } = await client
        .from(PREPARATIONS)
        .delete()
        .eq("user_id", userId)
        .eq("id", cookedId);
      check("Angring av en laget rett", error);
    },
  };
}

/** Lagres av serveren, ikke av brukeren: raden deles av alle. */
export async function saveRecipeSnapshot(
  admin: SupabaseClient,
  { fingerprint, recipeId, content }: RecipeSnapshot,
): Promise<void> {
  const { error } = await admin
    .from("recipe_snapshots")
    .upsert(
      { fingerprint, recipe_id: recipeId, content },
      { onConflict: "fingerprint", ignoreDuplicates: true },
    );
  check("Lagring av oppskriftsversjonen", error);
}
