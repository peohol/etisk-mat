import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ShoppingWeekdays, type ShoppingNeed, type ShoppingPurchase } from "@etisk-mat/domain";

/** En vare brukeren selv har skrevet på lista. */
export interface OwnItem {
  id: string;
  text: string;
  bought: boolean;
}

/**
 * Det brukeren lagrer om handlelista fra kalenderen. `client` er brukerens egen økt, så databasen slipper bare til egne
 * rader. Hvert kryss er en egen rad, så to telefoner i butikken ikke overskriver hverandre, og alt kan gjentas.
 */
export interface CalendarShoppingStore {
  weekdays(): Promise<number[]>;
  setWeekdays(weekdays: readonly number[]): Promise<void>;
  purchases(dishIds: readonly string[]): Promise<ShoppingPurchase[]>;
  /**
   * Krysser av alle eller ingen. False når en av rettene er tatt bort fra kalenderen. Mengden kan bare øke, så en
   * telefon med en gammel liste ikke gjør et nyere innkjøp mindre.
   */
  buy(needs: readonly ShoppingNeed[]): Promise<boolean>;
  /** Tar bort kryssene, eller går tilbake til det som var handlet `before`. */
  undoBuy(needs: readonly ShoppingNeed[], before: readonly ShoppingPurchase[]): Promise<void>;
  items(): Promise<OwnItem[]>;
  /** `id` velges av klienten, så et nytt forsøk ikke gir varen to ganger. */
  addItem(item: Pick<OwnItem, "id" | "text">): Promise<void>;
  setItemBought(id: string, bought: boolean): Promise<void>;
  removeItems(ids: readonly string[]): Promise<void>;
}

const SETTINGS = "meal_calendar_settings";
const PURCHASES = "shopping_purchases";
const ITEMS = "shopping_items";
const FOREIGN_KEY_VIOLATION = "23503";

/** Om krysset betyr «har hjemme». Utelates når det ikke er avgjort. */
const kindOf = (atHome: boolean | undefined) => (atHome === undefined ? {} : { at_home: atHome });

function check(what: string, error: { message: string } | null): void {
  if (error) throw new Error(`${what} feilet: ${error.message}`);
}

export function createCalendarShoppingStore(
  client: SupabaseClient,
  userId: string,
): CalendarShoppingStore {
  return {
    async weekdays() {
      const { data, error } = await client
        .from(SETTINGS)
        .select("shopping_weekdays")
        .eq("user_id", userId)
        .maybeSingle();
      check("Henting av handledagene", error);
      return ShoppingWeekdays.parse(data?.shopping_weekdays ?? []);
    },

    async setWeekdays(weekdays) {
      const { error } = await client
        .from(SETTINGS)
        .upsert({ user_id: userId, shopping_weekdays: weekdays });
      check("Lagring av handledagene", error);
    },

    async purchases(dishIds) {
      if (dishIds.length === 0) return [];
      const { data, error } = await client
        .from(PURCHASES)
        // Alle kolonnene, så dette virker også før `at_home` er lagt til i databasen.
        .select("*")
        .eq("user_id", userId)
        .in("planned_dish_id", [...dishIds]);
      check("Henting av kryssene på handlelista", error);
      return (data ?? []).map(({ planned_dish_id, ingredient_id, grams, at_home }) => ({
        dishId: String(planned_dish_id),
        ingredientId: String(ingredient_id),
        grams: grams === null ? null : Number(grams),
        ...(typeof at_home === "boolean" ? { atHome: at_home } : {}),
      }));
    },

    async buy(needs) {
      const { error } = await client.from(PURCHASES).upsert(
        needs.map(({ dishId, ingredientId, grams, atHome }) => ({
          user_id: userId,
          planned_dish_id: dishId,
          ingredient_id: ingredientId,
          grams,
          ...kindOf(atHome),
        })),
        { ignoreDuplicates: true },
      );
      if (error?.code === FOREIGN_KEY_VIOLATION) return false;
      check("Lagring av et kryss på handlelista", error);
      const increases = await Promise.all([
        // Krysset gjelder hele varen, også rettene den var krysset av til fra før.
        ...needs
          .filter(({ atHome }) => atHome !== undefined)
          .map(({ dishId, ingredientId, atHome }) =>
            client
              .from(PURCHASES)
              .update(kindOf(atHome))
              .eq("user_id", userId)
              .eq("planned_dish_id", dishId)
              .eq("ingredient_id", ingredientId),
          ),
        ...needs
          .filter(({ grams }) => grams !== null)
          .map(({ dishId, ingredientId, grams }) =>
            client
              .from(PURCHASES)
              .update({ grams })
              .eq("user_id", userId)
              .eq("planned_dish_id", dishId)
              .eq("ingredient_id", ingredientId)
              .or(`grams.is.null,grams.lt.${grams}`),
          ),
      ]);
      for (const increase of increases) {
        check("Lagring av mengden på handlelista", increase.error);
      }
      return true;
    },

    async undoBuy(needs, before) {
      const results = await Promise.all(
        needs.map(({ dishId, ingredientId, grams }) => {
          const earlier = before.find((purchase) => purchase.dishId === dishId);
          const row = earlier
            ? client.from(PURCHASES).update({ grams: earlier.grams, ...kindOf(earlier.atHome) })
            : client.from(PURCHASES).delete();
          const ofTheDish = row
            .eq("user_id", userId)
            .eq("planned_dish_id", dishId)
            .eq("ingredient_id", ingredientId);
          // Er det handlet mer fra en annen telefon imens, blir det stående.
          return earlier && grams !== null ? ofTheDish.lte("grams", grams) : ofTheDish;
        }),
      );
      for (const { error } of results) check("Fjerning av et kryss på handlelista", error);
    },

    async items() {
      const { data, error } = await client
        .from(ITEMS)
        .select("id, text, bought")
        .eq("user_id", userId)
        .order("created_at");
      check("Henting av egne varer", error);
      return (data ?? []) as OwnItem[];
    },

    async addItem({ id, text }) {
      const { error } = await client
        .from(ITEMS)
        .upsert({ id, user_id: userId, text }, { ignoreDuplicates: true });
      check("Lagring av en egen vare", error);
    },

    async setItemBought(id, bought) {
      const { error } = await client
        .from(ITEMS)
        .update({ bought })
        .eq("user_id", userId)
        .eq("id", id);
      check("Avkryssing av en egen vare", error);
    },

    async removeItems(ids) {
      const { error } = await client
        .from(ITEMS)
        .delete()
        .eq("user_id", userId)
        .in("id", [...ids]);
      check("Fjerning av egne varer", error);
    },
  };
}
