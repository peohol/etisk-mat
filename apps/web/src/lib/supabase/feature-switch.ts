import "server-only";
import { cache } from "react";
import { createSupabaseAdminClient } from "./admin";

/** Funksjoner som kan slås av og på i databasen (`feature_switches`), uten ny utrulling. */
export type FeatureName = "meal_calendar" | "menu_proposals";

/** Uten et sikkert ja er funksjonen av, også når tabellen ikke finnes ennå. */
export const isFeatureEnabled = cache(async (name: FeatureName): Promise<boolean> => {
  const client = createSupabaseAdminClient();
  if (!client) return false;
  const { data, error } = await client
    .from("feature_switches")
    .select("enabled")
    .eq("name", name)
    .maybeSingle();
  if (error) console.error(`Kunne ikke lese bryteren for ${name}:`, error.message);
  return data?.enabled === true;
});
