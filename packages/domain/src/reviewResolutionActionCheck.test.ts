import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ReviewResolutionAction } from "./reviewIssue";

const MIGRATIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../supabase/migrations",
);

/** Verdiene i den SISTE migrasjonen som setter review_resolutions_action_check. */
function latestActionCheck(): string[] {
  const files = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const name of files.reverse()) {
    const sql = readFileSync(path.join(MIGRATIONS, name), "utf8");
    const match =
      /add constraint review_resolutions_action_check\s+check\s*\(\s*action in \(([^)]*)\)/i.exec(
        sql,
      );
    if (match?.[1]) return [...match[1].matchAll(/'([a-z_]+)'/g)].map((item) => item[1]!);
  }
  return [];
}

describe("review_resolutions.action-CHECK", () => {
  // En ny handling i domeneskjemaet uten migrasjon gir CHECK-violation ved lagring (ADR 0121, ADR 0184).
  it("tillater nøyaktig handlingene i ReviewResolutionAction", () => {
    expect([...latestActionCheck()].sort()).toEqual([...ReviewResolutionAction.options].sort());
  });
});
