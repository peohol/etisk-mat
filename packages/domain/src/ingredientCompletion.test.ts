import { describe, expect, it } from "vitest";
import {
  COMPLETION_FIELDS,
  COMPLETION_FIELD_KEYS,
  IngredientCompletionDecision,
  IngredientCompletionTask,
  allCompletionFieldsResolved,
  completionFieldKeysForDimension,
  findUnitDefinition,
  resolveCompletionFieldStatuses,
  resolveUnitDefinitionMass,
  type CompletionFieldKey,
  type CompletionUnitDefinition,
  type IngredientCompletionField,
} from "./ingredientCompletion";

const TS = "2026-06-18T00:00:00.000Z";

function field(key: CompletionFieldKey, status: IngredientCompletionField["status"] = "mangler"): IngredientCompletionField {
  return { key, dimension: COMPLETION_FIELDS[key].dimension, label: COMPLETION_FIELDS[key].label, status };
}

describe("CompletionFieldKey + metadata", () => {
  it("har metadata for hver feltnøkkel", () => {
    for (const key of COMPLETION_FIELD_KEYS) {
      expect(COMPLETION_FIELDS[key]).toBeDefined();
      expect(COMPLETION_FIELDS[key].label.length).toBeGreaterThan(0);
    }
  });

  it("har de ni næringsfeltene fra NUTRIENT_MAPPING", () => {
    expect(completionFieldKeysForDimension("ernæring")).toEqual([
      "kcal",
      "kJ",
      "g_protein",
      "g_fat",
      "g_carbohydrate",
      "g_fiber",
      "g_sugar",
      "g_saturated_fat",
      "g_salt",
    ]);
  });

  it("har miljø-, pris- og tetthetsfeltene", () => {
    expect(completionFieldKeysForDimension("miljø")).toEqual([
      "kg_co2e",
      "m2_land",
      "l_water_scarcity",
      "eutrofiering_forsuring",
      "biodiversity_risk",
    ]);
    expect(completionFieldKeysForDimension("pris")).toEqual(["nok_per_kg"]);
    expect(completionFieldKeysForDimension("tetthet")).toEqual(["g_per_ml"]);
  });
});

describe("IngredientCompletionTask", () => {
  it("validerer en utledet mangelliste", () => {
    const task = IngredientCompletionTask.parse({
      ingredientId: "ing-limesaft",
      name: "Limesaft",
      fields: [field("kcal"), field("g_per_ml")],
      candidates: [{ foodId: "06.123", foodName: "Lime, rå", score: 80 }],
      unknownUnits: [{ unit: "klype", exampleLines: ["1 klype salt"] }],
      blockedRecipeIds: ["recipe-guacamole"],
    });
    expect(task.fields).toHaveLength(2);
    expect(task.candidates[0]?.foodId).toBe("06.123");
  });
});

describe("IngredientCompletionDecision", () => {
  const base = {
    id: "compl-1",
    ingredientId: "ing-limesaft",
    createdAt: TS,
    updatedAt: TS,
  };

  it("validerer et radio-valg av matvarekode", () => {
    const decision = IngredientCompletionDecision.parse({
      ...base,
      nutritionChoice: { foodId: "06.123", foodName: "Lime, rå" },
    });
    expect(decision.nutritionChoice?.foodId).toBe("06.123");
    expect(decision.fieldDecisions).toEqual([]);
  });

  it("krever freeText for fritekst-felt", () => {
    expect(() =>
      IngredientCompletionDecision.parse({
        ...base,
        fieldDecisions: [{ key: "kg_co2e", kind: "fritekst" }],
      }),
    ).toThrow();
  });

  it("godtar «ikke mulig» uten begrunnelse", () => {
    const decision = IngredientCompletionDecision.parse({
      ...base,
      fieldDecisions: [{ key: "kg_co2e", kind: "ikke_mulig" }],
    });
    expect(decision.fieldDecisions[0]?.kind).toBe("ikke_mulig");
  });

  it("validerer en enhetsdefinisjon (klype → g)", () => {
    const decision = IngredientCompletionDecision.parse({
      ...base,
      unitDefinitions: [{ unit: "klype", canonicalUnit: "g", amount: 0.4, rationale: "Standard klype salt" }],
    });
    expect(decision.unitDefinitions[0]?.canonicalUnit).toBe("g");
  });

  it("avviser enhetsdefinisjon uten begrunnelse", () => {
    expect(() =>
      IngredientCompletionDecision.parse({
        ...base,
        unitDefinitions: [{ unit: "klype", canonicalUnit: "g", amount: 0.4 }],
      }),
    ).toThrow();
  });
});

describe("resolveCompletionFieldStatuses", () => {
  it("markerer ernæringsfelt som fylt når en matvarekode er valgt", () => {
    const fields = [field("kcal"), field("g_protein"), field("kg_co2e")];
    const decision = IngredientCompletionDecision.parse({
      id: "c",
      ingredientId: "ing-x",
      nutritionChoice: { foodId: "06.123" },
      createdAt: TS,
      updatedAt: TS,
    });
    const resolved = resolveCompletionFieldStatuses(fields, decision);
    expect(resolved.find((f) => f.key === "kcal")?.status).toBe("fylt");
    expect(resolved.find((f) => f.key === "g_protein")?.status).toBe("fylt");
    // miljøfeltet er fortsatt uavklart – nutritionChoice rører bare ernæring.
    expect(resolved.find((f) => f.key === "kg_co2e")?.status).toBe("mangler");
  });

  it("markerer fritekst som fylt og «ikke mulig» som ikke_mulig", () => {
    const fields = [field("kg_co2e"), field("nok_per_kg")];
    const decision = IngredientCompletionDecision.parse({
      id: "c",
      ingredientId: "ing-x",
      fieldDecisions: [
        { key: "kg_co2e", kind: "fritekst", freeText: "0,9 kg CO2e/kg ifølge X" },
        { key: "nok_per_kg", kind: "ikke_mulig" },
      ],
      createdAt: TS,
      updatedAt: TS,
    });
    const resolved = resolveCompletionFieldStatuses(fields, decision);
    expect(resolved.find((f) => f.key === "kg_co2e")?.status).toBe("fylt");
    expect(resolved.find((f) => f.key === "nok_per_kg")?.status).toBe("ikke_mulig");
  });

  it("allCompletionFieldsResolved er true først når ingenting mangler", () => {
    const fields = [field("kcal"), field("kg_co2e")];
    expect(allCompletionFieldsResolved(fields, undefined)).toBe(false);
    const decision = IngredientCompletionDecision.parse({
      id: "c",
      ingredientId: "ing-x",
      nutritionChoice: { foodId: "06.123" },
      fieldDecisions: [{ key: "kg_co2e", kind: "ikke_mulig" }],
      createdAt: TS,
      updatedAt: TS,
    });
    expect(allCompletionFieldsResolved(fields, decision)).toBe(true);
  });

  it("bevarer felt som allerede er fylt i mangellista", () => {
    const fields = [field("kcal", "fylt")];
    expect(resolveCompletionFieldStatuses(fields, undefined)[0]?.status).toBe("fylt");
  });
});

describe("enhetsdefinisjoner (ADR 0099 §6)", () => {
  const definitions: CompletionUnitDefinition[] = [
    { unit: "klype", canonicalUnit: "g", amount: 0.4, rationale: "standard klype salt" },
    { unit: "neve", canonicalUnit: "ml", amount: 30, rationale: "ca. en håndfull" },
  ];

  it("løser en udefinert enhet til kanonisk masse", () => {
    expect(resolveUnitDefinitionMass(2, definitions[0]!)).toEqual({ quantity: 0.8, unit: "g" });
    expect(resolveUnitDefinitionMass(1.5, definitions[1]!)).toEqual({ quantity: 45, unit: "ml" });
  });

  it("finner definisjonen uavhengig av store/små bokstaver", () => {
    expect(findUnitDefinition("Klype", definitions)?.amount).toBe(0.4);
    expect(findUnitDefinition("ukjent", definitions)).toBeUndefined();
  });
});
