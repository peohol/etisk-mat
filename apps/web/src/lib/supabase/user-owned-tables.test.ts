import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { USER_OWNED_TABLES } from "./user-owned-tables";

const MIGRATIONS = new URL("../../../../../supabase/migrations/", import.meta.url);

/** Tabellene som har en `user_id`, lest fra migrasjonene. */
function tablesWithUserId(): string[] {
  const sql = readdirSync(MIGRATIONS)
    .filter((file) => file.endsWith(".sql"))
    .map((file) => readFileSync(new URL(file, MIGRATIONS), "utf8"))
    .join("\n");
  const tables = sql.matchAll(/^create table (?:if not exists )?(\w+) \(\n([\s\S]*?)^\);/gm);
  return [...tables]
    .filter(([, , columns]) => /^\s+user_id\s/m.test(columns!))
    .map(([, name]) => name!);
}

/* En tabell som mangler her, ville latt private data ligge igjen etter at kontoen er slettet. */
describe("sletting av konto", () => {
  it("omfatter alle tabeller med bruker-id", () => {
    expect([...USER_OWNED_TABLES].sort()).toEqual(tablesWithUserId().sort());
  });

  it("sletter det som er laget før det som er planlagt", () => {
    expect(USER_OWNED_TABLES.indexOf("preparations")).toBeLessThan(
      USER_OWNED_TABLES.indexOf("planned_dishes"),
    );
  });
});
