import { describe, expect, it } from "vitest";
import { loadPipelineAdminData, statusNextAction } from "./pipeline-admin";

describe("loadPipelineAdminData", () => {
  it("leser pipeline-køen fra data/pipeline (lasagne-kandidaten finnes)", () => {
    const data = loadPipelineAdminData();
    expect(data.available).toBe(true);
    const lasagne = data.candidates.find((c) => c.recipeId === "recipe-lasagne-etisk-mat");
    expect(lasagne).toBeDefined();
    expect(lasagne?.status).toBe("evidence_gathered");
    // Etter at datakranen ble åpnet (ADR 0058): 18/19 dekket, eneste hull er Vann.
    expect(lasagne?.coverage?.covered).toBe(18);
    expect(lasagne?.coverage?.total).toBe(19);
    expect(lasagne?.coverage?.gaps).toContain("Vann");
  });

  it("har et nytt ingrediens-utkast (Vann) i reviewkøen", () => {
    const data = loadPipelineAdminData();
    expect(data.ingredientDrafts.some((d) => d.id === "ing-vann")).toBe(true);
  });

  it("statusNextAction gir lesbar neste handling", () => {
    expect(statusNextAction("evidence_gathered")).toContain("skåring");
    expect(statusNextAction("ukjent")).toBe("–");
  });
});
