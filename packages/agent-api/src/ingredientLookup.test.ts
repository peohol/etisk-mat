import { describe, expect, it } from "vitest";
import type { Ingredient } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import { fakePorts, KEY_FOR } from "./testPorts";

// Id-parene er lest fra databasen (uavhengig av koden).
const DILL = { id: "1395d672-0b84-534b-b41c-19ec19fcef24", slug: "dill", canonicalName: "Dill" };
const EGG = { id: "38fd52ea-ad19-5aa5-bf4e-837188c8c055", slug: "egg", canonicalName: "Egg" };

function ports() {
  const { ports: base } = fakePorts();
  return {
    ...base,
    content: {
      ...base.content,
      listIngredients: async () =>
        [
          { ...DILL, category: "krydder_urter" },
          { ...EGG, category: "egg" },
        ] as unknown as Ingredient[],
    },
  };
}

const call = (action: string, input: unknown) => dispatch(ports(), KEY_FOR.les, { action, input });

describe("ingrediens-id i agent-API-et (#608)", () => {
  it("get_ingredient godtar id, databasens id og slug, og svarer med den ene id-en", async () => {
    for (const ingredient of ["ing-mvt-dill", DILL.id, "dill"]) {
      expect(await call("get_ingredient", { ingredient }), ingredient).toMatchObject({
        data: {
          ingredient: { id: "ing-mvt-dill", databaseId: DILL.id, category: "krydder_urter" },
        },
      });
    }
  });

  it("search svarer med samme id som hull og oppgaver bruker", async () => {
    expect(await call("search", { query: "egg", type: "ingredient" })).toMatchObject({
      data: { ingredients: [{ id: "ing-mvt-egg", databaseId: EGG.id, category: "egg" }] },
    });
  });
});
