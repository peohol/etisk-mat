import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { IngredientReviewDecision } from "@etisk-mat/domain";
import {
  createFixtureIdToUuidMapper,
  fromIngredientReviewDecisionRow,
  SupabaseIngredientNutritionSnapshotRepository,
  SupabaseIngredientReviewDecisionRepository,
  toIngredientReviewDecisionRow,
} from "@etisk-mat/repository";
import { dedupKey } from "./ingredientDedup";
import type { NewIngredientPort } from "./newIngredients";

/**
 * Supabase-porten for nye ingredienser (ADR 0180). Beslutninger skrives til samme tabell som admin
 * bruker, men bare når ingrediensen ikke er vurdert fra før (insert, aldri overskriving). Aliaser får en
 * deterministisk id per (ingrediens, navn), så samme alias to ganger er én rad; en unik indeks på navnet
 * (migrasjon 20261209700000) hindrer at to ingredienser får samme alias.
 */

const UNIQUE_VIOLATION = "23505";
const aliasIdMapper = createFixtureIdToUuidMapper();

export function createSupabaseNewIngredientPort(client: SupabaseClient): NewIngredientPort {
  const decisions = SupabaseIngredientReviewDecisionRepository.fromSupabaseClient(client);
  const nutrition = SupabaseIngredientNutritionSnapshotRepository.fromSupabaseClient(client);

  async function findAliasOwner(alias: string): Promise<string | null> {
    const { data, error } = await client
      .from("ingredient_aliases")
      .select("ingredient_id,alias")
      .ilike(
        "alias",
        alias.replace(/[\\%_]/g, (char) => `\\${char}`),
      )
      .eq("locale", "nb-NO");
    if (error) throw new Error(`Oppslag av alias feilet: ${error.message}`);
    const rows = (data ?? []) as Array<{ ingredient_id: string; alias: string }>;
    return rows[0]?.ingredient_id ?? null;
  }

  return {
    listDecisions: () => decisions.list(),
    listSourceNames: async () =>
      (await nutrition.listCurrent()).map((row) => ({
        ingredientId: row.ingredientId,
        name: row.foodName,
      })),
    recordDecision: async (input) => {
      const now = new Date().toISOString();
      const decision = IngredientReviewDecision.parse({
        id: randomUUID(),
        ingredientId: input.ingredientId,
        decision: input.decision,
        ...(input.matchedIngredientId ? { matchedIngredientId: input.matchedIngredientId } : {}),
        notes: input.notes,
        reviewedBy: input.reviewedBy,
        createdAt: now,
        updatedAt: now,
      });
      const { error } = await client
        .from("ingredient_review_decisions")
        .insert(toIngredientReviewDecisionRow(decision));
      if (!error) return { ok: true };
      if (error.code !== UNIQUE_VIOLATION) {
        throw new Error(`Lagring av beslutning feilet: ${error.message}`);
      }
      const { data } = await client
        .from("ingredient_review_decisions")
        .select("*")
        .eq("ingredient_id", input.ingredientId)
        .maybeSingle();
      if (!data) throw new Error("Beslutningen finnes, men kunne ikke leses.");
      return {
        ok: false,
        code: "already_decided",
        existing: fromIngredientReviewDecisionRow(data as never),
      };
    },
    addAlias: async ({ ingredientId, alias }) => {
      const owner = await findAliasOwner(alias);
      if (owner === ingredientId) return { ok: true, created: false };
      if (owner) {
        return {
          ok: false,
          code: "alias_taken",
          message: `«${alias}» er allerede alias for en annen ingrediens.`,
        };
      }
      const { error } = await client.from("ingredient_aliases").insert({
        id: aliasIdMapper(`alias:${ingredientId}:${dedupKey(alias)}`),
        ingredient_id: ingredientId,
        alias,
        locale: "nb-NO",
      });
      if (!error) return { ok: true, created: true };
      if (error.code === UNIQUE_VIOLATION) {
        const raced = await findAliasOwner(alias);
        if (raced === ingredientId) return { ok: true, created: false };
        return {
          ok: false,
          code: "alias_taken",
          message: `«${alias}» ble nettopp lagt til på en annen ingrediens.`,
        };
      }
      throw new Error(`Lagring av alias feilet: ${error.message}`);
    },
    setCategory: async ({ ingredientId, category }) => {
      // Atomisk i begge steg, så en rettelse redaktøren gjør samtidig, aldri overskrives: ny rad bare når
      // det ikke finnes noen, ellers fylles kategorien bare når den er tom (navnet på raden beholdes).
      const table = () => client.from("ingredient_display_overrides");
      const inserted = await table()
        .upsert(
          { ingredient_id: ingredientId, category },
          { onConflict: "ingredient_id", ignoreDuplicates: true },
        )
        .select("ingredient_id");
      if (inserted.error) {
        throw new Error(`Lagring av kategori feilet: ${inserted.error.message}`);
      }
      if ((inserted.data ?? []).length > 0) return { stored: true };
      const updated = await table()
        .update({ category, updated_at: new Date().toISOString() })
        .eq("ingredient_id", ingredientId)
        .is("category", null)
        .select("ingredient_id");
      if (updated.error) throw new Error(`Lagring av kategori feilet: ${updated.error.message}`);
      return { stored: (updated.data ?? []).length > 0 };
    },
  };
}
