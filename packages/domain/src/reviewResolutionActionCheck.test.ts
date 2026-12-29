import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CoatingRole } from "./coating";
import { PriceObservation } from "./priceSnapshot";
import { ReviewResolutionAction } from "./reviewIssue";

const MIGRATIONS = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../supabase/migrations",
);

/** Verdiene i den SISTE migrasjonen som setter CHECK-en `name` på kolonnen `column`. */
function latestCheckValues(name: string, column: string): string[] {
  const files = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const pattern = new RegExp(
    `add constraint ${name}\\s+check\\s*\\(\\s*${column} in \\(([^)]*)\\)`,
    "i",
  );
  for (const file of files.reverse()) {
    const match = pattern.exec(readFileSync(path.join(MIGRATIONS, file), "utf8"));
    if (match?.[1]) return [...match[1].matchAll(/'([a-z_]+)'/g)].map((item) => item[1]!);
  }
  return [];
}

/** Alle `add constraint … check (…)` i migrasjonene: navn, fil og om den er `not valid`. */
function checkConstraintAdds(): { name: string; file: string; notValid: boolean }[] {
  const adds: { name: string; file: string; notValid: boolean }[] = [];
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql"))) {
    const sql = readFileSync(path.join(MIGRATIONS, file), "utf8");
    for (const match of sql.matchAll(
      /add constraint\s+(\w+)\s+check\s*\(([\s\S]*?)\)\s*(not valid)?\s*;/gi,
    )) {
      adds.push({ name: match[1]!, file, notValid: match[3] !== undefined });
    }
  }
  return adds;
}

describe("CHECK-er som byttes i flere migrasjoner", () => {
  // Migreringen kjører ALLE migrasjoner på nytt mot DEV. En eldre, smalere CHECK som valideres mot
  // eksisterende rader feiler da på verdier en nyere migrasjon har tillatt (run 48374457142). Med
  // `not valid` sjekkes bare nye rader, og den siste migrasjonen bestemmer listen.
  it("legges alltid til med not valid", () => {
    const adds = checkConstraintAdds();
    const repeated = new Set(
      adds.map((add) => add.name).filter((name, i, all) => all.indexOf(name) !== i),
    );
    expect(repeated.has("review_resolutions_action_check")).toBe(true);
    const missing = adds
      .filter((add) => repeated.has(add.name) && !add.notValid)
      .map((add) => `${add.file}: ${add.name}`);
    expect(missing).toEqual([]);
  });
});

describe("review_resolutions.action-CHECK", () => {
  // En ny handling i domeneskjemaet uten migrasjon gir CHECK-violation ved lagring (ADR 0121, ADR 0184).
  // Revisjonsloggen må følge med: den skrives etter beste evne, så en for smal liste mister rader stille.
  it.each(["review_resolutions_action_check", "review_resolution_audit_action_check"])(
    "%s tillater nøyaktig handlingene i ReviewResolutionAction",
    (name) => {
      expect([...latestCheckValues(name, "action")].sort()).toEqual(
        [...ReviewResolutionAction.options].sort(),
      );
    },
  );
});

describe("ingredient_price_snapshots.weight_source-CHECK", () => {
  // En ny pakningskilde i domeneskjemaet uten migrasjon gir CHECK-violation ved lagring (ADR 0191).
  it("tillater nøyaktig kildene i PriceObservation.weightSource", () => {
    expect(
      [
        ...latestCheckValues("ingredient_price_snapshots_weight_source_check", "weight_source"),
      ].sort(),
    ).toEqual([...PriceObservation.shape.weightSource.options].sort());
  });
});

describe("recipe_ingredients.coating_role-CHECK", () => {
  // En ny rolle i domeneskjemaet uten migrasjon stopper lagringen av hele oppskriften (#919).
  it("tillater nøyaktig rollene i CoatingRole", () => {
    expect(
      [...latestCheckValues("recipe_ingredients_coating_role_check", "coating_role")].sort(),
    ).toEqual([...CoatingRole.options].sort());
  });
});
