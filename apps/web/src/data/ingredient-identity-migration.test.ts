import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalIngredientId, resolveIngredientStorageId } from "./ingredient-id-bridge";

const sql = readFileSync(
  new URL(
    "../../../../supabase/migrations/20261226060000_ingredient_identity_file_ids.sql",
    import.meta.url,
  ),
  "utf8",
);

describe("flyttingen av eldre rader til den ene ingrediens-id-en (#608)", () => {
  it("hvert par i migrasjonen er samme ingrediens", () => {
    const pairs = [...sql.matchAll(/\('([0-9a-f-]{36})', '(ing-[a-z0-9-]+)'\)/g)];
    expect(pairs).toHaveLength(28);
    for (const [, databaseId, fileId] of pairs) {
      expect(resolveIngredientStorageId(fileId!), fileId).toBe(databaseId);
      expect(canonicalIngredientId(databaseId!), fileId).toBe(fileId);
    }
  });
});
