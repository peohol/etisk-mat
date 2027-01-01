import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  hasFeedback,
  PlannedDish,
  type ChosenSides,
  type DishFeedback,
  type DishMove,
  type IsoDate,
  type LeftoverMeal,
  type Portions,
  type SavedFeedback,
  type SeenDish,
  type SeenPortions,
} from "@etisk-mat/domain";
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
  /** `servings` er antall porsjoner som skal lages, når brukeren har valgt det. */
  add(dish: Pick<PlannedDish, "date" | "meal" | "recipeId"> & { servings?: number }): Promise<void>;
  /** Legger inn alle rettene eller ingen. */
  addAll(
    dishes: readonly Pick<PlannedDish, "date" | "meal" | "recipeId">[],
  ): Promise<{ outcome: ChangeOutcome; added: SeenDish[] }>;
  /** «cooked» når retten alt er laget. Da må registreringen angres først. */
  remove(seen: SeenDish): Promise<ChangeOutcome | "cooked">;
  /**
   * Sletter alt som er registrert som laget, spist og notert, og det som var planlagt før `today`. Feiler den midtveis,
   * kan den kjøres på nytt.
   */
  clearHistory(today: IsoDate): Promise<void>;
  /** Flytter alle rettene eller ingen. */
  rearrange(moves: readonly DishMove[]): Promise<ChangeOutcome>;
  /** Bytter ut oppskriften, og tilbehøret med den. */
  replace(seen: SeenDish, recipeId: string, sides: ChosenSides): Promise<ChangeOutcome>;
  /** `seenSides` er tilbehøret slik brukeren så det. */
  setSides(
    seen: SeenDish,
    seenSides: PlannedDish["sides"],
    sides: ChosenSides,
  ): Promise<ChangeOutcome>;
  setLocked(seen: SeenDish, locked: boolean): Promise<ChangeOutcome>;
  /** Porsjonene som lages og spises, og dagene restene skal spises. Alt eller ingenting. */
  setPortions(seen: SeenPortions, portions: Portions): Promise<ChangeOutcome>;
  /** Databasen henter porsjonene fra planen. False når retten er tatt bort i mellomtiden. */
  markCooked(id: string, cookedOn: IsoDate, fingerprint: string): Promise<boolean>;
  /** Tar bort akkurat denne registreringen, aldri en nyere en for samme rett. */
  undoCooked(cookedId: string): Promise<void>;
  /** Registrerer rester som spist eller kastet. */
  useLeftovers(use: LeftoverUse): Promise<{ outcome: ChangeOutcome; useId?: string }>;
  undoLeftoverUse(useId: string): Promise<void>;
  settings(): Promise<CalendarSettings>;
  setTracking(on: boolean): Promise<void>;
  /**
   * Lagrer notatet om en matlaging. `seenVersion` er notatet brukeren så, eller null når det ikke fantes noe. Et tomt
   * notat slettes. Svarer med den nye versjonen.
   */
  saveFeedback(
    cookedId: string,
    seenVersion: string | null,
    feedback: DishFeedback,
  ): Promise<{ outcome: ChangeOutcome; version: string | null }>;
  /** «Ikke foreslå igjen», og tilbake. */
  setBlocked(recipeId: string, blocked: boolean): Promise<void>;
}

export interface CalendarSettings {
  /** Brukeren har valgt å føre statistikk etter matlagingen. Av til de slår det på. */
  tracksCooking: boolean;
  /** Oppskriftene som ikke skal foreslås, sist valgte først. */
  blockedRecipeIds: string[];
}

export interface LeftoverUse {
  cookedId: string;
  /** Måltidet i kalenderen, når restene var lagt på en dag. */
  dishId?: string;
  kind: "eaten" | "discarded";
  on: IsoDate;
  servings: number;
}

const DISHES = "planned_dishes";
const PREPARATIONS = "preparations";
const LEFTOVER_USES = "leftover_uses";
const SETTINGS = "meal_calendar_settings";
const FEEDBACK = "dish_feedback";
const BLOCKS = "dish_blocks";
const AGENT_CHANGES = "agent_calendar_changes";
const COLUMNS = `id, planned_on, meal, recipe_id, locked, servings, eating_servings, leftovers_of, sides,
  preparations (id, cooked_on, made_servings, eaten_servings, leftover_uses (servings),
    dish_feedback (minutes, difficulty, taste, version)),
  leftover_uses (id, used_on)`;
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
/** Feilkodene fra reglene i databasen (`meal_calendar_moves.sql` og `meal_calendar_portions.sql`). */
const OUTCOMES: Readonly<Record<string, ChangeOutcome>> = {
  P0002: "changed",
  [UNIQUE_VIOLATION]: "taken",
  "55000": "fixed",
  // Porsjonene går ikke opp lenger. Det skjer når noe er spist eller lagt på en dag i mellomtiden.
  "23514": "changed",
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
  made_servings: number | null;
  eaten_servings: number | null;
  leftover_uses: { servings: number }[];
  dish_feedback: AtMostOne<Record<keyof SavedFeedback, unknown>>;
}

interface EatenRow {
  id: string;
  used_on: string;
}

/** Høyst én, og derfor ikke en liste når databasen kjenner den unike nøkkelen. */
type AtMostOne<Row> = Row | Row[] | null;
const first = <Row>(rows: AtMostOne<Row>): Row | undefined =>
  (Array.isArray(rows) ? rows[0] : rows) ?? undefined;

interface DishRow {
  id: string;
  planned_on: string;
  meal: string;
  recipe_id: string;
  locked: boolean;
  servings: number | null;
  eating_servings: number | null;
  leftovers_of: string | null;
  sides: string[] | null;
  preparations: AtMostOne<CookedRow>;
  leftover_uses: AtMostOne<EatenRow>;
}

/** Restene av en rett som er lagt på en dag og ikke er spist. */
const plannedLeftovers = (sourceId: string, rows: readonly DishRow[]): LeftoverMeal[] =>
  rows
    .filter((row) => row.leftovers_of === sourceId && !first(row.leftover_uses))
    .map((row) => ({ date: row.planned_on, servings: row.eating_servings ?? 0 }))
    .sort((a, b) => a.date.localeCompare(b.date));

/** `related` er rettene restene kommer fra, og måltidene med rester av retten. */
function toDish(row: DishRow, related: readonly DishRow[]): PlannedDish {
  const cooked = first(row.preparations);
  const source = related.find(({ id }) => id === row.leftovers_of);
  const sourceCooked = source && first(source.preparations);
  const eaten = first(row.leftover_uses);
  return PlannedDish.parse({
    id: row.id,
    date: row.planned_on,
    meal: row.meal,
    recipeId: row.recipe_id,
    locked: row.locked,
    cooked: cooked
      ? {
          id: cooked.id,
          on: cooked.cooked_on,
          used: cooked.leftover_uses.reduce((sum, { servings }) => sum + servings, 0),
          feedback: first(cooked.dish_feedback) ?? null,
        }
      : null,
    portions: {
      servings: cooked ? cooked.made_servings : row.servings,
      eating: cooked ? cooked.eaten_servings : row.eating_servings,
      leftovers: plannedLeftovers(row.id, related),
    },
    sides: row.sides,
    leftoversOf: source
      ? {
          dishId: source.id,
          date: source.planned_on,
          cooked: sourceCooked ? { id: sourceCooked.id, on: sourceCooked.cooked_on } : null,
          eaten: eaten ? { id: eaten.id, on: eaten.used_on } : null,
        }
      : null,
  });
}

/** Bare en rett med kjente porsjoner kan ha rester. */
const mayHaveLeftovers = (row: DishRow): boolean =>
  (first(row.preparations)?.made_servings ?? row.servings) !== null;

export function createMealCalendarStore(client: SupabaseClient, userId: string): MealCalendarStore {
  const dishes = () => client.from(DISHES).select(COLUMNS).eq("user_id", userId);
  /** Raden, bare hvis den fortsatt er slik brukeren så den. */
  const asSeen = ({ id, recipeId, date }: SeenDish) => ({
    user_id: userId,
    id,
    recipe_id: recipeId,
    planned_on: date,
  });

  /** Henter det som hører til radene, også når det ligger utenfor perioden som vises. */
  async function toDishes(rows: readonly DishRow[]): Promise<PlannedDish[]> {
    const sources = [...new Set(rows.flatMap((row) => row.leftovers_of ?? []))];
    const cooked = rows.filter(mayHaveLeftovers).map(({ id }) => id);
    if (sources.length + cooked.length === 0) return rows.map((row) => toDish(row, []));
    const { data, error } = await dishes().or(
      `id.in.(${sources.join()}),leftovers_of.in.(${cooked.join()})`,
    );
    check("Henting av rester", error);
    return rows.map((row) => toDish(row, (data ?? []) as unknown as DishRow[]));
  }

  async function find(id: string): Promise<PlannedDish | null> {
    const { data, error } = await dishes().eq("id", id);
    check("Henting av en planlagt rett", error);
    return (await toDishes((data ?? []) as unknown as DishRow[]))[0] ?? null;
  }

  /** Endrer én rett. Finnes den ikke slik brukeren så den, er kalenderen endret. */
  async function update(
    what: string,
    seen: SeenDish,
    values: { recipe_id: string; sides: ChosenSides } | { locked: boolean },
  ): Promise<ChangeOutcome> {
    return ifUnchanged(
      what,
      await client.from(DISHES).update(values).match(asSeen(seen)).select("id"),
    );
  }

  function ifUnchanged(
    what: string,
    { data, error }: { data: unknown[] | null; error: DatabaseError | null },
  ): ChangeOutcome {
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
      return toDishes((data ?? []) as unknown as DishRow[]);
    },

    find,

    async add({ date, meal, recipeId, servings }) {
      const { error } = await client
        .from(DISHES)
        .insert({ user_id: userId, planned_on: date, meal, recipe_id: recipeId, servings });
      if (error?.code !== UNIQUE_VIOLATION) check("Lagring av en planlagt rett", error);
    },

    async addAll(all) {
      const { data, error } = await client
        .from(DISHES)
        .insert(
          all.map(({ date, meal, recipeId }) => ({
            user_id: userId,
            planned_on: date,
            meal,
            recipe_id: recipeId,
          })),
        )
        .select("id, planned_on, recipe_id");
      return {
        outcome: outcome("Lagring av flere planlagte retter", error),
        added: (data ?? []).map((row) => ({
          id: String(row.id),
          date: String(row.planned_on),
          recipeId: String(row.recipe_id),
        })),
      };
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

    async clearHistory(today) {
      // Det KI-assistenter har endret, har en kopi av dagene det gjaldt.
      const changes = await client.from(AGENT_CHANGES).delete().eq("user_id", userId);
      check("Sletting av endringene fra KI-assistenter", changes.error);
      // Notatene og restene følger matlagingen, og en rett kan ikke slettes før den.
      const cooked = await client.from(PREPARATIONS).delete().eq("user_id", userId);
      check("Sletting av historikken", cooked.error);
      const past = await client.from(DISHES).delete().eq("user_id", userId).lt("planned_on", today);
      check("Sletting av tidligere planer", past.error);
    },

    async rearrange(moves) {
      const { error } = await client.rpc("rearrange_planned_dishes", { moves });
      return outcome("Flytting i kalenderen", error);
    },

    replace: (seen, recipeId, sides) =>
      update("Bytte av en planlagt rett", seen, { recipe_id: recipeId, sides }),

    async setSides(seen, seenSides, sides) {
      const row = client.from(DISHES).update({ sides }).match(asSeen(seen));
      return ifUnchanged(
        "Lagring av tilbehør",
        await (seenSides ? row.eq("sides", `{${seenSides.join()}}`) : row.is("sides", null)).select(
          "id",
        ),
      );
    },

    setLocked: (seen, locked) => update("Låsing av en planlagt rett", seen, { locked }),

    async setPortions(seen, portions) {
      const { error } = await client.rpc("set_dish_portions", { seen, portions });
      return outcome("Lagring av porsjoner", error);
    },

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

    async useLeftovers({ cookedId, dishId, kind, on, servings }) {
      const { data, error } = await client
        .from(LEFTOVER_USES)
        .insert({
          user_id: userId,
          preparation_id: cookedId,
          planned_dish_id: dishId,
          kind,
          used_on: on,
          servings,
        })
        .select("id");
      return { outcome: outcome("Registrering av rester", error), useId: data?.[0]?.id };
    },

    async undoLeftoverUse(useId) {
      const { error } = await client
        .from(LEFTOVER_USES)
        .delete()
        .eq("user_id", userId)
        .eq("id", useId);
      check("Angring av brukte rester", error);
    },

    async settings() {
      const [settings, blocks] = await Promise.all([
        client.from(SETTINGS).select("tracks_cooking").eq("user_id", userId).maybeSingle(),
        client
          .from(BLOCKS)
          .select("recipe_id")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
      ]);
      check("Henting av valgene for kalenderen", settings.error ?? blocks.error);
      return {
        tracksCooking: settings.data?.tracks_cooking === true,
        blockedRecipeIds: (blocks.data ?? []).map(({ recipe_id }) => String(recipe_id)),
      };
    },

    async setTracking(on) {
      const { error } = await client.from(SETTINGS).upsert({ user_id: userId, tracks_cooking: on });
      check("Lagring av valget om statistikk", error);
    },

    async saveFeedback(cookedId, seenVersion, feedback) {
      const key = { user_id: userId, preparation_id: cookedId };
      const version = hasFeedback(feedback) ? randomUUID() : null;
      if (seenVersion === null) {
        if (!version) return { outcome: "done", version };
        const { error } = await client.from(FEEDBACK).insert({ ...key, ...feedback, version });
        // Notert på en annen enhet, eller matlagingen er angret, i mellomtiden.
        const changed = error?.code === UNIQUE_VIOLATION || error?.code === FOREIGN_KEY_VIOLATION;
        return { outcome: changed ? "changed" : outcome("Lagring av notatet", error), version };
      }
      const table = client.from(FEEDBACK);
      const { data, error } = await (
        version ? table.update({ ...feedback, version }) : table.delete()
      )
        .match({ ...key, version: seenVersion })
        .select("version");
      const result = outcome("Lagring av notatet", error);
      return { outcome: result === "done" && data?.length === 0 ? "changed" : result, version };
    },

    async setBlocked(recipeId, blocked) {
      const row = { user_id: userId, recipe_id: recipeId };
      const { error } = blocked
        ? await client.from(BLOCKS).upsert(row, { ignoreDuplicates: true })
        : await client.from(BLOCKS).delete().match(row);
      check("Lagring av «Ikke foreslå igjen»", error);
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
