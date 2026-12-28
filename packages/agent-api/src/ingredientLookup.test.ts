import { describe, expect, it } from "vitest";
import type { EvidenceItem, Ingredient } from "@etisk-mat/domain";
import { dispatch } from "./dispatch";
import type { GapPort } from "./ports";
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

describe("klima og dyrevelferd i get_ingredient (#684)", () => {
  const climate = {
    id: "ev-1",
    dimension: "environment",
    claim: "Spinat: 0,53 kg CO2e per kg",
    value: 0.53,
    valueUnit: "kg_co2e",
    valueBasis: "per_kg",
    confidence: 0.8,
    source: { title: "Poore & Nemecek (2018)" },
    notes: "Valgt av agent: Other Vegetables. Bladgrønnsak.",
  } as unknown as EvidenceItem;
  const read = (currentImpact: GapPort["currentImpact"]) =>
    dispatch({ ...ports(), gaps: { currentImpact } as GapPort }, KEY_FOR.kontroll, {
      action: "get_ingredient",
      input: { ingredient: "dill" },
    });

  it("viser tall, kilde, sikkerhet og begrunnelsen for valget", async () => {
    const asked: string[] = [];
    const result = await read(async ({ id }) => {
      asked.push(id);
      return { environment: [climate], welfare: [] };
    });
    expect(asked).toEqual(["ing-mvt-dill"]);
    expect(result).toMatchObject({
      data: {
        environment: {
          minConfidence: 0.8,
          sources: ["Poore & Nemecek (2018)"],
          items: [{ value: 0.53, valueUnit: "kg_co2e" }],
          notes: ["Valgt av agent: Other Vegetables. Bladgrønnsak."],
        },
        welfare: null,
      },
    });
  });

  it("viser kildedyret og forbeholdet bak dyrevelferdstallene", async () => {
    const welfareSource = {
      sourceAnimal: "melkeku" as const,
      rationale: "Kumelk. Norsk melkeku er brukt som stedfortreder.",
    };
    const result = await read(async () => ({
      environment: [],
      welfare: [{ ...climate, dimension: "welfare" } as EvidenceItem],
      welfareSource,
    }));
    expect(result).toMatchObject({ data: { welfare: { classification: welfareSource } } });
  });

  it("en lesefeil vises som utilgjengelig, aldri som manglende tall", async () => {
    const result = await read(async () => {
      throw new Error("databasen svarte ikke");
    });
    expect(result).toMatchObject({
      data: { environment: { unavailable: true }, welfare: { unavailable: true } },
    });
  });
});

describe("vekt i get_ingredient (#700)", () => {
  const read = (currentMass: GapPort["currentMass"]) =>
    dispatch({ ...ports(), gaps: { currentMass } as GapPort }, KEY_FOR.les, {
      action: "get_ingredient",
      input: { ingredient: "dill" },
    });

  it("viser vekten med kilde, og en lesefeil som utilgjengelig", async () => {
    const mass = {
      densityGramPerMl: {
        value: 0.4,
        source: "Matvaretabellen",
        basis: "1 dl = 40 g",
        standIn: false,
        confidence: 0.85,
      },
      gramPerPiece: null,
      gramPerSlice: null,
    };
    expect(await read(async () => mass)).toMatchObject({ data: { mass } });
    expect(
      await read(async () => {
        throw new Error("databasen svarte ikke");
      }),
    ).toMatchObject({ data: { mass: { unavailable: true } } });
  });
});
