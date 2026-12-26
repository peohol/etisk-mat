import { describe, expect, it } from "vitest";
import { ingredientIdFor, type AgentApiPorts } from "@etisk-mat/agent-api";
import type { IngredientDisplayOverride } from "@etisk-mat/domain";
import { matvaretabellenImport } from "@etisk-mat/matvaretabellen";
import {
  canonicalIngredientId,
  ingredientIdentity,
  onCanonicalIngredientId,
  resolveIngredientStorageId,
  deleteOnAllIds,
} from "./ingredient-id-bridge";
import { loadPipelineReference } from "./pipeline-reference";
import { applyDisplayOverridesToCatalogue } from "./published-ingredients";

/**
 * Uavhengig fasit (#608): id-parene og kategoriene er lest direkte fra databasen (`ingredients`,
 * `ingredient_display_overrides`) 26.12.2026 og skrevet inn for hånd. De er IKKE regnet ut av koden.
 */
const IDS_IN_DATABASE: ReadonlyArray<[fileId: string, slug: string, databaseId: string]> = [
  ["ing-mvt-dill", "dill", "1395d672-0b84-534b-b41c-19ec19fcef24"],
  ["ing-yoghurt", "yoghurt-naturell", "9bd3b0fa-bf0e-503a-aff3-d2db04bd4ea6"],
  ["ing-mvt-egg", "egg", "38fd52ea-ad19-5aa5-bf4e-837188c8c055"],
  ["ing-mvt-agurk", "agurk", "064f7062-bd23-5337-a029-a3ff77010e88"],
  ["ing-mvt-pitabrod", "pitabrod", "6828aa71-57b3-5e14-8da7-47ee7132b8de"],
  ["ing-vaniljeekstrakt", "vaniljeekstrakt", "adb6d344-078e-5370-9e3c-a69b7a6cb337"],
  ["ing-mvt-jalape-o", "jalape-o", "919b4062-7873-5fae-9d06-4ef95e7275c4"],
  ["ing-vineddik", "vineddik", "62edfdfb-4757-553c-b5cd-a6eef44dc2c1"],
  ["ing-bonnespirer", "bonnespirer", "e13bf2bf-0389-59dd-9087-9a8fa7669b6f"],
];

/** Kategorien som gjelder, slik redaktøren har satt den (kolonnen til høyre), mot den importerte. */
const CATEGORIES: ReadonlyArray<
  [ingredientId: string, imported: string, override: string, effective: string]
> = [
  ["ing-mvt-dill", "krydder_urter", "krydder_urter", "krydder_urter"],
  ["ing-mvt-vannmelon", "frukt", "frukt", "frukt"],
  ["ing-vaniljeekstrakt", "krydder_urter", "sauser_smakstilsetninger", "sauser_smakstilsetninger"],
  ["ing-mvt-nepe", "grønnsak", "grønnsak", "grønnsak"],
  // Egg er en egen gruppe (allergen): plasseringen under «Meieri og egg» gjør ikke egg til meieri.
  ["ing-mvt-egg", "egg", "meieri", "egg"],
];

const knownIngredients = [
  ...matvaretabellenImport.ingredients,
  ...loadPipelineReference().ingredientDrafts,
];

describe("én ingrediensidentitet på tvers av nettsiden og agent-API-et (#608)", () => {
  it.each(IDS_IN_DATABASE)(
    "%s er samme ingrediens som databaseraden",
    (fileId, slug, databaseId) => {
      expect(resolveIngredientStorageId(fileId)).toBe(databaseId);
      expect(canonicalIngredientId(databaseId)).toBe(fileId);
      expect(canonicalIngredientId(fileId)).toBe(fileId);
      const ports = { ingredientIdentity } as AgentApiPorts;
      expect(ingredientIdFor(ports, { id: databaseId, slug })).toBe(fileId);
    },
  );

  it("hver kjent ingrediens har sin egen database-id", () => {
    const databaseIds = knownIngredients.map((ingredient) =>
      resolveIngredientStorageId(ingredient.id),
    );
    expect(new Set(databaseIds).size).toBe(knownIngredients.length);
  });

  it("en ingrediens som er tatt ut av korpuset, kjennes igjen på databaseraden", () => {
    // «Yoghurt» (slettet av redaktøren) finnes ikke lenger i filene, men raden ligger i databasen.
    const row = { id: "28019331-6b62-518e-b4bf-78c2139ad914", slug: "yoghurt" };
    expect(ingredientIdentity.canonicalIdForRow(row)).toBe("ing-mvt-yoghurt");
    expect(resolveIngredientStorageId("ing-mvt-yoghurt")).toBe(row.id);
  });

  it("en ukjent id gjettes aldri", () => {
    const unknown = "8c1e5a9e-0000-4000-8000-000000000000";
    expect(canonicalIngredientId(unknown)).toBe(unknown);
  });
});

describe("én kategori per ingrediens (#608)", () => {
  it.each(CATEGORIES)(
    "%s: importert %s, redaktør %s, gjelder %s",
    (id, imported, wanted, effective) => {
      const ingredient = knownIngredients.find((candidate) => candidate.id === id)!;
      expect(ingredient.category).toBe(imported);
      const override = { ingredientId: id, category: wanted } as IngredientDisplayOverride;
      const [shown] = applyDisplayOverridesToCatalogue([ingredient], new Map([[id, override]]));
      expect(shown?.category).toBe(effective);
    },
  );

  it("et overlegg lagret på databasens id gjelder ingrediensen, men taper for ett på fil-id-en", () => {
    const onDatabaseId = {
      ingredientId: "62edfdfb-4757-553c-b5cd-a6eef44dc2c1",
      category: "sauser_smakstilsetninger",
    };
    expect(onCanonicalIngredientId([onDatabaseId])).toEqual([
      { ingredientId: "ing-vineddik", category: "sauser_smakstilsetninger" },
    ]);
    const onFileId = { ingredientId: "ing-vineddik", category: "annet" };
    expect(onCanonicalIngredientId([onDatabaseId, onFileId])).toEqual([onFileId]);
  });
});

describe("fjerne et lagret valg", () => {
  it("fjerner både raden på fil-id-en og den eldre raden på databasens UUID", async () => {
    // Dill: begge id-ene slik de står i databasen.
    const rows = new Set(["ing-mvt-dill", "1395d672-0b84-534b-b41c-19ec19fcef24", "ing-mvt-mais"]);
    await deleteOnAllIds("1395d672-0b84-534b-b41c-19ec19fcef24", async (id) => rows.delete(id));
    expect([...rows]).toEqual(["ing-mvt-mais"]);
  });
});
