/**
 * Tabellene med brukerens egne rader. De ryddes i denne rekkefølgen når kontoen slettes (ingen FK til auth.users).
 * `user-owned-tables.test.ts` krever at alle tabeller med `user_id` står her.
 */
export const USER_OWNED_TABLES = [
  // Nyest først: mangler en tabell fordi migreringen ikke er kjørt ennå, stopper slettingen før noe er borte.
  "agent_calendar_changes",
  "shopping_items",
  // Peker på `planned_dishes`.
  "shopping_purchases",
  "meal_calendar_settings",
  "dish_blocks",
  // `dish_feedback` og `leftover_uses` peker på `preparations`, som peker på `planned_dishes`.
  "dish_feedback",
  "leftover_uses",
  "preparations",
  "planned_dishes",
  "user_ratings",
  "favorites",
  "user_preferences",
  "shopping_lists",
  "user_agent_tokens",
  "user_agent_connections",
  "qr_login_requests",
] as const;

export type UserOwnedTable = (typeof USER_OWNED_TABLES)[number];
