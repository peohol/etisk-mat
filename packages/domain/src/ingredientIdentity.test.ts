import { describe, expect, it } from "vitest";
import {
  canonicalizeIngredientRows,
  canonicalizeRows,
  createIngredientIdentity,
} from "./ingredientIdentity";

/** Oppdiktet avbildning: fil-id → «uuid». En «uuid» returneres uendret, som den ekte. */
const DATABASE_IDS: Record<string, string> = {
  "ing-mvt-dill": "uuid-dill",
  "ing-yoghurt": "uuid-yoghurt",
  "ing-mvt-kylling": "uuid-kylling",
  "ing-ny": "uuid-ny",
};
const toDatabaseId = (id: string) =>
  DATABASE_IDS[id] ?? (id.startsWith("uuid-") ? id : `uuid-?${id}`);

const identity = createIngredientIdentity({
  fileIds: ["ing-mvt-dill", "ing-yoghurt", "ing-mvt-kylling"],
  toDatabaseId,
  synonyms: { "ing-kyllingfilet": "ing-mvt-kylling" },
});

describe("én ingrediensidentitet (#608)", () => {
  it("fil-id, database-id og eldre id gir samme id", () => {
    expect(identity.canonicalId("ing-mvt-dill")).toBe("ing-mvt-dill");
    expect(identity.canonicalId("uuid-dill")).toBe("ing-mvt-dill");
    expect(identity.canonicalId("ing-kyllingfilet")).toBe("ing-mvt-kylling");
    expect(identity.databaseId("ing-kyllingfilet")).toBe("uuid-kylling");
    expect(identity.databaseId("uuid-dill")).toBe("uuid-dill");
  });

  it("gjetter aldri: en ukjent id beholdes", () => {
    expect(identity.canonicalId("uuid-ukjent")).toBe("uuid-ukjent");
    expect(identity.canonicalIdForRow({ id: "uuid-ukjent", slug: "dill" })).toBe("uuid-ukjent");
  });

  it("en ny databaserad kjennes igjen på slug bare når UUID-en stemmer", () => {
    expect(identity.canonicalIdForRow({ id: "uuid-ny", slug: "ny" })).toBe("ing-ny");
    expect(identity.canonicalIdForRow({ id: "uuid-yoghurt", slug: "yoghurt-naturell" })).toBe(
      "ing-yoghurt",
    );
  });

  it("rader på UUID leses på fil-id-en, og en rad på fil-id-en går foran", () => {
    const rows = [
      { ingredientId: "uuid-dill", category: "annet" },
      { ingredientId: "ing-mvt-dill", category: "krydder_urter" },
      { ingredientId: "uuid-yoghurt", category: "meieri" },
    ];
    expect(canonicalizeIngredientRows(rows, identity)).toEqual([
      { ingredientId: "ing-mvt-dill", category: "krydder_urter" },
      { ingredientId: "ing-yoghurt", category: "meieri" },
    ]);
  });

  it("forrangen gjelder per rad-type, og flere UUID-rader av samme type beholdes", () => {
    const rows = [
      { subjectId: "ing-mvt-dill", dimension: "price", id: "fil-pris" },
      { subjectId: "uuid-dill", dimension: "price", id: "uuid-pris" },
      { subjectId: "uuid-dill", dimension: "environment", id: "klima-1" },
      { subjectId: "uuid-dill", dimension: "environment", id: "klima-2" },
    ];
    const result = canonicalizeRows(rows, identity, {
      idOf: (row) => row.subjectId,
      withId: (row, subjectId) => ({ ...row, subjectId }),
      discriminator: (row) => row.dimension,
    });
    expect(result.map((row) => row.id)).toEqual(["fil-pris", "klima-1", "klima-2"]);
    expect(new Set(result.map((row) => row.subjectId))).toEqual(new Set(["ing-mvt-dill"]));
  });
});
